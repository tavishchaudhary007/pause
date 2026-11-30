export type AppLanguage = 'hi' | 'en';

export type UiMode = 'simple' | 'standard';

/**
 * Shared listening feedback state. Every screen reads this from PauseContext.
 * idle: not listening, starting: mic opening, listening: mic open and quiet,
 * hearing: level above threshold, processing: final text is being scored,
 * cantHear: mic open but silent (or hardware-silenced), error: mic failed.
 */
export type ListeningState =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'hearing'
  | 'processing'
  | 'cantHear'
  | 'error';

export type CantHearReason =
  | 'silence'
  | 'hardware_silenced'
  | 'permission'
  | 'recognizer'
  | 'no_mic';

export type StandardTab = 'home' | 'history' | 'sms_check' | 'settings';

export type AppScreen =
  | 'home'
  | 'history'
  | 'live_call'
  | 'live_voice'
  | 'web_call'
  | 'after_call'
  | 'family_mode'
  | 'report'
  | 'sms_check'
  | 'settings'
  | 'mic_test';

export type ScamType =
  | 'fake_bank_kyc'
  | 'electricity_cutoff'
  | 'digital_arrest'
  | 'courier_customs'
  | 'family_emergency'
  | 'investment'
  | 'none';

export type VoiceCommandIntent =
  | 'setup_family_alert'
  | 'suno'
  | 'kaat_do'
  | 'report_karo'
  | 'asli_tha'
  | 'ye_asli_hai'
  | 'ruk_jao'
  | 'band_karo'
  | 'sms_check'
  | 'confirm_yes'
  | 'confirm_no';

export type TranscriptEntry = {
  id: string;
  timestamp: number;
  text: string;
  /** Second recognizer's transcript for the same audio (dual Hindi + Indian English Vosk). */
  altText?: string;
  confidence: number;
  isFinal: boolean;
  matchedRuleIds: string[];
  markedSafe: boolean;
};

export type RuleMatch = {
  id: string;
  label: string;
  points: number;
  matchedTerm: string;
};

export type LlmAnalysisResult = {
  risk: number;
  scam_type: ScamType;
  reasons: string[];
  language_detected: string;
};

export type CallSummary = {
  id: string;
  startedAt: number;
  endedAt: number;
  callerLabel: string;
  callerNumber: string;
  mode: 'real' | 'simulate';
  riskScore: number;
  scamType: ScamType;
  reasons: string[];
  languageDetected: string;
  transcriptSnippetCount: number;
  transcriptExpiresAt: number;
  transcriptDeleted: boolean;
  reportedTo1930: boolean;
  familyAlertSent: boolean;
};

export type StoredTranscriptRecord = {
  callId: string;
  createdAt: number;
  expiresAt: number;
  entries: TranscriptEntry[];
};

export type ContactRelation =
  | 'Son'
  | 'Daughter'
  | 'Spouse'
  | 'Brother'
  | 'Sister'
  | 'Grandchild'
  | 'Friend'
  | 'Neighbour'
  | 'Other';

export type UserProfile = {
  protectedName: string;
  addressAs: string;
  language: AppLanguage;
};

export type TrustedContact = {
  id: string;
  name: string;
  relation: ContactRelation;
  phone: string;
};

export type SafeNumberEntry = {
  id: string;
  label: string;
  phone: string;
  addedAt: number;
};

export type FamilyAlertItem = {
  id: string;
  pairingCode: string;
  riskScore: number;
  scamType: ScamType;
  timestamp: number;
  callerHint?: string;
  message: string;
  deliveredVia: 'fcm' | 'worker_feed' | 'web_push' | 'sms_fallback' | 'whatsapp_fallback' | 'local_demo';
};

export type PendingFamilyAlert = {
  id: string;
  pairingCode: string;
  riskScore: number;
  scamType: ScamType;
  timestamp: number;
  message: string;
  createdAt: number;
};

export type AppSettings = {
  uiMode: UiMode;
  modeSelectedOnce: boolean;
  standardInitialized: boolean;
  simpleModePinLocked: boolean;
  simpleModePinHash: string;
  language: AppLanguage;
  languageAskedOnce: boolean;
  pauseEnabled: boolean;
  autoListenUnknownCalls: boolean;
  voiceWarningsEnabled: boolean;
  vibrationEnabled: boolean;
  silenceAutoAlertEnabled: boolean;
  floatingBubbleEnabled: boolean;
  showCallOverlay: boolean;
  overlayOnlyUnknown: boolean;
  overlayAutoExpandDanger: boolean;
  safeNumbers: SafeNumberEntry[];
  blockedNumbers: string[];
  familyModeActive: boolean;
  familyAlertsOptIn: boolean;
  pairingCode: string;
  pairedFamilyCode: string;
  familyContactName: string;
  familyContactRelation?: ContactRelation;
  familyContactPhone: string;
  profileSetupCompleted?: boolean;
  needsIdentitySetup?: boolean;
  workerUrl: string;
  workerUrlCustomized?: boolean;
  useSarvamStt: boolean;
  sarvamApiKey: string;
  preferOnDeviceStt: boolean;
  fcmToken: string;
  permissionsExplained: boolean;
};

export type DemoCallTurn = {
  delayMs: number;
  text: string;
  confidence: number;
};

export type DemoCallScript = {
  id: string;
  title: string;
  titleHi: string;
  category: 'scam' | 'normal';
  expectedScamType: ScamType;
  language: 'hi-IN' | 'en-IN';
  callerLabel: string;
  callerNumber: string;
  turns: DemoCallTurn[];
};
