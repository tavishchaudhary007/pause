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

export type EventSubscription = {
  remove: () => void;
};

export function isPauseAudioAvailable(): boolean {
  return false;
}

export function isServiceEnabled(): boolean {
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
