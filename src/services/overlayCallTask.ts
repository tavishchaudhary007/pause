import { Linking } from 'react-native';
import {
  activeOverlaySession, decodeOverlayAudio, deleteChunkFile, getAudioRoute, nextOverlayEvent,
  releaseOverlaySession, showCallOverlaySummary, updateCallOverlay,
} from '../../modules/pause-audio';
import { computeRiskEvaluation, shouldTriggerOneSidedDigitAlert } from '../engine/riskEngine';
import { SCAM_TYPE_LABELS } from '../i18n/strings';
import { buildExpiryTimestamp, loadSettings, saveCallSummary, saveCallTranscript24h } from '../storage/mmkvStorage';
import type { TranscriptEntry } from '../types/pause';
import { dispatchFamilyAlert } from './familyAlerts';

export async function runOverlayCall(call: { id: string; number: string; startedAt: number }) {
  const settings = loadSettings();
  const entries: TranscriptEntry[] = [];
  const ignoredRuleIds = new Set<string>();
  let partial: TranscriptEntry | undefined;
  let penalty = 0;
  let route = getAudioRoute();
  let armed = false;
  let reported = false;
  let unavailable = false;
  let familyRequest: Promise<boolean> | undefined;
  function evaluate() {
    return computeRiskEvaluation({
      entries: partial ? [...entries, partial] : entries,
      ignoredRuleIds, llmResult: null, falseAlarmPenalty: penalty, frozen: false,
      previousRisk: 0, oneSided: route !== 'speaker',
    });
  }
  let risk = evaluate();
  function alertFamily(manual: boolean) {
    if (!manual && !loadSettings().familyAlertsOptIn) return;
    familyRequest ??= dispatchFamilyAlert({
      settings: { ...loadSettings(), familyAlertsOptIn: true },
      riskScore: risk.finalRisk, scamType: risk.scamType,
    }).then(result => result.status !== 'disabled').catch(() => false);
  }
  function publish() {
    risk = evaluate();
    if (activeOverlaySession() !== call.id) return;
    updateCallOverlay({
      riskScore: risk.finalRisk, tier: tier(), route,
      scamTypeLabel: risk.scamType === 'none' ? '' : SCAM_TYPE_LABELS[risk.scamType][settings.language],
      topReason: unavailable ? (settings.language === 'hi' ? 'आवाज़ की जांच उपलब्ध नहीं है।' : 'Audio analysis unavailable.') : risk.reasons[0] ?? '',
    });
    if (route !== 'speaker' && shouldTriggerOneSidedDigitAlert(partial ? [...entries, partial] : entries)) {
      alertFamily(false);
    }
  }
  function tier() {
    return risk.finalRisk >= 70 ? 'red' : risk.finalRisk >= 40 ? 'yellow' : 'safe';
  }
  function accept(text: string, final: boolean) {
    const clean = text.trim()
      .replace(/\bo[ .]+t[ .]+p\b/gi, 'OTP')
      .replace(/\bk[ .]+y[ .]+c\b/gi, 'KYC')
      .replace(/ओ\s+टी\s+पी/gu, 'ओटीपी')
      .replace(/के\s+वाई\s+सी/gu, 'केवाईसी');
    if (clean) {
      partial = {
        id: partial?.id ?? String(entries.length), timestamp: partial?.timestamp ?? Date.now(),
        text: clean, confidence: 0.9, isFinal: final, matchedRuleIds: [], markedSafe: false,
      };
    }
    if (final && partial) {
      entries.push({ ...partial, isFinal: true });
      partial = undefined;
    }
    publish();
  }
  function snapshot(endedAt: number) {
    return {
      id: call.id, startedAt: call.startedAt, endedAt, callerNumber: call.number,
      callerLabel: call.number || (settings.language === 'hi' ? 'अनजान नंबर' : 'Unknown number'),
      mode: 'real' as const, riskScore: risk.finalRisk, scamType: risk.scamType, reasons: risk.reasons,
      languageDetected: settings.language, transcriptSnippetCount: entries.length, transcriptExpiresAt: buildExpiryTimestamp(endedAt),
      transcriptDeleted: false, reportedTo1930: reported, familyAlertSent: false,
    };
  }
  try {
    for (;;) {
      const { kind, value } = await nextOverlayEvent(call.id);
      if (kind === 'chunk') {
        try {
          const result = await decodeOverlayAudio(call.id, value, settings.language);
          unavailable = !result.available;
          if (result.available) accept(result.text ?? '', !!result.final);
          else publish();
        } finally { deleteChunkFile(value); }
      } else if (kind === 'error') {
        unavailable = true;
        publish();
      } else if (kind === 'route') {
        if (value === 'speaker' || value === 'earpiece' || value === 'headset') route = value;
        publish();
      } else if (kind === 'safe') {
        risk.matchedRuleIds.forEach(id => ignoredRuleIds.add(id));
        penalty += 30;
        publish();
      } else if (kind === 'hangup_guide') {
        armed = true;
      } else if (kind === 'family') {
        alertFamily(true);
      } else if (kind === 'report') {
        reported = true;
        saveCallSummary(snapshot(Date.now()));
        await Linking.openURL('pause://call-card/report/' + call.id).catch(() => undefined);
      } else if (kind === 'end') {
        if (entries.length || partial) {
          const tail = await decodeOverlayAudio(call.id, '', settings.language);
          accept(tail.text ?? '', true);
        }
        break;
      }
    }
    const endedAt = Date.now();
    const expiresAt = buildExpiryTimestamp(endedAt);
    saveCallTranscript24h({ callId: call.id, createdAt: endedAt, expiresAt, entries });
    if (armed || risk.finalRisk >= 70) alertFamily(false);
    const summary = snapshot(endedAt);
    saveCallSummary(summary);
    showCallOverlaySummary(risk.finalRisk, tier(), call.id);
    if (familyRequest && await familyRequest) {
      saveCallSummary({ ...summary, familyAlertSent: true });
    }
  } finally {
    releaseOverlaySession(call.id);
  }
}
