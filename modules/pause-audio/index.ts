import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type AudioRoute = 'speaker' | 'earpiece' | 'headset';

export type VoskModelsStatus = {
  ready: boolean;
  hiReady: boolean;
  enInReady: boolean;
};

export type OfflineTranscriptionResult = {
  transcript: string;
  engine: 'vosk';
  modelLang: string;
};

type PauseAudioNativeModule = {
  isServiceEnabled?: () => boolean;
  openAccessibilitySettings?: () => boolean;
  openAppInfoSettings?: () => boolean;
  startCapture?: () => boolean;
  stopCapture?: () => void;
  isCapturing?: () => boolean;
  updateOverlayStatus?: (label: string, tier: 'safe' | 'yellow' | 'red') => boolean;
  deleteChunkFile?: (path: string) => boolean;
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
  addListener?: (
    eventName:
      | 'onChunk'
      | 'onLevel'
      | 'onError'
      | 'onCaptureStopped'
      | 'onUnknownIncomingCall'
      | 'onRouteChange',
    listener: (payload: never) => void
  ) => EventSubscription;
};

const NativePauseAudio = requireOptionalNativeModule<PauseAudioNativeModule>('PauseAudio');

export function isPauseAudioAvailable(): boolean {
  return NativePauseAudio != null;
}

export function isServiceEnabled(): boolean {
  if (typeof NativePauseAudio?.isServiceEnabled !== 'function') return false;
  return NativePauseAudio.isServiceEnabled();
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

export function onChunk(listener: (path: string) => void): EventSubscription | null {
  if (typeof NativePauseAudio?.addListener !== 'function') return null;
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
