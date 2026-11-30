/**
 * Pure scoring/state pipeline for the background call-overlay session.
 *
 * React Native free imports only: the headless task and the Node test build both use
 * this module, and the dev panel reads its stage status.
 */
import type { ScamType, TranscriptEntry } from '../types/pause';
import { formatProblems, type AudioFormatInfo } from './audioFormat';
import { detectLanguageEvidence, type DetectedLanguage } from './language';
import {
  describeKeywordHits,
  filterKeywordHits,
  keywordText,
  type KeywordHit,
} from './keywordSpotting';
import { evaluateAccessibilityFlatMic } from './modeHelpers';
import { computeRiskEvaluation, shouldTriggerOneSidedDigitAlert } from './riskEngine';
import { createInterimRuleConfirmer, createRiskRatchet, selfEchoGuard } from './callSafety';

export type OverlayStage =
  | 'call_event'
  | 'accessibility'
  | 'audio_source'
  | 'audio_format'
  | 'audio_level'
  | 'headless_task'
  | 'vosk_model'
  | 'transcript'
  | 'keyword_spot'
  | 'scoring'
  | 'score_push'
  | 'card_update';

export const OVERLAY_STAGES: OverlayStage[] = [
  'call_event',
  'accessibility',
  'audio_source',
  'audio_format',
  'audio_level',
  'headless_task',
  'vosk_model',
  'transcript',
  'keyword_spot',
  'scoring',
  'score_push',
  'card_update',
];

export type OverlayStageState = {
  ok: boolean;
  detail: string;
  updatedAt: number;
};

export type OverlayRiskTier = 'safe' | 'yellow' | 'red';

export type OverlayUpdate = {
  riskScore: number;
  tier: OverlayRiskTier;
  scamType: ScamType;
  scamTypeLabel: string;
  topReason: string;
  cantHear: boolean;
  frozen: boolean;
  level: number;
  detectedLanguage: DetectedLanguage;
};

export type OverlayPipelineStatus = {
  callId: string;
  stages: Record<OverlayStage, OverlayStageState>;
  rmsDb: number;
  level: number;
  lastPrimaryText: string;
  lastAltText: string;
  lastFinalText: string;
  lastRuleIds: string[];
  lastKeywordHits: string[];
  audioFormat: string;
  lastScore: number;
  tier: OverlayRiskTier;
  cantHear: boolean;
  frozen: boolean;
  detectedLanguage: DetectedLanguage;
  entryCount: number;
  owner: string;
};

export type OverlayPipeline = {
  readonly callId: string;
  accept: (input: {
    text: string;
    altText?: string;
    final?: boolean;
    confidence?: number;
    keywordHits?: KeywordHit[];
    format?: { recorded: AudioFormatInfo; recognizerRate: number; source?: string };
  }) => OverlayUpdate;
  setLevel: (db: number) => OverlayUpdate;
  setRoute: (route: string) => OverlayUpdate;
  markStage: (stage: OverlayStage, ok: boolean, detail: string) => void;
  markSafe: () => OverlayUpdate;
  setOwner: (owner: string) => void;
  evaluate: () => OverlayUpdate;
  update: () => OverlayUpdate;
  status: () => OverlayPipelineStatus;
  entries: () => TranscriptEntry[];
  summaryFields: (endedAt: number) => {
    riskScore: number;
    scamType: ScamType;
    reasons: string[];
    detectedLanguage: DetectedLanguage;
    transcriptSnippetCount: number;
  };
  shouldAlertFamily: () => boolean;
};

export function tierFor(score: number): OverlayRiskTier {
  if (score >= 70) return 'red';
  if (score >= 40) return 'yellow';
  return 'safe';
}

/**
 * Exactly one component may consume call audio. The overlay owns the call whenever it
 * is active; a foreground/accessibility capture that is already running must hand over
 * instead of leaving two handlers competing for the same microphone.
 */
