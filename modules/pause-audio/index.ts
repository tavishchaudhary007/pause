import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type AudioRoute = 'speaker' | 'earpiece' | 'headset';

export type VoskModelsStatus = {
  ready: boolean;
  hiReady: boolean;
  enInReady: boolean;
};

export type OfflineTranscriptionResult = {
  transcript: string;
  /** Second model's transcript of the same audio (dual Hindi + Indian English Vosk). */
  altTranscript?: string;
  confidence?: number;
  engine: 'vosk';
  modelLang: string;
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

type CaptureEvent = { kind: string; value: string };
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

type StreamingResult = {
  available: boolean;
  text?: string;
  altText?: string;
  final?: boolean;
  modelLang?: string;
  confidence?: number;
  dual?: boolean;
  keywordHits?: KeywordHit[];
  format?: AudioFormatInfo;
};

type PauseAudioNativeModule = {
  nextOverlayEvent: (id: string) => Promise<CaptureEvent>;
  decodeOverlayAudio: (id: string, path: string, lang: string) => Promise<StreamingResult>;
  releaseOverlaySession: (id: string) => void;
  activeOverlaySession: () => string;
  isServiceEnabled?: () => boolean;
  isAccessibilityEnabled?: () => boolean;
  openAccessibilitySettings?: () => boolean;
  openAppInfoSettings?: () => boolean;
  startCapture?: () => boolean;
  stopCapture?: () => void;
  isCapturing?: () => boolean;
  updateOverlayStatus?: (label: string, tier: 'safe' | 'yellow' | 'red') => boolean;
  deleteChunkFile?: (path: string) => boolean;
  setDebugAudioCapture?: (enabled: boolean) => boolean;
  isDebugAudioCaptureEnabled?: () => boolean;
  listDebugAudioFiles?: () => DebugAudioFile[];
  shareDebugAudio?: () => boolean;
  getAudioRoute?: () => AudioRoute;
  startRouteMonitor?: () => boolean;
  stopRouteMonitor?: () => void;
  speakThroughCallStream?: (text: string, lang: string) => boolean;
  isCallScreeningRoleAvailable?: () => boolean;
  isCallScreeningRoleHeld?: () => boolean;
  requestCallScreeningRole?: () => Promise<boolean>;
  ensureVoskModelsReady?: () => Promise<VoskModelsStatus>;
  transcribeChunkOffline?: (
    wavPath: string,
    preferredLang: string
  ) => Promise<OfflineTranscriptionResult>;
  configureCallOverlay?: (
    enabled: boolean,
    unknownOnly: boolean,
    autoExpand: boolean,
    simpleMode: boolean,
    language: string,
    safeNumbersCsv: string,
    vibrationEnabled: boolean,
    autoListen: boolean
  ) => boolean;
  showCallOverlay?: (
    callerLabel: string,
    callerNumber: string,
    riskScore: number,
    tier: CallOverlayRiskTier,
    scamTypeLabel: string,
    topReason: string,
    route: AudioRoute,
    expanded: boolean
  ) => boolean;
  updateCallOverlay?: (
    riskScore: number,
    tier: CallOverlayRiskTier,
    scamTypeLabel: string,
    topReason: string,
    route: AudioRoute,
    cantHear: boolean,
    frozen: boolean,
    level: number
  ) => boolean;
  injectOverlayTranscript?: (text: string) => boolean;
  showCallOverlaySummary?: (riskScore: number, tier: CallOverlayRiskTier, id: string) => boolean;
  hideCallOverlay?: () => void;
  dismissCallOverlay?: () => void;
  isCallOverlayVisible?: () => boolean;
  canDrawCallOverlays?: () => boolean;
  openCallOverlaySettings?: () => boolean;
  setSpeakerphoneOn?: (on: boolean) => boolean;
  getTelephonyCallState?: () => string;
  getLastIncomingCallInfo?: () => LastIncomingCallInfo;
  addListener?: (
    eventName:
      | 'onChunk'
      | 'onLevel'
      | 'onBands'
      | 'onError'
      | 'onCaptureStopped'
      | 'onUnknownIncomingCall'
      | 'onRouteChange'
      | 'onCallOverlayAction',
    listener: (payload: never) => void
  ) => EventSubscription;
};

const NativePauseAudio = requireOptionalNativeModule<PauseAudioNativeModule>('PauseAudio');

export function activeOverlaySession(): string {
  return NativePauseAudio?.activeOverlaySession?.() ?? '';
}

export function nextOverlayEvent(id: string): Promise<CaptureEvent> {
  if (!NativePauseAudio) throw new Error('PauseAudio is unavailable');
  return NativePauseAudio.nextOverlayEvent(id);
}

export function decodeOverlayAudio(id: string, path: string, lang: string): Promise<StreamingResult> {
  if (!NativePauseAudio) throw new Error('PauseAudio is unavailable');
  return NativePauseAudio.decodeOverlayAudio(id, path, lang);
}

export function releaseOverlaySession(id: string): void {
  NativePauseAudio?.releaseOverlaySession(id);
}

export function isPauseAudioAvailable(): boolean {
  return NativePauseAudio != null;
}

export function isServiceEnabled(): boolean {
  if (typeof NativePauseAudio?.isServiceEnabled !== 'function') return false;
  return NativePauseAudio.isServiceEnabled();
}

export function isAccessibilityEnabled(): boolean {
  if (typeof NativePauseAudio?.isAccessibilityEnabled !== 'function') return isServiceEnabled();
  return NativePauseAudio.isAccessibilityEnabled();
}

export function openAccessibilitySettings(): boolean {
  if (typeof NativePauseAudio?.openAccessibilitySettings !== 'function') return false;
  return NativePauseAudio.openAccessibilitySettings();
}

export function openAppInfoSettings(): boolean {
  if (typeof NativePauseAudio?.openAppInfoSettings !== 'function') return false;
  return NativePauseAudio.openAppInfoSettings();
}

export function startCapture(): boolean {
  if (typeof NativePauseAudio?.startCapture !== 'function') return false;
  return NativePauseAudio.startCapture();
}

export function stopCapture(): void {
  if (typeof NativePauseAudio?.stopCapture === 'function') {
    NativePauseAudio.stopCapture();
  }
}

export function isCapturing(): boolean {
  if (typeof NativePauseAudio?.isCapturing !== 'function') return false;
  return NativePauseAudio.isCapturing();
}

export function updateOverlayStatus(
  label: string,
  tier: 'safe' | 'yellow' | 'red'
): boolean {
  if (typeof NativePauseAudio?.updateOverlayStatus !== 'function') return false;
  return NativePauseAudio.updateOverlayStatus(label, tier);
}

export function deleteChunkFile(path: string): boolean {
  if (typeof NativePauseAudio?.deleteChunkFile !== 'function') return false;
  return NativePauseAudio.deleteChunkFile(path);
}

export function setDebugAudioCapture(enabled: boolean): boolean {
  if (typeof NativePauseAudio?.setDebugAudioCapture !== 'function') return false;
  return NativePauseAudio.setDebugAudioCapture(enabled);
}

export function isDebugAudioCaptureEnabled(): boolean {
  if (typeof NativePauseAudio?.isDebugAudioCaptureEnabled !== 'function') return false;
  return NativePauseAudio.isDebugAudioCaptureEnabled();
}

export function listDebugAudioFiles(): DebugAudioFile[] {
  if (typeof NativePauseAudio?.listDebugAudioFiles !== 'function') return [];
  return NativePauseAudio.listDebugAudioFiles();
}

export function shareDebugAudio(): boolean {
  if (typeof NativePauseAudio?.shareDebugAudio !== 'function') return false;
  return NativePauseAudio.shareDebugAudio();
}

export function getAudioRoute(): AudioRoute {
  if (typeof NativePauseAudio?.getAudioRoute !== 'function') return 'speaker';
  return NativePauseAudio.getAudioRoute();
}

export function startRouteMonitor(): boolean {
  if (typeof NativePauseAudio?.startRouteMonitor !== 'function') return false;
  return NativePauseAudio.startRouteMonitor();
}

export function stopRouteMonitor(): void {
  if (typeof NativePauseAudio?.stopRouteMonitor === 'function') {
    NativePauseAudio.stopRouteMonitor();
  }
}

export function speakThroughCallStream(text: string, lang: 'hi' | 'en' = 'hi'): boolean {
  if (typeof NativePauseAudio?.speakThroughCallStream !== 'function') return false;
  return NativePauseAudio.speakThroughCallStream(text, lang);
}

export function isCallScreeningRoleAvailable(): boolean {
  if (typeof NativePauseAudio?.isCallScreeningRoleAvailable !== 'function') return false;
  return NativePauseAudio.isCallScreeningRoleAvailable();
}

export function isCallScreeningRoleHeld(): boolean {
  if (typeof NativePauseAudio?.isCallScreeningRoleHeld !== 'function') return false;
  return NativePauseAudio.isCallScreeningRoleHeld();
}

export async function requestCallScreeningRole(): Promise<boolean> {
  if (typeof NativePauseAudio?.requestCallScreeningRole !== 'function') return false;
  try {
    return await NativePauseAudio.requestCallScreeningRole();
  } catch {
    return false;
  }
}

export async function ensureVoskModelsReady(): Promise<VoskModelsStatus> {
  if (typeof NativePauseAudio?.ensureVoskModelsReady !== 'function') {
    return { ready: false, hiReady: false, enInReady: false };
  }
  try {
    return await NativePauseAudio.ensureVoskModelsReady();
  } catch {
    return { ready: false, hiReady: false, enInReady: false };
  }
}

export async function transcribeChunkOffline(
  wavPath: string,
  preferredLang: 'hi' | 'en'
): Promise<OfflineTranscriptionResult> {
  if (typeof NativePauseAudio?.transcribeChunkOffline !== 'function') {
    return { transcript: '', engine: 'vosk', modelLang: 'none' };
  }
  try {
    return await NativePauseAudio.transcribeChunkOffline(wavPath, preferredLang);
  } catch {
    return { transcript: '', engine: 'vosk', modelLang: 'none' };
  }
}

export function configureCallOverlay(options: {
  enabled: boolean;
  unknownOnly: boolean;
  autoExpand: boolean;
  simpleMode: boolean;
  language: 'hi' | 'en';
  safeNumbers: string[];
  vibrationEnabled: boolean;
  autoListen: boolean;
}): boolean {
  if (typeof NativePauseAudio?.configureCallOverlay !== 'function') return false;
  return NativePauseAudio.configureCallOverlay(
    options.enabled,
    options.unknownOnly,
    options.autoExpand,
    options.simpleMode,
    options.language,
    options.safeNumbers.join(','),
    options.vibrationEnabled,
    options.autoListen
  );
}

export function showCallOverlay(options: {
  callerLabel: string;
  callerNumber: string;
  riskScore: number;
  tier: CallOverlayRiskTier;
  scamTypeLabel: string;
  topReason: string;
  route: AudioRoute;
  expanded: boolean;
}): boolean {
  if (typeof NativePauseAudio?.showCallOverlay !== 'function') return false;
  return NativePauseAudio.showCallOverlay(
    options.callerLabel,
    options.callerNumber,
    options.riskScore,
    options.tier,
    options.scamTypeLabel,
    options.topReason,
    options.route,
    options.expanded
  );
}

export function updateCallOverlay(options: {
  riskScore: number;
  tier: CallOverlayRiskTier;
  scamTypeLabel: string;
  topReason: string;
  route: AudioRoute;
  cantHear?: boolean;
  frozen?: boolean;
  level?: number;
}): boolean {
  if (typeof NativePauseAudio?.updateCallOverlay !== 'function') return false;
  return NativePauseAudio.updateCallOverlay(
    options.riskScore,
    options.tier,
    options.scamTypeLabel,
    options.topReason,
    options.route,
    Boolean(options.cantHear),
    Boolean(options.frozen),
    Math.max(0, Math.min(1, options.level ?? 0))
  );
}

/**
 * Developer panel: sends text through the live overlay session's normal headless
 * scoring path, proving the JS -> native card bridge without any audio capture.
 */
export function injectOverlayTranscript(text: string): boolean {
  if (typeof NativePauseAudio?.injectOverlayTranscript !== 'function') return false;
  return NativePauseAudio.injectOverlayTranscript(text);
}

export function showCallOverlaySummary(
  riskScore: number,
  tier: CallOverlayRiskTier,
  id: string
): boolean {
  if (typeof NativePauseAudio?.showCallOverlaySummary !== 'function') return false;
  return NativePauseAudio.showCallOverlaySummary(riskScore, tier, id);
}

export function hideCallOverlay(): void {
  if (typeof NativePauseAudio?.hideCallOverlay === 'function') {
    NativePauseAudio.hideCallOverlay();
  }
}

export function dismissCallOverlay(): void {
  if (typeof NativePauseAudio?.dismissCallOverlay === 'function') {
    NativePauseAudio.dismissCallOverlay();
  }
}

export function isCallOverlayVisible(): boolean {
  if (typeof NativePauseAudio?.isCallOverlayVisible !== 'function') return false;
  return NativePauseAudio.isCallOverlayVisible();
}

export function canDrawCallOverlays(): boolean {
  if (typeof NativePauseAudio?.canDrawCallOverlays !== 'function') return false;
  return NativePauseAudio.canDrawCallOverlays();
}

export function openCallOverlaySettings(): boolean {
  if (typeof NativePauseAudio?.openCallOverlaySettings !== 'function') return false;
  return NativePauseAudio.openCallOverlaySettings();
}

export function setSpeakerphoneOn(on: boolean): boolean {
  if (typeof NativePauseAudio?.setSpeakerphoneOn !== 'function') return false;
  return NativePauseAudio.setSpeakerphoneOn(on);
}

export function getTelephonyCallState(): string {
  if (typeof NativePauseAudio?.getTelephonyCallState !== 'function') return 'idle';
  return NativePauseAudio.getTelephonyCallState();
}

export function getLastIncomingCallInfo(): LastIncomingCallInfo {
  if (typeof NativePauseAudio?.getLastIncomingCallInfo !== 'function') {
    return { number: '', isKnown: false, timestamp: 0 };
  }
  return NativePauseAudio.getLastIncomingCallInfo();
}

export function onChunk(listener: (path: string) => void): EventSubscription | null {  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener('onChunk', ((payload: { path?: string }) => {
    if (payload?.path) {
      listener(payload.path);
    }
  }) as (payload: never) => void);
}

export function onLevel(listener: (db: number) => void): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener('onLevel', ((payload: { db?: number }) => {
    if (typeof payload?.db === 'number' && Number.isFinite(payload.db)) {
      listener(payload.db);
    }
  }) as (payload: never) => void);
}

