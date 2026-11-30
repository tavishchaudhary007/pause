import { Linking } from 'react-native';
import {
  activeOverlaySession, decodeOverlayAudio, deleteChunkFile, getAudioRoute, isServiceEnabled,
  nextOverlayEvent, onLevel, releaseOverlaySession, showCallOverlaySummary, updateCallOverlay,
} from '../../modules/pause-audio';
import {
  startForegroundListeningService,
  stopForegroundListeningService,
  updateForegroundListeningService,
} from '../../modules/pause-call-state';
import { createOverlayPipeline, type OverlayPipeline } from '../engine/overlayPipeline';
import { SCAM_TYPE_LABELS } from '../i18n/strings';
import { buildExpiryTimestamp, loadSettings, saveCallSummary, saveCallTranscript24h } from '../storage/mmkvStorage';
import { publishOverlayDiagnostics } from './overlayDiagnostics';
import { dispatchFamilyAlert } from './familyAlerts';

const TAG = 'PauseOverlay';

function log(callId: string, message: string): void {
  // One tag for every stage, always with the call id, so `adb logcat -s PauseOverlay`
  // shows the whole pipeline in order on a real device.
  console.log(`${TAG} [${callId}] ${message}`);
}

export async function runOverlayCall(call: { id: string; number: string; startedAt: number }) {
  const settings = loadSettings();
  const route = getAudioRoute();
  const pipeline: OverlayPipeline = createOverlayPipeline({
    callId: call.id,
    language: settings.language,
    route,
    scamTypeLabels: SCAM_TYPE_LABELS,
  });
  let reported = false;
  let armed = false;
  let familyRequest: Promise<boolean> | undefined;

  const publishDiagnostics = () => publishOverlayDiagnostics(pipeline.status());

  function pushToCard() {
    const update = pipeline.update();
    if (activeOverlaySession() !== call.id) {
      log(call.id, `score push skipped: overlay session is ${activeOverlaySession() || 'none'}`);
      pipeline.markStage('score_push', false, 'overlay session no longer owned');
      publishDiagnostics();
      return;
    }
    pipeline.markStage('score_push', true, `score ${update.riskScore} pushed to native`);
    const accepted = updateCallOverlay({
      riskScore: update.riskScore,
      tier: update.tier,
      scamTypeLabel: update.scamTypeLabel,
      topReason: update.topReason,
      route: getAudioRoute(),
      cantHear: update.cantHear,
      frozen: update.frozen,
      level: update.level,
    });
    pipeline.markStage(
      'card_update',
      accepted,
      accepted ? `native card received ${update.riskScore}` : 'native card update rejected'
    );
    if (update.cantHear) {
      const hi = settings.language === 'hi';
      updateForegroundListeningService(
        `Pause • ${update.riskScore}`,
        hi ? 'कॉलर की आवाज़ नहीं आ रही — स्पीकर चालू करें।' : "Can't hear the caller — turn on speaker.",
        update.riskScore,
        update.tier
      );
    }
    publishDiagnostics();
  }

  function alertFamily(manual: boolean) {
    if (!manual && !loadSettings().familyAlertsOptIn) return;
    const status = pipeline.status();
    familyRequest ??= dispatchFamilyAlert({
      settings: { ...loadSettings(), familyAlertsOptIn: true },
      riskScore: status.lastScore,
      scamType: status.stages.scoring.ok ? pipeline.evaluate().scamType : 'none',
    }).then(result => result.status !== 'disabled').catch(() => false);
  }

  // Foreground service for the whole call: without a microphone foreground service the
  // platform mutes third-party capture once Pause is in the background.
  const foregroundStarted = (() => {
    try {
      const hi = settings.language === 'hi';
      const started = startForegroundListeningService(
        'Pause • Listening',
        hi ? 'कॉल सुन रहा है...' : 'Listening to active call...'
      );
      log(call.id, `foreground service: ${started ? 'started (microphone)' : 'already running or blocked'}`);
      return started;
    } catch (err) {
      log(call.id, `foreground service failed: ${String(err)}`);
      return false;
    }
  })();

  const accessibilityActive = (() => {
    try {
      return isServiceEnabled();
    } catch {
      return false;
    }
  })();
  pipeline.markStage('call_event', true, `call ${call.id}`);
  pipeline.markStage('headless_task', true, 'PauseOverlayCall running');
  pipeline.markStage(
    'accessibility',
    accessibilityActive,
    accessibilityActive ? 'accessibility service connected' : 'accessibility service NOT connected'
  );
  pipeline.markStage('audio_source', true, `route ${route}${foregroundStarted ? '' : ' (no foreground service)'}`);
  pipeline.setOwner('overlay');
  publishDiagnostics();
  log(
    call.id,
    `headless task start number=${call.number ? 'present' : 'unknown'} route=${route} accessibility=${accessibilityActive ? 'active' : 'inactive'} foregroundService=${foregroundStarted ? 'started' : 'not started'}`
  );

  // RMS heartbeat from the native capture loop.
  const levelSub = onLevel((db) => {
    pipeline.setLevel(db);
    publishDiagnostics();
  });

  try {
    for (;;) {
      const { kind, value } = await nextOverlayEvent(call.id);
      if (kind === 'chunk') {
        try {
          const result = await decodeOverlayAudio(call.id, value, settings.language);
          if (!result.available) {
            pipeline.markStage('vosk_model', false, 'Vosk model unavailable in the headless context');
            log(call.id, 'vosk model unavailable for this chunk');
            pushToCard();
          } else {
            pipeline.markStage(
              'vosk_model',
              true,
              `${result.modelLang ?? '?'}${result.dual === false ? ' (single model, low RAM)' : ' (dual)'}`
            );
            log(
              call.id,
              `transcript ${result.final ? 'final' : 'partial'} model=${result.modelLang ?? 'unknown'} ` +
                `text="${(result.text ?? '').slice(0, 80)}" alt="${(result.altText ?? '').slice(0, 80)}"`
            );
            const nativeFormat = result.format;
            pipeline.accept({
              text: result.text ?? '',
              altText: result.altText,
              final: Boolean(result.final),
              confidence: result.confidence,
              keywordHits: result.keywordHits,
              format:
                nativeFormat && nativeFormat.sampleRate
                  ? {
                      recorded: {
                        sampleRate: nativeFormat.sampleRate,
                        channels: nativeFormat.channels ?? 1,
                        bitsPerSample: nativeFormat.bitsPerSample ?? 16,
                        encoding: 'pcm_s16le',
                      },
                      recognizerRate: nativeFormat.recognizerRate ?? nativeFormat.sampleRate,
                      source: nativeFormat.source,
                    }
                  : undefined,
            });
            pushToCard();
          }
        } finally {
          // Never retain audio: every processed chunk is deleted immediately.
          deleteChunkFile(value);
        }
      } else if (kind === 'transcript') {
        // Developer panel injection: same scoring path as real audio.
        log(call.id, `injected transcript "${value.slice(0, 80)}"`);
        pipeline.markStage('vosk_model', true, 'injected (dev panel)');
        pipeline.accept({ text: value, final: true, confidence: 0.95 });
        pushToCard();
      } else if (kind === 'error') {
        pipeline.markStage('audio_source', false, value || 'capture error');
        log(call.id, `audio error: ${value}`);
        pushToCard();
      } else if (kind === 'level') {
        // RMS heartbeat is queued natively, so it still reaches this headless loop when
        // the JS event emitter is not available in a background React context.
        const db = Number(value);
        if (Number.isFinite(db)) {
          const update = pipeline.setLevel(db);
          log(
            call.id,
            `audio level ${db.toFixed(1)} dB level=${update.level.toFixed(2)}${update.cantHear ? ' (cantHear)' : ''}`
          );
          pushToCard();
        }
      } else if (kind === 'route') {
        pipeline.setRoute(value);
        log(call.id, `audio route -> ${value}`);
        pushToCard();
      } else if (kind === 'safe') {
        pipeline.markSafe();
        pushToCard();
      } else if (kind === 'hangup_guide') {
        armed = true;
      } else if (kind === 'family') {
        alertFamily(true);
      } else if (kind === 'report') {
        reported = true;
        saveCallSummary(snapshot(Date.now()));
        await Linking.openURL('pause://call-card/report/' + call.id).catch(() => undefined);
      } else if (kind === 'end') {
        log(call.id, `call end event (${value || 'ended'})`);
        if (pipeline.entries().length || pipeline.status().lastPrimaryText) {
          const tail = await decodeOverlayAudio(call.id, '', settings.language);
          pipeline.accept({ text: tail.text ?? '', altText: tail.altText, final: true });
        }
        break;
      }
    }
  } finally {
    levelSub?.remove();
    const endedAt = Date.now();
    const expiresAt = buildExpiryTimestamp(endedAt);
    const fields = pipeline.summaryFields(endedAt);
    saveCallTranscript24h({ callId: call.id, createdAt: endedAt, expiresAt, entries: pipeline.entries() });
    if (armed || fields.riskScore >= 70) alertFamily(false);
    const summary = snapshot(endedAt);
    log(
      call.id,
      `summary score=${fields.riskScore} lang=${fields.detectedLanguage} entries=${fields.transcriptSnippetCount} frozen=${pipeline.status().frozen}`
    );
    saveCallSummary(summary);
    showCallOverlaySummary(fields.riskScore, tierFor(fields.riskScore), call.id);
    if (familyRequest && await familyRequest) {
      saveCallSummary({ ...summary, familyAlertSent: true });
    }
    try {
      stopForegroundListeningService();
    } catch {
      // Foreground service may already have been stopped by the UI.
    }
    releaseOverlaySession(call.id);
    publishOverlayDiagnostics(null);
  }

  function tierFor(score: number): 'safe' | 'yellow' | 'red' {
    return score >= 70 ? 'red' : score >= 40 ? 'yellow' : 'safe';
  }

  function snapshot(endedAt: number) {
    const fields = pipeline.summaryFields(endedAt);
    return {
      id: call.id, startedAt: call.startedAt, endedAt, callerNumber: call.number,
      callerLabel: call.number || (settings.language === 'hi' ? 'अनजान नंबर' : 'Unknown number'),
      mode: 'real' as const,
      riskScore: fields.riskScore, scamType: fields.scamType, reasons: fields.reasons,
      // Detected from transcript evidence, never from the UI language setting.
      languageDetected: fields.detectedLanguage,
      transcriptSnippetCount: fields.transcriptSnippetCount,
      transcriptExpiresAt: buildExpiryTimestamp(endedAt),
      transcriptDeleted: false, reportedTo1930: reported, familyAlertSent: false,
    };
  }
}
