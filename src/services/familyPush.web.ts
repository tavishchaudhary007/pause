/**
 * Web build: family alerts use Web Push + the SSE stream on /family, not Expo push.
 */
export const FAMILY_ALERT_CHANNEL_ID = 'family-alerts';

export function configureFamilyNotifications(): void {}

export async function registerFamilyExpoPushToken(): Promise<string | null> {
  return null;
}

export type FamilyNotificationTap = { alertId: string; code: string };

export function subscribeFamilyNotifications(_handlers: {
  onTap: (tap: FamilyNotificationTap) => void;
  onReceive: () => void;
}): () => void {
  return () => {};
}
