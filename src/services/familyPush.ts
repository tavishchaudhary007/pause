/**
 * Family-phone notifications (Android): permission, Expo push token, the alert channel
 * and notification taps. The web build uses familyPush.web.ts (Web Push instead).
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const FAMILY_ALERT_CHANNEL_ID = 'family-alerts';

let handlerReady = false;

/** Show family alerts as banners even while the app is open. */
export function configureFamilyNotifications(): void {
  if (handlerReady) return;
  handlerReady = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {}
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(FAMILY_ALERT_CHANNEL_ID, {
    name: 'Family safety alerts',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 150, 400],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

/**
 * Asks for notification permission and returns this phone's Expo push token, or null
 * with the reason logged. Called when the family phone pairs, and again at app start.
 */
export async function registerFamilyExpoPushToken(): Promise<string | null> {
  try {
    configureFamilyNotifications();
    await ensureChannel();
    let perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') {
      perm = await Notifications.requestPermissionsAsync();
    }
    if (perm.status !== 'granted') {
      console.log('[FAMILY] notification permission denied');
      return null;
    }
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    console.log('[FAMILY] Expo push token registered');
    return token.data;
  } catch (err) {
    // Usually a build without Firebase (google-services.json): FCM is how Expo reaches Android.
    console.log(`[FAMILY] Expo push token unavailable: ${String(err)}`);
    return null;
  }
}

export type FamilyNotificationTap = { alertId: string; code: string };

function readTap(response: Notifications.NotificationResponse | null): FamilyNotificationTap | null {
  const data = response?.notification.request.content.data as
    | { type?: string; alertId?: string; code?: string }
    | undefined;
  if (!data || data.type !== 'family_alert') return null;
  return { alertId: String(data.alertId ?? ''), code: String(data.code ?? '') };
}

/**
 * Calls onTap for a family-alert notification tap (including the tap that launched the
 * app) and onReceive when one arrives while the app is open.
 */
export function subscribeFamilyNotifications(handlers: {
  onTap: (tap: FamilyNotificationTap) => void;
  onReceive: () => void;
}): () => void {
  try {
    configureFamilyNotifications();
    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const tap = readTap(response);
      if (tap) handlers.onTap(tap);
    });
    const recvSub = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data as { type?: string } | undefined;
      if (data?.type === 'family_alert') handlers.onReceive();
    });
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const tap = readTap(response);
      if (tap) handlers.onTap(tap);
    });
    return () => {
      tapSub.remove();
      recvSub.remove();
    };
  } catch {
    return () => {};
  }
}