export function onBands(listener: (bands: number[]) => void): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener('onBands', ((payload: { bands?: unknown }) => {
    if (Array.isArray(payload?.bands)) {
      listener(payload.bands.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)));
    }
  }) as (payload: never) => void);
}

export function onError(listener: (message: string) => void): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener('onError', ((payload: { message?: string }) => {
    if (payload?.message) {
      listener(payload.message);
    }
  }) as (payload: never) => void);
}

export function onCaptureStopped(
  listener: (reason: string) => void
): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener(
    'onCaptureStopped',
    ((payload: { reason?: string }) => {
      listener(payload?.reason ?? 'stopped');
    }) as (payload: never) => void
  );
}

export function onUnknownIncomingCall(
  listener: (event: { phoneNumber: string; timestamp: number }) => void
): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener(
    'onUnknownIncomingCall',
    ((payload: { phoneNumber?: string; timestamp?: number }) => {
      listener({
        phoneNumber: payload?.phoneNumber || 'Unknown',
        timestamp: typeof payload?.timestamp === 'number' ? payload.timestamp : Date.now(),
      });
    }) as (payload: never) => void
  );
}

export function onRouteChange(listener: (route: AudioRoute) => void): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener('onRouteChange', ((payload: { route?: AudioRoute }) => {
    const r = payload?.route;
    if (r === 'speaker' || r === 'earpiece' || r === 'headset') {
      listener(r);
    }
  }) as (payload: never) => void);
}

const OVERLAY_ACTIONS: CallOverlayAction[] = [
  'protect',
  'ignore',
  'speaker',
  'safe',
  'report',
  'hangup_guide',
  'family',
  'details',
  'dismissed',
];

export function onCallOverlayAction(
  listener: (action: CallOverlayAction) => void
): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
  return NativePauseAudio.addListener(
    'onCallOverlayAction',
    ((payload: { action?: string }) => {
      const action = payload?.action as CallOverlayAction | undefined;
      if (action && OVERLAY_ACTIONS.includes(action)) {
        listener(action);
      }
    }) as (payload: never) => void
  );
}
