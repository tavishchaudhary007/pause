import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export type CallStateValue = 'idle' | 'ringing' | 'offhook' | 'unknown';

export type RiskTier = 'safe' | 'yellow' | 'red';

export type CallAudioSnapshot = {
  callState: CallStateValue;
  audioMode: string;
  isSpeakerphoneOn: boolean;
  isMicrophoneMute: boolean;
  hasReadPhoneStatePermission: boolean;
};

export type PickedPhoneContact = {
  name: string;
  phone: string;
};

type PauseCallStateNativeModule = {
  getSnapshot?: () => CallAudioSnapshot;
  startCallStateListener?: () => boolean;
  stopCallStateListener?: () => void;
  startForegroundListening?: (title: string, body: string) => boolean;
  updateForegroundListening?: (
    title: string,
    body: string,
    riskScore: number,
    tier: RiskTier
  ) => boolean;
  stopForegroundListening?: () => void;
  showLocalAlertNotification?: (title: string, body: string) => boolean;
  showScamAlertNotification?: (
    title: string,
    body: string,
    tier: 'yellow' | 'red',
    vibrate: boolean,
    includeActions: boolean,
    hangupLabel: string,
    safeLabel: string,
    reportLabel: string
  ) => boolean;
  cancelScamAlertNotification?: () => void;
  canDrawOverlays?: () => boolean;
  openOverlayPermissionSettings?: () => boolean;
  showFloatingRiskBubble?: (riskScore: number, label: string, tier: RiskTier) => boolean;
  hideFloatingRiskBubble?: () => void;
  deleteLocalFile?: (fileUri: string) => boolean;
  pickPhoneContact?: () => Promise<PickedPhoneContact | null>;
  addListener?: (
    eventName: 'onCallStateChanged' | 'onNotificationAction',
    listener: (payload: never) => void
  ) => EventSubscription;
};

const NativePauseCallState =
  requireOptionalNativeModule<PauseCallStateNativeModule>('PauseCallState');

export function isPauseCallStateAvailable(): boolean {
  return NativePauseCallState != null;
}

export function getCallAudioSnapshot(): CallAudioSnapshot {
  if (typeof NativePauseCallState?.getSnapshot !== 'function') {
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
  if (typeof NativePauseCallState?.startCallStateListener !== 'function') return false;
  return NativePauseCallState.startCallStateListener();
}

export function stopCallStateListener(): void {
  if (typeof NativePauseCallState?.stopCallStateListener === 'function') {
    NativePauseCallState.stopCallStateListener();
  }
}

export function startForegroundListeningService(title: string, body: string): boolean {
  if (typeof NativePauseCallState?.startForegroundListening !== 'function') return false;
  return NativePauseCallState.startForegroundListening(title, body);
}

export function updateForegroundListeningService(
  title: string,
  body: string,
  riskScore: number,
  tier: RiskTier
): boolean {
  if (typeof NativePauseCallState?.updateForegroundListening !== 'function') return false;
  return NativePauseCallState.updateForegroundListening(title, body, riskScore, tier);
}

export function stopForegroundListeningService(): void {
  if (typeof NativePauseCallState?.stopForegroundListening === 'function') {
    NativePauseCallState.stopForegroundListening();
  }
}

export function showLocalAlertNotification(title: string, body: string): boolean {
  if (typeof NativePauseCallState?.showLocalAlertNotification !== 'function') return false;
  return NativePauseCallState.showLocalAlertNotification(title, body);
}

export function showScamAlertNotification(params: {
  title: string;
  body: string;
  tier: 'yellow' | 'red';
  vibrate: boolean;
  includeActions: boolean;
  hangupLabel?: string;
  safeLabel?: string;
  reportLabel?: string;
}): boolean {
  if (typeof NativePauseCallState?.showScamAlertNotification === 'function') {
    return NativePauseCallState.showScamAlertNotification(
      params.title,
      params.body,
      params.tier,
      params.vibrate,
      params.includeActions,
      params.hangupLabel ?? 'Hang up guide',
      params.safeLabel ?? "It's safe",
      params.reportLabel ?? 'Report'
    );
  }
  return showLocalAlertNotification(params.title, params.body);
}

export function cancelScamAlertNotification(): void {
  if (typeof NativePauseCallState?.cancelScamAlertNotification === 'function') {
    NativePauseCallState.cancelScamAlertNotification();
  }
}

export function canDrawOverlays(): boolean {
  if (typeof NativePauseCallState?.canDrawOverlays !== 'function') return false;
  return NativePauseCallState.canDrawOverlays();
}

export function openOverlayPermissionSettings(): boolean {
  if (typeof NativePauseCallState?.openOverlayPermissionSettings !== 'function') return false;
  return NativePauseCallState.openOverlayPermissionSettings();
}

export function showFloatingRiskBubble(
  riskScore: number,
  label: string,
  tier: RiskTier
): boolean {
  if (typeof NativePauseCallState?.showFloatingRiskBubble !== 'function') return false;
  return NativePauseCallState.showFloatingRiskBubble(riskScore, label, tier);
}

export function hideFloatingRiskBubble(): void {
  if (typeof NativePauseCallState?.hideFloatingRiskBubble === 'function') {
    NativePauseCallState.hideFloatingRiskBubble();
  }
}

export function deleteLocalFile(fileUri: string): boolean {
  if (typeof NativePauseCallState?.deleteLocalFile !== 'function') return false;
  return NativePauseCallState.deleteLocalFile(fileUri);
}

export async function pickPhoneContact(): Promise<PickedPhoneContact | null> {
  if (typeof NativePauseCallState?.pickPhoneContact !== 'function') return null;
  try {
    return await NativePauseCallState.pickPhoneContact();
  } catch {
    return null;
  }
}

export function addCallStateListener(
  listener: (snapshot: CallAudioSnapshot) => void
): EventSubscription | null {
  if (typeof NativePauseCallState?.addListener !== 'function') return null;
  return NativePauseCallState.addListener('onCallStateChanged', listener as (payload: never) => void);
}

export function addNotificationActionListener(
  listener: (payload: { action: string }) => void
): EventSubscription | null {
  if (typeof NativePauseCallState?.addListener !== 'function') return null;
  return NativePauseCallState.addListener('onNotificationAction', listener as (payload: never) => void);
}
