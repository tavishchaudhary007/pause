import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, BackHandler, Linking, Platform, Share } from 'react-native';
import {
  triggerDangerHaptic,
  triggerDoubleLightHaptic,
  triggerLightHaptic,
  vibratePattern,
} from '../services/haptics';
import {
  ExpoSpeechRecognitionModule,
  isWebSpeechRecognitionSupported,
  setAudioModeAsync,
  useAudioRecorder,
  useSpeechRecognitionEvent,
  type AudioRecorder,
} from '../services/nativeAudioHooks';
import { isInternetOnline, subscribeToNetworkChange } from '../services/networkStatus';
import { useShareIntent } from '../services/shareIntent';
import { DEMO_CALLS } from '../data/demoCalls';
import {
  ONE_SIDED_CHEEK_VIBRATION,
  SARVAM_CHUNK_CONFIG,
  buildSarvamFallbackMessage,
  canSwitchFromSimpleMode,
  canUseSarvamStt,
  computeWeeklyStats,
  evaluateAccessibilityFlatMic,
  filterLast24HoursSummaries,
  getInitialModePatch,
  getModeSwitchPatch,
  hashPin,
  isPhoneBlocked,
  isPhoneInSafeNumbers,
  isValidFourDigitPin,
  normalizePhoneDigits,
  selectRealCallChunkEngine,
  verifyPin,
  type SttFallbackReason,
} from '../engine/modeHelpers';
import { matchWakePhrase, WAKE_NO_SPEECH_MS } from '../engine/wakePhrase';
import { registerFamilyExpoPushToken, subscribeFamilyNotifications } from '../services/familyPush';
import {
  createInCallCommandGate,
  createInterimRuleConfirmer,
  createRiskRatchet,
  selfEchoGuard,
  smoothAiRisk,
  type InCallIntent,
} from '../engine/callSafety';
import {
  popBackScreen,
  pushNavScreen,
} from '../engine/navigationHistory';
import {
  computeRiskEvaluation,
  evaluateSmsLocally,
  matchRulesInText,
  matchRulesInTexts,
  shouldTriggerOneSidedDigitAlert,
} from '../engine/riskEngine';
import {
  CALL_RECOGNITION_ALLOWED_LANGUAGES,
  CALL_RECOGNITION_PRIMARY_LOCALE,
  dedupeOverlappingTranscript,
  detectLanguageEvidence,
} from '../engine/language';
import {
  extractCleanContactName,
  matchVoiceCommand,
  parseWakeWordStart,
  type FuzzyCommandMatch,
} from '../engine/voiceCommands';
import {
  LISTENING_CANT_HEAR_SPEECH,
  LISTENING_START_SPEECH,
  NEUTRAL_LABELS,
  SCAM_TYPE_LABELS,
  STANDARD_ALERTS,
  buildOneLineSmsVerdict,
  buildTwoSentenceExplanation,
  getPrompts,
  maskPhoneNumber,
  t,
} from '../i18n/strings';
import {
  LISTENING_LEVEL_TICK_MS,
  createListeningSnapshot,
  planListeningCues,
  reduceListening,
  type ListeningEvent,
  type ListeningSnapshot,
} from '../engine/listeningStateMachine';
import { startListeningLevel, type ListeningLevelHandle } from '../services/listeningLevel';
import { playStartEarcon, playStopEarcon } from '../services/earcons';
import {
  analyzeWithWorkerWithStatus,
  fetchFamilyAlertsFromWorker,
  fetchWebServerConfig,
  joinFamilyPairingOnWorker,
  registerPairingCodeOnWorker,
  sendWebFamilyAlert,
  transcribeAudioChunkWithWorker,
} from '../services/cloudApi';
import { SARVAM_RECORDING_OPTIONS } from '../services/sarvamAudio';
import {
  dispatchFamilyAlert,
  flushPendingFamilyAlerts,
  getDeviceFcmTokenSafe,
  isFirebaseConfiguredOnDevice,
  openSmsFamilyFallback,
  openWhatsAppFamilyFallback,
  subscribeToIncomingFcmAlerts,
} from '../services/familyAlerts';
import { requestAllPermissions, requestContactsPermissionOnly } from '../services/permissions';
import {
  activeOverlaySession,
  configureCallOverlay,
  openCallOverlaySettings,
  deleteChunkFile,
  ensureVoskModelsReady,
  getAudioRoute,
  getLastIncomingCallInfo,
  hideCallOverlay,
  isCallOverlayVisible,
  isCallScreeningRoleAvailable,
  isCallScreeningRoleHeld,
  isServiceEnabled,
  onCallOverlayAction,
  onCaptureStopped,
  onChunk,
  onError,
  onLevel,
  onRouteChange,
  onUnknownIncomingCall,
  openAccessibilitySettings as openNativeAccessibilitySettings,
  openAppInfoSettings as openNativeAppInfoSettings,
  requestCallScreeningRole,
  showCallOverlay,
  showCallOverlaySummary,
  speakThroughCallStream,
  startCapture,
  startRouteMonitor,
  stopCapture,
  stopRouteMonitor,
  transcribeChunkOffline,
  updateCallOverlay,
  updateOverlayStatus,
  type AudioRoute,
} from '../../modules/pause-audio';
import {
  playCommandChime,
  speakCallerSimulation,
  speakCalmly,
  stopAllSpeech,
} from '../services/speechService';
import {
  buildExpiryTimestamp,
  clearAllStoredHistoryAndAlerts,
  generateSixDigitPairingCode,
  getDisplayName as getStoredDisplayName,
  hasExplicitDisplayName,
  loadCallSummaries,
  loadContacts,
  loadFamilyAlerts,
  loadPendingFamilyAlerts,
  loadProfile,
  loadSettings,
  purgeExpiredTranscripts,
  saveCallSummary,
  saveCallTranscript24h,
  saveContact,
  saveProfile,
  saveSettings,
} from '../storage/mmkvStorage';
import { DEMO_PROFILE } from '../storage/profileModel';
import {
  addCallStateListener,
  addNotificationActionListener,
  canDrawOverlays,
  cancelScamAlertNotification,
  deleteLocalFile,
  getCallAudioSnapshot,
  hideFloatingRiskBubble,
  openOverlayPermissionSettings,
  pickPhoneContact,
  showFloatingRiskBubble,
  showLocalAlertNotification,
  showScamAlertNotification,
  startCallStateListener,
  startForegroundListeningService,
  stopCallStateListener,
  stopForegroundListeningService,
  updateForegroundListeningService,
  type CallAudioSnapshot,
  type RiskTier,
} from '../../modules/pause-call-state';
import type {
  AppLanguage,
  AppScreen,
  AppSettings,
  CallSummary,
  CantHearReason,
  ListeningState,
  ContactRelation,
  DemoCallScript,
  FamilyAlertItem,
  LlmAnalysisResult,
  SafeNumberEntry,
  ScamType,
  StandardTab,
  TranscriptEntry,
  TrustedContact,
  UiMode,
  UserProfile,
  VoiceCommandIntent,
} from '../types/pause';

type DialogState =
  | 'idle'
  | 'awaiting_language'
  | 'awaiting_address_as'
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
  oneLineVerdict: string;
  checkedAt: number;
  fromShareIntent: boolean;
} | null;

type SafeNumberOffer = {
  label: string;
  phone: string;
} | null;

type SwitchModeResult = {
  ok: boolean;
  reason?: 'pin_required' | 'invalid_pin';
};

type PauseContextValue = {
  screen: AppScreen;
  standardTab: StandardTab;
  navigate: (next: AppScreen) => void;
  goBack: () => boolean;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  getDisplayName: (lang?: AppLanguage) => string;
  activeDemoProfile: typeof DEMO_PROFILE | null;
  saveFamilyContact: (contact: {
    name: string;
    relation: ContactRelation;
    phone: string;
  }) => TrustedContact | null;
  selectInitialUiMode: (mode: UiMode) => void;
  switchUiMode: (nextMode: UiMode, pin?: string) => SwitchModeResult;
  lockSimpleModeWithPin: (pin: string) => boolean;
  unlockSimpleModeWithPin: (pin: string) => boolean;
  contacts: TrustedContact[];
  summaries: CallSummary[];
  recentHistory24h: CallSummary[];
  weeklyStats: { callsCheckedThisWeek: number; scamsFlagged: number };
  activeSummary: CallSummary | null;
  selectSummary: (summary: CallSummary | null) => void;
  familyAlerts: FamilyAlertItem[];
  pendingAlertCount: number;
  isOnline: boolean;
  firebaseReady: boolean;
  overlayPermissionGranted: boolean;
  refreshOverlayPermission: () => boolean;
  requestOverlayPermission: () => boolean;

  isListeningMic: boolean;
  listeningState: ListeningState;
  listeningLevel: number;
  listeningError: string;
  listeningCantHearReason: CantHearReason | null;
  listeningLevelAvailable: boolean;
  retryListening: () => Promise<void>;
  publishWebListening: (snapshot: { state: ListeningState; level: number }) => void;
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
  lowConfidenceWarning: boolean;
  sttFallbackBanner: string;
  aiKeyNotSetBanner: boolean;
  triggerAiKeyNotSetBanner: () => void;
  sttConfigured: boolean;
  /** A call-audio "Kaat do" / "Ye asli hai" waiting for a tap or a second "haan". */
  inCallPendingCommand: InCallIntent | null;
  /** Home mic input level (0..1) and last raw text, for the dev-only line. */
  wakeDebug: { level: number; heard: string };
  /** True after 8 s of home listening with no speech. */
  wakeNoSpeechHint: boolean;
  /** Family alert opened from a phone notification tap. */
  focusedFamilyAlertId: string | null;
  confirmInCallCommand: () => Promise<void>;
  cancelInCallCommand: () => void;
  vapidPublicKey: string;
  webSpeechAvailable: boolean;
  webVoiceFallbackOpen: boolean;
  setWebVoiceFallbackOpen: (open: boolean) => void;
  submitTypedVoiceCommand: (text: string) => Promise<void>;
  finalizeExternalSession: (params: {
    entries: TranscriptEntry[];
    riskScore: number;
    scamType: ScamType;
    reasons: string[];
    startedAt: number;
    callerLabel: string;
    callerNumber?: string;
    triggerFamilyAlert: boolean;
  }) => Promise<void>;
  activeSttEngine: 'on_device' | 'sarvam' | 'vosk';
  audioRoute: AudioRoute;
  isOneSidedMode: boolean;
  accessibilityEnabled: boolean;
  accessibilityCaptureActive: boolean;
  accessibilitySetupOpen: boolean;
  setAccessibilitySetupOpen: (open: boolean) => void;
  callScreeningRoleAvailable: boolean;
  callScreeningRoleHeld: boolean;
  refreshSystemAccessStates: () => void;
  openAccessibilitySettings: () => Promise<boolean>;
  openAppInfoSettings: () => Promise<boolean>;
  requestCallScreeningPermission: () => Promise<boolean>;
  showHangupArrow: boolean;
  waitingForRealCallEnd: boolean;
  dialogPromptText: string;
  lastHeardCommand: string;
  smsAnalysis: SmsAnalysisState;
  safeNumberOffer: SafeNumberOffer;
  dismissSafeNumberOffer: () => void;
  pendingNotificationIntent: 'hangup_guide' | 'report' | null;
  clearPendingNotificationIntent: () => void;
  demoCalls: DemoCallScript[];

  toggleHomeMic: () => Promise<void>;
  startRealGuardCall: (opts?: { silent?: boolean; userInitiated?: boolean }) => Promise<void>;
  startSimulatedCall: (callId: string) => Promise<void>;
  endActiveCall: (byHangupAction?: boolean) => Promise<void>;
  markFalseAlarm: () => void;
  addSafeNumber: (label: string, phone: string) => void;
  removeSafeNumber: (id: string) => void;
  blockNumber: (phone: string) => void;
  unblockNumber: (phone: string) => void;
  triggerReportFlow: (bypassConfirm?: boolean) => Promise<void>;
  sendManualFamilyAlert: () => Promise<{ status: 'sent' | 'queued_offline' | 'disabled'; message: string }>;
  shareWarningWithFamily: (summary?: CallSummary | null) => Promise<void>;
  pickContactForFamily: () => Promise<TrustedContact | null>;
  explainLatestCallAloud: () => Promise<void>;
  analyzeSmsText: (text: string, fromShareIntent?: boolean) => Promise<void>;
  linkFamilyPairingCode: (code: string) => Promise<boolean>;
  refreshFamilyAlerts: () => Promise<void>;
  simulateTestFamilyAlert: () => void;
  sendFallbackWhatsApp: () => Promise<void>;
  sendFallbackSms: () => Promise<void>;
  deleteAllDataNow: () => void;
  runPermissionsVoiceOnboarding: () => Promise<void>;
};

const PauseContext = createContext<PauseContextValue | null>(null);

export function usePause(): PauseContextValue {
  const ctx = useContext(PauseContext);
  if (!ctx) throw new Error('usePause must be used inside PauseProvider');
  return ctx;
}

function getRiskTier(score: number): RiskTier {
  if (score >= 70) return 'red';
  if (score >= 40) return 'yellow';
  return 'safe';
}

