import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, Vibration } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { useShareIntent } from 'expo-share-intent';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import { DEMO_CALLS } from '../data/demoCalls';
import { computeRiskEvaluation, evaluateSmsLocally, matchRulesInText } from '../engine/riskEngine';
import { matchVoiceCommand, parseWakeWordStart } from '../engine/voiceCommands';
import { buildTwoSentenceExplanation, getPrompts, maskPhoneNumber } from '../i18n/strings';
import {
  analyzeWithWorker,
  fetchFamilyAlertsFromWorker,
  joinFamilyPairingOnWorker,
  registerPairingCodeOnWorker,
} from '../services/cloudApi';
import {
  dispatchFamilyAlert,
  flushPendingFamilyAlerts,
  getDeviceFcmTokenSafe,
  isFirebaseConfiguredOnDevice,
  openSmsFamilyFallback,
  openWhatsAppFamilyFallback,
  subscribeToIncomingFcmAlerts,
} from '../services/familyAlerts';
import { requestAllPermissionsWithVoice } from '../services/permissions';
import {
  playCommandChime,
  speakCallerSimulation,
  speakCalmly,
  stopAllSpeech,
} from '../services/speechService';
import {
  buildExpiryTimestamp,
  generateSixDigitPairingCode,
  loadCallSummaries,
  loadContacts,
  loadFamilyAlerts,
  loadPendingFamilyAlerts,
  loadSettings,
  purgeExpiredTranscripts,
  saveCallSummary,
  saveCallTranscript24h,
  saveContact,
  saveSettings,
} from '../storage/mmkvStorage';
import {
  addCallStateListener,
  getCallAudioSnapshot,
  startCallStateListener,
  startForegroundListeningService,
  stopCallStateListener,
  stopForegroundListeningService,
  type CallAudioSnapshot,
} from '../../modules/pause-call-state';
import type {
  AppLanguage,
  AppScreen,
  AppSettings,
  CallSummary,
  DemoCallScript,
  FamilyAlertItem,
  LlmAnalysisResult,
  ScamType,
  TranscriptEntry,
  TrustedContact,
  VoiceCommandIntent,
} from '../types/pause';

type DialogState =
  | 'idle'
  | 'awaiting_language'
  | 'awaiting_family_name'
  | 'awaiting_family_number'
  | 'awaiting_family_confirm'
  | 'awaiting_hangup_confirm'
  | 'awaiting_report_confirm'
  | 'awaiting_fuzzy_confirm';

type LiveCallSession = {
  id: string;
  mode: 'real' | 'simulate';
  startedAt: number;
  callerLabel: string;
  callerNumber: string;
  demoId?: string;
};

type SmsAnalysisState = {
  text: string;
  riskScore: number;
  scamType: ScamType;
  reasons: string[];
  spokenVerdict: string;
  checkedAt: number;
  fromShareIntent: boolean;
} | null;

type PauseContextValue = {
  screen: AppScreen;
  navigate: (next: AppScreen) => void;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  contacts: TrustedContact[];
  summaries: CallSummary[];
  activeSummary: CallSummary | null;
  familyAlerts: FamilyAlertItem[];
  pendingAlertCount: number;
  isOnline: boolean;
  firebaseReady: boolean;

  isListeningMic: boolean;
  isForegroundServiceRunning: boolean;
  callSnapshot: CallAudioSnapshot;
  liveSession: LiveCallSession | null;
  entries: TranscriptEntry[];
  interimTranscript: string;
  riskScore: number;
  scamType: ScamType;
  reasons: string[];
  lastWarningText: string;
  riskFrozen: boolean;
  micBlockedDuringCall: boolean;
  showHangupArrow: boolean;
  waitingForRealCallEnd: boolean;
  dialogPromptText: string;
  lastHeardCommand: string;
  smsAnalysis: SmsAnalysisState;
  demoCalls: DemoCallScript[];

  toggleHomeMic: () => Promise<void>;
  startRealGuardCall: () => Promise<void>;
  startSimulatedCall: (callId: string) => Promise<void>;
  endActiveCall: (byHangupAction?: boolean) => Promise<void>;
  markFalseAlarm: () => void;
  triggerReportFlow: (bypassConfirm?: boolean) => Promise<void>;
  explainLatestCallAloud: () => Promise<void>;
  analyzeSmsText: (text: string, fromShareIntent?: boolean) => Promise<void>;
  linkFamilyPairingCode: (code: string) => Promise<boolean>;
  refreshFamilyAlerts: () => Promise<void>;
  simulateTestFamilyAlert: () => void;
  sendFallbackWhatsApp: () => Promise<void>;
  sendFallbackSms: () => Promise<void>;
  runPermissionsVoiceOnboarding: () => Promise<void>;
};

const PauseContext = createContext<PauseContextValue | null>(null);

export function usePause(): PauseContextValue {
  const ctx = useContext(PauseContext);
  if (!ctx) throw new Error('usePause must be used inside PauseProvider');
  return ctx;
}

