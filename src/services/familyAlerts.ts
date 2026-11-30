import { Linking } from 'react-native';
import { t } from '../i18n/strings';
import {
  enqueuePendingFamilyAlert,
  getDisplayName,
  loadPendingFamilyAlerts,
  loadProfile,
  prependFamilyAlert,
  savePendingFamilyAlerts,
} from '../storage/mmkvStorage';
import {
  sendFamilyAlertToWorker,
  sendWebFamilyAlert,
} from './cloudApi';
import {
  getDeviceFcmTokenSafe,
  isFirebaseConfiguredOnDevice,
  subscribeToIncomingFcmAlerts,
} from './firebasePush';
import { isInternetOnline } from './networkStatus';
import type { AppLanguage, AppSettings, ScamType, UserProfile } from '../types/pause';

export {
  getDeviceFcmTokenSafe,
  isFirebaseConfiguredOnDevice,
  subscribeToIncomingFcmAlerts,
};

export function buildFamilyAlertText(
  riskScore: number,
  language: AppLanguage,
  profile?: Partial<UserProfile> | null
): string {
  const name = getDisplayName(profile, language);
  return t('familyAlertMessage', { lang: language, name, risk: riskScore });
}

/**
 * Dispatches a family alert (strictly metadata: riskScore, scamType, timestamp, displayName — NEVER transcript).
 * Queues offline if network or worker is unavailable.
 */
export async function dispatchFamilyAlert(params: {
  settings: AppSettings;
  profile?: Partial<UserProfile> | null;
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

  // Guard: refuse to dispatch if no family member has been added yet.
  // familyContactPhone must be non-empty; pairingCode must be a valid 6-digit code.
  const hasContact = params.settings.familyContactPhone?.trim().length > 0;
  const hasValidCode = /^\d{6}$/.test(params.settings.pairingCode ?? '');
  if (!hasContact || !hasValidCode) {
    return { status: 'disabled', message: '' };
  }

  const timestamp = params.timestamp ?? Date.now();
  const activeProfile = params.profile ?? loadProfile();
  const displayName = getDisplayName(activeProfile, params.settings.language);
  const message =
    params.customMessage?.trim() ||
    buildFamilyAlertText(params.riskScore, params.settings.language, activeProfile);
  const online = await isInternetOnline();

  if (online && params.settings.workerUrl.trim()) {
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    const [res] = await Promise.all([
      sendFamilyAlertToWorker({
        workerUrl: params.settings.workerUrl,
        code: params.settings.pairingCode,
        riskScore: params.riskScore,
        scamType: params.scamType,
        timestamp,
        displayName,
        message,
      }),
      // Web: also tell this server, so its /family dashboard (SSE) and Web Push fire.
      isBrowser
        ? sendWebFamilyAlert({
            code: params.settings.pairingCode,
            riskScore: params.riskScore,
            scamType: params.scamType,
            timestamp,
            displayName,
            message,
          })
        : Promise.resolve(null),
    ]);
    if (res.ok) {
      return { status: 'sent', message };
    }
  } else if (online && typeof window !== 'undefined' && typeof document !== 'undefined') {
    const webRes = await sendWebFamilyAlert({
      code: params.settings.pairingCode,
      riskScore: params.riskScore,
      scamType: params.scamType,
      timestamp,
      displayName,
      message,
    });
    prependFamilyAlert({
      id: `web_${timestamp}`,
      pairingCode: params.settings.pairingCode,
      riskScore: params.riskScore,
      scamType: params.scamType,
      timestamp,
      message,
      deliveredVia: 'web_push',
    });
    if (webRes.ok) {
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

export async function flushPendingFamilyAlerts(
  workerUrl: string,
  displayName?: string
): Promise<number> {
  if (!workerUrl.trim()) return 0;
  const queue = loadPendingFamilyAlerts();
  if (queue.length === 0) return 0;

  const resolvedName = displayName?.trim() || getDisplayName();
  const remaining = [];
  let sentCount = 0;

  for (const item of queue) {
    const res = await sendFamilyAlertToWorker({
      workerUrl,
      code: item.pairingCode,
      riskScore: item.riskScore,
      scamType: item.scamType,
      timestamp: item.timestamp,
      displayName: resolvedName,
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
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const url = intl
    ? `https://wa.me/${intl}?text=${encoded}`
    : isBrowser
      ? `https://wa.me/?text=${encoded}`
      : `whatsapp://send?text=${encoded}`;
  try {
    if (isBrowser && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }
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