export function PauseProvider({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [standardTab, setStandardTab] = useState<StandardTab>('home');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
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
  const [overlayPermissionGranted, setOverlayPermissionGranted] = useState<boolean>(() =>
    canDrawOverlays()
  );

  const [isListeningMic, setIsListeningMic] = useState(false);
  const [listeningSnapshot, setListeningSnapshot] = useState<ListeningSnapshot>(() =>
    createListeningSnapshot()
  );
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
  const micBlockedDuringCallRef = useRef(false);
  micBlockedDuringCallRef.current = micBlockedDuringCall;
  const [lowConfidenceWarning, setLowConfidenceWarning] = useState(false);
  const [sttFallbackBanner, setSttFallbackBanner] = useState('');
  const [aiKeyNotSetBanner, setAiKeyNotSetBanner] = useState(false);
  const [sttConfigured, setSttConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [webSpeechAvailable, setWebSpeechAvailable] = useState<boolean>(
    () => Platform.OS !== 'web' || isWebSpeechRecognitionSupported()
  );
  const [webVoiceFallbackOpen, setWebVoiceFallbackOpen] = useState<boolean>(
    () => Platform.OS === 'web' && !isWebSpeechRecognitionSupported()
  );
  const [activeSttEngine, setActiveSttEngine] = useState<'on_device' | 'sarvam' | 'vosk'>('on_device');
  const [audioRoute, setAudioRoute] = useState<AudioRoute>('speaker');
  const [accessibilityEnabled, setAccessibilityEnabled] = useState<boolean>(() => isServiceEnabled());
  const [accessibilityCaptureActive, setAccessibilityCaptureActive] = useState(false);
  const [accessibilitySetupOpen, setAccessibilitySetupOpen] = useState(false);
  const [callScreeningRoleAvailable, setCallScreeningRoleAvailable] = useState<boolean>(() =>
    isCallScreeningRoleAvailable()
  );
  const [callScreeningRoleHeld, setCallScreeningRoleHeld] = useState<boolean>(() =>
    isCallScreeningRoleHeld()
  );
  const [showHangupArrow, setShowHangupArrow] = useState(false);
  const [waitingForRealCallEnd, setWaitingForRealCallEnd] = useState(false);
  const [dialogPromptText, setDialogPromptText] = useState('');
  const [lastHeardCommand, setLastHeardCommand] = useState('');
  // Home-screen wake listening ("Pause suno"): dev line + no-speech hint.
  const [wakeDebug, setWakeDebug] = useState<{ level: number; heard: string }>({ level: 0, heard: '' });
  const [wakeNoSpeechHint, setWakeNoSpeechHint] = useState(false);
  // Family phone: alert opened from a notification tap (highlighted on the family screen).
  const [focusedFamilyAlertId, setFocusedFamilyAlertId] = useState<string | null>(null);
  const refreshFamilyAlertsRef = useRef<(() => Promise<void>) | null>(null);
  const wakeLevelRef = useRef({ last: 0, loggedAt: 0, uiAt: 0 });
  const lastWakeAtRef = useRef(0);
  const wakeNoSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDeviceSttUnavailableRef = useRef(false);
  const [smsAnalysis, setSmsAnalysis] = useState<SmsAnalysisState>(null);
  const [safeNumberOffer, setSafeNumberOffer] = useState<SafeNumberOffer>(null);
  const [pendingNotificationIntent, setPendingNotificationIntent] = useState<
    'hangup_guide' | 'report' | null
  >(null);

  // Refs for real-time ASR, LLM intervals, timers, and dialog state.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const navStackRef = useRef<AppScreen[]>([]);
  const liveSessionRef = useRef(liveSession);
  liveSessionRef.current = liveSession;
  const callSnapshotRef = useRef(callSnapshot);
  callSnapshotRef.current = callSnapshot;
  const listeningSnapshotRef = useRef(listeningSnapshot);
  listeningSnapshotRef.current = listeningSnapshot;
  const listeningLevelHandleRef = useRef<ListeningLevelHandle | null>(null);
  const cantHearSpokenRef = useRef(false);
  const isForegroundRef = useRef(isForegroundServiceRunning);
  isForegroundRef.current = isForegroundServiceRunning;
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
  const activeSummaryRef = useRef(activeSummary);
  activeSummaryRef.current = activeSummary;

  const dialogStateRef = useRef<DialogState>('idle');
  const pendingFuzzyIntentRef = useRef<{
    intent: VoiceCommandIntent;
    label: string;
    match?: FuzzyCommandMatch;
  } | null>(null);
  const draftContactRef = useRef<{
    name: string;
    relation: ContactRelation;
    phone: string;
  }>({ name: '', relation: 'Other', phone: '' });
  const pendingAfterAddressAsRef = useRef<(() => Promise<void>) | null>(null);
  const missCountRef = useRef(0);

  const ignoredRuleIdsRef = useRef<Set<string>>(new Set());
  const falseAlarmPenaltyRef = useRef(0);
  const llmResultRef = useRef<LlmAnalysisResult | null>(null);
  // Per-call stability state (see engine/callSafety.ts).
  const callRatchetRef = useRef(createRiskRatchet());
  const ratchetResetPendingRef = useRef(false);
  const interimConfirmerRef = useRef(createInterimRuleConfirmer());
  const lockedOneSidedRef = useRef<boolean | null>(null);
  const inCallGateRef = useRef(createInCallCommandGate());
  const [inCallPendingCommand, setInCallPendingCommand] = useState<InCallIntent | null>(null);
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

  const sarvamRecorder = useAudioRecorder(SARVAM_RECORDING_OPTIONS);
  const sarvamRecorderRef = useRef<AudioRecorder>(sarvamRecorder);
  sarvamRecorderRef.current = sarvamRecorder;
  const sarvamActiveForCallRef = useRef(false);
  const sarvamLoopAbortRef = useRef(false);
  const sarvamLoopTokenRef = useRef(0);
  const sarvamSleepResolveRef = useRef<(() => void) | null>(null);
  const sarvamSleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accessibilityCaptureActiveRef = useRef(false);
  const audioRouteRef = useRef<AudioRoute>('speaker');
  const callDbSamplesRef = useRef<{
    startedAt: number | null;
    count: number;
    minDb: number;
    maxDb: number;
  }>({ startedAt: null, count: 0, minDb: 0, maxDb: -90 });
  const chunkQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastUnknownCallerRef = useRef<{ number: string; timestamp: number } | null>(null);
  const lastNativeScreeningAlertAtRef = useRef<number>(0);
  const handleUserVoiceUtteranceRef = useRef<
    ((rawText: string, asrConfidence: number) => Promise<void>) | null
  >(null);

  const weeklyStats = useMemo(() => computeWeeklyStats(summaries), [summaries]);
  const recentHistory24h = useMemo(() => filterLast24HoursSummaries(summaries), [summaries]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
    if (patch.language) {
      setProfile((prev) => {
        const nextProf = { ...prev, language: patch.language! };
        saveProfile(nextProf);
        return nextProf;
      });
    }
  }, []);

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setProfile((prev) => {
        const merged = { ...prev, ...patch };
        const saved = saveProfile(merged);
        profileRef.current = saved;
        return saved;
      });
      if (patch.language) {
        updateSettings({
          language: patch.language,
          profileSetupCompleted: true,
          needsIdentitySetup: false,
        });
      } else {
        updateSettings({
          profileSetupCompleted: true,
          needsIdentitySetup: false,
        });
      }
    },
    [updateSettings]
  );

  const getDisplayName = useCallback((langOverride?: AppLanguage): string => {
    return getStoredDisplayName(
      profileRef.current,
      langOverride ?? settingsRef.current.language
    );
  }, []);

  const saveFamilyContact = useCallback(
    (input: { name: string; relation: ContactRelation; phone: string }): TrustedContact | null => {
      const cleanName = input.name.trim();
      if (!cleanName) return null;
      const entry: TrustedContact = {
        id: `contact_${Date.now()}`,
        name: cleanName,
        relation: input.relation || 'Other',
        phone: input.phone.trim(),
      };
      const updated = saveContact(entry);
      setContacts(updated);
      updateSettings({
        familyContactName: entry.name,
        familyContactRelation: entry.relation,
        familyContactPhone: entry.phone,
        familyAlertsOptIn: true,
      });
      return entry;
    },
    [updateSettings]
  );

  const selectInitialUiMode = useCallback(
    (mode: UiMode) => {
      void stopAllSpeech();
      updateSettings(getInitialModePatch(mode));
      if (Platform.OS === 'android') {
        setAccessibilitySetupOpen(true);
        void requestAllPermissions(mode === 'simple' ? 'hi' : 'en', false).then(refresh => {
          setOverlayPermissionGranted(canDrawOverlays());
          updateSettings({ permissionsExplained: refresh.mic });
        });
      }
      navStackRef.current = [];
      setScreen('home');
      setStandardTab('home');
    },
    [updateSettings]
  );

  const switchUiMode = useCallback(
    (nextMode: UiMode, pin?: string): SwitchModeResult => {
      const current = settingsRef.current;
      if (current.uiMode === 'simple' && nextMode !== 'simple' && current.simpleModePinLocked) {
        if (!pin) {
          return { ok: false, reason: 'pin_required' };
        }
        if (!canSwitchFromSimpleMode(current, pin)) {
          return { ok: false, reason: 'invalid_pin' };
        }
      }
      void stopAllSpeech();
      updateSettings(getModeSwitchPatch(current, nextMode));
      if (nextMode === 'standard') {
        navStackRef.current = ['home'];
        setStandardTab('settings');
      }
      return { ok: true };
    },
    [updateSettings]
  );

  const lockSimpleModeWithPin = useCallback(
    (pin: string): boolean => {
      if (!isValidFourDigitPin(pin)) return false;
      updateSettings({
        uiMode: 'simple',
        modeSelectedOnce: true,
        simpleModePinLocked: true,
        simpleModePinHash: hashPin(pin),
      });
      return true;
    },
    [updateSettings]
  );

  const unlockSimpleModeWithPin = useCallback(
    (pin: string): boolean => {
      if (!verifyPin(pin, settingsRef.current.simpleModePinHash)) {
        return false;
      }
      updateSettings({
        simpleModePinLocked: false,
        simpleModePinHash: '',
      });
      return true;
    },
    [updateSettings]
  );

  const applyScreenDirect = useCallback((next: AppScreen) => {
    screenRef.current = next;
    setScreen(next);
    if (next === 'home' || next === 'history' || next === 'sms_check' || next === 'settings') {
      setStandardTab(next);
    }
  }, []);

  const navigate = useCallback(
    (next: AppScreen) => {
      const prev = screenRef.current;
      navStackRef.current = pushNavScreen(navStackRef.current, prev, next);
      applyScreenDirect(next);
    },
    [applyScreenDirect]
  );

  const goBack = useCallback((): boolean => {
    const res = popBackScreen(navStackRef.current, screenRef.current, {
      hasLiveSession: Boolean(liveSessionRef.current),
      uiMode: settingsRef.current.uiMode,
    });
    if (!res.handled || !res.target) {
      return false;
    }
    navStackRef.current = res.nextStack;
    applyScreenDirect(res.target);
    return true;
  }, [applyScreenDirect]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!settingsRef.current.modeSelectedOnce) {
        return false;
      }
      return goBack();
    });
    return () => sub.remove();
  }, [goBack]);

  const selectSummary = useCallback((summary: CallSummary | null) => {
    setActiveSummary(summary);
  }, []);

  const dismissSafeNumberOffer = useCallback(() => {
    setSafeNumberOffer(null);
  }, []);

  const clearPendingNotificationIntent = useCallback(() => {
    setPendingNotificationIntent(null);
  }, []);

  const refreshOverlayPermission = useCallback(() => {
    const granted = canDrawOverlays();
    setOverlayPermissionGranted(granted);
    return granted;
  }, []);

  const refreshSystemAccessStates = useCallback(() => {
    setAccessibilityEnabled(isServiceEnabled());
    setCallScreeningRoleAvailable(isCallScreeningRoleAvailable());
    setCallScreeningRoleHeld(isCallScreeningRoleHeld());
    setOverlayPermissionGranted(canDrawOverlays());
  }, []);

  const requestCallScreeningPermission = useCallback(async () => {
    await requestContactsPermissionOnly();
    const granted = await requestCallScreeningRole();
    refreshSystemAccessStates();
    return granted;
  }, [refreshSystemAccessStates]);

  const requestOverlayPermission = useCallback(() => {
    const ok = openCallOverlaySettings() || openOverlayPermissionSettings();
    if (!ok && Platform.OS === 'android') {
      Linking.sendIntent('android.settings.action.MANAGE_OVERLAY_PERMISSION').catch(() => {
        void Linking.openSettings();
      });
      return true;
    }
    return ok;
  }, []);

  const openAccessibilitySettings = useCallback(async () => {
    if (Platform.OS !== 'android') return false;
    try {
      await Linking.sendIntent('android.settings.ACCESSIBILITY_SETTINGS');
      return true;
    } catch {
      return openNativeAccessibilitySettings();
    }
  }, []);

  const openAppInfoSettings = useCallback(async () => {
    if (Platform.OS !== 'android') return false;
    try {
      await Linking.openSettings();
      return true;
    } catch {
      return openNativeAppInfoSettings();
    }
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceEscalationTimerRef.current) {
      clearTimeout(silenceEscalationTimerRef.current);
      silenceEscalationTimerRef.current = null;
    }
  }, []);

  // ---- Listening feedback (shared by every screen) -------------------------
  // True during any active call or speakerphone session: the caller would hear
  // an earcon or spoken cue, so only haptics and the orb are allowed.
  const isCallAudioActive = useCallback((): boolean => {
    const snapshot = callSnapshotRef.current;
    return (
      Boolean(liveSessionRef.current) ||
      snapshot.callState === 'offhook' ||
      snapshot.audioMode === 'IN_CALL' ||
      snapshot.audioMode === 'IN_COMMUNICATION'
    );
  }, []);

  const stopListeningLevelMonitor = useCallback(() => {
    try {
      listeningLevelHandleRef.current?.stop();
    } catch {}
    listeningLevelHandleRef.current = null;
  }, []);

  const dispatchListeningRef = useRef<(event: ListeningEvent) => void>(() => {});

  const handleCantHearTransition = useCallback(() => {
    if (isCallAudioActive()) {
      // Inside a call: never speak. Vibrate once and rely on the visible label.
      try {
        vibratePattern([0, 90, 70, 90]);
      } catch {}
      return;
    }
    const s = settingsRef.current;
    if (s.uiMode === 'simple' && !cantHearSpokenRef.current) {
      cantHearSpokenRef.current = true;
      void speakCalmly(LISTENING_CANT_HEAR_SPEECH[s.language], s.language);
    }
  }, [isCallAudioActive]);

  const dispatchListening = useCallback(
    (event: ListeningEvent) => {
      const previous = listeningSnapshotRef.current;
      const next = reduceListening(previous, event);
      if (next === previous) return;
      listeningSnapshotRef.current = next;
      setListeningSnapshot(next);
      if (event.type === 'stop' || event.type === 'start') {
        cantHearSpokenRef.current = false;
      }
      if (next.state === 'cantHear' && previous.state !== 'cantHear') {
        handleCantHearTransition();
      }
    },
    [handleCantHearTransition]
  );
  dispatchListeningRef.current = dispatchListening;

  const startListeningLevelMonitor = useCallback(() => {
    stopListeningLevelMonitor();
    try {
      listeningLevelHandleRef.current = startListeningLevel({
        onLevel: (level) => {
          dispatchListeningRef.current({ type: 'level', level, now: Date.now() });
        },
      });
    } catch {
      listeningLevelHandleRef.current = null;
    }
  }, [stopListeningLevelMonitor]);

  const playStartListeningCues = useCallback(() => {
    const s = settingsRef.current;
    const plan = planListeningCues({
      edge: 'start',
      mode: s.uiMode,
      callActive: isCallAudioActive(),
      voiceWarningsEnabled: s.voiceWarningsEnabled,
    });
    if (plan.haptic === 'light') triggerLightHaptic();
    if (plan.earcon === 'start') playStartEarcon();
    if (plan.spokenCue) {
      const line = LISTENING_START_SPEECH[s.language];
      setTimeout(() => {
        void speakCalmly(line, s.language);
      }, 280);
    }
  }, [isCallAudioActive]);

  const playStopListeningCues = useCallback(() => {
    const s = settingsRef.current;
    const plan = planListeningCues({
      edge: 'stop',
      mode: s.uiMode,
      callActive: isCallAudioActive(),
      voiceWarningsEnabled: s.voiceWarningsEnabled,
    });
    if (plan.haptic === 'double') triggerDoubleLightHaptic();
    if (plan.earcon === 'stop') playStopEarcon();
  }, [isCallAudioActive]);

  useEffect(() => {
    if (listeningSnapshot.state !== 'listening' && listeningSnapshot.state !== 'processing') {
      return;
    }
    const timer = setInterval(() => {
      dispatchListening({ type: 'tick', now: Date.now() });
    }, LISTENING_LEVEL_TICK_MS);
    return () => clearInterval(timer);
  }, [dispatchListening, listeningSnapshot.state]);

  useEffect(() => {
    return () => {
      stopListeningLevelMonitor();
    };
  }, [stopListeningLevelMonitor]);

  const syncLiveRiskIndicators = useCallback(
    (score: number, detectedType: ScamType, frozen: boolean) => {
      const s = settingsRef.current;
      const tier = getRiskTier(score);
      const isHi = s.language === 'hi';
      const tierLabel =
        tier === 'red'
          ? isHi
            ? 'खतरा'
            : 'High risk'
          : tier === 'yellow'
            ? isHi
              ? 'सावधान'
              : 'Caution'
            : isHi
              ? 'सुरक्षित'
              : 'Safe';
      const typeLabel = SCAM_TYPE_LABELS[detectedType][s.language];

      if (isForegroundRef.current) {
        const fgTitle = `Pause • Risk ${score}/100 (${tierLabel})`;
        const fgBody = frozen
          ? isHi
            ? 'शोर के कारण स्कोर रुका है'
            : 'Frozen due to background noise'
          : detectedType !== 'none'
            ? typeLabel
            : isHi
              ? 'कॉल सुरक्षित लग रहा है'
              : 'Listening — no scam signals yet';
        updateForegroundListeningService(fgTitle, fgBody, score, tier);
      }

      if (s.floatingBubbleEnabled && !isCallOverlayVisible() && canDrawOverlays() && liveSessionRef.current) {
        const bubbleText = `${tierLabel} ${score}`;
        showFloatingRiskBubble(score, bubbleText, tier);
      }

      // Keep the native Truecaller-style call card in sync with live risk.
      // Ownership: the overlay session (and only it) drives the card while it is active;
    // a foreground session pushing its own score is what froze the card at its start value.
    if (liveSessionRef.current && !activeOverlaySession()) {
        updateCallOverlay({
          riskScore: score,
          tier,
          scamTypeLabel: detectedType !== 'none' ? typeLabel : '',
          topReason: reasonsRef.current[0] ?? '',
          route: audioRouteRef.current,
          cantHear: micBlockedDuringCallRef.current,
          frozen,
          level: 0,
        });
      }

      if (accessibilityCaptureActiveRef.current && liveSessionRef.current) {
        updateOverlayStatus(`Pause • ${tierLabel} ${score}`, tier);
      }
    },
    []
  );

  const cancelSarvamSleep = useCallback(() => {
    if (sarvamSleepTimerRef.current) {
      clearTimeout(sarvamSleepTimerRef.current);
      sarvamSleepTimerRef.current = null;
    }
    if (sarvamSleepResolveRef.current) {
      const resolve = sarvamSleepResolveRef.current;
      sarvamSleepResolveRef.current = null;
      resolve();
    }
  }, []);

  const stopSarvamChunkLoop = useCallback(async () => {
    sarvamLoopAbortRef.current = true;
    sarvamActiveForCallRef.current = false;
    sarvamLoopTokenRef.current += 1;
    cancelSarvamSleep();

    const rec = sarvamRecorderRef.current;
    try {
      if (rec?.isRecording) {
        await rec.stop();
      }
    } catch {}
    if (rec?.uri) {
      deleteLocalFile(rec.uri);
    }
    setActiveSttEngine('on_device');
  }, [cancelSarvamSleep]);

  const stopAsrLoop = useCallback(() => {
    keepAsrAliveRef.current = false;
    if (asrRestartTimerRef.current) {
      clearTimeout(asrRestartTimerRef.current);
      asrRestartTimerRef.current = null;
    }
    accessibilityCaptureActiveRef.current = false;
    setAccessibilityCaptureActive(false);
    stopCapture();
    stopRouteMonitor();
    audioRouteRef.current = 'speaker';
    setAudioRoute('speaker');
    void stopSarvamChunkLoop();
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
    hideFloatingRiskBubble();
    stopListeningLevelMonitor();
    dispatchListening({ type: 'stop', now: Date.now() });
  }, [dispatchListening, stopListeningLevelMonitor, stopSarvamChunkLoop]);

  const ensureForegroundListeningService = useCallback(() => {
    const s = settingsRef.current;
    const isHi = s.language === 'hi';
    const fgTitle = isHi ? 'Pause • Risk 0/100 (सुरक्षित)' : 'Pause • Risk 0/100 (Safe)';
    const fgBody =
      s.uiMode === 'standard'
        ? isHi
          ? 'कॉल सुन रहा है...'
          : 'Listening to active call...'
        : getPrompts(s.language).startListening;
    const startedFg = startForegroundListeningService(fgTitle, fgBody);
    setIsForegroundServiceRunning(startedFg);
    isForegroundRef.current = startedFg;
  }, []);

  const startAsrSession = useCallback((withForegroundService: boolean) => {
    const s = settingsRef.current;
    // Call detection is mixed-language by default and must never follow the UI language:
    // en-IN handles Indian English and much Romanized Hinglish, and Android 14+ can
    // switch between hi-IN and en-IN mid-utterance (EXTRA_ENABLE_LANGUAGE_SWITCH).
    const primaryLocale: 'hi-IN' | 'en-IN' = CALL_RECOGNITION_PRIMARY_LOCALE;
    keepAsrAliveRef.current = true;
    setActiveSttEngine('on_device');
    dispatchListening({ type: 'start', now: Date.now() });

    if (withForegroundService) {
      ensureForegroundListeningService();
    }

    // Home-screen command listening: a short command must finalize quickly. The old
    // 15 s silence window meant "Pause suno" only reached the matcher 15 s later (or
    // never, if anything else was said meanwhile). Calls keep the long window.
    const isCommandListening = !withForegroundService && !liveSessionRef.current;
    const onDevice = s.preferOnDeviceStt && !onDeviceSttUnavailableRef.current;
    const androidIntentOptions: Record<string, unknown> = {
      EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: isCommandListening ? 1500 : 15000,
      EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: isCommandListening ? 1000 : 5000,
      EXTRA_MASK_OFFENSIVE_WORDS: false,
    };
    console.log(
      `[WAKE] recognizer start lang=${primaryLocale} onDevice=${onDevice} ` +
        `commandMode=${isCommandListening} call=${Boolean(liveSessionRef.current)}`
    );

    // EXTRA_ENABLE_LANGUAGE_SWITCH / EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES exist from
    // API 34 (Android 14, SpeechRecognizer language switching). Below 34 the recognizer
    // cannot switch, so en-IN alone covers Indian English and Romanized Hinglish, and a
    // second pass over the same audio happens through Vosk's dual hi + en-in models.
    if (Platform.OS === 'android' && Platform.Version >= 34) {
      androidIntentOptions.EXTRA_ENABLE_LANGUAGE_SWITCH = 'balanced';
      androidIntentOptions.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES = [
        ...CALL_RECOGNITION_ALLOWED_LANGUAGES,
      ];
      androidIntentOptions.EXTRA_LANGUAGE_SWITCH_INITIAL_ACTIVE_DURATION_TIME_MILLIS = 15000;
    }

    ExpoSpeechRecognitionModule.start({
      lang: primaryLocale,
      interimResults: true,
      continuous: true,
      maxAlternatives: 2,
      requiresOnDeviceRecognition: onDevice,
      contextualStrings: [
        'Pause',
        'Pause suno',
        'Pause listen',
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
        intervalMillis: 100,
      },
      androidIntentOptions,
    });
  }, [dispatchListening]);

  const runPermissionsVoiceOnboarding = useCallback(async () => {
    const s = settingsRef.current;
    await requestAllPermissions(s.language, s.uiMode === 'simple');
    updateSettings({ permissionsExplained: true });
  }, [updateSettings]);

  const askAddressAsIfNeeded = useCallback(
    async (onComplete?: () => Promise<void>) => {
      const s = settingsRef.current;
      if (hasExplicitDisplayName(profileRef.current) || s.profileSetupCompleted) {
        if (onComplete) await onComplete();
        return;
      }
      pendingAfterAddressAsRef.current = onComplete ?? null;
      dialogStateRef.current = 'awaiting_address_as';
      const prompt = t('askAddressAs', { lang: s.language });
      setDialogPromptText(prompt);
      await speakCalmly(prompt, s.language);
    },
    []
  );

  const askLanguageOnceIfNeeded = useCallback(async () => {
    if (!settingsRef.current.languageAskedOnce && settingsRef.current.uiMode === 'simple') {
      dialogStateRef.current = 'awaiting_language';
      const prompt = getPrompts('hi').askLanguage;
      setDialogPromptText(prompt);
      await speakCalmly(prompt, settingsRef.current.language);
      return;
    }
    if (settingsRef.current.uiMode === 'simple') {
      await askAddressAsIfNeeded();
    }
  }, [askAddressAsIfNeeded]);

  const recalculateAndWarn = useCallback(
    async (nextEntries: TranscriptEntry[]) => {
      const session = liveSessionRef.current;
      const isRealCall = session?.mode === 'real';
      // Route lock: the first route of a real call fixes the scoring mode, so
      // speaker/earpiece toggling cannot flip caps mid-call.
      if (isRealCall && lockedOneSidedRef.current === null) {
        lockedOneSidedRef.current = audioRouteRef.current !== 'speaker';
      }
      const isOneSided = Boolean(isRealCall && lockedOneSidedRef.current);

      const baseParams = {
        entries: nextEntries,
        ignoredRuleIds: ignoredRuleIdsRef.current,
        falseAlarmPenalty: falseAlarmPenaltyRef.current,
        frozen: riskFrozenRef.current,
        previousRisk: riskScoreRef.current,
        oneSided: isOneSided,
      };
      // AI may only raise the local score, and one AI jump of 30+ points with no
      // local rule behind it is ignored.
      let llmForScore = llmResultRef.current;
      if (isRealCall && llmForScore) {
        const local = computeRiskEvaluation({ ...baseParams, llmResult: null });
        const accepted = smoothAiRisk({
          aiRisk: llmForScore.risk,
          localScore: local.finalRisk,
          localRuleMatched: local.matchedRuleIds.length > 0,
        });
        if (accepted === null) llmForScore = null;
      }
      const computedEval = computeRiskEvaluation({ ...baseParams, llmResult: llmForScore });
      let evalResult = computedEval;
      if (isRealCall) {
        // Ratchet: within one call the shown score only rises; mark safe resets it once.
        const shown = ratchetResetPendingRef.current
          ? callRatchetRef.current.resetTo(computedEval.finalRisk)
          : callRatchetRef.current.apply(computedEval.finalRisk);
        ratchetResetPendingRef.current = false;
        if (shown !== computedEval.finalRisk) {
          evalResult = {
            ...computedEval,
            finalRisk: shown,
            scamType: scamTypeRef.current !== 'none' ? scamTypeRef.current : computedEval.scamType,
            reasons: computedEval.reasons.length > 0 ? computedEval.reasons : reasonsRef.current,
          };
        }
      }

      setRiskScore(evalResult.finalRisk);
      setScamType(evalResult.scamType);
      setReasons(evalResult.reasons);
      riskScoreRef.current = evalResult.finalRisk;
      scamTypeRef.current = evalResult.scamType;
      reasonsRef.current = evalResult.reasons;

      syncLiveRiskIndicators(evalResult.finalRisk, evalResult.scamType, riskFrozenRef.current);

      if (!session || riskFrozenRef.current) return;

      const s = settingsRef.current;
      const isSimple = s.uiMode === 'simple';
      const lang = s.language;
      const prompts = getPrompts(lang);
      const shouldVibrate = isSimple || s.vibrationEnabled;
      const shouldSpeak = isSimple || s.voiceWarningsEnabled;
      const shouldSilenceAutoAlert = isSimple || s.silenceAutoAlertEnabled;

      // Immediate family alert in one-sided mode if user reads out digits after OTP or PIN mention.
      if (
        isOneSided &&
        s.familyAlertsOptIn &&
        !familyAlertSentForSessionRef.current &&
        shouldTriggerOneSidedDigitAlert(nextEntries)
      ) {
        familyAlertSentForSessionRef.current = true;
        const dispatch = await dispatchFamilyAlert({
          settings: s,
          profile: profileRef.current,
          riskScore: evalResult.finalRisk,
          scamType: evalResult.scamType,
          customMessage: t('oneSidedAlert', {
            lang,
            name: getStoredDisplayName(profileRef.current, lang),
          }),
        });
        setFamilyAlerts(loadFamilyAlerts());
        if (dispatch.status === 'queued_offline') {
          setPendingAlertCount(loadPendingFamilyAlerts().length);
        }
      }

      if (isOneSided) {
        if (
          (evalResult.finalRisk >= 70 && lastWarnTierRef.current !== 'red') ||
          (evalResult.finalRisk >= 40 && evalResult.finalRisk < 70 && lastWarnTierRef.current === 'none')
        ) {
          lastWarnTierRef.current = evalResult.finalRisk >= 70 ? 'red' : 'yellow';
          const oneSidedNotifBody =
            lang === 'hi'
              ? 'Pause: कोई OTP या PIN न बताएं। कॉल को स्पीकर पर डालें।'
              : "Pause: Don't share OTP or PIN. Put the call on speaker.";
          setLastWarningText(
            lang === 'hi'
              ? 'Speaker on kijiye — केवल आपकी आवाज़ सुनाई दे रही है। कोई OTP या PIN न बताएं।'
              : "Don't share OTP or PIN. Put the call on speaker."
          );

          if (shouldVibrate) {
            vibratePattern(ONE_SIDED_CHEEK_VIBRATION);
            triggerDangerHaptic();
          }

          showScamAlertNotification({
            title: 'Pause',
            body: oneSidedNotifBody,
            tier: evalResult.finalRisk >= 70 ? 'red' : 'yellow',
            vibrate: shouldVibrate,
            includeActions: evalResult.finalRisk >= 70,
            hangupLabel: lang === 'hi' ? 'कॉल काटने की गाइड' : 'Hang up guide',
            safeLabel: lang === 'hi' ? 'सुरक्षित है' : "It's safe",
            reportLabel: lang === 'hi' ? 'रिपोर्ट' : 'Report',
          });

          // Try speaking cleanly over the voice communication stream; vibration still fires if muted.
          speakThroughCallStream('Speaker on kijiye', lang);
        }
        return;
      }

      if (evalResult.finalRisk >= 70 && lastWarnTierRef.current !== 'red') {
        lastWarnTierRef.current = 'red';
        const warningText = isSimple
          ? `${prompts.riskRed} ${prompts.askHangUp}`
          : STANDARD_ALERTS.redBody(lang, evalResult.scamType);
        setLastWarningText(warningText);

        if (isSimple) {
          dialogStateRef.current = 'awaiting_hangup_confirm';
          setDialogPromptText(prompts.askHangUp);
        }

        if (shouldVibrate) {
          vibratePattern([0, 450, 150, 450, 150, 450]);
          triggerDangerHaptic();
        }

        showScamAlertNotification({
          title: STANDARD_ALERTS.redTitle[lang],
          body: STANDARD_ALERTS.redBody(lang, evalResult.scamType),
          tier: 'red',
          vibrate: shouldVibrate,
          includeActions: true,
          hangupLabel: lang === 'hi' ? 'कॉल काटने की गाइड' : 'Hang up guide',
          safeLabel: lang === 'hi' ? 'सुरक्षित है' : "It's safe",
          reportLabel: lang === 'hi' ? 'रिपोर्ट' : 'Report',
        });

        if (shouldSpeak) {
          await speakCalmly(prompts.riskRed, lang);
          if (isSimple) {
            await speakCalmly(prompts.askHangUp, lang);
          }
        }

        // Silence escalation: in Simple mode (or if enabled in Standard mode),
        // auto-alert at risk 85+ after 8 seconds of no response.
        if (shouldSilenceAutoAlert) {
          clearSilenceTimer();
          silenceEscalationTimerRef.current = setTimeout(async () => {
            if (!liveSessionRef.current) return;
            if (isSimple && dialogStateRef.current !== 'awaiting_hangup_confirm') return;
            if (isSimple || settingsRef.current.voiceWarningsEnabled) {
              await speakCalmly(prompts.riskRed, lang);
            }
            if (
              riskScoreRef.current >= 85 &&
              settingsRef.current.familyAlertsOptIn &&
              !familyAlertSentForSessionRef.current
            ) {
              familyAlertSentForSessionRef.current = true;
              const res = await dispatchFamilyAlert({
                settings: settingsRef.current,
                profile: profileRef.current,
                riskScore: riskScoreRef.current,
                scamType: scamTypeRef.current,
              });
              setFamilyAlerts(loadFamilyAlerts());
              if (res.status === 'queued_offline') {
                setPendingAlertCount(loadPendingFamilyAlerts().length);
              }
            }
          }, 8000);
        }
      } else if (
        evalResult.finalRisk >= 40 &&
        evalResult.finalRisk < 70 &&
        lastWarnTierRef.current === 'none'
      ) {
        lastWarnTierRef.current = 'yellow';
        const warningText = isSimple ? prompts.riskYellow : STANDARD_ALERTS.yellowBody[lang];
        setLastWarningText(warningText);

        if (shouldVibrate) {
          triggerLightHaptic();
        }

        showScamAlertNotification({
          title: STANDARD_ALERTS.yellowTitle[lang],
          body: STANDARD_ALERTS.yellowBody[lang],
          tier: 'yellow',
          vibrate: shouldVibrate,
          includeActions: false,
        });

        if (shouldSpeak) {
          await speakCalmly(prompts.riskYellow, lang);
        }
      }
    },
    [clearSilenceTimer, syncLiveRiskIndicators]
  );

  const finalizeCallSession = useCallback(
    async (opts?: { reportedTo1930?: boolean; forceFamilyAlert?: boolean }) => {
      const session = liveSessionRef.current;
      if (!session) return;
      // Clear liveSessionRef immediately so onCaptureStopped('call_ended') cannot re-enter finalizeCallSession.
      liveSessionRef.current = null;

      clearSilenceTimer();
      simulationAbortRef.current = true;
      stopAsrLoop();
      cancelScamAlertNotification();
      hideFloatingRiskBubble();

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
          profile: profileRef.current,
          riskScore: finalRisk,
          scamType: finalType,
          timestamp: endedAt,
        });
        setFamilyAlerts(loadFamilyAlerts());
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
        // Detected from transcript evidence (Devanagari / Latin mix), never the UI setting.
        languageDetected: detectLanguageEvidence(entriesRef.current.map((e) => e.text)),
        transcriptSnippetCount: entriesRef.current.length,
        transcriptExpiresAt: expiresAt,
        transcriptDeleted: false,
        reportedTo1930: Boolean(opts?.reportedTo1930),
        familyAlertSent: alertSent,
      };

      const nextSummaries = saveCallSummary(summary);
      setSummaries(nextSummaries);
      if (Platform.OS === 'android') {
        if (session.mode === 'real' && isCallOverlayVisible()) {
          showCallOverlaySummary(finalRisk, getRiskTier(finalRisk), session.id);
        } else {
          hideCallOverlay();
        }
      }

      setActiveSummary(summary);
      setLiveSession(null);
      setShowHangupArrow(false);
      setWaitingForRealCallEnd(false);
      waitingForRealCallEndRef.current = false;
      dialogStateRef.current = 'idle';
      setDialogPromptText('');
      navigate('after_call');
    },
    [clearSilenceTimer, navigate, stopAsrLoop]
  );

  const endActiveCall = useCallback(
    async (byHangupAction = false) => {
      const session = liveSessionRef.current;
      if (!session) return;
      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);
      const shouldSpeak = s.uiMode === 'simple' || s.voiceWarningsEnabled;

      clearSilenceTimer();

      if (byHangupAction && session.mode === 'real') {
        setShowHangupArrow(true);
        setWaitingForRealCallEnd(true);
        waitingForRealCallEndRef.current = true;
        setLastWarningText(prompts.pressRedButton);
        if (shouldSpeak) {
          await speakCalmly(prompts.pressRedButton, lang);
        }
        return;
      }

      if (byHangupAction && session.mode === 'simulate' && s.uiMode === 'simple') {
        await speakCalmly(prompts.fakeCallEnded, lang);
      }
      await finalizeCallSession({ forceFamilyAlert: byHangupAction });
    },
    [clearSilenceTimer, finalizeCallSession]
  );

  const markFalseAlarm = useCallback(() => {
    const s = settingsRef.current;
    const lang = s.language;
    const prompts = getPrompts(lang);
    clearSilenceTimer();
    cancelScamAlertNotification();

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

    // Prevent immediate re-trigger of yellow/red on the lowered score, while allowing future red spikes.
    const nextEval = computeRiskEvaluation({
      entries: updated,
      ignoredRuleIds: newlySafeRules,
      llmResult: llmResultRef.current,
      falseAlarmPenalty: falseAlarmPenaltyRef.current,
      frozen: riskFrozenRef.current,
      previousRisk: riskScoreRef.current,
      oneSided: Boolean(
        liveSessionRef.current?.mode === 'real' &&
          (lockedOneSidedRef.current ?? audioRouteRef.current !== 'speaker')
      ),
    });
    lastWarnTierRef.current = nextEval.finalRisk >= 70 ? 'red' : nextEval.finalRisk >= 40 ? 'yellow' : 'none';

    // Mark safe is the only way the call score may go down.
    ratchetResetPendingRef.current = true;
    void recalculateAndWarn(updated);

    if (s.uiMode === 'simple') {
      void speakCalmly(prompts.falseAlarmAck, lang);
    } else {
      const session = liveSessionRef.current;
      if (session) {
        setSafeNumberOffer({
          label: session.callerLabel || NEUTRAL_LABELS.trustedCaller[lang],
          phone: session.callerNumber || '',
        });
      }
    }
  }, [clearSilenceTimer, recalculateAndWarn]);

  const addSafeNumber = useCallback(
    (label: string, phone: string) => {
      const cleanPhone = phone.trim();
      if (!cleanPhone) return;
      const targetDigits = normalizePhoneDigits(cleanPhone);
      const filtered = settingsRef.current.safeNumbers.filter(
        (item) => normalizePhoneDigits(item.phone) !== targetDigits
      );
      const entry: SafeNumberEntry = {
        id: `safe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: label.trim() || cleanPhone,
        phone: cleanPhone,
        addedAt: Date.now(),
      };
      updateSettings({ safeNumbers: [entry, ...filtered] });
      setSafeNumberOffer(null);
    },
    [updateSettings]
  );

  const removeSafeNumber = useCallback(
    (id: string) => {
      updateSettings({
        safeNumbers: settingsRef.current.safeNumbers.filter((s) => s.id !== id),
      });
    },
    [updateSettings]
  );

  const blockNumber = useCallback(
    (phone: string) => {
      const clean = phone.trim();
      if (!clean) return;
      if (isPhoneBlocked(clean, settingsRef.current.blockedNumbers)) return;
      updateSettings({
        blockedNumbers: [clean, ...settingsRef.current.blockedNumbers],
      });
    },
    [updateSettings]
  );

  const unblockNumber = useCallback(
    (phone: string) => {
      const target = normalizePhoneDigits(phone);
      updateSettings({
        blockedNumbers: settingsRef.current.blockedNumbers.filter(
          (p) => normalizePhoneDigits(p) !== target
        ),
      });
    },
    [updateSettings]
  );

  const triggerReportFlow = useCallback(
    async (bypassConfirm = false) => {
      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);
      const target = activeSummaryRef.current;
      const masked = maskPhoneNumber(target?.callerNumber || 'unknown');

      if (!bypassConfirm && s.uiMode === 'simple') {
        dialogStateRef.current = 'awaiting_report_confirm';
        const q = prompts.reportConfirm(masked);
        setDialogPromptText(q);
        await speakCalmly(q, lang);
        return;
      }

      if (liveSessionRef.current) {
        await finalizeCallSession({ reportedTo1930: true });
      } else if (target) {
        const updated: CallSummary = { ...target, reportedTo1930: true };
        const nextList = saveCallSummary(updated);
        setSummaries(nextList);
        setActiveSummary(updated);
      }

      dialogStateRef.current = 'idle';
      setDialogPromptText('');
      navigate('report');
    },
    [finalizeCallSession, navigate]
  );

  const sendManualFamilyAlert = useCallback(async () => {
    const targetRisk = liveSessionRef.current
      ? riskScoreRef.current
      : activeSummaryRef.current?.riskScore ?? 75;
    const targetType = liveSessionRef.current
      ? scamTypeRef.current
      : activeSummaryRef.current?.scamType ?? 'fake_bank_kyc';

    const effectiveSettings: AppSettings = {
      ...settingsRef.current,
      familyAlertsOptIn: true,
    };

    const res = await dispatchFamilyAlert({
      settings: effectiveSettings,
      profile: profileRef.current,
      riskScore: targetRisk,
      scamType: targetType,
    });
    if (res.status === 'queued_offline') {
      setPendingAlertCount(loadPendingFamilyAlerts().length);
    }
    setFamilyAlerts(loadFamilyAlerts());

    if (res.status !== 'disabled') {
      if (!liveSessionRef.current && activeSummaryRef.current) {
        const updated: CallSummary = { ...activeSummaryRef.current, familyAlertSent: true };
        const nextList = saveCallSummary(updated);
        setSummaries(nextList);
        setActiveSummary(updated);
      }
      familyAlertSentForSessionRef.current = true;
    }
    return res;
  }, []);

  const shareWarningWithFamily = useCallback(async (summary?: CallSummary | null) => {
    const s = settingsRef.current;
    const target = summary ?? activeSummaryRef.current;
    const risk = target?.riskScore ?? riskScoreRef.current ?? 75;
    const type = target?.scamType ?? scamTypeRef.current ?? 'fake_bank_kyc';
    const typeLabel = SCAM_TYPE_LABELS[type][s.language];
    const message = t('shareWarning', {
      lang: s.language,
      name: getStoredDisplayName(profileRef.current, s.language),
      scamType: typeLabel,
      risk,
    });

    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: 'Pause Safety Alert', text: message });
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(message);
          return;
        }
      }
      await Share.share({ message });
    } catch {
      await openWhatsAppFamilyFallback(s.familyContactPhone, message);
    }
  }, []);

  const pickContactForFamily = useCallback(async (): Promise<TrustedContact | null> => {
    const picked = await pickPhoneContact();
    if (!picked || !picked.phone) return null;
    const contact: TrustedContact = {
      id: `contact_${Date.now()}`,
      name: picked.name || NEUTRAL_LABELS.familyContact[settingsRef.current.language],
      relation: 'Other',
      phone: picked.phone,
    };
    const nextContacts = saveContact(contact);
    setContacts(nextContacts);
    updateSettings({
      familyContactName: contact.name,
      familyContactPhone: contact.phone,
      familyAlertsOptIn: true,
    });
    return contact;
  }, [updateSettings]);

  const explainLatestCallAloud = useCallback(async () => {
    const target = activeSummaryRef.current;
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
  }, []);

  const analyzeSmsText = useCallback(async (text: string, fromShareIntent = false) => {
    const clean = text.trim();
    if (!clean) return;
    const s = settingsRef.current;
    const lang = s.language;
    const prompts = getPrompts(lang);

    const local = evaluateSmsLocally(clean);
    let finalRisk = local.ruleScore;
    let finalType = local.scamType;
    let finalReasons = [...local.reasons];

    const hasRemoteAiEndpoint = Boolean(s.workerUrl.trim()) || Platform.OS === 'web';
    if (isOnlineRef.current && hasRemoteAiEndpoint) {
      const detailed = await analyzeWithWorkerWithStatus({
        workerUrl: s.workerUrl,
        transcript: clean,
        source: 'sms',
        userLanguage: lang,
      });
      if (detailed.keyNotSet) {
        setAiKeyNotSetBanner(true);
      } else if (detailed.result) {
        setAiKeyNotSetBanner(false);
        finalRisk = Math.max(local.ruleScore, detailed.result.risk);
        if (detailed.result.scam_type !== 'none') finalType = detailed.result.scam_type;
        finalReasons = Array.from(new Set([...local.reasons, ...detailed.result.reasons])).slice(0, 4);
      }
    }

    const spokenVerdict =
      finalRisk >= 40
        ? prompts.smsRisky(finalRisk, finalReasons[0] ?? '')
        : prompts.smsSafe(finalRisk);
    const oneLineVerdict = buildOneLineSmsVerdict(lang, finalRisk, finalType, finalReasons);

    setSmsAnalysis({
      text: clean,
      riskScore: finalRisk,
      scamType: finalType,
      reasons: finalReasons,
      spokenVerdict,
      oneLineVerdict,
      checkedAt: Date.now(),
      fromShareIntent,
    });
    navigate('sms_check');

    if (s.uiMode === 'simple' || s.voiceWarningsEnabled) {
      await speakCalmly(spokenVerdict, lang);
    }
  }, [navigate]);

  const resetCallBuffers = useCallback((session: LiveCallSession) => {
    callRatchetRef.current = createRiskRatchet();
    ratchetResetPendingRef.current = false;
    interimConfirmerRef.current = createInterimRuleConfirmer();
    lockedOneSidedRef.current = null;
    inCallGateRef.current = createInCallCommandGate();
    setInCallPendingCommand(null);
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
    callDbSamplesRef.current = { startedAt: null, count: 0, minDb: 0, maxDb: -90 };
    callActiveSinceRef.current = Date.now();
    waitingForRealCallEndRef.current = false;
    accessibilityCaptureActiveRef.current = false;

    setLiveSession(session);
    liveSessionRef.current = session;
    setEntries([]);
    entriesRef.current = [];
    setInterimTranscript('');
    setRiskScore(0);
    riskScoreRef.current = 0;
    setScamType('none');
    scamTypeRef.current = 'none';
    setReasons([]);
    reasonsRef.current = [];
    setLastWarningText('');
    setRiskFrozen(false);
    riskFrozenRef.current = false;
    setMicBlockedDuringCall(false);
    setLowConfidenceWarning(false);
    setSttFallbackBanner('');
    setActiveSttEngine('on_device');
    setAccessibilityCaptureActive(false);
    setShowHangupArrow(false);
    setWaitingForRealCallEnd(false);
    setSafeNumberOffer(null);
    setDialogPromptText('');
    dialogStateRef.current = 'idle';
  }, []);

  const sleepSarvamChunk = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        cancelSarvamSleep();
        sarvamSleepResolveRef.current = resolve;
        sarvamSleepTimerRef.current = setTimeout(() => {
          sarvamSleepTimerRef.current = null;
          sarvamSleepResolveRef.current = null;
          resolve();
        }, ms);
      }),
    [cancelSarvamSleep]
  );

  const triggerSarvamFallbackToOnDevice = useCallback(
    (reason: SttFallbackReason) => {
      if (!sarvamActiveForCallRef.current) return;
      void stopSarvamChunkLoop();
      setSttFallbackBanner(buildSarvamFallbackMessage(settingsRef.current.language, reason));
      if (liveSessionRef.current?.mode === 'real') {
        startAsrSession(false);
      }
    },
    [startAsrSession, stopSarvamChunkLoop]
  );

  const processSarvamAudioChunk = useCallback(
    async (chunkUri: string, loopToken: number) => {
      try {
        const res = await transcribeAudioChunkWithWorker({
          workerUrl: settingsRef.current.workerUrl,
          audioUri: chunkUri,
          timeoutMs: SARVAM_CHUNK_CONFIG.sttTimeoutMs,
        });

        if (sarvamLoopAbortRef.current || sarvamLoopTokenRef.current !== loopToken) {
          return;
        }

        if (!res.ok) {
          triggerSarvamFallbackToOnDevice(res.reason);
          return;
        }

        // Chunks deliberately overlap by ~1 s; drop the repeated tail before scoring.
        const previousText = entriesRef.current[entriesRef.current.length - 1]?.text ?? '';
        const freshTranscript = dedupeOverlappingTranscript(previousText, res.transcript ?? '');

        if (
          freshTranscript &&
          liveSessionRef.current?.mode === 'real' &&
          !selfEchoGuard.shouldIgnore(freshTranscript)
        ) {
          // In-call gate only (never a wake-word toggle); the text is still scored.
          if (handleUserVoiceUtteranceRef.current) {
            void handleUserVoiceUtteranceRef.current(freshTranscript, 0.92);
          }

          const matches = matchRulesInText(freshTranscript, ignoredRuleIdsRef.current);
          const entry: TranscriptEntry = {
            id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: Date.now(),
            text: freshTranscript,
            confidence: 0.92,
            isFinal: true,
            matchedRuleIds: matches.map((m) => m.id),
            markedSafe: false,
          };
          const nextEntries = [...entriesRef.current, entry];
          entriesRef.current = nextEntries;
          setEntries(nextEntries);
          await recalculateAndWarn(nextEntries);
        }
      } finally {
        // Delete each audio chunk immediately after upload (zero audio stored).
        deleteLocalFile(chunkUri);
      }
    },
    [recalculateAndWarn, triggerSarvamFallbackToOnDevice]
  );

  const runSarvamChunkLoop = useCallback(async () => {
    const loopToken = ++sarvamLoopTokenRef.current;
    sarvamLoopAbortRef.current = false;
    sarvamActiveForCallRef.current = true;
    setActiveSttEngine('sarvam');
    setIsListeningMic(true);
    dispatchListening({ type: 'mic_open', now: Date.now() });
    startListeningLevelMonitor();
    ensureForegroundListeningService();

    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });

      const chunkSecs =
        Math.min(SARVAM_CHUNK_CONFIG.chunkDurationMs, SARVAM_CHUNK_CONFIG.maxDurationMs) / 1000;

      while (
        !sarvamLoopAbortRef.current &&
        sarvamLoopTokenRef.current === loopToken &&
        sarvamActiveForCallRef.current &&
        liveSessionRef.current?.mode === 'real'
      ) {
        const recorder = sarvamRecorderRef.current;
        await recorder.prepareToRecordAsync(SARVAM_RECORDING_OPTIONS);
        if (
          sarvamLoopAbortRef.current ||
          sarvamLoopTokenRef.current !== loopToken ||
          !sarvamActiveForCallRef.current
        ) {
          break;
        }

        recorder.record({ forDuration: chunkSecs });
        await sleepSarvamChunk(SARVAM_CHUNK_CONFIG.chunkDurationMs);

        try {
          if (recorder.isRecording) {
            await recorder.stop();
          }
        } catch {}

        const chunkUri = recorder.uri;
        if (
          sarvamLoopAbortRef.current ||
          sarvamLoopTokenRef.current !== loopToken ||
          !sarvamActiveForCallRef.current
        ) {
          if (chunkUri) deleteLocalFile(chunkUri);
          break;
        }

        if (chunkUri) {
          void processSarvamAudioChunk(chunkUri, loopToken);
        }
      }
    } catch {
      const residualUri = sarvamRecorderRef.current?.uri;
      if (residualUri) {
        deleteLocalFile(residualUri);
      }
      if (!sarvamLoopAbortRef.current && sarvamActiveForCallRef.current) {
        triggerSarvamFallbackToOnDevice('unavailable');
      }
    }
  }, [
    dispatchListening,
    ensureForegroundListeningService,
    processSarvamAudioChunk,
    sleepSarvamChunk,
    startListeningLevelMonitor,
    triggerSarvamFallbackToOnDevice,
  ]);

  const appendRealCallTranscript = useCallback(
    async (transcriptText: string, confidence = 0.9, altTranscript?: string) => {
      const clean = transcriptText.trim();
      if (!clean || liveSessionRef.current?.mode !== 'real') return;
      if (selfEchoGuard.shouldIgnore(`${clean} ${altTranscript ?? ''}`)) return;

      // In-call gate only (never a wake-word toggle); the text is still scored.
      if (handleUserVoiceUtteranceRef.current) {
        void handleUserVoiceUtteranceRef.current(clean, confidence);
      }

      const isOneSided = Boolean(lockedOneSidedRef.current ?? audioRouteRef.current !== 'speaker');
      const alt = altTranscript?.trim();
      // Union both Vosk models' matches; either model catching the phrase counts.
      const matches = matchRulesInTexts(
        alt ? [clean, alt] : [clean],
        ignoredRuleIdsRef.current,
        isOneSided
      );
      const entry: TranscriptEntry = {
        id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        text: clean,
        altText: alt && alt !== clean ? alt : undefined,
        confidence,
        isFinal: true,
        matchedRuleIds: matches.map((m) => m.id),
        markedSafe: false,
      };
      const nextEntries = [...entriesRef.current, entry];
      entriesRef.current = nextEntries;
      setEntries(nextEntries);
      await recalculateAndWarn(nextEntries);
    },
    [recalculateAndWarn]
  );

  const processAccessibilityWavChunk = useCallback(
    async (wavPath: string) => {
      try {
        if (liveSessionRef.current?.mode !== 'real' || !accessibilityCaptureActiveRef.current) {
          return;
        }
        const s = settingsRef.current;
        const preferred = selectRealCallChunkEngine({
          isOnline: isOnlineRef.current,
          workerUrl: s.workerUrl,
          preferOffline: s.preferOnDeviceStt,
        });

        let transcript = '';
        let altTranscript = '';
        if (preferred === 'sarvam') {
          const cloudRes = await transcribeAudioChunkWithWorker({
            workerUrl: s.workerUrl,
            audioUri: wavPath,
            timeoutMs: SARVAM_CHUNK_CONFIG.sttTimeoutMs,
          });
          if (cloudRes.ok) {
            setActiveSttEngine('sarvam');
            transcript = cloudRes.transcript;
          } else {
            // Fall back cleanly to offline Vosk Hindi / Indian English models when online Sarvam fails.
            // Offline Vosk runs both hi + en-in models on the same chunk.
            const offline = await transcribeChunkOffline(wavPath, 'en');
            setActiveSttEngine('vosk');
            setSttFallbackBanner(
              s.language === 'hi'
                ? 'Sarvam उपलब्ध नहीं — ऑफ़लाइन Vosk पहचान चालू है।'
                : 'Sarvam unavailable — using offline Vosk speech recognition.'
            );
            transcript = offline.transcript;
            altTranscript = offline.altTranscript ?? '';
          }
        } else {
          const offline = await transcribeChunkOffline(wavPath, 'en');
          setActiveSttEngine('vosk');
          transcript = offline.transcript;
          altTranscript = offline.altTranscript ?? '';
        }

        if (transcript || altTranscript) {
          // Native chunks carry ~1 s overlap for Sarvam; remove the repeated tail so
          // the same OTP/urgency phrase is not scored twice.
          const previousText = entriesRef.current[entriesRef.current.length - 1]?.text ?? '';
          const freshPrimary = dedupeOverlappingTranscript(previousText, transcript || altTranscript);
          const freshAlt =
            transcript && altTranscript
              ? dedupeOverlappingTranscript(previousText, altTranscript)
              : altTranscript;
          if (freshPrimary || freshAlt) {
            await appendRealCallTranscript(freshPrimary || freshAlt, 0.9, freshAlt);
          }
        }
      } finally {
        // Delete every cached WAV chunk immediately after transcription (never retain audio).
        deleteChunkFile(wavPath);
      }
    },
    [appendRealCallTranscript]
  );

  const beginAccessibilityCapture = useCallback(() => {
    if (activeOverlaySession()) {
      // The background overlay session already owns call audio; two owners would
      // silently suppress each other.
      return false;
    }
    // Google SpeechRecognizer gets silenced during cellular calls on Android 10+;
    // stop any ordinary ASR / expo-audio loop before starting Accessibility AudioRecord.
    keepAsrAliveRef.current = false;
    if (asrRestartTimerRef.current) {
      clearTimeout(asrRestartTimerRef.current);
      asrRestartTimerRef.current = null;
    }
    void stopSarvamChunkLoop();
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {}

    ensureForegroundListeningService();
    callDbSamplesRef.current = {
      startedAt: Date.now(),
      count: 0,
      minDb: 0,
      maxDb: -90,
    };

    const started = startCapture();
    if (!started) {
      return false;
    }

    accessibilityCaptureActiveRef.current = true;
    setAccessibilityCaptureActive(true);
    setIsListeningMic(true);
    dispatchListening({ type: 'mic_open', now: Date.now() });
    startListeningLevelMonitor();
    setActiveSttEngine(
      selectRealCallChunkEngine({
        isOnline: isOnlineRef.current,
        workerUrl: settingsRef.current.workerUrl,
        preferOffline: settingsRef.current.preferOnDeviceStt,
      })
    );
    // Never fail silently: say when an offline model is missing (the call below also
    // starts the download if the APK was built without bundled models).
    void ensureVoskModelsReady().then((status) => {
      if (status.hiReady && status.enInReady) return;
      const lang = settingsRef.current.language;
      const missing = !status.hiReady
        ? lang === 'hi'
          ? 'ऑफ़लाइन हिंदी मॉडल इंस्टॉल नहीं है'
          : 'Offline Hindi model not installed'
        : lang === 'hi'
          ? 'ऑफ़लाइन English मॉडल इंस्टॉल नहीं है'
          : 'Offline English model not installed';
      setSttFallbackBanner(
        lang === 'hi'
          ? `${missing}। इंटरनेट चालू करके Settings → "ऑफ़लाइन मॉडल डाउनलोड करें" दबाएँ।`
          : `${missing}. Connect to the internet and tap Settings → "Download offline models".`
      );
    });
    return true;
  }, [
    dispatchListening,
    ensureForegroundListeningService,
    startListeningLevelMonitor,
    stopSarvamChunkLoop,
  ]);

  const startRealGuardCall = useCallback(
    async (opts?: { silent?: boolean; userInitiated?: boolean }) => {
      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);
      const isSimple = s.uiMode === 'simple';
      if (Platform.OS === 'android' && activeOverlaySession()) return;
      const perms = await requestAllPermissions(lang, isSimple && !opts?.silent);
      if (!perms.mic) return;

      const snap = getCallAudioSnapshot();
      const recentScreened =
        lastUnknownCallerRef.current && Date.now() - lastUnknownCallerRef.current.timestamp < 90_000
          ? lastUnknownCallerRef.current.number
          : '';
      const isRealVoiceCall =
        snap.callState === 'offhook' ||
        snap.audioMode === 'IN_CALL' ||
        snap.audioMode === 'IN_COMMUNICATION';
      const initialRoute: AudioRoute = isRealVoiceCall
        ? snap.isSpeakerphoneOn
          ? 'speaker'
          : getAudioRoute()
        : 'speaker';

      const session: LiveCallSession = {
        id: `call_${Date.now()}`,
        mode: 'real',
        startedAt: Date.now(),
        callerLabel:
          isRealVoiceCall
            ? lang === 'hi'
              ? 'चालू फ़ोन कॉल'
              : 'Active Phone Call'
            : lang === 'hi'
              ? 'लाइव स्पीकर मॉनिटर'
              : 'Live Speaker Monitor',
        callerNumber: recentScreened || 'Unknown',
      };

      resetCallBuffers(session);
      audioRouteRef.current = initialRoute;
      setAudioRoute(initialRoute);
      const lastIncoming = getLastIncomingCallInfo();
      const recentlyKnownContact =
        lastIncoming.isKnown &&
        lastIncoming.timestamp > 0 &&
        Date.now() - lastIncoming.timestamp < 120_000;
      const showOverlayForCall =
        s.showCallOverlay &&
        isRealVoiceCall &&
        (opts?.userInitiated !== false || (!isPhoneInSafeNumbers(lastIncoming.number, s.safeNumbers) &&
          (!s.overlayOnlyUnknown || (lastIncoming.timestamp > 0 && !recentlyKnownContact))));
      if (Platform.OS === 'android' && showOverlayForCall) {
        showCallOverlay({
          callerLabel: session.callerLabel,
          callerNumber: session.callerNumber,
          riskScore: 0,
          tier: 'safe',
          scamTypeLabel: '',
          topReason: '',
          route: initialRoute,
          expanded: false,
        });
      }
      if (isRealVoiceCall) {
        startRouteMonitor();
      }
      updateSettings({ pauseEnabled: true });
      navigate('live_call');

      // Never speak a listening cue while a real call is live: the caller
      // would hear it and a scammer would be tipped off. Outside a call the
      // start tone + light tap confirm that the speaker monitor is live.
      if (!isRealVoiceCall) {
        triggerLightHaptic();
        playStartEarcon();
      }
      if (!opts?.silent && !isRealVoiceCall && (isSimple || s.voiceWarningsEnabled)) {
        await speakCalmly(prompts.startListening, lang);
      }

      const accEnabled = isServiceEnabled();
      setAccessibilityEnabled(accEnabled);

      if (isRealVoiceCall && accEnabled) {
        beginAccessibilityCapture();
      } else {
        if (isRealVoiceCall && !accEnabled) {
          setSttFallbackBanner(
            lang === 'hi'
              ? 'Android 10+ में कॉल ऑडियो के लिए Accessibility सेवा आवश्यक है।'
              : 'Enable Pause Accessibility service so Android shares call audio.'
          );
        }
        if (canUseSarvamStt(s, isOnlineRef.current)) {
          void runSarvamChunkLoop();
        } else {
          startAsrSession(true);
        }
      }
      syncLiveRiskIndicators(0, 'none', false);
    },
    [
      beginAccessibilityCapture,
      navigate,
      resetCallBuffers,
      runSarvamChunkLoop,
      startAsrSession,
      syncLiveRiskIndicators,
      updateSettings,
    ]
  );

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
      navigate('live_call');
      syncLiveRiskIndicators(0, 'none', false);

      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);
      if (s.uiMode === 'simple' || s.voiceWarningsEnabled) {
        await speakCalmly(prompts.startListening, lang);
      }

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
        if (Platform.OS === 'web' && nextEntries.length === 2 && isOnlineRef.current) {
          void analyzeWithWorkerWithStatus({
            workerUrl: settingsRef.current.workerUrl,
            transcript: nextEntries.map((e) => e.text).join(' '),
            source: 'call',
            userLanguage: settingsRef.current.language,
          }).then((detailed) => {
            if (detailed.keyNotSet) {
              setAiKeyNotSetBanner(true);
            } else if (detailed.result) {
              setAiKeyNotSetBanner(false);
              llmResultRef.current = detailed.result;
              void recalculateAndWarn(entriesRef.current);
            }
          });
        }
        await recalculateAndWarn(nextEntries);
      }

      if (!simulationAbortRef.current && liveSessionRef.current && riskScoreRef.current < 40) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!simulationAbortRef.current && liveSessionRef.current) {
          await finalizeCallSession();
        }
      }
    },
    [
      finalizeCallSession,
      navigate,
      recalculateAndWarn,
      resetCallBuffers,
      stopAsrLoop,
      syncLiveRiskIndicators,
    ]
  );

  const executeIntent = useCallback(
    async (intent: VoiceCommandIntent, spokenText: string, match?: FuzzyCommandMatch) => {
      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);
      const isSimple = s.uiMode === 'simple';
      missCountRef.current = 0;
      playCommandChime();
      setLastHeardCommand(spokenText);

      switch (intent) {
        case 'setup_family_alert': {
          if (isSimple) {
            const rel = match?.relation ?? 'Other';
            draftContactRef.current = { name: '', relation: rel, phone: '' };
            dialogStateRef.current = 'awaiting_family_name';
            const askPrompt = match?.relation
              ? t('askFamilyNameForRelation', {
                  lang,
                  relation:
                    lang === 'hi'
                      ? (match.relationPromptHi ?? rel.toLowerCase())
                      : (match.relationPromptEn ?? rel.toLowerCase()),
                })
              : t('askFamilyNameGeneric', { lang });
            setDialogPromptText(askPrompt);
            await speakCalmly(askPrompt, lang);
          } else {
            navigate('family_mode');
          }
          break;
        }
        case 'suno': {
          await startRealGuardCall({ silent: !isSimple, userInitiated: true });
          break;
        }
        case 'kaat_do': {
          await endActiveCall(true);
          break;
        }
        case 'report_karo': {
          await triggerReportFlow(!isSimple);
          break;
        }
        case 'asli_tha': {
          if (liveSessionRef.current) {
            await finalizeCallSession();
          }
          if (isSimple) {
            await explainLatestCallAloud();
          }
          break;
        }
        case 'ye_asli_hai': {
          markFalseAlarm();
          break;
        }
        case 'ruk_jao': {
          stopAsrLoop();
          updateSettings({ pauseEnabled: false });
          if (isSimple) {
            await speakCalmly(prompts.pausedListening, lang);
          }
          break;
        }
        case 'band_karo': {
          if (liveSessionRef.current) {
            await finalizeCallSession();
          } else {
            stopAsrLoop();
            if (isSimple) {
              await speakCalmly(prompts.stoppedListening, lang);
            }
          }
          break;
        }
        case 'sms_check': {
          navigate('sms_check');
          if (isSimple) {
            const msg =
              lang === 'hi'
                ? 'Kripya SMS text paste karein ya share karein.'
                : 'Please paste or share the SMS text to check.';
            setDialogPromptText(msg);
            await speakCalmly(msg, lang);
          }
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

  /** Tap on the in-call confirm button: runs the pending "Kaat do" / "Ye asli hai". */
  const confirmInCallCommand = useCallback(async () => {
    const intent = inCallGateRef.current.confirmByTap();
    setInCallPendingCommand(null);
    if (intent) await executeIntent(intent, intent === 'kaat_do' ? 'kaat do' : 'ye asli hai');
  }, [executeIntent]);

  const cancelInCallCommand = useCallback(() => {
    inCallGateRef.current.confirmByTap();
    setInCallPendingCommand(null);
  }, []);

  const handleUserVoiceUtterance = useCallback(
    async (rawText: string, asrConfidence: number) => {
      const text = rawText.trim();
      if (!text) return;

      // During a real call the audio carries the caller too. Wake-word toggles
      // (suno / ruk jao / band karo) never act from call audio: protection on/off is
      // button-only. Only exact "Kaat do" / "Ye asli hai" pass, after a confirmation.
      if (liveSessionRef.current?.mode === 'real') {
        if (selfEchoGuard.shouldIgnore(text)) return;
        const gate = inCallGateRef.current.handle({
          text,
          isFinal: true,
          confidence: asrConfidence,
        });
        if (gate.action === 'confirm') {
          vibratePattern([0, 120, 80, 120]);
          setInCallPendingCommand(gate.intent);
        } else if (gate.action === 'execute') {
          setInCallPendingCommand(null);
          await executeIntent(gate.intent, text);
        }
        return;
      }

      const s = settingsRef.current;
      const isSimple = s.uiMode === 'simple';
      const lang = s.language;
      const prompts = getPrompts(lang);
      const state = dialogStateRef.current;

      // 1. Handle multi-turn interactive prompts (Simple mode voice dialogs).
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
        await askAddressAsIfNeeded();
        return;
      }

      if (state === 'awaiting_address_as') {
        const cleaned = text.replace(/\b(naam|name|hai|is|bulate hain|call me)\b/gi, '').trim();
        const isNameOnly = /\b(name only|keval naam|sirf naam|skip)\b/i.test(text);
        updateProfile({ addressAs: isNameOnly ? '' : cleaned });
        dialogStateRef.current = 'idle';
        setDialogPromptText('');
        playCommandChime();
        const pendingCallback = pendingAfterAddressAsRef.current;
        pendingAfterAddressAsRef.current = null;
        if (pendingCallback) {
          await pendingCallback();
        } else {
          const confirmMsg =
            lang === 'hi'
              ? 'Theek hai, maine aapki pehchan save kar li hai.'
              : 'Okay, saved how your family addresses you.';
          await speakCalmly(confirmMsg, lang);
        }
        return;
      }

      if (state === 'awaiting_family_name') {
        const cleanedName = extractCleanContactName(text);
        if (!cleanedName) {
          const reAsk = t('blankContactPrompt', { lang });
          setDialogPromptText(reAsk);
          await speakCalmly(reAsk, lang);
          return;
        }
        const matched = contacts.find(
          (c) => c.name.toLowerCase() === cleanedName.toLowerCase()
        );
        if (matched && matched.phone) {
          draftContactRef.current = {
            name: matched.name,
            relation: matched.relation || draftContactRef.current.relation,
            phone: matched.phone,
          };
          dialogStateRef.current = 'awaiting_family_confirm';
          const q = prompts.confirmContact(matched.name, maskPhoneNumber(matched.phone));
          setDialogPromptText(q);
          playCommandChime();
          await speakCalmly(q, lang);
        } else {
          draftContactRef.current = {
            name: cleanedName,
            relation: draftContactRef.current.relation || 'Other',
            phone: '',
          };
          dialogStateRef.current = 'awaiting_family_number';
          const askNum = t('askNumberForName', { lang, name: cleanedName });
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
          const { name, relation, phone } = draftContactRef.current;
          const cleanContactName = name.trim();
          if (!cleanContactName) {
            dialogStateRef.current = 'awaiting_family_name';
            const askAgain = t('blankContactPrompt', { lang });
            setDialogPromptText(askAgain);
            await speakCalmly(askAgain, lang);
            return;
          }
          const nextContacts = saveContact({
            id: `contact_${Date.now()}`,
            name: cleanContactName,
            relation: relation || 'Other',
            phone,
          });
          setContacts(nextContacts);
          const code = settingsRef.current.pairingCode || generateSixDigitPairingCode();
          updateSettings({
            familyContactName: cleanContactName,
            familyContactRelation: relation || 'Other',
            familyContactPhone: phone,
            familyAlertsOptIn: true,
            pairingCode: code,
          });
          dialogStateRef.current = 'idle';
          playCommandChime();

          const finishPairingAnnouncement = async () => {
            if (settingsRef.current.workerUrl.trim()) {
              void registerPairingCodeOnWorker(
                settingsRef.current.workerUrl,
                code,
                getStoredDisplayName(profileRef.current, lang)
              );
            }
            const spaced = code.split('').join(' ');
            const spokenCode = prompts.pairingCodeSpoken(spaced);
            setDialogPromptText(spokenCode);
            await speakCalmly(spokenCode, lang);
          };

          if (!hasExplicitDisplayName(profileRef.current)) {
            await askAddressAsIfNeeded(finishPairingAnnouncement);
            return;
          }
          await finishPairingAnnouncement();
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
          await executeIntent(pending.intent, pending.label, pending.match);
          return;
        }
        if (cmdMatch?.intent === 'confirm_no') {
          dialogStateRef.current = 'idle';
          pendingFuzzyIntentRef.current = null;
          missCountRef.current += 1;
          if (isSimple && missCountRef.current >= 2) {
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
        if (wake.startsWithWakeWord && isSimple) {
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

      // In Standard mode, execute low-confidence voice commands only if >= 0.7 or ignore;
      // in Simple mode, confirm fuzzy match below 0.7 aloud.
      if (match.needsConfirmation) {
        if (isSimple) {
          dialogStateRef.current = 'awaiting_fuzzy_confirm';
          pendingFuzzyIntentRef.current = { intent: match.intent, label: match.label, match };
          const q = prompts.fuzzyConfirm(match.label);
          setDialogPromptText(q);
          await speakCalmly(q, lang);
        } else {
          setLowConfidenceWarning(true);
        }
        return;
      }

      await executeIntent(match.intent, match.label, match);
    },
    [
      askAddressAsIfNeeded,
      askLanguageOnceIfNeeded,
      clearSilenceTimer,
      contacts,
      endActiveCall,
      executeIntent,
      markFalseAlarm,
      triggerReportFlow,
      updateProfile,
      updateSettings,
    ]
  );
  handleUserVoiceUtteranceRef.current = handleUserVoiceUtterance;

  // Speech recognition event hooks
  useSpeechRecognitionEvent('start', () => {
    console.log('[WAKE] recognizer started (mic open)');
    setIsListeningMic(true);
    dispatchListening({ type: 'mic_open', now: Date.now() });
    startListeningLevelMonitor();
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    const val = typeof event.value === 'number' ? event.value : -2;
    // Android reports roughly -2 (silence) .. 10 (loud). Log once a second, refresh
    // the dev line at most 4x a second.
    const level = Math.max(0, Math.min(1, (val + 2) / 12));
    const now = Date.now();
    const w = wakeLevelRef.current;
    w.last = level;
    if (now - w.loggedAt >= 1000) {
      w.loggedAt = now;
      console.log(`[WAKE] input level=${val.toFixed(1)} (${level.toFixed(2)})`);
    }
    if (now - w.uiAt >= 250) {
      w.uiAt = now;
      setWakeDebug((prev) => (Math.abs(prev.level - level) < 0.02 ? prev : { ...prev, level }));
    }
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
        dispatchListening({
          type: 'cant_hear',
          reason: 'hardware_silenced',
          now: Date.now(),
        });
        if (settingsRef.current.uiMode === 'simple') {
          const lang = settingsRef.current.language;
          void speakCalmly(getPrompts(lang).micBlocked, lang);
        }
      }
    }
  });

  useSpeechRecognitionEvent('result', (event) => {
    const top = event.results[0];
    if (!top) return;
    const text = top.transcript.trim();
    const confidence = typeof top.confidence === 'number' ? top.confidence : 0.85;

    console.log(
      `[WAKE] heard ${event.isFinal ? 'final' : 'interim'} conf=${confidence.toFixed(2)} text="${text}"`
    );
    if (text) {
      setWakeDebug((prev) => (prev.heard === text ? prev : { ...prev, heard: text }));
      setWakeNoSpeechHint(false);
      if (wakeNoSpeechTimerRef.current) {
        clearTimeout(wakeNoSpeechTimerRef.current);
        wakeNoSpeechTimerRef.current = null;
      }
    }

    // Half-duplex: drop anything heard while Pause speaks (and 700 ms after), or that
    // repeats a line Pause spoke in the last 10 s.
    if (text && selfEchoGuard.shouldIgnore(text)) {
      console.log('[WAKE] matcher skipped: Pause own voice');
      return;
    }

    // Home screen (no call): "Pause suno" / "Pause listen" starts protection as soon as
    // it is heard, on an interim result too, so the user does not wait for silence.
    if (!liveSessionRef.current && dialogStateRef.current === 'idle' && text) {
      const wake = matchWakePhrase(text);
      // A lone "pause" / "listen" may be the start of another command ("Pause, report
      // karo"), so it only counts once the result is final.
      const loneWord = wake.normalized.split(' ').length === 1;
      console.log(`[WAKE] matcher result=${wake.kind} normalized="${wake.normalized}"`);
      if (wake.matched && (event.isFinal || !loneWord)) {
        const now = Date.now();
        if (now - lastWakeAtRef.current > 3000) {
          lastWakeAtRef.current = now;
          setLastHeardCommand(text);
          // Release the command recognizer before the call session opens its own capture.
          stopAsrLoop();
          setTimeout(() => {
            void executeIntent('suno', text);
          }, 350);
        }
        return;
      }
    }

    // Low-confidence & noise detector during active listening.
    if (liveSessionRef.current?.mode === 'real') {
      if (confidence >= 0 && confidence < 0.65) {
        setLowConfidenceWarning(true);
      } else if (confidence >= 0.7) {
        setLowConfidenceWarning(false);
      }

      if (confidence >= 0 && confidence < 0.5) {
        if (lowConfSinceRef.current === null) {
          lowConfSinceRef.current = Date.now();
        } else if (Date.now() - lowConfSinceRef.current >= 10000) {
          setRiskFrozen(true);
          riskFrozenRef.current = true;
          syncLiveRiskIndicators(riskScoreRef.current, scamTypeRef.current, true);
          if (!noiseSpokenRef.current) {
            noiseSpokenRef.current = true;
            if (settingsRef.current.uiMode === 'simple') {
              const lang = settingsRef.current.language;
              void speakCalmly(getPrompts(lang).noiseWarning, lang);
            }
          }
        }
      } else if (confidence >= 0.5) {
        lowConfSinceRef.current = null;
        noiseSpokenRef.current = false;
        if (riskFrozenRef.current) {
          setRiskFrozen(false);
          riskFrozenRef.current = false;
          syncLiveRiskIndicators(riskScoreRef.current, scamTypeRef.current, false);
        }
      }
    }

    if (!event.isFinal) {
      if (liveSessionRef.current?.mode === 'real') {
        const isOneSided = Boolean(lockedOneSidedRef.current ?? audioRouteRef.current !== 'speaker');
        setInterimTranscript(text);
        const interimRuleIds = matchRulesInText(text, ignoredRuleIdsRef.current, isOneSided).map(
          (m) => m.id
        );
        // One misheard interim word must not spike the score: an interim rule counts
        // only after it shows up in two consecutive interims. Low-confidence text never scores.
        const scoredIds = new Set(entriesRef.current.flatMap((e) => e.matchedRuleIds));
        const newIds = interimRuleIds.filter((id) => !scoredIds.has(id));
        const confirmed = interimConfirmerRef.current.confirm(newIds);
        if (newIds.length > 0 && confirmed.length === newIds.length && !(confidence >= 0 && confidence < 0.4)) {
          const previewEntry: TranscriptEntry = {
            id: 'interim',
            timestamp: Date.now(),
            text,
            confidence,
            isFinal: false,
            matchedRuleIds: interimRuleIds,
            markedSafe: false,
          };
          void recalculateAndWarn([...entriesRef.current, previewEntry]);
        }
      }
      return;
    }

    setInterimTranscript('');
    interimConfirmerRef.current.reset();
    if (!text) return;

    dispatchListening({ type: 'final_text', now: Date.now() });
    setTimeout(() => {
      dispatchListening({ type: 'processing_done', now: Date.now() });
    }, 900);

    if (liveSessionRef.current?.mode === 'real') {
      // Call audio: commands go through the in-call gate only, and the text is still scored.
      void handleUserVoiceUtterance(text, confidence);
      if (confidence >= 0 && confidence < 0.4) return;
    }

    const wake = parseWakeWordStart(text);
    const awaitingReply = dialogStateRef.current !== 'idle';
    const userCmd =
      wake.startsWithWakeWord || awaitingReply
        ? matchVoiceCommand(wake.remainder || text, confidence)
        : null;

    if (
      liveSessionRef.current?.mode !== 'real' &&
      (wake.startsWithWakeWord || (awaitingReply && userCmd))
    ) {
      void handleUserVoiceUtterance(text, confidence);
      return;
    }

    if (liveSessionRef.current?.mode === 'real') {
      const isOneSided = Boolean(lockedOneSidedRef.current ?? audioRouteRef.current !== 'speaker');
      const matches = matchRulesInText(text, ignoredRuleIdsRef.current, isOneSided);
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

    void handleUserVoiceUtterance(text, confidence);
  });

  useSpeechRecognitionEvent('error', (event) => {
    console.log(`[WAKE] recognizer error=${event.error} message=${event.message ?? ''}`);
    // "Prefer on-device STT" without the offline language pack fails on every start and
    // the restart loop then hears nothing at all. Fall back to the normal recognizer.
    if (
      (event.error === 'language-not-supported' || event.error === 'service-not-allowed') &&
      settingsRef.current.preferOnDeviceStt &&
      !onDeviceSttUnavailableRef.current
    ) {
      onDeviceSttUnavailableRef.current = true;
      console.log('[WAKE] on-device recognizer unavailable; retrying with the standard recognizer');
      if (keepAsrAliveRef.current) {
        setTimeout(() => {
          if (keepAsrAliveRef.current) startAsrSession(Boolean(liveSessionRef.current?.mode === 'real'));
        }, 320);
      }
      return;
    }
    if (
      event.error === 'not-allowed' ||
      event.error === 'service-not-allowed' ||
      event.error === 'audio-capture' ||
      event.error === 'busy'
    ) {
      if (Platform.OS === 'web') {
        setWebVoiceFallbackOpen(true);
      }
      if (
        liveSessionRef.current?.mode === 'real' &&
        (event.error === 'audio-capture' || event.error === 'busy') &&
        !micBlockedSpokenRef.current
      ) {
        micBlockedSpokenRef.current = true;
        setMicBlockedDuringCall(true);
        dispatchListening({
          type: 'cant_hear',
          reason: 'hardware_silenced',
          now: Date.now(),
        });
        if (settingsRef.current.uiMode === 'simple') {
          const lang = settingsRef.current.language;
          void speakCalmly(getPrompts(lang).micBlocked, lang);
        }
      }
      keepAsrAliveRef.current = false;
      setIsListeningMic(false);
      stopListeningLevelMonitor();
      dispatchListening({
        type: 'error',
        message: event.message || event.error,
        now: Date.now(),
      });
    }
  });

  useSpeechRecognitionEvent('end', () => {
    console.log(`[WAKE] recognizer ended keepAlive=${keepAsrAliveRef.current}`);
    setIsListeningMic(false);
    if (!keepAsrAliveRef.current && wakeNoSpeechTimerRef.current) {
      clearTimeout(wakeNoSpeechTimerRef.current);
      wakeNoSpeechTimerRef.current = null;
    }
    if (keepAsrAliveRef.current) {
      asrRestartTimerRef.current = setTimeout(() => {
        if (keepAsrAliveRef.current) {
          try {
            startAsrSession(Boolean(liveSessionRef.current?.mode === 'real'));
          } catch {}
        }
      }, 320);
      return;
    }
    stopListeningLevelMonitor();
    dispatchListening({ type: 'stop', now: Date.now() });
  });

  const toggleHomeMic = useCallback(async () => {
    const s = settingsRef.current;
    const lang = s.language;
    const prompts = getPrompts(lang);
    const isSimple = s.uiMode === 'simple';

    setWakeNoSpeechHint(false);
    if (wakeNoSpeechTimerRef.current) {
      clearTimeout(wakeNoSpeechTimerRef.current);
      wakeNoSpeechTimerRef.current = null;
    }

    if (isListeningMic) {
      playStopListeningCues();
      stopAsrLoop();
      if (isSimple && !isCallAudioActive()) {
        await speakCalmly(prompts.pausedListening, lang);
      }
      return;
    }

    const perms = await requestAllPermissions(lang, isSimple);
    console.log(`[WAKE] mic permission=${perms.mic ? 'granted' : 'denied'}`);
    if (!perms.mic) {
      dispatchListening({
        type: 'error',
        message: 'Microphone permission denied.',
        now: Date.now(),
      });
      return;
    }
    updateSettings({ pauseEnabled: true, permissionsExplained: true });
    playStartListeningCues();
    startAsrSession(false);
    // Nothing heard for 8 s: say so; the mic button always works.
    wakeNoSpeechTimerRef.current = setTimeout(() => {
      wakeNoSpeechTimerRef.current = null;
      if (!liveSessionRef.current) {
        console.log('[WAKE] no speech for 8 s');
        setWakeNoSpeechHint(true);
      }
    }, WAKE_NO_SPEECH_MS);
  }, [
    dispatchListening,
    isCallAudioActive,
    isListeningMic,
    playStartListeningCues,
    playStopListeningCues,
    startAsrSession,
    stopAsrLoop,
    updateSettings,
  ]);

  const retryListening = useCallback(async () => {
    const s = settingsRef.current;
    stopAsrLoop();
    dispatchListening({ type: 'stop', now: Date.now() });
    const perms = await requestAllPermissions(s.language, s.uiMode === 'simple');
    if (!perms.mic) {
      dispatchListening({
        type: 'error',
        message: 'Microphone permission denied.',
        now: Date.now(),
      });
      return;
    }
    updateSettings({ pauseEnabled: true, permissionsExplained: true });
    playStartListeningCues();
    startAsrSession(false);
  }, [
    dispatchListening,
    playStartListeningCues,
    startAsrSession,
    stopAsrLoop,
    updateSettings,
  ]);

  // Web pages own their own MediaStream; they publish the same machine state
  // here so every screen reads one listening source.
  const publishWebListening = useCallback(
    (snapshot: { state: ListeningState; level: number }) => {
      if (Platform.OS !== 'web') return;
      const previous = listeningSnapshotRef.current;
      const level = Math.min(
        1,
        Math.max(0, Number.isFinite(snapshot.level) ? snapshot.level : 0)
      );
      if (previous.state === snapshot.state && Math.abs(previous.level - level) < 0.015) {
        return;
      }
      const now = Date.now();
      const next: ListeningSnapshot = {
        ...previous,
        state: snapshot.state,
        level,
        stateSince: previous.state === snapshot.state ? previous.stateSince : now,
        levelAvailable: snapshot.state !== 'idle',
        cantHearReason:
          snapshot.state === 'cantHear' ? previous.cantHearReason ?? 'silence' : null,
        errorMessage: snapshot.state === 'error' ? previous.errorMessage : '',
      };
      listeningSnapshotRef.current = next;
      setListeningSnapshot(next);
    },
    []
  );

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

      const hasRemoteAiEndpoint = Boolean(settingsRef.current.workerUrl.trim()) || Platform.OS === 'web';
      if (!isOnlineRef.current || !hasRemoteAiEndpoint) {
        if (!isOnlineRef.current && !weakInternetSpokenRef.current) {
          weakInternetSpokenRef.current = true;
          if (settingsRef.current.uiMode === 'simple') {
            const lang = settingsRef.current.language;
            void speakCalmly(getPrompts(lang).weakInternet, lang);
          }
        }
        return;
      }

      const detailed = await analyzeWithWorkerWithStatus({
        workerUrl: settingsRef.current.workerUrl,
        transcript: recentText,
        source: 'call',
        userLanguage: settingsRef.current.language,
        oneSided: Boolean(
          liveSessionRef.current?.mode === 'real' && audioRouteRef.current !== 'speaker'
        ),
      });
      if (detailed.keyNotSet) {
        setAiKeyNotSetBanner(true);
      } else if (detailed.result) {
        setAiKeyNotSetBanner(false);
        llmResultRef.current = detailed.result;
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

  // Refresh system access states (Accessibility, Call Screening role, overlay) on open & foreground resume.
  useEffect(() => {
    refreshSystemAccessStates();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setSummaries(loadCallSummaries());
        refreshSystemAccessStates();
      }
    });
    return () => sub.remove();
  }, [refreshSystemAccessStates]);

  useEffect(() => {
    if (Platform.OS === 'android' && settings.showCallOverlay && accessibilityEnabled && overlayPermissionGranted) {
      void ensureVoskModelsReady();
    }
  }, [settings.showCallOverlay, accessibilityEnabled, overlayPermissionGranted]);

  // Keep the native floating call card configured with the current settings.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const apply = () => {
      configureCallOverlay({
        enabled: settings.showCallOverlay,
        unknownOnly: settings.overlayOnlyUnknown,
        autoExpand: settings.overlayAutoExpandDanger,
        simpleMode: settings.uiMode === 'simple',
        language: settings.language,
        safeNumbers: settings.safeNumbers.map((entry) => entry.phone),
        vibrationEnabled: settings.vibrationEnabled,
        autoListen: settings.pauseEnabled && !settings.familyModeActive && settings.uiMode === 'standard' && settings.autoListenUnknownCalls,
      });
    };
    apply();

  }, [
    settings.showCallOverlay,
    settings.overlayOnlyUnknown,
    settings.autoListenUnknownCalls,
    settings.pauseEnabled,
    settings.familyModeActive,
    settings.overlayAutoExpandDanger,
    settings.uiMode,
    settings.language,
    settings.vibrationEnabled,
    settings.safeNumbers,
  ]);

  // Actions tapped on the native call card (works while the app is backgrounded).
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = onCallOverlayAction((action) => {
      switch (action) {
        case 'protect':
          if (!liveSessionRef.current) {
            void startRealGuardCall({ silent: false, userInitiated: true });
          }
          break;
        case 'speaker':
          audioRouteRef.current = getAudioRoute();
          setAudioRoute(audioRouteRef.current);
          if (liveSessionRef.current) {
            void recalculateAndWarn(entriesRef.current);
          }
          break;
        case 'safe':
          markFalseAlarm();
          break;
        case 'report':
          void triggerReportFlow(true);
          break;
        case 'hangup_guide':
          if (liveSessionRef.current) {
            void endActiveCall(true);
          } else {
            setPendingNotificationIntent('hangup_guide');
          }
          break;
        case 'family':
          void sendManualFamilyAlert();
          break;
        case 'details':
          hideCallOverlay();
          navigate('after_call');
          break;
        case 'ignore':
        case 'dismissed':
        default:
          break;
      }
    });
    return () => sub?.remove();
  }, [
    endActiveCall,
    markFalseAlarm,
    navigate,
    recalculateAndWarn,
    sendManualFamilyAlert,
    startRealGuardCall,
    triggerReportFlow,
  ]);

  // Native PauseAudio Accessibility capture + CallScreeningService event watchers.
  useEffect(() => {
    const chunkSub = onChunk((wavPath) => {
      chunkQueueRef.current = chunkQueueRef.current
        .then(() => processAccessibilityWavChunk(wavPath))
        .catch(() => {
          deleteChunkFile(wavPath);
        });
    });

    const levelSub = onLevel((db) => {
      if (liveSessionRef.current?.mode !== 'real' || !accessibilityCaptureActiveRef.current) {
        return;
      }
      const stats = callDbSamplesRef.current;
      if (stats.startedAt === null) {
        stats.startedAt = Date.now();
      }
      stats.count += 1;
      stats.minDb = Math.min(stats.minDb, db);
      stats.maxDb = Math.max(stats.maxDb, db);

      const elapsedMs = Date.now() - stats.startedAt;
      const flatCheck = evaluateAccessibilityFlatMic({
        elapsedMs,
        minDb: stats.minDb,
        maxDb: stats.maxDb,
        sampleCount: stats.count,
        transcriptCount: entriesRef.current.length,
      });

      if (flatCheck.isFlat && !micBlockedSpokenRef.current) {
        micBlockedSpokenRef.current = true;
        setMicBlockedDuringCall(true);
        dispatchListening({
          type: 'cant_hear',
          reason: 'hardware_silenced',
          now: Date.now(),
        });
        if (settingsRef.current.uiMode === 'simple') {
          const lang = settingsRef.current.language;
          void speakCalmly(getPrompts(lang).micBlocked, lang);
        }
      }
    });

    const errSub = onError((msg) => {
      if (liveSessionRef.current?.mode === 'real') {
        setSttFallbackBanner(msg);
      }
    });

    const stopSub = onCaptureStopped((reason) => {
      accessibilityCaptureActiveRef.current = false;
      setAccessibilityCaptureActive(false);
      setIsListeningMic(false);
      if (reason === 'call_ended' && liveSessionRef.current?.mode === 'real') {
        void finalizeCallSession({ forceFamilyAlert: waitingForRealCallEndRef.current || riskScoreRef.current >= 70 });
      }
    });

    const screenSub = onUnknownIncomingCall(({ phoneNumber, timestamp }) => {
      lastUnknownCallerRef.current = { number: phoneNumber, timestamp };
      lastNativeScreeningAlertAtRef.current = timestamp;
    });

    const routeSub = onRouteChange((nextRoute) => {
      const prevRoute = audioRouteRef.current;
      audioRouteRef.current = nextRoute;
      setAudioRoute(nextRoute);

      if (liveSessionRef.current?.mode === 'real') {
        if (prevRoute !== 'speaker' && nextRoute === 'speaker') {
          setLastWarningText('');
          lastWarnTierRef.current = 'none';
        }
        void recalculateAndWarn(entriesRef.current);
      }
    });

    return () => {
      chunkSub?.remove();
      levelSub?.remove();
      errSub?.remove();
      stopSub?.remove();
      screenSub?.remove();
      routeSub?.remove();
    };
  }, [finalizeCallSession, processAccessibilityWavChunk, recalculateAndWarn]);

  // Network watcher & Web config check: flush queued family alerts when internet returns.
  useEffect(() => {
    void isInternetOnline().then(setIsOnline);
    if (Platform.OS === 'web') {
      void fetchWebServerConfig().then((cfg) => {
        if (cfg) {
          // Sarvam is available when the local server has a key or a Worker URL is set
          // (the Worker holds the Sarvam key). Failures fall back to browser speech.
          setSttConfigured(cfg.sttConfigured || Boolean(settingsRef.current.workerUrl.trim()));
          setVapidPublicKey(cfg.vapidPublicKey);
          if (!cfg.aiConfigured && !settingsRef.current.workerUrl.trim()) {
            setAiKeyNotSetBanner(true);
          }
        }
      });
    }
    const unsub = subscribeToNetworkChange((online) => {
      setIsOnline(online);
      if (online && settingsRef.current.workerUrl.trim()) {
        void flushPendingFamilyAlerts(
          settingsRef.current.workerUrl,
          getStoredDisplayName(profileRef.current, settingsRef.current.language)
        ).then((sent) => {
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
      if (activeOverlaySession()) return;
      const s = settingsRef.current;
      const lang = s.language;
      const prompts = getPrompts(lang);

      const isCallActiveNow =
        snap.callState === 'offhook' ||
        snap.audioMode === 'IN_CALL' ||
        snap.audioMode === 'IN_COMMUNICATION';

      // Hot-swap to Accessibility AudioRecord capture if user started listening before call connected.
      if (
        isCallActiveNow &&
        liveSessionRef.current?.mode === 'real' &&
        !accessibilityCaptureActiveRef.current &&
        isServiceEnabled()
      ) {
        beginAccessibilityCapture();
      }

      if (
        (snap.callState === 'ringing' || snap.callState === 'offhook') &&
        s.pauseEnabled &&
        !liveSessionRef.current &&
        !s.familyModeActive
      ) {
        const recentScreeningHandled =
          snap.callState === 'ringing' &&
          Date.now() - lastNativeScreeningAlertAtRef.current < 15_000;

        if (s.showCallOverlay && canDrawOverlays() && isServiceEnabled()) return;
        const screened = getLastIncomingCallInfo();
        if (screened.timestamp > 0 && (screened.isKnown || isPhoneInSafeNumbers(screened.number, s.safeNumbers))) return;
        if (s.uiMode === 'simple') {
          if (!recentScreeningHandled) {
            void speakCalmly(prompts.callDetectedOffer, lang);
          }
        } else if (s.autoListenUnknownCalls) {
          if (snap.callState === 'offhook') {
            void startRealGuardCall({ silent: true, userInitiated: false });
          } else if (!recentScreeningHandled) {
            showLocalAlertNotification(
              lang === 'hi' ? 'Pause कॉल सुरक्षा तैयार' : 'Pause Call Protection Ready',
              lang === 'hi'
                ? 'कॉल उठने पर Pause जांच शुरू करेगा। स्पीकर ऑन करें।'
                : 'Pause will listen once answered. Switch to speakerphone if needed.'
            );
          }
        }
      }

      if (snap.callState === 'idle' && waitingForRealCallEndRef.current) {
        void finalizeCallSession({ forceFamilyAlert: true });
      }
    });

    return () => {
      sub?.remove();
      stopCallStateListener();
    };
  }, [beginAccessibilityCapture, finalizeCallSession, startRealGuardCall]);

  // Notification action listener (BroadcastReceiver "It's safe" + deep links for Hang up guide / Report).
  useEffect(() => {
    const handleAlertActionUrl = (url: string | null | undefined) => {
      if (!url) return;
      if (Platform.OS === 'android' && url.startsWith('pause://call-card/')) {
        const path = url.slice('pause://call-card/'.length);
        if (path === 'setup') setAccessibilitySetupOpen(true);
        else if (path === 'report') navigate('report');
        else if (path.startsWith('details/') || path.startsWith('report/')) {
          const id = path.split('/')[1];
          const history = loadCallSummaries();
          const summary = history.find(item => item.id === id);
          if (summary) {
            setSummaries(history);
            setActiveSummary(summary);
            navigate(path.startsWith('report/') ? 'report' : 'after_call');
          }
        }
        return;
      }
      if (url.includes('alert-action/hangup_guide')) {
        if (liveSessionRef.current) {
          navigate('live_call');
        }
        setPendingNotificationIntent('hangup_guide');
      } else if (url.includes('alert-action/report')) {
        setPendingNotificationIntent('report');
        if (liveSessionRef.current) {
          navigate('live_call');
        } else {
          void triggerReportFlow(true);
        }
      }
    };

    void Linking.getInitialURL().then(handleAlertActionUrl);
    const linkSub = Linking.addEventListener('url', ({ url }) => handleAlertActionUrl(url));
    const notifSub = addNotificationActionListener((payload) => {
      if (payload.action === 'mark_safe') {
        markFalseAlarm();
      }
    });

    return () => {
      linkSub.remove();
      notifSub?.remove();
    };
  }, [markFalseAlarm, triggerReportFlow]);

  // Share Intent handler ("Ye SMS padh ke batao" / Share-to-Pause).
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

  // Expo push (family phone): re-register the token at start (it can change), refresh
  // the alert list when one arrives, and open the family screen on a tapped alert.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const s = settingsRef.current;
    if (s.familyModeActive && /^\d{6}$/.test(s.pairedFamilyCode) && s.workerUrl.trim()) {
      void registerFamilyExpoPushToken().then((expoToken) => {
        if (expoToken) {
          void joinFamilyPairingOnWorker(
            settingsRef.current.workerUrl,
            settingsRef.current.pairedFamilyCode,
            settingsRef.current.fcmToken || '',
            expoToken
          );
        }
      });
    }
    const unsub = subscribeFamilyNotifications({
      onTap: ({ alertId }) => {
        setFocusedFamilyAlertId(alertId || null);
        navigate('family_mode');
        void refreshFamilyAlertsRef.current?.();
      },
      onReceive: () => {
        void refreshFamilyAlertsRef.current?.();
      },
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FCM push alert subscription (when Firebase is configured via google-services.json).
  useEffect(() => {
    void getDeviceFcmTokenSafe().then((token) => {
      if (token) {
        updateSettings({ fcmToken: token });
        if (
          settingsRef.current.familyModeActive &&
          settingsRef.current.pairedFamilyCode &&
          settingsRef.current.workerUrl
        ) {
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
      if (settingsRef.current.uiMode === 'simple' || settingsRef.current.vibrationEnabled) {
        vibratePattern([0, 400, 150, 400]);
      }
      if (settingsRef.current.uiMode === 'simple' || settingsRef.current.voiceWarningsEnabled) {
        void speakCalmly(alert.message, settingsRef.current.language);
      }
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
      // Phone notifications: ask permission and register this phone's Expo push token
      // with the pairing, so alerts arrive without opening the app.
      const expoToken = (await registerFamilyExpoPushToken()) ?? '';
      if (settingsRef.current.workerUrl.trim()) {
        const ok = await joinFamilyPairingOnWorker(
          settingsRef.current.workerUrl,
          clean,
          token,
          expoToken
        );
        const remoteAlerts = await fetchFamilyAlertsFromWorker(
          settingsRef.current.workerUrl,
          clean
        );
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
  refreshFamilyAlertsRef.current = refreshFamilyAlerts;

  const simulateTestFamilyAlert = useCallback(() => {
    const s = settingsRef.current;
    const lang = s.language;
    const displayName = getStoredDisplayName(profileRef.current, lang);
    const item: FamilyAlertItem = {
      id: `demo_alert_${Date.now()}`,
      pairingCode: s.pairedFamilyCode || s.pairingCode,
      riskScore: 85,
      scamType: 'fake_bank_kyc',
      timestamp: Date.now(),
      message: t('familyAlertMessage', { lang, name: displayName, risk: 85 }),
      deliveredVia: 'local_demo',
    };
    setFamilyAlerts((prev) => [item, ...prev]);
    if (s.uiMode === 'simple' || s.vibrationEnabled) {
      vibratePattern([0, 300, 150, 300]);
    }
    if (s.uiMode === 'simple' || s.voiceWarningsEnabled) {
      void speakCalmly(item.message, lang);
    }
  }, []);

  const submitTypedVoiceCommand = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLastHeardCommand(clean);
    if (handleUserVoiceUtteranceRef.current) {
      await handleUserVoiceUtteranceRef.current(clean, 0.95);
    }
  }, []);

  const triggerAiKeyNotSetBanner = useCallback(() => {
    setAiKeyNotSetBanner(true);
  }, []);

  const finalizeExternalSession = useCallback(
    async (params: {
      entries: TranscriptEntry[];
      riskScore: number;
      scamType: ScamType;
      reasons: string[];
      startedAt: number;
      callerLabel: string;
      callerNumber?: string;
      triggerFamilyAlert: boolean;
    }) => {
      const endedAt = Date.now();
      const expiresAt = buildExpiryTimestamp(endedAt);
      const sessionId = `ext_${endedAt}_${Math.random().toString(36).slice(2, 6)}`;
      const s = settingsRef.current;

      saveCallTranscript24h({
        callId: sessionId,
        createdAt: endedAt,
        expiresAt,
        entries: params.entries,
      });

      let alertSent = false;
      if (params.triggerFamilyAlert || params.riskScore >= 70) {
        alertSent = true;
        const displayName = getStoredDisplayName(profileRef.current, s.language);
        const alertMsg = t('familyAlertMessage', {
          lang: s.language,
          name: displayName,
          risk: params.riskScore,
        });
        if (Platform.OS === 'web') {
          await sendWebFamilyAlert({
            code: s.pairingCode,
            riskScore: params.riskScore,
            scamType: params.scamType,
            timestamp: endedAt,
            displayName,
            message: alertMsg,
          });
        }
        const localItem: FamilyAlertItem = {
          id: `ext_alert_${endedAt}`,
          pairingCode: s.pairingCode,
          riskScore: params.riskScore,
          scamType: params.scamType,
          timestamp: endedAt,
          message: alertMsg,
          deliveredVia: Platform.OS === 'web' ? 'web_push' : 'local_demo',
        };
        const nextAlerts = [localItem, ...loadFamilyAlerts()].slice(0, 30);
        setFamilyAlerts(nextAlerts);
      }

      const summary: CallSummary = {
        id: sessionId,
        startedAt: params.startedAt,
        endedAt,
        callerLabel: params.callerLabel,
        callerNumber: params.callerNumber || 'Browser',
        mode: 'real',
        riskScore: params.riskScore,
        scamType: params.scamType,
        reasons: params.reasons,
        languageDetected: detectLanguageEvidence(params.entries.map((e) => e.text)),
        transcriptSnippetCount: params.entries.length,
        transcriptExpiresAt: expiresAt,
        transcriptDeleted: false,
        reportedTo1930: false,
        familyAlertSent: alertSent,
      };

      const nextSummaries = saveCallSummary(summary);
      setSummaries(nextSummaries);
      setActiveSummary(summary);
      navigate('after_call');
    },
    [navigate]
  );

  const sendFallbackWhatsApp = useCallback(async () => {
    const lang = settingsRef.current.language;
    const msg = t('familyAlertMessage', {
      lang,
      name: getStoredDisplayName(profileRef.current, lang),
      risk: riskScoreRef.current || 85,
    });
    await openWhatsAppFamilyFallback(settingsRef.current.familyContactPhone, msg);
  }, []);

  const sendFallbackSms = useCallback(async () => {
    const lang = settingsRef.current.language;
    const msg = t('familyAlertMessage', {
      lang,
      name: getStoredDisplayName(profileRef.current, lang),
      risk: riskScoreRef.current || 85,
    });
    await openSmsFamilyFallback(settingsRef.current.familyContactPhone, msg);
  }, []);

  const deleteAllDataNow = useCallback(() => {
    clearAllStoredHistoryAndAlerts();
    setSummaries([]);
    setActiveSummary(null);
    setFamilyAlerts([]);
    setPendingAlertCount(0);
    setSmsAnalysis(null);
  }, []);

  const isOneSidedMode = Boolean(liveSession?.mode === 'real' && audioRoute !== 'speaker');
  const activeDemoProfile = liveSession?.mode === 'simulate' ? DEMO_PROFILE : null;

  const value = useMemo<PauseContextValue>(
    () => ({
      screen,
      standardTab,
      navigate,
      goBack,
      settings,
      updateSettings,
      profile,
      updateProfile,
      getDisplayName,
      activeDemoProfile,
      saveFamilyContact,
      selectInitialUiMode,
      switchUiMode,
      lockSimpleModeWithPin,
      unlockSimpleModeWithPin,
      contacts,
      summaries,
      recentHistory24h,
      weeklyStats,
      activeSummary,
      selectSummary,
      familyAlerts,
      pendingAlertCount,
      isOnline,
      firebaseReady,
      overlayPermissionGranted,
      refreshOverlayPermission,
      requestOverlayPermission,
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
      lowConfidenceWarning,
      sttFallbackBanner,
      aiKeyNotSetBanner,
      triggerAiKeyNotSetBanner,
      sttConfigured,
      inCallPendingCommand,
      wakeDebug,
      wakeNoSpeechHint,
      focusedFamilyAlertId,
      confirmInCallCommand,
      cancelInCallCommand,
      vapidPublicKey,
      webSpeechAvailable,
      webVoiceFallbackOpen,
      setWebVoiceFallbackOpen,
      submitTypedVoiceCommand,
      finalizeExternalSession,
      activeSttEngine,
      audioRoute,
      isOneSidedMode,
      accessibilityEnabled,
      accessibilityCaptureActive,
      accessibilitySetupOpen,
      setAccessibilitySetupOpen,
      callScreeningRoleAvailable,
      callScreeningRoleHeld,
      refreshSystemAccessStates,
      openAccessibilitySettings,
      openAppInfoSettings,
      requestCallScreeningPermission,
      showHangupArrow,
      waitingForRealCallEnd,
      dialogPromptText,
      lastHeardCommand,
      smsAnalysis,
      safeNumberOffer,
      dismissSafeNumberOffer,
      pendingNotificationIntent,
      clearPendingNotificationIntent,
      demoCalls: DEMO_CALLS,
      toggleHomeMic,
      startRealGuardCall,
      startSimulatedCall,
      endActiveCall,
      markFalseAlarm,
      addSafeNumber,
      removeSafeNumber,
      blockNumber,
      unblockNumber,
      triggerReportFlow,
      sendManualFamilyAlert,
      shareWarningWithFamily,
      pickContactForFamily,
      explainLatestCallAloud,
      analyzeSmsText,
      linkFamilyPairingCode,
      refreshFamilyAlerts,
      simulateTestFamilyAlert,
      sendFallbackWhatsApp,
      sendFallbackSms,
      deleteAllDataNow,
      runPermissionsVoiceOnboarding,
      listeningState: listeningSnapshot.state,
      listeningLevel: listeningSnapshot.level,
      listeningError: listeningSnapshot.errorMessage,
      listeningCantHearReason: listeningSnapshot.cantHearReason,
      listeningLevelAvailable: listeningSnapshot.levelAvailable,
      retryListening,
      publishWebListening,
    }),
    [
      screen,
      standardTab,
      navigate,
      goBack,
      settings,
      updateSettings,
      profile,
      updateProfile,
      getDisplayName,
      activeDemoProfile,
      saveFamilyContact,
      selectInitialUiMode,
      switchUiMode,
      lockSimpleModeWithPin,
      unlockSimpleModeWithPin,
      contacts,
      summaries,
      recentHistory24h,
      weeklyStats,
      activeSummary,
      selectSummary,
      familyAlerts,
      pendingAlertCount,
      isOnline,
      firebaseReady,
      overlayPermissionGranted,
      refreshOverlayPermission,
      requestOverlayPermission,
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
      lowConfidenceWarning,
      sttFallbackBanner,
      aiKeyNotSetBanner,
      triggerAiKeyNotSetBanner,
      sttConfigured,
      inCallPendingCommand,
      wakeDebug,
      wakeNoSpeechHint,
      focusedFamilyAlertId,
      confirmInCallCommand,
      cancelInCallCommand,
      vapidPublicKey,
      webSpeechAvailable,
      webVoiceFallbackOpen,
      setWebVoiceFallbackOpen,
      submitTypedVoiceCommand,
      finalizeExternalSession,
      activeSttEngine,
      audioRoute,
      isOneSidedMode,
      accessibilityEnabled,
      accessibilityCaptureActive,
      accessibilitySetupOpen,
      setAccessibilitySetupOpen,
      callScreeningRoleAvailable,
      callScreeningRoleHeld,
      refreshSystemAccessStates,
      requestCallScreeningPermission,
      showHangupArrow,
      waitingForRealCallEnd,
      dialogPromptText,
      lastHeardCommand,
      smsAnalysis,
      safeNumberOffer,
      dismissSafeNumberOffer,
      pendingNotificationIntent,
      clearPendingNotificationIntent,
      toggleHomeMic,
      startRealGuardCall,
      startSimulatedCall,
      endActiveCall,
      markFalseAlarm,
      addSafeNumber,
      removeSafeNumber,
      blockNumber,
      unblockNumber,
      triggerReportFlow,
      sendManualFamilyAlert,
      shareWarningWithFamily,
      pickContactForFamily,
      explainLatestCallAloud,
      analyzeSmsText,
      linkFamilyPairingCode,
      refreshFamilyAlerts,
      simulateTestFamilyAlert,
      sendFallbackWhatsApp,
      sendFallbackSms,
      deleteAllDataNow,
      runPermissionsVoiceOnboarding,
      listeningSnapshot,
      retryListening,
      publishWebListening,
    ]
  );

  return <PauseContext.Provider value={value}>{children}</PauseContext.Provider>;
}