export function resolveCaptureOwner(params: {
  overlayRequested: boolean;
  overlaySessionActive: boolean;
  foregroundCapturing: boolean;
}): 'overlay' | 'foreground' | 'none' {
  if (params.overlayRequested || params.overlaySessionActive) return 'overlay';
  if (params.foregroundCapturing) return 'foreground';
  return 'none';
}

export function dbToLevel(db: number): number {
  // Kotlin emits -90 dB (silence) .. 0 dB (peak). Map to a 0..1 heartbeat level.
  return Math.max(0, Math.min(1, (db + 90) / 90));
}

/**
 * Partial transcripts from small models are often below this word confidence. Holding
 * the meter for ~10s of consistently low confidence avoids a score that jumps on noise,
 * and the card shows "frozen" instead of looking stuck.
 */
export const OVERLAY_LOW_CONFIDENCE = 0.4;
export const OVERLAY_FROZEN_AFTER_MS = 10_000;

export function cleanOverlayText(text: string): string {
  return text
    .trim()
    .replace(/\bo[ .]+t[ .]+p\b/gi, 'OTP')
    .replace(/\bk[ .]+y[ .]+c\b/gi, 'KYC')
    .replace(/ओ\s+टी\s+पी/gu, 'ओटीपी')
    .replace(/के\s+वाई\s+सी/gu, 'केवाईसी');
}

