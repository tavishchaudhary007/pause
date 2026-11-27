import { registerRootComponent } from 'expo';
import App from './App';
import { prependFamilyAlert } from './src/storage/mmkvStorage';
import type { ScamType } from './src/types/pause';

// Register background FCM handler when Firebase is configured via google-services.json.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const appMod = require('@react-native-firebase/app');
  const apps = appMod?.default?.apps ?? appMod?.getApps?.() ?? [];
  if (Array.isArray(apps) && apps.length > 0) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const messaging = require('@react-native-firebase/messaging').default;
    messaging().setBackgroundMessageHandler(async (remoteMessage: { data?: Record<string, string> }) => {
      const data = remoteMessage?.data ?? {};
      const riskScore = Number(data.riskScore ?? 85);
      const timestamp = Number(data.timestamp ?? Date.now());
      prependFamilyAlert({
        id: `fcm_bg_${timestamp}`,
        pairingCode: data.pairingCode || '000000',
        riskScore: Number.isFinite(riskScore) ? riskScore : 85,
        scamType: (data.scamType as ScamType) || 'fake_bank_kyc',
        timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
        message: data.message || `Papa ek sandigdh call par the. Risk ${riskScore}. Unhe call kariye.`,
        deliveredVia: 'fcm',
      });
    });
  }
} catch {
  // Firebase native app not initialized yet (no google-services.json); fallback remains active.
}

registerRootComponent(App);
