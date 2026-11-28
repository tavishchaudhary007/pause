import type { FamilyAlertItem } from '../types/pause';

export function isFirebaseConfiguredOnDevice(): boolean {
  return false;
}

export async function getDeviceFcmTokenSafe(): Promise<string | null> {
  return null;
}

export function subscribeToIncomingFcmAlerts(
  _onAlert: (alert: FamilyAlertItem) => void
): () => void {
  return () => {};
}
