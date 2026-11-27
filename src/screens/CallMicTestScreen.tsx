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
} from 'expo-speech-recognition';
import { APP_CONFIG } from '../constants/app';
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

const FLAT_MIC_CHECK_MS = 6000;

function nowLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function CallMicTestScreen() {
  const [lang, setLang] = useState<TestLang>('hi-IN');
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
    } catch (err) {
      pushLog(`Diagnostic check error: ${String(err)}`, 'error');
    }
  }, [pushLog]);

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
            'Pause only checks whether a phone call is active so this test can verify microphone capture during speakerphone calls.',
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
        title: `ERROR: ${lastError.code}`,
        detail: `${lastError.message}. Android blocked or failed SpeechRecognizer during the test.`,
      };
    }

    const callElapsed =
      callActiveListeningStartRef.current != null ? Date.now() - callActiveListeningStartRef.current : 0;

    if (callTranscriptCount > 0 || (isCallActive && volumeStats.duringCallMax > 1.0)) {
      return {
        status: 'pass',
        title: 'PASS: Mic active during call',
        detail: `Captured audio (peak vol ${volumeStats.duringCallMax.toFixed(1)}) and ${callTranscriptCount} final phrase(s) while call active.`,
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
        title: 'BLOCKED: Mic flat during active call',
        detail:
          'Audio level stayed flat/silent while the call was active. This handset likely restricts third-party mic capture during cellular calls (dual-phone fallback needed).',
      };
    }

    if (isTestActive) {
      return {
        status: 'listening',
        title: isCallActive ? 'Listening during active call...' : 'Listening (place a real call on speaker now)',
        detail: isCallActive
          ? 'Keep caller speaking on speakerphone for 6+ seconds to verify transcript and volume.'
          : 'Dial or answer a call, turn Speaker ON, and watch the Call State, Volume Bar, and Transcript below.',
      };
    }

    return {
      status: 'idle',
      title: 'Step 1 Ready: Speakerphone Call-Mic Test',
      detail: 'Tap Start Test, then place a real call on speakerphone to verify if SpeechRecognizer hears the caller.',
    };
  }, [callTranscriptCount, isCallActive, isTestActive, lastError, volumeStats]);

  const volumePercent = Math.max(0, Math.min(100, ((volume + 2) / 12) * 100));

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>
        {APP_CONFIG.APP_NAME} — Step 1 Diagnostic
      </Text>
      <Text style={styles.tagline}>{APP_CONFIG.APP_TAGLINE}</Text>

      <View
        style={[
          styles.verdictCard,
          verdict.status === 'pass' && styles.verdictPass,
          verdict.status === 'flat_mic' && styles.verdictWarn,
          verdict.status === 'error' && styles.verdictError,
          verdict.status === 'listening' && styles.verdictActive,
        ]}
      >
        <Text style={styles.verdictTitle}>{verdict.title}</Text>
        <Text style={styles.verdictDetail}>{verdict.detail}</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={isTestActive ? handleStopTest : handleStartTest}
        style={[styles.primaryButton, isTestActive ? styles.stopButton : styles.startButton]}
      >
        <Text style={styles.primaryButtonText}>
          {isTestActive ? 'STOP MIC TEST' : 'START MIC TEST'}
        </Text>
      </Pressable>

      <View style={styles.row}>
        <Pressable
          style={[styles.toggleButton, lang === 'hi-IN' && styles.toggleSelected]}
          onPress={() => setLang('hi-IN')}
          disabled={isTestActive}
        >
          <Text style={styles.toggleText}>Hindi (hi-IN)</Text>
        </Pressable>
        <Pressable
          style={[styles.toggleButton, lang === 'en-IN' && styles.toggleSelected]}
          onPress={() => setLang('en-IN')}
          disabled={isTestActive}
        >
          <Text style={styles.toggleText}>English (en-IN)</Text>
        </Pressable>
      </View>

      <Pressable
        style={[styles.toggleButton, onDeviceOnly && styles.toggleSelected]}
        onPress={() => setOnDeviceOnly((v) => !v)}
        disabled={isTestActive}
      >
        <Text style={styles.toggleText}>
          On-Device Only: {onDeviceOnly ? 'ON' : 'OFF (Default)'}
        </Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Call & Mic Telemetry</Text>
        <Text style={styles.metric}>
          Native Call Module: {isPauseCallStateAvailable() ? 'Loaded' : 'Unavailable (needs dev build)'}
        </Text>
        <Text style={styles.metric}>
          Call State: {snapshot.callState.toUpperCase()} | Speakerphone: {snapshot.isSpeakerphoneOn ? 'ON' : 'OFF'}
        </Text>
        <Text style={styles.metric}>
          Audio Mode: {snapshot.audioMode} | Mic Mute: {snapshot.isMicrophoneMute ? 'YES' : 'NO'}
        </Text>
        <Text style={styles.metric}>
          Permissions: Mic={micGranted ? 'YES' : 'NO'} | PhoneState={phoneStateGranted ? 'YES' : 'NO'}
        </Text>
        <Text style={styles.metric}>
          Recognizer: {recognizerState} | Restarts: {restartCount}
        </Text>

        <Text style={styles.subLabel}>Mic Level (volumechange: {volume.toFixed(1)} / 10)</Text>
        <View style={styles.meterTrack}>
          <View style={[styles.meterFill, { width: `${volumePercent}%` }]} />
        </View>
        <Text style={styles.metricSmall}>
          Overall samples={volumeStats.samples} (min {volumeStats.min.toFixed(1)}, max {volumeStats.max.toFixed(1)})
          {'\n'}
          During-call samples={volumeStats.duringCallSamples} (min{' '}
          {volumeStats.duringCallSamples > 0 ? volumeStats.duringCallMin.toFixed(1) : '-'}, max{' '}
          {volumeStats.duringCallSamples > 0 ? volumeStats.duringCallMax.toFixed(1) : '-'})
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Live Transcript</Text>
        <Text style={styles.interimText}>
          {interimText ? `Interim: ${interimText}` : 'Interim: (waiting for speech...)'}
        </Text>
        {finalLines.length === 0 ? (
          <Text style={styles.metricSmall}>No final phrases recognized yet.</Text>
        ) : (
          finalLines.map((line, i) => (
            <Text key={`${i}_${line.slice(0, 12)}`} style={styles.finalLine}>
              {line}
            </Text>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Device Speech Engines</Text>
        <Text style={styles.metricSmall}>
          Available: {String(recognizerInfo.available)} | On-Device: {String(recognizerInfo.onDevice)}
          {'\n'}Default: {recognizerInfo.defaultService || '(none)'}
          {'\n'}Services: {recognizerInfo.services.join(', ') || '(none)'}
          {'\n'}Installed Offline Locales: {recognizerInfo.installedLocales.join(', ') || '(none / API<33)'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Event Log</Text>
        {logs.length === 0 ? (
          <Text style={styles.metricSmall}>No events yet.</Text>
        ) : (
          logs.map((item) => (
            <Text
              key={item.id}
              style={[
                styles.logLine,
                item.tone === 'error' && styles.logError,
                item.tone === 'warn' && styles.logWarn,
                item.tone === 'pass' && styles.logPass,
              ]}
            >
              {item.time} — {item.text}
            </Text>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#090F1A',
  },
  content: {
    paddingTop: 48,
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 14,
  },
  brand: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
  },
  tagline: {
    color: '#93C5FD',
    fontSize: 17,
    marginBottom: 4,
  },
  verdictCard: {
    backgroundColor: '#131E33',
    borderRadius: 16,
    padding: 16,
    borderWidth: 2,
    borderColor: '#334155',
  },
  verdictActive: {
    borderColor: '#38BDF8',
    backgroundColor: '#0C2438',
  },
  verdictPass: {
    borderColor: '#22C55E',
    backgroundColor: '#0C2E1A',
  },
  verdictWarn: {
    borderColor: '#F59E0B',
    backgroundColor: '#332206',
  },
  verdictError: {
    borderColor: '#EF4444',
    backgroundColor: '#380E12',
  },
  verdictTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  verdictDetail: {
    color: '#E2E8F0',
    fontSize: 16,
    lineHeight: 22,
  },
  primaryButton: {
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startButton: {
    backgroundColor: '#16A34A',
  },
  stopButton: {
    backgroundColor: '#DC2626',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleButton: {
    flex: 1,
    backgroundColor: '#162238',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderColor: '#334155',
    alignItems: 'center',
  },
  toggleSelected: {
    borderColor: '#38BDF8',
    backgroundColor: '#103252',
  },
  toggleText: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#111A2B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 6,
  },
  cardHeading: {
    color: '#7DD3FC',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 2,
  },
  metric: {
    color: '#F1F5F9',
    fontSize: 16,
    fontWeight: '600',
  },
  metricSmall: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
  },
  subLabel: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  meterTrack: {
    height: 18,
    borderRadius: 9,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    backgroundColor: '#22C55E',
  },
  interimText: {
    color: '#FDE047',
    fontSize: 18,
    fontWeight: '700',
  },
  finalLine: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 24,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 6,
  },
  logLine: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
  },
  logError: {
    color: '#FCA5A5',
  },
  logWarn: {
    color: '#FCD34D',
  },
  logPass: {
    color: '#86EFAC',
  },
});
