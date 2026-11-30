export type AudioRoute = 'speaker' | 'earpiece' | 'headset';

export type VoskModelsStatus = {
  ready: boolean;
  hiReady: boolean;
  enInReady: boolean;
};

export type KeywordHit = {
  term: string;
  confidence: number;
  lang?: string;
};

export type AudioFormatInfo = {
  source?: string;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  encoding?: string;
  recognizerRate?: number;
};

export type DebugAudioFile = {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedAt: number;
  ageMs: number;
  expiresInMs: number;
};

export type OfflineTranscriptionResult = {
  transcript: string;
  altTranscript?: string;
  confidence?: number;
  engine: 'vosk';
  modelLang: string;
  keywordHits?: KeywordHit[];
  format?: AudioFormatInfo;
};

export type CallOverlayAction =
  | 'protect'
  | 'ignore'
  | 'speaker'
  | 'safe'
  | 'report'
  | 'hangup_guide'
  | 'family'
  | 'details'
  | 'dismissed';

export type CallOverlayRiskTier = 'safe' | 'yellow' | 'red';

export type LastIncomingCallInfo = {
  number: string;
  isKnown: boolean;
  timestamp: number;
};

export type EventSubscription = {
  remove: () => void;
};

export function isPauseAudioAvailable(): boolean {
  return false;
}

export function isServiceEnabled(): boolean {
  return false;
}

export function isAccessibilityEnabled(): boolean {
  return false;
}

export function openAccessibilitySettings(): boolean {
  return false;
}

export function openAppInfoSettings(): boolean {
  return false;
}

export function startCapture(): boolean {
  return false;
}

export function stopCapture(): void {}

export function isCapturing(): boolean {
  return false;
}

export function updateOverlayStatus(
  _label: string,
  _tier: 'safe' | 'yellow' | 'red'
): boolean {
  return false;
}

export function deleteChunkFile(_path: string): boolean {
  return false;
}

export function setDebugAudioCapture(_enabled: boolean): boolean {
  return false;
}

export function isDebugAudioCaptureEnabled(): boolean {
  return false;
}

export function listDebugAudioFiles(): DebugAudioFile[] {
  return [];
}

export function shareDebugAudio(): boolean {
  return false;
}

export function getAudioRoute(): AudioRoute {
  return 'speaker';
}

export function startRouteMonitor(): boolean {
  return false;
}

export function stopRouteMonitor(): void {}

export function speakThroughCallStream(_text: string, _lang: 'hi' | 'en' = 'hi'): boolean {
  return false;
}

export function isCallScreeningRoleAvailable(): boolean {
  return false;
}

export function isCallScreeningRoleHeld(): boolean {
  return false;
}

export async function requestCallScreeningRole(): Promise<boolean> {
  return false;
}

export async function ensureVoskModelsReady(): Promise<VoskModelsStatus> {
  return { ready: false, hiReady: false, enInReady: false };
}

export async function transcribeChunkOffline(
  _wavPath: string,
  _preferredLang: 'hi' | 'en'
): Promise<OfflineTranscriptionResult> {
  return { transcript: '', engine: 'vosk', modelLang: 'none' };
}

export function onChunk(_listener: (path: string) => void): EventSubscription | null {
  return null;
}

export function onLevel(_listener: (db: number) => void): EventSubscription | null {
  return null;
}

export function onBands(_listener: (bands: number[]) => void): EventSubscription | null {
  return null;
}

export function onError(_listener: (message: string) => void): EventSubscription | null {
  return null;
}

export function onCaptureStopped(_listener: (reason: string) => void): EventSubscription | null {
  return null;
}

export function onUnknownIncomingCall(
  _listener: (event: { phoneNumber: string; timestamp: number }) => void
): EventSubscription | null {
  return null;
}

export function onRouteChange(_listener: (route: AudioRoute) => void): EventSubscription | null {
  return null;
}

export function configureCallOverlay(_options: {
  enabled: boolean;
  unknownOnly: boolean;
  autoExpand: boolean;
  simpleMode: boolean;
  language: 'hi' | 'en';
  safeNumbers: string[];
  vibrationEnabled: boolean;
  autoListen: boolean;
}): boolean {
  return false;
}

export function showCallOverlay(_options: {
  callerLabel: string;
  callerNumber: string;
  riskScore: number;
  tier: CallOverlayRiskTier;
  scamTypeLabel: string;
  topReason: string;
  route: AudioRoute;
  expanded: boolean;
}): boolean {
  return false;
}

export function updateCallOverlay(_options: {
  riskScore: number;
  tier: CallOverlayRiskTier;
  scamTypeLabel: string;
  topReason: string;
  route: AudioRoute;
  cantHear?: boolean;
  frozen?: boolean;
  level?: number;
}): boolean {
  return false;
}

export function injectOverlayTranscript(_text: string): boolean {
  return false;
}

export function showCallOverlaySummary(
  _riskScore: number,
  _tier: CallOverlayRiskTier
): boolean {
  return false;
}

export function hideCallOverlay(): void {}

export function dismissCallOverlay(): void {}

export function activeOverlaySession(): string { return ''; }

export function isCallOverlayVisible(): boolean {
  return false;
}

export function canDrawCallOverlays(): boolean {
  return false;
}

export function openCallOverlaySettings(): boolean {
  return false;
}

export function setSpeakerphoneOn(_on: boolean): boolean {
  return false;
}

export function getTelephonyCallState(): string {
  return 'idle';
}

export function getLastIncomingCallInfo(): LastIncomingCallInfo {
  return { number: '', isKnown: false, timestamp: 0 };
}

export function onCallOverlayAction(
  _listener: (action: CallOverlayAction) => void
): EventSubscription | null {
  return null;
}
