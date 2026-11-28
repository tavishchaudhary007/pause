import { t } from '../i18n/strings';
import { prependFamilyAlert } from '../storage/mmkvStorage';
import { showLocalAlertNotification } from '../../modules/pause-call-state';
import type { FamilyAlertItem, ScamType } from '../types/pause';

type MessagingModule = {
  default: () => {
    getToken: () => Promise<string>;
    onMessage: (
      cb: (remoteMessage: {
        data?: Record<string, string>;
        notification?: { body?: string };
      }) => void
    ) => () => void;
    onTokenRefresh: (cb: (token: string) => void) => () => void;
  };
};

function tryGetFirebaseMessaging(): MessagingModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appMod = require('@react-native-firebase/app');
    const apps = appMod?.default?.apps ?? appMod?.getApps?.() ?? [];
    if (!Array.isArray(apps) || apps.length === 0) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/messaging') as MessagingModule;
  } catch {
    return null;
  }
}

export function isFirebaseConfiguredOnDevice(): boolean {
  return tryGetFirebaseMessaging() != null;
}

export async function getDeviceFcmTokenSafe(): Promise<string | null> {
  const messaging = tryGetFirebaseMessaging();
  if (!messaging) return null;
  try {
    const token = await messaging.default().getToken();
    return token || null;
  } catch {
    return null;
  }
}

export function subscribeToIncomingFcmAlerts(
  onAlert: (alert: FamilyAlertItem) => void
): () => void {
  const messaging = tryGetFirebaseMessaging();
  if (!messaging) return () => {};
  try {
    return messaging.default().onMessage((remoteMessage) => {
      const data = remoteMessage.data ?? {};
      const riskScore = Number(data.riskScore ?? 70);
      const safeRisk = Number.isFinite(riskScore) ? riskScore : 70;
      const scamType = (data.scamType as ScamType) || 'fake_bank_kyc';
      const timestamp = Number(data.timestamp ?? Date.now());
      const pairingCode = data.pairingCode || '000000';
      const displayName = data.displayName?.trim() || '';
      const message =
        data.message ||
        remoteMessage.notification?.body ||
        t('familyAlertMessage', {
          lang: 'hi',
          name: displayName,
          risk: safeRisk,
        });

      const item: FamilyAlertItem = {
        id: `fcm_${timestamp}_${Math.random().toString(36).slice(2, 6)}`,
        pairingCode,
        riskScore: Number.isFinite(riskScore) ? riskScore : 70,
        scamType,
        timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
        message,
        deliveredVia: 'fcm',
      };
      prependFamilyAlert(item);
      showLocalAlertNotification(`Pause Alert (Risk ${item.riskScore})`, item.message);
      onAlert(item);
    });
  } catch {
    return () => {};
  }
}