export function createOverlayPipeline(params: {
  callId: string;
  language: 'hi' | 'en';
  route: string;
  scamTypeLabels: Record<ScamType, Record<'hi' | 'en', string>>;
  now?: () => number;
}): OverlayPipeline {
  const now = params.now ?? (() => Date.now());
  const entries: TranscriptEntry[] = [];
  const ignoredRuleIds = new Set<string>();
  let partial: TranscriptEntry | undefined;
  let penalty = 0;
  let route = params.route;
  let owner = 'unknown';
  let lastPrimaryText = '';
  let lastAltText = '';
  let lastFinalText = '';
  let lastKeywordHits: KeywordHit[] = [];
  let audioFormat = 'unknown';
  let rmsDb = -90;
  let level = 0;
  let cantHear = false;
  let frozen = false;
  let lowConfidenceSince: number | null = null;
  let unavailable = false;
  let risk = {
    finalRisk: 0,
    scamType: 'none' as ScamType,
    reasons: [] as string[],
    matchedRuleIds: [] as string[],
  };
  const levelWindow = { startedAt: null as number | null, count: 0, minDb: 0, maxDb: -90 };
  const ratchet = createRiskRatchet();
  const lockedOneSided = params.route !== 'speaker';
  const interimConfirmer = createInterimRuleConfirmer();
  let partialConfirmed = false;

  const stages = Object.fromEntries(
    OVERLAY_STAGES.map((stage) => [stage, { ok: false, detail: 'waiting', updatedAt: now() }])
  ) as Record<OverlayStage, OverlayStageState>;

  const markStage = (stage: OverlayStage, ok: boolean, detail: string) => {
    stages[stage] = { ok, detail, updatedAt: now() };
  };

  const activeEntries = () => (partial ? [...entries, partial] : entries);

  const scoreFor = (list: TranscriptEntry[], meterFrozen: boolean) => {
    // Route lock: the scoring mode is fixed once per call from the starting route, so
    // speaker/earpiece toggling cannot flip between two-sided and one-sided caps.
    return computeRiskEvaluation({
      entries: list,
      ignoredRuleIds,
      llmResult: null,
      falseAlarmPenalty: penalty,
      frozen: meterFrozen,
      previousRisk: ratchet.value(),
      oneSided: lockedOneSided,
    });
  };

  function evaluate(): OverlayUpdate {
    // The meter is frozen whenever it cannot be trusted: a flat/can't-hear capture or a
    // sustained low-confidence stretch. Holding the last score beats guessing.
    const meterFrozen = frozen || cantHear;
    // Interim text only counts once its new rules were confirmed by a second interim.
    const scored = partial && partialConfirmed ? activeEntries() : entries;
    const computed = scoreFor(scored, meterFrozen);
    risk = { ...computed, finalRisk: ratchet.apply(computed.finalRisk) };
    const tier = tierFor(risk.finalRisk);
    markStage(
      'scoring',
      true,
      `${risk.finalRisk} (${risk.matchedRuleIds.join(',') || 'no rules'})`
    );
    return {
      riskScore: risk.finalRisk,
      tier,
      scamType: risk.scamType,
      scamTypeLabel:
        risk.scamType === 'none' ? '' : params.scamTypeLabels[risk.scamType][params.language],
      topReason: unavailable
        ? params.language === 'hi'
          ? 'आवाज़ की जांच उपलब्ध नहीं है।'
          : 'Audio analysis unavailable.'
        : risk.reasons[0] ?? '',
      // Low-confidence stretches show the same "can't hear the caller clearly" card.
      cantHear: cantHear || frozen,
      frozen: meterFrozen,
      level,
      detectedLanguage: detectLanguageEvidence(entries.map((e) => e.text)),
    };
  }

  function accept(input: {
    text: string;
    altText?: string;
    final?: boolean;
    confidence?: number;
    keywordHits?: KeywordHit[];
    format?: { recorded: AudioFormatInfo; recognizerRate: number; source?: string };
  }): OverlayUpdate {
    const primary = cleanOverlayText(input.text ?? '');
    const alt = input.altText ? cleanOverlayText(input.altText) : '';
    const final = Boolean(input.final);

    if (input.format) {
      const { recorded, recognizerRate, source } = input.format;
      const problems = formatProblems({ format: recorded, recognizerRate });
      audioFormat = `${source ? `${source} ` : ''}${recorded.sampleRate}Hz ch=${recorded.channels} bits=${recorded.bitsPerSample} rec=${recognizerRate}Hz`;
      markStage(
        'audio_format',
        problems.length === 0,
        problems.length === 0 ? audioFormat : `${audioFormat} — ${problems.join('; ')}`
      );
    }

    const hits = filterKeywordHits(input.keywordHits);
    if (hits.length > 0) {
      lastKeywordHits = hits;
      markStage('keyword_spot', true, `${hits.length} hit(s): ${describeKeywordHits(hits)}`);
    } else if (input.keywordHits) {
      markStage('keyword_spot', true, 'no keyword hits in this chunk');
    }
    // Grammar hits join the same rule matching as free text (points unchanged).
    const kwText = keywordText(hits);
    const altWithKeywords = [alt, kwText].filter(Boolean).join(' ').trim();

    // Pause's own voice / earcons picked up by the mic are never scored.
    const selfEcho = Boolean(primary || alt) && selfEchoGuard.shouldIgnore(`${primary} ${alt}`);
    if (selfEcho) {
      markStage('transcript', true, `ignored own voice: ${primary || alt}`);
    }

    if ((primary || altWithKeywords) && !selfEcho) {
      lastPrimaryText = primary || lastPrimaryText;
      if (altWithKeywords) lastAltText = altWithKeywords;
      const confidence = input.confidence ?? 0.9;
      markStage('transcript', true, `${final ? 'final' : 'partial'}: ${primary || altWithKeywords}`);
      if (confidence < OVERLAY_LOW_CONFIDENCE) {
        // Low-confidence text is shown but never scored. After ~10s of it the card
        // says it cannot hear the caller clearly.
        lowConfidenceSince ??= now();
        if (now() - lowConfidenceSince >= OVERLAY_FROZEN_AFTER_MS) frozen = true;
        unavailable = false;
        return evaluate();
      }
      lowConfidenceSince = null;
      frozen = false;
      partial = {
        id: partial?.id ?? String(entries.length),
        timestamp: partial?.timestamp ?? now(),
        text: primary,
        altText: altWithKeywords || undefined,
        confidence,
        isFinal: final,
        matchedRuleIds: [],
        markedSafe: false,
      };
      if (final) {
        interimConfirmer.reset();
        partialConfirmed = false;
      } else {
        const finalsOnly = new Set(scoreFor(entries, false).matchedRuleIds);
        const newIds = scoreFor([...entries, partial], false).matchedRuleIds.filter(
          (id) => !finalsOnly.has(id)
        );
        const confirmed = interimConfirmer.confirm(newIds);
        partialConfirmed = confirmed.length === newIds.length;
      }
      // Hearing something proves audio is flowing: clear any can't-hear state and
      // restart the flat-level window instead of leaving the card frozen.
      cantHear = false;
      levelWindow.startedAt = now();
      levelWindow.count = 0;
      levelWindow.minDb = 0;
      levelWindow.maxDb = -90;
      if (final) {
        lastFinalText = primary || alt;
        entries.push({ ...partial, isFinal: true });
        partial = undefined;
      }
    }
    unavailable = false;
    return evaluate();
  }

  function setLevel(db: number): OverlayUpdate {
    rmsDb = db;
    level = dbToLevel(db);
    levelWindow.count += 1;
    if (levelWindow.startedAt === null) levelWindow.startedAt = now();
    levelWindow.minDb = Math.min(levelWindow.minDb, db);
    levelWindow.maxDb = Math.max(levelWindow.maxDb, db);
    markStage('audio_level', true, `${db.toFixed(1)} dB`);
    const flat = evaluateAccessibilityFlatMic({
      elapsedMs: now() - levelWindow.startedAt,
      minDb: levelWindow.minDb,
      maxDb: levelWindow.maxDb,
      sampleCount: levelWindow.count,
      // Partial speech counts as evidence too; otherwise a long partial-only stretch
      // looks like a flat mic and the card falsely asks for speaker.
      transcriptCount: activeEntries().length,
    });
    cantHear = flat.isFlat;
    markStage(
      'audio_source',
      !cantHear,
      cantHear
        ? 'flat audio: caller not audible (third-party apps cannot capture VOICE_CALL); ask for speaker'
        : 'audio level moving'
    );
    return evaluate();
  }

  function setRoute(next: string): OverlayUpdate {
    route = next;
    return evaluate();
  }

  function markSafe(): OverlayUpdate {
    risk.matchedRuleIds.forEach((id) => ignoredRuleIds.add(id));
    penalty += 30;
    // The only path down: accept the lower score once, then ratchet from there.
    const scored = partial && partialConfirmed ? activeEntries() : entries;
    ratchet.resetTo(scoreFor(scored, false).finalRisk);
    return evaluate();
  }

  return {
    callId: params.callId,
    accept,
    setLevel,
    setRoute,
    markStage,
    markSafe,
    setOwner: (next) => {
      owner = next;
    },
    evaluate,
    update: evaluate,
    status: () => ({
      callId: params.callId,
      stages,
      rmsDb,
      level,
      lastPrimaryText,
      lastAltText,
      lastFinalText,
      lastRuleIds: risk.matchedRuleIds,
      lastKeywordHits: lastKeywordHits.map((h) => h.term),
      audioFormat,
      lastScore: risk.finalRisk,
      tier: tierFor(risk.finalRisk),
      cantHear,
      frozen: frozen || cantHear,
      detectedLanguage: detectLanguageEvidence(entries.map((e) => e.text)),
      entryCount: entries.length,
      owner,
    }),
    entries: () => entries,
    summaryFields: (endedAt: number) => ({
      riskScore: risk.finalRisk,
      scamType: risk.scamType,
      reasons: risk.reasons,
      detectedLanguage: detectLanguageEvidence(entries.map((e) => e.text)),
      transcriptSnippetCount: entries.length,
    }),
    shouldAlertFamily: () =>
      route !== 'speaker' && shouldTriggerOneSidedDigitAlert(activeEntries()),
  };
}
