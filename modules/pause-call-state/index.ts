import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type CallStateValue = 'idle' | 'ringing' | 'offhook' | 'unknown';

export type CallAudioSnapshot = {
  callState: CallStateValue;
  audioMode: string;
  isSpeakerphoneOn: boolean;
  isMicrophoneMute: boolean;
  hasReadPhoneStatePermission: boolean;
};

type PauseCallStateNativeModule = {
  getSnapshot(): CallAudioSnapshot;
  startCallStateListener(): boolean;
  stopCallStateListener(): void;
  startForegroundListening(title: string, body: string): boolean;
  stopForegroundListening(): void;
  showLocalAlertNotification(title: string, body: string): boolean;
  addListener(
    eventName: 'onCallStateChanged',
    listener: (snapshot: CallAudioSnapshot) => void
  ): EventSubscription;
};

const NativePauseCallState =
  requireOptionalNativeModule<PauseCallStateNativeModule>('PauseCallState');

export function isPauseCallStateAvailable(): boolean {
  return NativePauseCallState != null;
}

export function getCallAudioSnapshot(): CallAudioSnapshot {
  if (!NativePauseCallState) {
    return {
      callState: 'unknown',
      audioMode: 'UNAVAILABLE',
      isSpeakerphoneOn: false,
      isMicrophoneMute: false,
      hasReadPhoneStatePermission: false,
    };
  }
  return NativePauseCallState.getSnapshot();
}

export function startCallStateListener(): boolean {
  if (!NativePauseCallState) return false;
  return NativePauseCallState.startCallStateListener();
}

export function stopCallStateListener(): void {
  NativePauseCallState?.stopCallStateListener();
}

export function startForegroundListeningService(title: string, body: string): boolean {
  if (!NativePauseCallState) return false;
  return NativePauseCallState.startForegroundListening(title, body);
}

export function stopForegroundListeningService(): void {
  NativePauseCallState?.stopForegroundListening();
}

export function showLocalAlertNotification(title: string, body: string): boolean {
  if (!NativePauseCallState) return false;
  return NativePauseCallState.showLocalAlertNotification(title, body);
}

export function addCallStateListener(
  listener: (snapshot: CallAudioSnapshot) => void
): EventSubscription | null {
  if (!NativePauseCallState) return null;
  return NativePauseCallState.addListener('onCallStateChanged', listener);
}
