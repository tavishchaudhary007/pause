import { Linking } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { getPrompts } from '../i18n/strings';
import {
  enqueuePendingFamilyAlert,
  loadPendingFamilyAlerts,
  prependFamilyAlert,
  savePendingFamilyAlerts,
} from '../storage/mmkvStorage';
import { showLocalAlertNotification } from '../../modules/pause-call-state';
import { sendFamilyAlertToWorker } from './cloudApi';
import type { AppLanguage, AppSettings, FamilyAlertItem, ScamType } from '../types/pause';

type MessagingModule = {
  default: () => {
    getToken: () => Promise<string>;
    onMessage: (cb: (remoteMessage: { data?: Record<string, string>; notification?: { body?: string } }) => void) => () => void;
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
      const scamType = (data.scamType as ScamType) || 'fake_bank_kyc';
      const timestamp = Number(data.timestamp ?? Date.now());
      const pairingCode = data.pairingCode || '000000';
      const message =
        data.message ||
        remoteMessage.notification?.body ||
        `Papa ek sandigdh call par the. Risk ${riskScore}. Unhe call kariye.`;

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

export function buildFamilyAlertText(riskScore: number, language: AppLanguage): string {
  return getPrompts(language).familyAlertMessage(riskScore);
}

/**
 * Dispatches a family alert (strictly metadata: riskScore, scamType, timestamp — NEVER transcript).
 * Queues offline if network or worker is unavailable.
 */
export async function dispatchFamilyAlert(params: {
  settings: AppSettings;
  riskScore: number;
  scamType: ScamType;
  timestamp?: number;
  customMessage?: string;
}): Promise<{
  status: 'sent' | 'queued_offline' | 'disabled';
  message: string;
}> {
  if (!params.settings.familyAlertsOptIn) {
    return { status: 'disabled', message: '' };
  }

  const timestamp = params.timestamp ?? Date.now();
  const message =
    params.customMessage?.trim() ||
    buildFamilyAlertText(params.riskScore, params.settings.language);
  const net = await NetInfo.fetch();
  const online = Boolean(net.isConnected && net.isInternetReachable !== false);

  if (online && params.settings.workerUrl.trim()) {
    const res = await sendFamilyAlertToWorker({
      workerUrl: params.settings.workerUrl,
      code: params.settings.pairingCode,
      riskScore: params.riskScore,
      scamType: params.scamType,
      timestamp,
      message,
    });
    if (res.ok) {
      return { status: 'sent', message };
    }
  }

  enqueuePendingFamilyAlert({
    id: `pend_${timestamp}_${Math.random().toString(36).slice(2, 6)}`,
    pairingCode: params.settings.pairingCode,
    riskScore: params.riskScore,
    scamType: params.scamType,
    timestamp,
    message,
    createdAt: Date.now(),
  });

  // Also keep a local entry if user tests guardian + family mode on the same device.
  prependFamilyAlert({
    id: `local_${timestamp}`,
    pairingCode: params.settings.pairingCode,
    riskScore: params.riskScore,
    scamType: params.scamType,
    timestamp,
    message,
    deliveredVia: 'local_demo',
  });

  return { status: 'queued_offline', message };
}

export async function flushPendingFamilyAlerts(workerUrl: string): Promise<number> {
  if (!workerUrl.trim()) return 0;
  const queue = loadPendingFamilyAlerts();
  if (queue.length === 0) return 0;

  const remaining = [];
  let sentCount = 0;

  for (const item of queue) {
    const res = await sendFamilyAlertToWorker({
      workerUrl,
      code: item.pairingCode,
      riskScore: item.riskScore,
      scamType: item.scamType,
      timestamp: item.timestamp,
      message: item.message,
    });
    if (res.ok) {
      sentCount += 1;
    } else {
      remaining.push(item);
    }
  }

  savePendingFamilyAlerts(remaining);
  return sentCount;
}

function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function openWhatsAppFamilyFallback(phone: string, message: string): Promise<boolean> {
  const intl = normalizeIndianPhone(phone);
  const encoded = encodeURIComponent(message);
  const url = intl
    ? `https://wa.me/${intl}?text=${encoded}`
    : `whatsapp://send?text=${encoded}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function openSmsFamilyFallback(phone: string, message: string): Promise<boolean> {
  const clean = phone.replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(message);
  const url = `sms:${clean}?body=${encoded}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
