import { t } from '../i18n/strings';
import { prependFamilyAlert } from '../storage/mmkvStorage';
import type { ScamType } from '../types/pause';

export function registerFirebaseBackgroundHandler(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appMod = require('@react-native-firebase/app');
    const apps = appMod?.default?.apps ?? appMod?.getApps?.() ?? [];
    if (Array.isArray(apps) && apps.length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const messaging = require('@react-native-firebase/messaging').default;
      messaging().setBackgroundMessageHandler(
        async (remoteMessage: { data?: Record<string, string> }) => {
          const data = remoteMessage?.data ?? {};
          const riskScore = Number(data.riskScore ?? 85);
          const safeRisk = Number.isFinite(riskScore) ? riskScore : 85;
          const timestamp = Number(data.timestamp ?? Date.now());
          const displayName = data.displayName?.trim() || '';
          prependFamilyAlert({
            id: `fcm_bg_${timestamp}`,
            pairingCode: data.pairingCode || '000000',
            riskScore: safeRisk,
            scamType: (data.scamType as ScamType) || 'fake_bank_kyc',
            timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
            message:
              data.message ||
              t('familyAlertMessage', {
                lang: 'hi',
                name: displayName,
                risk: safeRisk,
              }),
            deliveredVia: 'fcm',
          });
        }
      );
    }
  } catch {
    // Firebase native app not initialized yet; fallback remains active.
  }
}
