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

export type EventSubscription = {
  remove: () => void;
};

export function isPauseCallStateAvailable(): boolean {
  return false;
}

export function getCallAudioSnapshot(): CallAudioSnapshot {
  return {
    callState: 'idle',
    audioMode: 'WEB_DEMO',
    isSpeakerphoneOn: true,
    isMicrophoneMute: false,
    hasReadPhoneStatePermission: true,
  };
}

export function startCallStateListener(): boolean {
  return false;
}

export function stopCallStateListener(): void {}

export function startForegroundListeningService(_title: string, _body: string): boolean {
  return false;
}

export function updateForegroundListeningService(
  _title: string,
  _body: string,
  _riskScore: number,
  _tier: RiskTier
): boolean {
  return false;
}

export function stopForegroundListeningService(): void {}

export function showLocalAlertNotification(_title: string, _body: string): boolean {
  return false;
}

export function showScamAlertNotification(_params: {
  title: string;
  body: string;
  tier: 'yellow' | 'red';
  vibrate: boolean;
  includeActions: boolean;
  hangupLabel?: string;
  safeLabel?: string;
  reportLabel?: string;
}): boolean {
  return false;
}

export function cancelScamAlertNotification(): void {}

export function canDrawOverlays(): boolean {
  return false;
}

export function openOverlayPermissionSettings(): boolean {
  return false;
}

export function showFloatingRiskBubble(
  _riskScore: number,
  _label: string,
  _tier: RiskTier
): boolean {
  return false;
}

export function hideFloatingRiskBubble(): void {}

export function deleteLocalFile(_fileUri: string): boolean {
  return false;
}

export async function pickPhoneContact(): Promise<PickedPhoneContact | null> {
  return null;
}

export function addCallStateListener(
  _listener: (snapshot: CallAudioSnapshot) => void
): EventSubscription | null {
  return null;
}

export function addNotificationActionListener(
  _listener: (payload: { action: string }) => void
): EventSubscription | null {
  return null;
}