export function PauseProvider({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [contacts, setContacts] = useState<TrustedContact[]>(() => loadContacts());
  const [summaries, setSummaries] = useState<CallSummary[]>(() => loadCallSummaries());
  const [activeSummary, setActiveSummary] = useState<CallSummary | null>(
    () => loadCallSummaries()[0] ?? null
  );
  const [familyAlerts, setFamilyAlerts] = useState<FamilyAlertItem[]>(() => loadFamilyAlerts());
  const [pendingAlertCount, setPendingAlertCount] = useState<number>(
    () => loadPendingFamilyAlerts().length
  );
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const firebaseReady = useMemo(() => isFirebaseConfiguredOnDevice(), []);

  const [isListeningMic, setIsListeningMic] = useState(false);
  const [isForegroundServiceRunning, setIsForegroundServiceRunning] = useState(false);
  const [callSnapshot, setCallSnapshot] = useState<CallAudioSnapshot>(() => getCallAudioSnapshot());
  const [liveSession, setLiveSession] = useState<LiveCallSession | null>(null);

  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [riskScore, setRiskScore] = useState(0);
  const [scamType, setScamType] = useState<ScamType>('none');
  const [reasons, setReasons] = useState<string[]>([]);
  const [lastWarningText, setLastWarningText] = useState('');
  const [riskFrozen, setRiskFrozen] = useState(false);
  const [micBlockedDuringCall, setMicBlockedDuringCall] = useState(false);
  const [showHangupArrow, setShowHangupArrow] = useState(false);
  const [waitingForRealCallEnd, setWaitingForRealCallEnd] = useState(false);
  const [dialogPromptText, setDialogPromptText] = useState('');
  const [lastHeardCommand, setLastHeardCommand] = useState('');
  const [smsAnalysis, setSmsAnalysis] = useState<SmsAnalysisState>(null);

  // Refs for real-time ASR, LLM intervals, timers, and dialog state.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const liveSessionRef = useRef(liveSession);
  liveSessionRef.current = liveSession;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const riskScoreRef = useRef(riskScore);
  riskScoreRef.current = riskScore;
  const scamTypeRef = useRef(scamType);
  scamTypeRef.current = scamType;
  const reasonsRef = useRef(reasons);
  reasonsRef.current = reasons;
  const riskFrozenRef = useRef(riskFrozen);
  riskFrozenRef.current = riskFrozen;

  const dialogStateRef = useRef<DialogState>('idle');
  const pendingFuzzyIntentRef = useRef<{ intent: VoiceCommandIntent; label: string } | null>(null);
  const draftContactRef = useRef<{ name: string; phone: string }>({ name: '', phone: '' });
  const missCountRef = useRef(0);

  const ignoredRuleIdsRef = useRef<Set<string>>(new Set());
  const falseAlarmPenaltyRef = useRef(0);
  const llmResultRef = useRef<LlmAnalysisResult | null>(null);
  const lastWarnTierRef = useRef<'none' | 'yellow' | 'red'>('none');
  const waitingForRealCallEndRef = useRef(false);
  const familyAlertSentForSessionRef = useRef(false);
  const weakInternetSpokenRef = useRef(false);
  const micBlockedSpokenRef = useRef(false);
  const silenceEscalationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lowConfSinceRef = useRef<number | null>(null);
  const noiseSpokenRef = useRef(false);
  const callActiveSinceRef = useRef<number | null>(null);
  const callVolSamplesRef = useRef<{ count: number; min: number; max: number }>({
    count: 0,
    min: 10,
    max: -2,
  });

  const keepAsrAliveRef = useRef(false);
  const asrRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simulationAbortRef = useRef(false);
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const navigate = useCallback((next: AppScreen) => {
    setScreen(next);
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceEscalationTimerRef.current) {
      clearTimeout(silenceEscalationTimerRef.current);
      silenceEscalationTimerRef.current = null;
    }
  }, []);

  const stopAsrLoop = useCallback(() => {
    keepAsrAliveRef.current = false;
    if (asrRestartTimerRef.current) {
      clearTimeout(asrRestartTimerRef.current);
      asrRestartTimerRef.current = null;
    }
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {}
    }
    setIsListeningMic(false);
    stopForegroundListeningService();
    setIsForegroundServiceRunning(false);
  }, []);

  const startAsrSession = useCallback((withForegroundService: boolean) => {
    const s = settingsRef.current;
    const primaryLocale = s.language === 'hi' ? 'hi-IN' : 'en-IN';
    keepAsrAliveRef.current = true;

    if (withForegroundService) {
      const fgTitle = `${s.pauseEnabled ? 'Pause ON' : 'Pause'} — Listening`;
      const fgBody = getPrompts(s.language).startListening;
      const startedFg = startForegroundListeningService(fgTitle, fgBody);
      setIsForegroundServiceRunning(startedFg);
    }

    const androidIntentOptions: Record<string, unknown> = {
      EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 15000,
      EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 5000,
      EXTRA_MASK_OFFENSIVE_WORDS: false,
    };

    if (Platform.OS === 'android' && Platform.Version >= 34) {
      androidIntentOptions.EXTRA_ENABLE_LANGUAGE_SWITCH = 'balanced';
      androidIntentOptions.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES = ['hi-IN', 'en-IN'];
    }

    ExpoSpeechRecognitionModule.start({
      lang: primaryLocale,
      interimResults: true,
      continuous: true,
      maxAlternatives: 2,
      requiresOnDeviceRecognition: s.preferOnDeviceStt,
      contextualStrings: [
        'Pause',
        'suno',
        'kaat do',
        'report karo',
        'ye asli hai',
        'OTP',
        'UPI PIN',
        'AnyDesk',
      ],
      volumeChangeEventOptions: {
        enabled: true,
        intervalMillis: 200,
      },
      androidIntentOptions,
    });
  }, []);

  const runPermissionsVoiceOnboarding = useCallback(async () => {
    const lang = settingsRef.current.language;
    await requestAllPermissionsWithVoice(lang);
    updateSettings({ permissionsExplained: true });
  }, [updateSettings]);

  const askLanguageOnceIfNeeded = useCallback(async () => {
    if (settingsRef.current.languageAskedOnce) return;
    dialogStateRef.current = 'awaiting_language';
    const prompt = getPrompts('hi').askLanguage;
    setDialogPromptText(prompt);
    await speakCalmly(prompt, settingsRef.current.language);
  }, []);

  const recalculateAndWarn = useCallback(
    async (nextEntries: TranscriptEntry[]) => {
      const evalResult = computeRiskEvaluation({
        entries: nextEntries,
        ignoredRuleIds: ignoredRuleIdsRef.current,
        llmResult: llmResultRef.current,
        falseAlarmPenalty: falseAlarmPenaltyRef.current,
        frozen: riskFrozenRef.current,
        previousRisk: riskScoreRef.current,
      });

      setRiskScore(evalResult.finalRisk);
      setScamType(evalResult.scamType);
      setReasons(evalResult.reasons);

      const session = liveSessionRef.current;
      if (!session || riskFrozenRef.current) return;

      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);

      if (evalResult.finalRisk >= 70 && lastWarnTierRef.current !== 'red') {
        lastWarnTierRef.current = 'red';
        const warning = `${prompts.riskRed} ${prompts.askHangUp}`;
        setLastWarningText(warning);
        dialogStateRef.current = 'awaiting_hangup_confirm';
        setDialogPromptText(prompts.askHangUp);

        Vibration.vibrate([0, 450, 150, 450, 150, 450]);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

        await speakCalmly(prompts.riskRed, lang);
        await speakCalmly(prompts.askHangUp, lang);

        // Silence escalation: if user doesn't answer within 8 seconds, repeat louder + auto-alert >= 85.
        clearSilenceTimer();
        silenceEscalationTimerRef.current = setTimeout(async () => {
          if (!liveSessionRef.current || dialogStateRef.current !== 'awaiting_hangup_confirm') {
            return;
          }
          await speakCalmly(prompts.riskRed, lang);
          if (
            riskScoreRef.current >= 85 &&
            settingsRef.current.familyAlertsOptIn &&
            !familyAlertSentForSessionRef.current
          ) {
            familyAlertSentForSessionRef.current = true;
            const res = await dispatchFamilyAlert({
              settings: settingsRef.current,
              riskScore: riskScoreRef.current,
              scamType: scamTypeRef.current,
            });
            if (res.status === 'queued_offline') {
              setPendingAlertCount(loadPendingFamilyAlerts().length);
            }
          }
        }, 8000);
      } else if (
        evalResult.finalRisk >= 40 &&
        evalResult.finalRisk < 70 &&
        lastWarnTierRef.current === 'none'
      ) {
        lastWarnTierRef.current = 'yellow';
        setLastWarningText(prompts.riskYellow);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        await speakCalmly(prompts.riskYellow, lang);
      }
    },
    [clearSilenceTimer]
  );

  const finalizeCallSession = useCallback(
    async (opts?: { reportedTo1930?: boolean; forceFamilyAlert?: boolean }) => {
      const session = liveSessionRef.current;
      if (!session) return;

      clearSilenceTimer();
      simulationAbortRef.current = true;
      stopAsrLoop();

      const endedAt = Date.now();
      const expiresAt = buildExpiryTimestamp(endedAt);
      const finalRisk = riskScoreRef.current;
      const finalType = scamTypeRef.current;
      const finalReasons = reasonsRef.current;

      saveCallTranscript24h({
        callId: session.id,
        createdAt: endedAt,
        expiresAt,
        entries: entriesRef.current,
      });

      let alertSent = familyAlertSentForSessionRef.current;
      if (
        (opts?.forceFamilyAlert || finalRisk >= 70) &&
        settingsRef.current.familyAlertsOptIn &&
        !alertSent
      ) {
        alertSent = true;
        familyAlertSentForSessionRef.current = true;
        const dispatch = await dispatchFamilyAlert({
          settings: settingsRef.current,
          riskScore: finalRisk,
          scamType: finalType,
          timestamp: endedAt,
        });
        if (dispatch.status === 'queued_offline') {
          setPendingAlertCount(loadPendingFamilyAlerts().length);
        }
      }

      const summary: CallSummary = {
        id: session.id,
        startedAt: session.startedAt,
        endedAt,
        callerLabel: session.callerLabel,
        callerNumber: session.callerNumber,
        mode: session.mode,
        riskScore: finalRisk,
        scamType: finalType,
        reasons: finalReasons,
        languageDetected: llmResultRef.current?.language_detected ?? 'hi-IN',
        transcriptSnippetCount: entriesRef.current.length,
        transcriptExpiresAt: expiresAt,
        transcriptDeleted: false,
        reportedTo1930: Boolean(opts?.reportedTo1930),
        familyAlertSent: alertSent,
      };

      const nextSummaries = saveCallSummary(summary);
      setSummaries(nextSummaries);
      setActiveSummary(summary);
      setLiveSession(null);
      setShowHangupArrow(false);
      setWaitingForRealCallEnd(false);
      waitingForRealCallEndRef.current = false;
      dialogStateRef.current = 'idle';
      setDialogPromptText('');
      setScreen('after_call');
    },
    [clearSilenceTimer, stopAsrLoop]
  );

  const endActiveCall = useCallback(
    async (byHangupAction = false) => {
      const session = liveSessionRef.current;
      if (!session) return;
      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);

      clearSilenceTimer();

      if (byHangupAction && session.mode === 'real') {
        setShowHangupArrow(true);
        setWaitingForRealCallEnd(true);
        waitingForRealCallEndRef.current = true;
        setLastWarningText(prompts.pressRedButton);
        await speakCalmly(prompts.pressRedButton, lang);
        return;
      }

      if (byHangupAction && session.mode === 'simulate') {
        await speakCalmly(prompts.fakeCallEnded, lang);
      }
      await finalizeCallSession({ forceFamilyAlert: byHangupAction });
    },
    [clearSilenceTimer, finalizeCallSession]
  );

  const markFalseAlarm = useCallback(() => {
    const lang = settingsRef.current.language;
    const prompts = getPrompts(lang);
    clearSilenceTimer();

    falseAlarmPenaltyRef.current += 30;
    const newlySafeRules = new Set(ignoredRuleIdsRef.current);
    const updated = entriesRef.current.map((e) => {
      if (e.matchedRuleIds.length > 0) {
        e.matchedRuleIds.forEach((id) => newlySafeRules.add(id));
        return { ...e, markedSafe: true };
      }
      return e;
    });
    ignoredRuleIdsRef.current = newlySafeRules;
    entriesRef.current = updated;
    setEntries(updated);
    setShowHangupArrow(false);
    dialogStateRef.current = 'idle';
    setDialogPromptText('');

    void recalculateAndWarn(updated);
    void speakCalmly(prompts.falseAlarmAck, lang);
  }, [clearSilenceTimer, recalculateAndWarn]);

  const triggerReportFlow = useCallback(
    async (bypassConfirm = false) => {
      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);
      const target = activeSummary;
      const masked = maskPhoneNumber(target?.callerNumber || 'unknown');

      if (!bypassConfirm) {
        dialogStateRef.current = 'awaiting_report_confirm';
        const q = prompts.reportConfirm(masked);
        setDialogPromptText(q);
        await speakCalmly(q, lang);
        return;
      }

      dialogStateRef.current = 'idle';
      setDialogPromptText('');
      if (target) {
        const updated: CallSummary = { ...target, reportedTo1930: true };
        const nextList = saveCallSummary(updated);
        setSummaries(nextList);
        setActiveSummary(updated);
      }
      setScreen('report');
    },
    [activeSummary]
  );

  const explainLatestCallAloud = useCallback(async () => {
    const target = activeSummary;
    const lang = settingsRef.current.language;
    if (!target) return;
    const explanation = buildTwoSentenceExplanation(
      lang,
      target.riskScore,
      target.scamType,
      target.reasons
    );
    setDialogPromptText(explanation);
    await speakCalmly(explanation, lang);
  }, [activeSummary]);

  const analyzeSmsText = useCallback(async (text: string, fromShareIntent = false) => {
    const clean = text.trim();
    if (!clean) return;
    const lang = settingsRef.current.language;
    const prompts = getPrompts(lang);

    const local = evaluateSmsLocally(clean);
    let finalRisk = local.ruleScore;
    let finalType = local.scamType;
    let finalReasons = [...local.reasons];

    if (isOnlineRef.current && settingsRef.current.workerUrl.trim()) {
      const llm = await analyzeWithWorker({
        workerUrl: settingsRef.current.workerUrl,
        transcript: clean,
        source: 'sms',
        userLanguage: lang,
      });
      if (llm) {
        finalRisk = Math.max(local.ruleScore, llm.risk);
        if (llm.scam_type !== 'none') finalType = llm.scam_type;
        finalReasons = Array.from(new Set([...local.reasons, ...llm.reasons])).slice(0, 4);
      }
    }

    const spokenVerdict =
      finalRisk >= 40
        ? prompts.smsRisky(finalRisk, finalReasons[0] ?? '')
        : prompts.smsSafe(finalRisk);

    setSmsAnalysis({
      text: clean,
      riskScore: finalRisk,
      scamType: finalType,
      reasons: finalReasons,
      spokenVerdict,
      checkedAt: Date.now(),
      fromShareIntent,
    });
    setScreen('sms_check');
    await speakCalmly(spokenVerdict, lang);
  }, []);

  const resetCallBuffers = useCallback((session: LiveCallSession) => {
    ignoredRuleIdsRef.current = new Set();
    falseAlarmPenaltyRef.current = 0;
    llmResultRef.current = null;
    lastWarnTierRef.current = 'none';
    familyAlertSentForSessionRef.current = false;
    weakInternetSpokenRef.current = false;
    micBlockedSpokenRef.current = false;
    lowConfSinceRef.current = null;
    noiseSpokenRef.current = false;
    callVolSamplesRef.current = { count: 0, min: 10, max: -2 };
    callActiveSinceRef.current = Date.now();
    waitingForRealCallEndRef.current = false;

    setLiveSession(session);
    setEntries([]);
    entriesRef.current = [];
    setInterimTranscript('');
    setRiskScore(0);
    setScamType('none');
    setReasons([]);
    setLastWarningText('');
    setRiskFrozen(false);
    setMicBlockedDuringCall(false);
    setShowHangupArrow(false);
    setWaitingForRealCallEnd(false);
    setDialogPromptText('');
    dialogStateRef.current = 'idle';
  }, []);

  const startRealGuardCall = useCallback(async () => {
    const lang = settingsRef.current.language;
    const prompts = getPrompts(lang);
    const perms = await requestAllPermissionsWithVoice(lang);
    if (!perms.mic) return;

    const snap = getCallAudioSnapshot();
    const session: LiveCallSession = {
      id: `call_${Date.now()}`,
      mode: 'real',
      startedAt: Date.now(),
      callerLabel:
        snap.callState === 'offhook'
          ? lang === 'hi'
            ? 'चालू फ़ोन कॉल (Speaker)'
            : 'Active Phone Call (Speaker)'
          : lang === 'hi'
            ? 'लाइव स्पीकर मॉनिटर'
            : 'Live Speaker Monitor',
      callerNumber: 'Unknown',
    };

    resetCallBuffers(session);
    updateSettings({ pauseEnabled: true });
    setScreen('live_call');

    await speakCalmly(prompts.startListening, lang);
    startAsrSession(true);
  }, [resetCallBuffers, startAsrSession, updateSettings]);

  const startSimulatedCall = useCallback(
    async (callId: string) => {
      const script = DEMO_CALLS.find((c) => c.id === callId) ?? DEMO_CALLS[0];
      if (!script) return;

      simulationAbortRef.current = false;
      stopAsrLoop();

      const session: LiveCallSession = {
        id: `sim_${script.id}_${Date.now()}`,
        mode: 'simulate',
        startedAt: Date.now(),
        callerLabel: script.callerLabel,
        callerNumber: script.callerNumber,
        demoId: script.id,
      };
      resetCallBuffers(session);
      setScreen('live_call');

      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);
      await speakCalmly(prompts.startListening, lang);

      for (const turn of script.turns) {
        if (simulationAbortRef.current || !liveSessionRef.current) break;

        await new Promise((r) => setTimeout(r, turn.delayMs));
        if (simulationAbortRef.current || !liveSessionRef.current) break;

        setInterimTranscript(turn.text);
        await speakCallerSimulation(turn.text, script.language);
        if (simulationAbortRef.current || !liveSessionRef.current) break;

        const matches = matchRulesInText(turn.text, ignoredRuleIdsRef.current);
        const entry: TranscriptEntry = {
          id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          text: turn.text,
          confidence: turn.confidence,
          isFinal: true,
          matchedRuleIds: matches.map((m) => m.id),
          markedSafe: false,
        };

        setInterimTranscript('');
        const nextEntries = [...entriesRef.current, entry];
        entriesRef.current = nextEntries;
        setEntries(nextEntries);
        await recalculateAndWarn(nextEntries);
      }

      // If simulation finished naturally without user hanging up early, keep Live Call open
      // for a few seconds so warnings/8s silence escalation or user action can play out,
      // and auto-finish safe calls cleanly.
      if (!simulationAbortRef.current && liveSessionRef.current && riskScoreRef.current < 40) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!simulationAbortRef.current && liveSessionRef.current) {
          await finalizeCallSession();
        }
      }
    },
    [finalizeCallSession, recalculateAndWarn, resetCallBuffers, stopAsrLoop]
  );

  const executeIntent = useCallback(
    async (intent: VoiceCommandIntent, spokenText: string) => {
      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);
      missCountRef.current = 0;
      playCommandChime();
      setLastHeardCommand(spokenText);

      switch (intent) {
        case 'setup_family_alert': {
          dialogStateRef.current = 'awaiting_family_name';
          setDialogPromptText(prompts.askFamilyName);
          await speakCalmly(prompts.askFamilyName, lang);
          break;
        }
        case 'suno': {
          await startRealGuardCall();
          break;
        }
        case 'kaat_do': {
          await endActiveCall(true);
          break;
        }
        case 'report_karo': {
          await triggerReportFlow(false);
          break;
        }
        case 'asli_tha': {
          if (liveSessionRef.current) {
            await finalizeCallSession();
          }
          await explainLatestCallAloud();
          break;
        }
        case 'ye_asli_hai': {
          markFalseAlarm();
          break;
        }
        case 'ruk_jao': {
          stopAsrLoop();
          updateSettings({ pauseEnabled: false });
          await speakCalmly(prompts.pausedListening, lang);
          break;
        }
        case 'band_karo': {
          if (liveSessionRef.current) {
            await finalizeCallSession();
          } else {
            stopAsrLoop();
            await speakCalmly(prompts.stoppedListening, lang);
          }
          break;
        }
        case 'sms_check': {
          setScreen('sms_check');
          const msg =
            lang === 'hi'
              ? 'Kripya SMS text paste karein ya share karein.'
              : 'Please paste or share the SMS text to check.';
          setDialogPromptText(msg);
          await speakCalmly(msg, lang);
          break;
        }
        case 'confirm_yes':
        case 'confirm_no':
          break;
      }
    },
    [
      endActiveCall,
      explainLatestCallAloud,
      finalizeCallSession,
      markFalseAlarm,
      startRealGuardCall,
      stopAsrLoop,
      triggerReportFlow,
      updateSettings,
    ]
  );

  const handleUserVoiceUtterance = useCallback(
    async (rawText: string, asrConfidence: number) => {
      const text = rawText.trim();
      if (!text) return;

      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);
      const state = dialogStateRef.current;

      // 1. Handle multi-turn interactive prompts (no wake word required).
      if (state === 'awaiting_language') {
        const lower = text.toLowerCase();
        const chosen: AppLanguage =
          /\benglish\b|अंग्रेजी|angrezi/.test(lower) ? 'en' : 'hi';
        dialogStateRef.current = 'idle';
        setDialogPromptText('');
        updateSettings({ language: chosen, languageAskedOnce: true });
        playCommandChime();
        await speakCalmly(
          chosen === 'hi'
            ? 'Theek hai, ab main Hindi mein baat karunga.'
            : 'Okay, I will speak in English from now on.',
          chosen
        );
        return;
      }

      if (state === 'awaiting_family_name') {
        const cleanedName = text.replace(/\b(naam|name|mera beta|bete)\b/gi, '').trim() || 'Rohan';
        const matched = contacts.find(
          (c) => c.name.toLowerCase() === cleanedName.toLowerCase()
        );
        if (matched && matched.phone) {
          draftContactRef.current = { name: matched.name, phone: matched.phone };
          dialogStateRef.current = 'awaiting_family_confirm';
          const q = prompts.confirmContact(matched.name, maskPhoneNumber(matched.phone));
          setDialogPromptText(q);
          playCommandChime();
          await speakCalmly(q, lang);
        } else {
          draftContactRef.current = { name: cleanedName, phone: '' };
          dialogStateRef.current = 'awaiting_family_number';
          const askNum =
            lang === 'hi'
              ? `${cleanedName} ka 10 ankon ka phone number boliye ya screen par likhiye.`
              : `Please say or type ${cleanedName}'s 10 digit phone number.`;
          setDialogPromptText(askNum);
          playCommandChime();
          await speakCalmly(askNum, lang);
        }
        return;
      }

      if (state === 'awaiting_family_number') {
        const digits = text.replace(/\D/g, '');
        if (digits.length >= 10) {
          const phone = digits.slice(-10);
          draftContactRef.current.phone = phone;
          dialogStateRef.current = 'awaiting_family_confirm';
          const q = prompts.confirmContact(draftContactRef.current.name, maskPhoneNumber(phone));
          setDialogPromptText(q);
          playCommandChime();
          await speakCalmly(q, lang);
        }
        return;
      }

      const cmdMatch = matchVoiceCommand(text, asrConfidence);

      if (state === 'awaiting_family_confirm') {
        if (cmdMatch?.intent === 'confirm_yes') {
          const { name, phone } = draftContactRef.current;
          const nextContacts = saveContact({
            id: `contact_${Date.now()}`,
            name: name || 'Rohan',
            phone,
          });
          setContacts(nextContacts);
          const code = settingsRef.current.pairingCode || generateSixDigitPairingCode();
          updateSettings({
            familyContactName: name || 'Rohan',
            familyContactPhone: phone,
            familyAlertsOptIn: true,
            pairingCode: code,
          });
          dialogStateRef.current = 'idle';
          playCommandChime();

          if (settingsRef.current.workerUrl.trim()) {
            void registerPairingCodeOnWorker(settingsRef.current.workerUrl, code, 'Papa');
          }
          const spaced = code.split('').join(' ');
          const spokenCode = prompts.pairingCodeSpoken(spaced);
          setDialogPromptText(spokenCode);
          await speakCalmly(spokenCode, lang);
          await askLanguageOnceIfNeeded();
          return;
        }
        if (cmdMatch?.intent === 'confirm_no') {
          dialogStateRef.current = 'awaiting_family_name';
          setDialogPromptText(prompts.askFamilyName);
          await speakCalmly(prompts.askFamilyName, lang);
          return;
        }
      }

      if (state === 'awaiting_hangup_confirm') {
        clearSilenceTimer();
        if (cmdMatch?.intent === 'confirm_yes' || cmdMatch?.intent === 'kaat_do') {
          playCommandChime();
          await endActiveCall(true);
          return;
        }
        if (cmdMatch?.intent === 'confirm_no' || cmdMatch?.intent === 'ye_asli_hai') {
          playCommandChime();
          markFalseAlarm();
          return;
        }
      }

      if (state === 'awaiting_report_confirm') {
        if (cmdMatch?.intent === 'confirm_yes') {
          playCommandChime();
          await triggerReportFlow(true);
          return;
        }
        if (cmdMatch?.intent === 'confirm_no') {
          dialogStateRef.current = 'idle';
          setDialogPromptText('');
          playCommandChime();
          return;
        }
      }

      if (state === 'awaiting_fuzzy_confirm') {
        const pending = pendingFuzzyIntentRef.current;
        if (cmdMatch?.intent === 'confirm_yes' && pending) {
          dialogStateRef.current = 'idle';
          pendingFuzzyIntentRef.current = null;
          setDialogPromptText('');
          await executeIntent(pending.intent, pending.label);
          return;
        }
        if (cmdMatch?.intent === 'confirm_no') {
          dialogStateRef.current = 'idle';
          pendingFuzzyIntentRef.current = null;
          missCountRef.current += 1;
          if (missCountRef.current >= 2) {
            missCountRef.current = 0;
            dialogStateRef.current = 'awaiting_hangup_confirm';
            setDialogPromptText(prompts.twoMissesPrompt);
            await speakCalmly(prompts.twoMissesPrompt, lang);
          } else {
            setDialogPromptText('');
          }
          return;
        }
      }

      // 2. Wake word at START of phrase only (never caller mid-sentence).
      const wake = parseWakeWordStart(text);
      const allowUnprefixed =
        Boolean(liveSessionRef.current) || screenRef.current === 'after_call';

      if (!wake.startsWithWakeWord && !allowUnprefixed) {
        return;
      }

      const commandText = wake.startsWithWakeWord ? wake.remainder : text;
      if (!commandText) return;

      const match = matchVoiceCommand(commandText, asrConfidence);
      if (!match) {
        if (wake.startsWithWakeWord) {
          missCountRef.current += 1;
          if (missCountRef.current >= 2) {
            missCountRef.current = 0;
            dialogStateRef.current = 'awaiting_hangup_confirm';
            setDialogPromptText(prompts.twoMissesPrompt);
            await speakCalmly(prompts.twoMissesPrompt, lang);
          }
        }
        return;
      }

      // Never report or set up family alert without explicit confirmation;
      // also confirm any fuzzy match below 0.7 confidence.
      if (match.needsConfirmation) {
        dialogStateRef.current = 'awaiting_fuzzy_confirm';
        pendingFuzzyIntentRef.current = { intent: match.intent, label: match.label };
        const q = prompts.fuzzyConfirm(match.label);
        setDialogPromptText(q);
        await speakCalmly(q, lang);
        return;
      }

      await executeIntent(match.intent, match.label);
    },
    [
      askLanguageOnceIfNeeded,
      clearSilenceTimer,
      contacts,
      endActiveCall,
      executeIntent,
      markFalseAlarm,
      triggerReportFlow,
      updateSettings,
    ]
  );

  // Speech recognition event hooks
  useSpeechRecognitionEvent('start', () => {
    setIsListeningMic(true);
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    const val = typeof event.value === 'number' ? event.value : -2;
    const isRealCall =
      liveSessionRef.current?.mode === 'real' &&
      (callSnapshot.callState === 'offhook' ||
        callSnapshot.audioMode === 'IN_CALL' ||
        callSnapshot.audioMode === 'IN_COMMUNICATION');

    if (isRealCall) {
      const s = callVolSamplesRef.current;
      s.count += 1;
      s.min = Math.min(s.min, val);
      s.max = Math.max(s.max, val);
      const elapsed = callActiveSinceRef.current ? Date.now() - callActiveSinceRef.current : 0;
      if (
        elapsed >= 6000 &&
        entriesRef.current.length === 0 &&
        (s.max <= 0 || s.max - s.min < 0.25) &&
        !micBlockedSpokenRef.current
      ) {
        micBlockedSpokenRef.current = true;
        setMicBlockedDuringCall(true);
        const lang = settingsRef.current.language;
        void speakCalmly(getPrompts(lang).micBlocked, lang);
      }
    }
  });

  useSpeechRecognitionEvent('result', (event) => {
    const top = event.results[0];
    if (!top) return;
    const text = top.transcript.trim();
    const confidence = typeof top.confidence === 'number' ? top.confidence : 0.85;

    // Noise detector during active listening: confidence < 0.5 for >= 10 seconds.
    if (liveSessionRef.current?.mode === 'real') {
      if (confidence >= 0 && confidence < 0.5) {
        if (lowConfSinceRef.current === null) {
          lowConfSinceRef.current = Date.now();
        } else if (Date.now() - lowConfSinceRef.current >= 10000) {
          setRiskFrozen(true);
          if (!noiseSpokenRef.current) {
            noiseSpokenRef.current = true;
            const lang = settingsRef.current.language;
            void speakCalmly(getPrompts(lang).noiseWarning, lang);
          }
        }
      } else if (confidence >= 0.5) {
        lowConfSinceRef.current = null;
        noiseSpokenRef.current = false;
        if (riskFrozenRef.current) {
          setRiskFrozen(false);
        }
      }
    }

    if (!event.isFinal) {
      if (liveSessionRef.current?.mode === 'real') {
        setInterimTranscript(text);
        // Instant rule check even on interim phrases so warnings never wait.
        const previewEntry: TranscriptEntry = {
          id: 'interim',
          timestamp: Date.now(),
          text,
          confidence,
          isFinal: false,
          matchedRuleIds: matchRulesInText(text, ignoredRuleIdsRef.current).map((m) => m.id),
          markedSafe: false,
        };
        void recalculateAndWarn([...entriesRef.current, previewEntry]);
      }
      return;
    }

    setInterimTranscript('');
    if (!text) return;

    // Check if phrase is a user command first (wake word at start, or pending confirmation).
    const wake = parseWakeWordStart(text);
    const awaitingReply = dialogStateRef.current !== 'idle';
    const userCmd = wake.startsWithWakeWord || awaitingReply ? matchVoiceCommand(wake.remainder || text, confidence) : null;

    if (wake.startsWithWakeWord || (awaitingReply && userCmd)) {
      void handleUserVoiceUtterance(text, confidence);
      return;
    }

    // Otherwise if we are actively monitoring a real call, append to transcript & score immediately.
    if (liveSessionRef.current?.mode === 'real') {
      const matches = matchRulesInText(text, ignoredRuleIdsRef.current);
      const entry: TranscriptEntry = {
        id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        text,
        confidence,
        isFinal: true,
        matchedRuleIds: matches.map((m) => m.id),
        markedSafe: false,
      };
      const nextEntries = [...entriesRef.current, entry];
      entriesRef.current = nextEntries;
      setEntries(nextEntries);
      void recalculateAndWarn(nextEntries);
      return;
    }

    // Outside active calls, only handle wake-word or explicit dialog utterances.
    void handleUserVoiceUtterance(text, confidence);
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (
      event.error === 'not-allowed' ||
      event.error === 'service-not-allowed' ||
      event.error === 'audio-capture' ||
      event.error === 'busy'
    ) {
      if (
        liveSessionRef.current?.mode === 'real' &&
        (event.error === 'audio-capture' || event.error === 'busy') &&
        !micBlockedSpokenRef.current
      ) {
        micBlockedSpokenRef.current = true;
        setMicBlockedDuringCall(true);
        const lang = settingsRef.current.language;
        void speakCalmly(getPrompts(lang).micBlocked, lang);
      }
      keepAsrAliveRef.current = false;
      setIsListeningMic(false);
    }
  });

  useSpeechRecognitionEvent('end', () => {
    setIsListeningMic(false);
    if (keepAsrAliveRef.current) {
      asrRestartTimerRef.current = setTimeout(() => {
        if (keepAsrAliveRef.current) {
          try {
            startAsrSession(Boolean(liveSessionRef.current?.mode === 'real'));
          } catch {}
        }
      }, 320);
    }
  });

  const toggleHomeMic = useCallback(async () => {
    const lang = settingsRef.current.language;
    const prompts = getPrompts(lang);

    if (isListeningMic) {
      stopAsrLoop();
      await speakCalmly(prompts.pausedListening, lang);
      return;
    }

    const perms = await requestAllPermissionsWithVoice(lang);
    if (!perms.mic) return;
    updateSettings({ pauseEnabled: true, permissionsExplained: true });
    playCommandChime();
    startAsrSession(false);
  }, [isListeningMic, startAsrSession, stopAsrLoop, updateSettings]);

  // Every 10 seconds during an active call, send the last 30 seconds of transcript to the LLM Worker.
  useEffect(() => {
    if (!liveSession) return;
    const interval = setInterval(async () => {
      const now = Date.now();
      const recentText = entriesRef.current
        .filter((e) => !e.markedSafe && now - e.timestamp <= 30_000)
        .map((e) => e.text)
        .join(' ');
      if (!recentText.trim()) return;

      if (!isOnlineRef.current || !settingsRef.current.workerUrl.trim()) {
        if (!isOnlineRef.current && !weakInternetSpokenRef.current) {
          weakInternetSpokenRef.current = true;
          const lang = settingsRef.current.language;
          void speakCalmly(getPrompts(lang).weakInternet, lang);
        }
        return;
      }

      const llm = await analyzeWithWorker({
        workerUrl: settingsRef.current.workerUrl,
        transcript: recentText,
        source: 'call',
        userLanguage: settingsRef.current.language,
      });
      if (llm) {
        llmResultRef.current = llm;
        await recalculateAndWarn(entriesRef.current);
      }
    }, 10_000);

    return () => clearInterval(interval);
  }, [liveSession, recalculateAndWarn]);

  // 24-hour transcript purge on app start and periodic interval.
  useEffect(() => {
    purgeExpiredTranscripts();
    setSummaries(loadCallSummaries());
    const timer = setInterval(() => {
      const res = purgeExpiredTranscripts();
      if (res.removedCount > 0) {
        setSummaries(loadCallSummaries());
      }
    }, 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Network watcher: flush queued family alerts automatically when internet returns.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online && settingsRef.current.workerUrl.trim()) {
        void flushPendingFamilyAlerts(settingsRef.current.workerUrl).then((sent) => {
          if (sent > 0) {
            setPendingAlertCount(loadPendingFamilyAlerts().length);
          }
        });
      }
    });
    return () => unsub();
  }, []);

  // Native Telephony call-state watcher.
  useEffect(() => {
    startCallStateListener();
    const sub = addCallStateListener((snap) => {
      setCallSnapshot(snap);
      const lang = settingsRef.current.language;
      const prompts = getPrompts(lang);

      if (
        (snap.callState === 'ringing' || snap.callState === 'offhook') &&
        settingsRef.current.pauseEnabled &&
        !liveSessionRef.current &&
        !settingsRef.current.familyModeActive
      ) {
        void speakCalmly(prompts.callDetectedOffer, lang);
      }

      if (snap.callState === 'idle' && waitingForRealCallEndRef.current) {
        void finalizeCallSession({ forceFamilyAlert: true });
      }
    });

    return () => {
      sub?.remove();
      stopCallStateListener();
    };
  }, [finalizeCallSession]);

  // Share Intent handler ("Ye SMS padh ke batao").
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({
    resetOnBackground: true,
  });

  useEffect(() => {
    if (hasShareIntent && shareIntent?.text) {
      const sharedText = shareIntent.text;
      resetShareIntent();
      void analyzeSmsText(sharedText, true);
    }
  }, [hasShareIntent, shareIntent, resetShareIntent, analyzeSmsText]);

  // FCM push alert subscription (when Firebase is configured via google-services.json).
  useEffect(() => {
    void getDeviceFcmTokenSafe().then((token) => {
      if (token) {
        updateSettings({ fcmToken: token });
        if (settingsRef.current.familyModeActive && settingsRef.current.pairedFamilyCode && settingsRef.current.workerUrl) {
          void joinFamilyPairingOnWorker(
            settingsRef.current.workerUrl,
            settingsRef.current.pairedFamilyCode,
            token
          );
        }
      }
    });

    const unsubFcm = subscribeToIncomingFcmAlerts((alert) => {
      setFamilyAlerts((prev) => [alert, ...prev]);
      Vibration.vibrate([0, 400, 150, 400]);
      void speakCalmly(alert.message, settingsRef.current.language);
    });
    return () => unsubFcm();
  }, [updateSettings]);

  const linkFamilyPairingCode = useCallback(
    async (code: string): Promise<boolean> => {
      const clean = code.trim();
      if (!/^\d{6}$/.test(clean)) return false;
      updateSettings({ pairedFamilyCode: clean });
      const token = settingsRef.current.fcmToken || (await getDeviceFcmTokenSafe()) || '';
      if (token && token !== settingsRef.current.fcmToken) {
        updateSettings({ fcmToken: token });
      }
      if (settingsRef.current.workerUrl.trim()) {
        const ok = await joinFamilyPairingOnWorker(settingsRef.current.workerUrl, clean, token);
        const remoteAlerts = await fetchFamilyAlertsFromWorker(settingsRef.current.workerUrl, clean);
        if (remoteAlerts.length > 0) {
          setFamilyAlerts(remoteAlerts);
        }
        return ok;
      }
      return true;
    },
    [updateSettings]
  );

  const refreshFamilyAlerts = useCallback(async () => {
    const code = settingsRef.current.pairedFamilyCode || settingsRef.current.pairingCode;
    if (settingsRef.current.workerUrl.trim() && /^\d{6}$/.test(code)) {
      const remote = await fetchFamilyAlertsFromWorker(settingsRef.current.workerUrl, code);
      if (remote.length > 0) {
        setFamilyAlerts(remote);
        return;
      }
    }
    setFamilyAlerts(loadFamilyAlerts());
  }, []);

  const simulateTestFamilyAlert = useCallback(() => {
    const lang = settingsRef.current.language;
    const item: FamilyAlertItem = {
      id: `demo_alert_${Date.now()}`,
      pairingCode: settingsRef.current.pairedFamilyCode || settingsRef.current.pairingCode,
      riskScore: 85,
      scamType: 'fake_bank_kyc',
      timestamp: Date.now(),
      message: getPrompts(lang).familyAlertMessage(85),
      deliveredVia: 'local_demo',
    };
    setFamilyAlerts((prev) => [item, ...prev]);
    Vibration.vibrate([0, 300, 150, 300]);
    void speakCalmly(item.message, lang);
  }, []);

  const sendFallbackWhatsApp = useCallback(async () => {
    const lang = settingsRef.current.language;
    const msg = getPrompts(lang).familyAlertMessage(riskScoreRef.current || 85);
    await openWhatsAppFamilyFallback(settingsRef.current.familyContactPhone, msg);
  }, []);

  const sendFallbackSms = useCallback(async () => {
    const lang = settingsRef.current.language;
    const msg = getPrompts(lang).familyAlertMessage(riskScoreRef.current || 85);
    await openSmsFamilyFallback(settingsRef.current.familyContactPhone, msg);
  }, []);

  const value = useMemo<PauseContextValue>(
    () => ({
      screen,
      navigate,
      settings,
      updateSettings,
      contacts,
      summaries,
      activeSummary,
      familyAlerts,
      pendingAlertCount,
      isOnline,
      firebaseReady,
      isListeningMic,
      isForegroundServiceRunning,
      callSnapshot,
      liveSession,
      entries,
      interimTranscript,
      riskScore,
      scamType,
      reasons,
      lastWarningText,
      riskFrozen,
      micBlockedDuringCall,
      showHangupArrow,
      waitingForRealCallEnd,
      dialogPromptText,
      lastHeardCommand,
      smsAnalysis,
      demoCalls: DEMO_CALLS,
      toggleHomeMic,
      startRealGuardCall,
      startSimulatedCall,
      endActiveCall,
      markFalseAlarm,
      triggerReportFlow,
      explainLatestCallAloud,
      analyzeSmsText,
      linkFamilyPairingCode,
      refreshFamilyAlerts,
      simulateTestFamilyAlert,
      sendFallbackWhatsApp,
      sendFallbackSms,
      runPermissionsVoiceOnboarding,
    }),
    [
      screen,
      navigate,
      settings,
      updateSettings,
      contacts,
      summaries,
      activeSummary,
      familyAlerts,
      pendingAlertCount,
      isOnline,
      firebaseReady,
      isListeningMic,
      isForegroundServiceRunning,
      callSnapshot,
      liveSession,
      entries,
      interimTranscript,
      riskScore,
      scamType,
      reasons,
      lastWarningText,
      riskFrozen,
      micBlockedDuringCall,
      showHangupArrow,
      waitingForRealCallEnd,
      dialogPromptText,
      lastHeardCommand,
      smsAnalysis,
      toggleHomeMic,
      startRealGuardCall,
      startSimulatedCall,
      endActiveCall,
      markFalseAlarm,
      triggerReportFlow,
      explainLatestCallAloud,
      analyzeSmsText,
      linkFamilyPairingCode,
      refreshFamilyAlerts,
      simulateTestFamilyAlert,
      sendFallbackWhatsApp,
      sendFallbackSms,
      runPermissionsVoiceOnboarding,
    ]
  );

  return <PauseContext.Provider value={value}>{children}</PauseContext.Provider>;
}
