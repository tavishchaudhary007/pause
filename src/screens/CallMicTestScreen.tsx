import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
  type ExpoSpeechRecognitionErrorCode,
} from '../services/nativeAudioHooks';
import { FadeRiseView, RiskMeterBar } from '../components/Motion';
import { APP_CONFIG } from '../constants/app';
import {
  activeOverlaySession,
  injectOverlayTranscript,
  isCallScreeningRoleHeld,
  isDebugAudioCaptureEnabled,
  isServiceEnabled,
  listDebugAudioFiles,
  setDebugAudioCapture,
  shareDebugAudio,
  type DebugAudioFile,
} from '../../modules/pause-audio';
import { OVERLAY_STAGES, type OverlayPipelineStatus } from '../engine/overlayPipeline';
import {
  readOverlayDiagnostics,
  subscribeOverlayDiagnostics,
} from '../services/overlayDiagnostics';
import { triggerLightHaptic } from '../services/haptics';
import { usePauseTheme } from '../theme/pauseTheme';
import { useSystemInsets } from '../theme/useSystemInsets';
import {
  addCallStateListener,
  getCallAudioSnapshot,
  isPauseCallStateAvailable,
  startCallStateListener,
  stopCallStateListener,
  type CallAudioSnapshot,
} from '../../modules/pause-call-state';

type TestLang = 'hi-IN' | 'en-IN';

type LogEntry = {
  id: string;
  time: string;
  text: string;
  tone?: 'normal' | 'warn' | 'error' | 'pass';
};

type VerdictStatus = 'idle' | 'listening' | 'pass' | 'flat_mic' | 'error';

const FLAT_MIC_CHECK_MS = 8000;

function nowLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function CallMicTestScreen() {
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const [lang, setLang] = useState<TestLang>('en-IN');
  const [onDeviceOnly, setOnDeviceOnly] = useState(false);
  const [micGranted, setMicGranted] = useState(false);
  const [phoneStateGranted, setPhoneStateGranted] = useState(false);

  const [snapshot, setSnapshot] = useState<CallAudioSnapshot>(() => getCallAudioSnapshot());
  const [recognizerInfo, setRecognizerInfo] = useState<{
    available: boolean;
    onDevice: boolean;
    defaultService: string;
    services: string[];
    installedLocales: string[];
  }>({
    available: false,
    onDevice: false,
    defaultService: '',
    services: [],
    installedLocales: [],
  });

  const [isTestActive, setIsTestActive] = useState(false);
  const [recognizerState, setRecognizerState] = useState<string>('inactive');
  const [volume, setVolume] = useState<number>(-2);
  const [volumeStats, setVolumeStats] = useState({
    samples: 0,
    min: 10,
    max: -2,
    duringCallSamples: 0,
    duringCallMax: -2,
    duringCallMin: 10,
  });
  const [interimText, setInterimText] = useState('');
  const [finalLines, setFinalLines] = useState<string[]>([]);
  const [callTranscriptCount, setCallTranscriptCount] = useState(0);
  const [lastError, setLastError] = useState<{
    code: ExpoSpeechRecognitionErrorCode | string;
    message: string;
  } | null>(null);
  const [restartCount, setRestartCount] = useState(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [devOpen, setDevOpen] = useState(false);
  const [overlayStatus, setOverlayStatus] = useState<OverlayPipelineStatus | null>(() =>
    readOverlayDiagnostics()
  );
  const [injectText, setInjectText] = useState('Aapka KYC expire ho gaya hai, OTP batayiye');
  const [debugAudioOn, setDebugAudioOn] = useState(false);
  const [debugAudioFiles, setDebugAudioFiles] = useState<DebugAudioFile[]>([]);

  const shouldContinueRef = useRef(false);
  const callActiveListeningStartRef = useRef<number | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushLog = useCallback((text: string, tone: LogEntry['tone'] = 'normal') => {
    setLogs((prev) => [
      { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, time: nowLabel(), text, tone },
      ...prev.slice(0, 39),
    ]);
  }, []);

  const isCallActive = useMemo(() => {
    return (
      snapshot.callState === 'offhook' ||
      snapshot.audioMode === 'IN_CALL' ||
      snapshot.audioMode === 'IN_COMMUNICATION'
    );
  }, [snapshot]);

  const refreshDiagnostics = useCallback(async () => {
    try {
      const micPerm = await ExpoSpeechRecognitionModule.getPermissionsAsync();
      setMicGranted(micPerm.granted);

      if (Platform.OS === 'android') {
        const hasPhone = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE
        );
        setPhoneStateGranted(hasPhone);
      }

      const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
      const onDevice = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
      const defaultSvc = ExpoSpeechRecognitionModule.getDefaultRecognitionService().packageName;
      const services = ExpoSpeechRecognitionModule.getSpeechRecognitionServices();
      let installedLocales: string[] = [];
      try {
        const loc = await ExpoSpeechRecognitionModule.getSupportedLocales({});
        installedLocales = loc.installedLocales;
      } catch {
        installedLocales = [];
      }

      setRecognizerInfo({
        available,
        onDevice,
        defaultService: defaultSvc,
        services,
        installedLocales,
      });

      const currentSnap = getCallAudioSnapshot();
      setSnapshot(currentSnap);

      setDebugAudioOn(isDebugAudioCaptureEnabled());
      setDebugAudioFiles(listDebugAudioFiles());
    } catch (err) {
      pushLog(`Diagnostic check error: ${String(err)}`, 'error');
    }
  }, [pushLog]);

  useEffect(() => subscribeOverlayDiagnostics(setOverlayStatus), []);

  useEffect(() => {
    if (!devOpen) return;
    setDebugAudioOn(isDebugAudioCaptureEnabled());
    setDebugAudioFiles(listDebugAudioFiles());
    const timer = setInterval(() => setDebugAudioFiles(listDebugAudioFiles()), 5000);
    return () => clearInterval(timer);
  }, [devOpen]);

  useEffect(() => {
    void refreshDiagnostics();

    const sub = addCallStateListener((nextSnap) => {
      setSnapshot(nextSnap);
      pushLog(
        `Call state -> ${nextSnap.callState.toUpperCase()} | mode=${nextSnap.audioMode} | speaker=${nextSnap.isSpeakerphoneOn}`,
        nextSnap.callState === 'offhook' ? 'warn' : 'normal'
      );
    });

    const interval = setInterval(() => {
      setSnapshot(getCallAudioSnapshot());
    }, 1000);

    return () => {
      sub?.remove();
      stopCallStateListener();
      clearInterval(interval);
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    };
  }, [pushLog, refreshDiagnostics]);

  useEffect(() => {
    if (isTestActive && isCallActive) {
      if (callActiveListeningStartRef.current === null) {
        callActiveListeningStartRef.current = Date.now();
      }
    } else if (!isTestActive) {
      callActiveListeningStartRef.current = null;
    }
  }, [isTestActive, isCallActive]);

  const startRecognitionSession = useCallback(
    (targetLang: TestLang, offlineOnly: boolean) => {
      setLastError(null);
      ExpoSpeechRecognitionModule.start({
        lang: targetLang,
        interimResults: true,
        continuous: true,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: offlineOnly,
        contextualStrings: ['Pause', 'OTP', 'UPI', 'KYC', 'bank', 'police'],
        volumeChangeEventOptions: {
          enabled: true,
          intervalMillis: 150,
        },
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 15000,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 5000,
          EXTRA_MASK_OFFENSIVE_WORDS: false,
          // Language switching is available from Android 14 (API 34). Below that the
          // recognizer stays on the chosen locale and Vosk's dual models cover mixed speech.
          ...(Platform.OS === 'android' && Platform.Version >= 34
            ? {
                EXTRA_ENABLE_LANGUAGE_SWITCH: 'balanced',
                EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES: ['hi-IN', 'en-IN'],
              }
            : {}),
        },
      });
    },
    []
  );

  useSpeechRecognitionEvent('start', () => {
    setRecognizerState('recognizing');
    pushLog(`SpeechRecognizer started (${lang}, onDevice=${onDeviceOnly})`, 'normal');
  });

  useSpeechRecognitionEvent('audiostart', () => {
    pushLog('Audio capture started (audiostart)', 'normal');
  });

  useSpeechRecognitionEvent('audioend', () => {
    pushLog('Audio capture ended (audioend)', 'warn');
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    const v = typeof event.value === 'number' ? event.value : -2;
    setVolume(v);
    setVolumeStats((prev) => ({
      samples: prev.samples + 1,
      min: Math.min(prev.min, v),
      max: Math.max(prev.max, v),
      duringCallSamples: isCallActive ? prev.duringCallSamples + 1 : prev.duringCallSamples,
      duringCallMax: isCallActive ? Math.max(prev.duringCallMax, v) : prev.duringCallMax,
      duringCallMin: isCallActive ? Math.min(prev.duringCallMin, v) : prev.duringCallMin,
    }));
  });

  useSpeechRecognitionEvent('result', (event) => {
    const top = event.results[0];
    if (!top) return;
    const text = top.transcript.trim();
    const conf = typeof top.confidence === 'number' ? top.confidence.toFixed(2) : 'n/a';

    if (event.isFinal) {
      setInterimText('');
      if (text.length > 0) {
        setFinalLines((prev) => [`[${nowLabel()} | conf=${conf}] ${text}`, ...prev.slice(0, 19)]);
        if (isCallActive) {
          setCallTranscriptCount((c) => c + 1);
        }
        pushLog(`FINAL (${conf}): ${text}`, isCallActive ? 'pass' : 'normal');
      }
    } else {
      setInterimText(text);
    }
  });

  useSpeechRecognitionEvent('error', (event) => {
    setLastError({ code: event.error, message: event.message });
    pushLog(`ERROR [${event.error}] (code=${event.code ?? -1}): ${event.message}`, 'error');

    if (
      event.error === 'not-allowed' ||
      event.error === 'service-not-allowed' ||
      event.error === 'audio-capture' ||
      event.error === 'busy'
    ) {
      shouldContinueRef.current = false;
      setIsTestActive(false);
    }
  });

  useSpeechRecognitionEvent('end', () => {
    setRecognizerState('inactive');
    pushLog('SpeechRecognizer session ended (end)', 'warn');

    if (shouldContinueRef.current) {
      setRestartCount((c) => c + 1);
      restartTimerRef.current = setTimeout(() => {
        if (shouldContinueRef.current) {
          try {
            startRecognitionSession(lang, onDeviceOnly);
          } catch (err) {
            pushLog(`Restart failed: ${String(err)}`, 'error');
          }
        }
      }, 350);
    }
  });

  const requestNeededPermissions = useCallback(async (): Promise<boolean> => {
    const micResult = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    setMicGranted(micResult.granted);
    if (!micResult.granted) {
      pushLog('RECORD_AUDIO permission denied', 'error');
      return false;
    }

    if (Platform.OS === 'android') {
      const phoneStatus = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
        {
          title: 'Phone Call Status Permission',
          message:
            'Pause checks whether a phone call is active so this test can verify microphone capture during speakerphone calls.',
          buttonPositive: 'Allow',
        }
      );
      const granted = phoneStatus === PermissionsAndroid.RESULTS.GRANTED;
      setPhoneStateGranted(granted);
      if (granted) {
        startCallStateListener();
      }
    }

    await refreshDiagnostics();
    return true;
  }, [pushLog, refreshDiagnostics]);

  const handleStartTest = useCallback(async () => {
    triggerLightHaptic();
    const ok = await requestNeededPermissions();
    if (!ok) return;

    setVolumeStats({
      samples: 0,
      min: 10,
      max: -2,
      duringCallSamples: 0,
      duringCallMax: -2,
      duringCallMin: 10,
    });
    setCallTranscriptCount(0);
    setRestartCount(0);
    setFinalLines([]);
    setInterimText('');
    shouldContinueRef.current = true;
    setIsTestActive(true);
    if (isCallActive) {
      callActiveListeningStartRef.current = Date.now();
    }

    try {
      startRecognitionSession(lang, onDeviceOnly);
    } catch (err) {
      shouldContinueRef.current = false;
      setIsTestActive(false);
      pushLog(`Start failed: ${String(err)}`, 'error');
    }
  }, [isCallActive, lang, onDeviceOnly, pushLog, requestNeededPermissions, startRecognitionSession]);

  const handleStopTest = useCallback(() => {
    triggerLightHaptic();
    shouldContinueRef.current = false;
    setIsTestActive(false);
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      ExpoSpeechRecognitionModule.abort();
    }
    pushLog('Test stopped by user', 'normal');
  }, [pushLog]);

  const verdict: { status: VerdictStatus; title: string; detail: string } = useMemo(() => {
    if (lastError && ['audio-capture', 'busy', 'client', 'not-allowed'].includes(lastError.code)) {
      return {
        status: 'error',
        title: `Error: ${lastError.code}`,
        detail: `${lastError.message}. Android blocked or failed SpeechRecognizer during the test.`,
      };
    }

    const callElapsed =
      callActiveListeningStartRef.current != null ? Date.now() - callActiveListeningStartRef.current : 0;

    if (callTranscriptCount > 0 || (isCallActive && volumeStats.duringCallMax > 1.0)) {
      return {
        status: 'pass',
        title: 'Mic active during call',
        detail: `Captured audio (peak ${volumeStats.duringCallMax.toFixed(1)}) and ${callTranscriptCount} final phrase(s) while call active.`,
      };
    }

    if (
      isCallActive &&
      callElapsed >= FLAT_MIC_CHECK_MS &&
      (volumeStats.duringCallSamples === 0 ||
        volumeStats.duringCallMax <= 0 ||
        volumeStats.duringCallMax - volumeStats.duringCallMin < 0.25)
    ) {
      return {
        status: 'flat_mic',
        title: 'Mic flat during active call',
        detail:
          'Audio stayed flat while the call was active. This handset likely restricts third-party mic capture during cellular calls (use dual-phone speaker setup).',
      };
    }

    if (isTestActive) {
      return {
        status: 'listening',
        title: isCallActive ? 'Listening during active call...' : 'Listening — place a call on speaker',
        detail: isCallActive
          ? 'Keep caller speaking on speakerphone for 6+ seconds to verify transcript.'
          : 'Dial or answer a call, turn Speaker ON, and observe telemetry below.',
      };
    }

    return {
      status: 'idle',
      title: 'Speakerphone Call-Mic Test',
      detail: 'Tap Start mic test, then place a real call on speakerphone to verify caller pickup.',
    };
  }, [callTranscriptCount, isCallActive, isTestActive, lastError, volumeStats]);

  const volumePercent = Math.max(0, Math.min(100, ((volume + 2) / 12) * 100));
  const verdictAccent =
    verdict.status === 'pass'
      ? colors.safe
      : verdict.status === 'flat_mic'
        ? colors.careful
        : verdict.status === 'error'
          ? colors.danger
          : colors.ink;

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.screen, paddingBottom: 36 + insets.bottom },
      ]}
    >
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.brand, { color: colors.ink }, font('serif', 'en')]}>
            {verdict.title}
          </Text>
          <Text style={[styles.tagline, { color: colors.muted }, font('body', 'en')]}>
            {APP_CONFIG.APP_NAME} · Diagnostic
          </Text>
        </View>
      </FadeRiseView>

      <View
        style={[
          styles.verdictCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderLeftColor: verdictAccent,
            borderRadius: radius.card,
          },
        ]}
      >
        <Text style={[styles.verdictDetail, { color: colors.ink }, font('body', 'en')]}>
          {verdict.detail}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={isTestActive ? handleStopTest : () => void handleStartTest()}
        style={[
          styles.primaryButton,
          {
            backgroundColor: isTestActive ? colors.danger : colors.ink,
            borderRadius: radius.pill,
          },
        ]}
      >
        <Text style={[styles.primaryButtonText, { color: isTestActive ? colors.onDanger : colors.onInk }, font('semibold', 'en')]}>
          {isTestActive ? 'Stop mic test' : 'Start mic test'}
        </Text>
      </Pressable>

      <View style={styles.row}>
        <Pressable
          style={[
            styles.togglePill,
            lang === 'hi-IN'
              ? { backgroundColor: colors.ink, borderRadius: radius.pill }
              : { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.surface, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            setLang('hi-IN');
          }}
          disabled={isTestActive}
        >
          <Text style={[styles.toggleText, { color: lang === 'hi-IN' ? colors.onInk : colors.ink }, font('medium', 'en')]}>
            Hindi (hi-IN)
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.togglePill,
            lang === 'en-IN'
              ? { backgroundColor: colors.ink, borderRadius: radius.pill }
              : { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.surface, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            setLang('en-IN');
          }}
          disabled={isTestActive}
        >
          <Text style={[styles.toggleText, { color: lang === 'en-IN' ? colors.onInk : colors.ink }, font('medium', 'en')]}>
            English (en-IN)
          </Text>
        </Pressable>
      </View>

      <Pressable
        style={[
          styles.togglePill,
          onDeviceOnly
            ? { backgroundColor: colors.ink, borderRadius: radius.pill }
            : { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.surface, borderRadius: radius.pill },
        ]}
        onPress={() => {
          triggerLightHaptic();
          setOnDeviceOnly((v) => !v);
        }}
        disabled={isTestActive}
      >
        <Text style={[styles.toggleText, { color: onDeviceOnly ? colors.onInk : colors.ink }, font('medium', 'en')]}>
          On-Device Only: {onDeviceOnly ? 'ON' : 'OFF (Default)'}
        </Text>
      </Pressable>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.muted }, font('medium', 'en')]}>
          Call & mic telemetry
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Native Call Module: {isPauseCallStateAvailable() ? 'Loaded' : 'Unavailable (needs dev build)'}
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Accessibility Service: {isServiceEnabled() ? 'ON' : 'OFF'} · Caller Screening: {isCallScreeningRoleHeld() ? 'ON' : 'OFF'}
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Call State: {snapshot.callState.toUpperCase()} · Speaker: {snapshot.isSpeakerphoneOn ? 'ON' : 'OFF'}
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Audio Mode: {snapshot.audioMode} · Mic Mute: {snapshot.isMicrophoneMute ? 'YES' : 'NO'}
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Permissions: Mic={micGranted ? 'YES' : 'NO'} · PhoneState={phoneStateGranted ? 'YES' : 'NO'}
        </Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          Recognizer: {recognizerState} · Restarts: {restartCount}
        </Text>

        <Text style={[styles.subLabel, { color: colors.muted }, font('digits', 'en')]}>
          Mic Level: {volume.toFixed(1)} / 10
        </Text>
        <RiskMeterBar score={volumePercent} color={colors.safe} trackColor={colors.hairline} height={7} />
        <Text style={[styles.metricSmall, { color: colors.muted }, font('digits', 'en')]}>
          Samples={volumeStats.samples} (min {volumeStats.min.toFixed(1)}, max {volumeStats.max.toFixed(1)})
          {'\n'}
          During-call={volumeStats.duringCallSamples} (min{' '}
          {volumeStats.duringCallSamples > 0 ? volumeStats.duringCallMin.toFixed(1) : '-'}, max{' '}
          {volumeStats.duringCallSamples > 0 ? volumeStats.duringCallMax.toFixed(1) : '-'})
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.muted }, font('medium', 'en')]}>Live transcript</Text>
        <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
          {interimText ? `Interim: ${interimText}` : 'Interim: waiting for speech...'}
        </Text>
        {finalLines.length === 0 ? (
          <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>
            No final phrases recognized yet.
          </Text>
        ) : (
          finalLines.map((line, i) => (
            <Text
              key={`${i}_${line.slice(0, 12)}`}
              style={[styles.finalLine, { color: colors.ink, borderTopColor: colors.hairline }, font('body', 'en')]}
            >
              {line}
            </Text>
          ))
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.muted }, font('medium', 'en')]}>
          Device speech engines
        </Text>
        <Text style={[styles.metricSmall, { color: colors.ink }, font('body', 'en')]}>
          Available: {String(recognizerInfo.available)} · On-Device: {String(recognizerInfo.onDevice)}
          {'\n'}Default: {recognizerInfo.defaultService || '(none)'}
          {'\n'}Services: {recognizerInfo.services.join(', ') || '(none)'}
          {'\n'}Offline Locales: {recognizerInfo.installedLocales.join(', ') || '(none / API<33)'}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            setDevOpen((v) => !v);
          }}
        >
          <Text style={[styles.cardHeading, { color: colors.muted }, font('medium', 'en')]}>
            Hidden developer panel · {devOpen ? 'HIDE' : 'SHOW'}
          </Text>
        </Pressable>
        {devOpen ? (
          <>
            <Text style={[styles.metric, { color: colors.ink }, font('body', 'en')]}>
              Overlay session: {activeOverlaySession() || '(none — start a protected call)'}
            </Text>
            <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>
              Owner: {overlayStatus?.owner ?? '-'} · RMS {overlayStatus ? overlayStatus.rmsDb.toFixed(1) : '-'} dB ·{' '}
              entries {overlayStatus?.entryCount ?? 0} · score {overlayStatus?.lastScore ?? 0} (
              {overlayStatus?.tier ?? 'safe'})
            </Text>
            <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>
              Language (evidence): {overlayStatus?.detectedLanguage ?? '-'} · rules:{' '}
              {overlayStatus?.lastRuleIds.join(', ') || '-'}
            </Text>
            <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>
              Transcript hi/en:{' '}
              {overlayStatus?.lastPrimaryText ? `“${overlayStatus.lastPrimaryText}”` : '(none)'}{' '}
              {overlayStatus?.lastAltText ? `| alt “${overlayStatus.lastAltText}”` : ''}
            </Text>
            {OVERLAY_STAGES.map((stage) => {
              const state = overlayStatus?.stages[stage];
              return (
                <Text
                  key={stage}
                  style={[
                    styles.metricSmall,
                    font('digits', 'en'),
                    { color: state?.ok ? colors.safe : state ? colors.danger : colors.muted },
                  ]}
                >
                  {state?.ok ? '●' : state ? '○' : '·'} {stage}: {state?.detail ?? 'waiting'}
                </Text>
              );
            })}
            <Text style={[styles.subLabel, { color: colors.muted }, font('body', 'en')]}>
              Inject test phrase (no audio needed)
            </Text>
            <Text style={[styles.metricSmall, { color: colors.ink }, font('body', 'en')]}>
              {injectText}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                const ok = injectOverlayTranscript(injectText);
                pushLog(
                  ok ? 'Injected phrase into overlay scoring path' : 'No active overlay session to inject into',
                  ok ? 'pass' : 'error'
                );
              }}
              style={[styles.togglePill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
            >
              <Text style={[styles.toggleText, { color: colors.onInk }, font('medium', 'en')]}>
                Inject test phrase → live card
              </Text>
            </Pressable>

            <Text style={[styles.subLabel, { color: colors.muted }, font('body', 'en')]}>
              Debug call audio (development builds only; keeps the last 3 chunks for 1 hour)
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                const next = !debugAudioOn;
                const ok = setDebugAudioCapture(next);
                setDebugAudioOn(ok ? next : false);
                setDebugAudioFiles(listDebugAudioFiles());
                pushLog(
                  ok
                    ? `Debug audio capture ${next ? 'ON' : 'OFF'}${next ? '' : ' — saved files deleted'}`
                    : 'Debug audio is unavailable in a release build',
                  ok ? 'pass' : 'warn'
                );
              }}
              style={[
                styles.togglePill,
                {
                  backgroundColor: debugAudioOn ? colors.danger : colors.ink,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[styles.toggleText, { color: colors.onInk }, font('medium', 'en')]}>
                Debug audio: {debugAudioOn ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
            <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>
              {debugAudioFiles.length === 0
                ? 'No debug chunks saved.'
                : debugAudioFiles
                    .map(
                      (file) =>
                        `${file.name} · ${Math.round(file.sizeBytes / 1024)} KB · expires in ${Math.max(
                          0,
                          Math.round(file.expiresInMs / 60000)
                        )} min`
                    )
                    .join('\n')}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={debugAudioFiles.length === 0}
              onPress={() => {
                triggerLightHaptic();
                const ok = shareDebugAudio();
                pushLog(ok ? 'Opened share sheet for debug audio' : 'No debug audio to share', ok ? 'pass' : 'warn');
              }}
              style={[
                styles.togglePill,
                {
                  backgroundColor: debugAudioFiles.length === 0 ? colors.hairline : colors.ink,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[styles.toggleText, { color: colors.onInk }, font('medium', 'en')]}>
                Share debug audio
              </Text>
            </Pressable>
          </>
        ) : null}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.muted }, font('medium', 'en')]}>Event log</Text>
        {logs.length === 0 ? (
          <Text style={[styles.metricSmall, { color: colors.muted }, font('body', 'en')]}>No events yet.</Text>
        ) : (
          logs.map((item) => {
            const toneColor =
              item.tone === 'error'
                ? colors.danger
                : item.tone === 'warn'
                  ? colors.careful
                  : item.tone === 'pass'
                    ? colors.safe
                    : colors.muted;
            return (
              <Text key={item.id} style={[styles.logLine, { color: toneColor }, font('body', 'en')]}>
                {item.time} — {item.text}
              </Text>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 20,
    paddingBottom: 44,
    gap: 18,
  },
  headerBlock: { gap: 4 },
  brand: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 21,
  },
  verdictCard: {
    borderWidth: 1,
    borderLeftWidth: 3,
    padding: 18,
  },
  verdictDetail: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  primaryButton: {
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    lineHeight: 22,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  togglePill: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  toggleText: {
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    padding: 18,
    borderWidth: 1,
    gap: 10,
  },
  cardHeading: {
    fontSize: 13,
    lineHeight: 18,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  metric: {
    fontSize: 15,
    lineHeight: 21,
  },
  metricSmall: {
    fontSize: 13,
    lineHeight: 19,
  },
  subLabel: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  finalLine: {
    fontSize: 15,
    lineHeight: 22,
    borderTopWidth: 1,
    paddingTop: 8,
  },
  logLine: {
    fontSize: 13,
    lineHeight: 19,
  },
});
