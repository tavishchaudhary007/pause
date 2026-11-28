import { createMMKV, type MMKV } from 'react-native-mmkv';
import { APP_CONFIG } from '../constants/app';
import {
  buildExpiryTimestamp,
  purgeExpiredTranscriptRecords,
} from './transcriptRetention';
import type {
  AppSettings,
  CallSummary,
  FamilyAlertItem,
  PendingFamilyAlert,
  StoredTranscriptRecord,
  TrustedContact,
} from '../types/pause';

export { buildExpiryTimestamp };

const KEYS = {
  SETTINGS: 'pause.settings.v1',
  CONTACTS: 'pause.contacts.v1',
  CALL_SUMMARIES: 'pause.summaries.v1',
  TRANSCRIPTS: 'pause.transcripts.v1',
  FAMILY_ALERTS: 'pause.family_alerts.v1',
  PENDING_ALERTS: 'pause.pending_alerts.v1',
} as const;

// In-memory fallback when running under Jest / Node unit tests without native JSI.
const memoryMap = new Map<string, string>();
let mmkvInstance: MMKV | null = null;

function getStorage(): MMKV | null {
  if (mmkvInstance) return mmkvInstance;
  try {
    mmkvInstance = createMMKV({ id: 'pause-guardian-storage' });
    return mmkvInstance;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T): T {
  const store = getStorage();
  const raw = store ? store.getString(key) : memoryMap.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value);
  const store = getStorage();
  if (store) {
    store.set(key, serialized);
  } else {
    memoryMap.set(key, serialized);
  }
}

function removeKey(key: string): void {
  const store = getStorage();
  if (store) {
    store.remove(key);
  } else {
    memoryMap.delete(key);
  }
}

export function generateSixDigitPairingCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return String(num);
}

export const DEFAULT_SETTINGS: AppSettings = {
  uiMode: 'simple',
  modeSelectedOnce: false,
  standardInitialized: false,
  simpleModePinLocked: false,
  simpleModePinHash: '',
  language: 'hi',
  languageAskedOnce: false,
  pauseEnabled: true,
  autoListenUnknownCalls: true,
  voiceWarningsEnabled: false,
  vibrationEnabled: true,
  silenceAutoAlertEnabled: false,
  floatingBubbleEnabled: false,
  safeNumbers: [],
  blockedNumbers: [],
  familyModeActive: false,
  familyAlertsOptIn: false,
  pairingCode: generateSixDigitPairingCode(),
  pairedFamilyCode: '',
  familyContactName: 'Rohan',
  familyContactPhone: '',
  workerUrl: APP_CONFIG.DEFAULT_WORKER_URL,
  workerUrlCustomized: false,
  useSarvamStt: false,
  sarvamApiKey: '',
  preferOnDeviceStt: false,
  fcmToken: '',
  permissionsExplained: false,
};

export function loadSettings(): AppSettings {
  const stored = readJson<Partial<AppSettings>>(KEYS.SETTINGS, {});
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...stored,
    safeNumbers: Array.isArray(stored.safeNumbers) ? stored.safeNumbers : [],
    blockedNumbers: Array.isArray(stored.blockedNumbers) ? stored.blockedNumbers : [],
  };
  let needsSave = false;
  if (!merged.workerUrl && !merged.workerUrlCustomized) {
    merged.workerUrl = APP_CONFIG.DEFAULT_WORKER_URL;
    needsSave = true;
  }
  if (!/^\d{6}$/.test(merged.pairingCode)) {
    merged.pairingCode = generateSixDigitPairingCode();
    needsSave = true;
  }
  if (needsSave) {
    writeJson(KEYS.SETTINGS, merged);
  }
  return merged;
}

export function saveSettings(next: AppSettings): void {
  writeJson(KEYS.SETTINGS, next);
}

export function loadContacts(): TrustedContact[] {
  return readJson<TrustedContact[]>(KEYS.CONTACTS, [
    { id: 'default_rohan', name: 'Rohan', phone: '9800077889' },
  ]);
}

export function saveContact(contact: TrustedContact): TrustedContact[] {
  const existing = loadContacts().filter(
    (c) => c.id !== contact.id && c.name.toLowerCase() !== contact.name.toLowerCase()
  );
  const updated = [contact, ...existing].slice(0, 15);
  writeJson(KEYS.CONTACTS, updated);
  return updated;
}

export function loadCallSummaries(): CallSummary[] {
  return readJson<CallSummary[]>(KEYS.CALL_SUMMARIES, []);
}

export function saveCallSummary(summary: CallSummary): CallSummary[] {
  const existing = loadCallSummaries().filter((s) => s.id !== summary.id);
  const updated = [summary, ...existing].slice(0, 200);
  writeJson(KEYS.CALL_SUMMARIES, updated);
  return updated;
}

export function saveCallTranscript24h(record: StoredTranscriptRecord): void {
  const records = readJson<StoredTranscriptRecord[]>(KEYS.TRANSCRIPTS, []).filter(
    (r) => r.callId !== record.callId
  );
  writeJson(KEYS.TRANSCRIPTS, [record, ...records].slice(0, 40));
}

export function loadTranscriptForCall(callId: string): StoredTranscriptRecord | null {
  const now = Date.now();
  const records = readJson<StoredTranscriptRecord[]>(KEYS.TRANSCRIPTS, []);
  const match = records.find((r) => r.callId === callId);
  if (!match || match.expiresAt <= now) return null;
  return match;
}

/**
 * Deletes any call transcripts older than 24 hours and marks summaries accordingly.
 */
export function purgeExpiredTranscripts(now = Date.now()): { removedCount: number } {
  const records = readJson<StoredTranscriptRecord[]>(KEYS.TRANSCRIPTS, []);
  const summaries = loadCallSummaries();
  const result = purgeExpiredTranscriptRecords(records, summaries, now);

  if (result.removedCount > 0) {
    writeJson(KEYS.TRANSCRIPTS, result.validRecords);
  }
  if (result.changed) {
    writeJson(KEYS.CALL_SUMMARIES, result.updatedSummaries);
  }

  return { removedCount: result.removedCount };
}

export function loadFamilyAlerts(): FamilyAlertItem[] {
  return readJson<FamilyAlertItem[]>(KEYS.FAMILY_ALERTS, []);
}

export function saveFamilyAlerts(alerts: FamilyAlertItem[]): void {
  writeJson(KEYS.FAMILY_ALERTS, alerts.slice(0, 40));
}

export function prependFamilyAlert(alert: FamilyAlertItem): FamilyAlertItem[] {
  const existing = loadFamilyAlerts().filter((a) => a.id !== alert.id);
  const next = [alert, ...existing].slice(0, 40);
  saveFamilyAlerts(next);
  return next;
}

export function loadPendingFamilyAlerts(): PendingFamilyAlert[] {
  return readJson<PendingFamilyAlert[]>(KEYS.PENDING_ALERTS, []);
}

export function enqueuePendingFamilyAlert(alert: PendingFamilyAlert): PendingFamilyAlert[] {
  const existing = loadPendingFamilyAlerts();
  const next = [...existing, alert].slice(-20);
  writeJson(KEYS.PENDING_ALERTS, next);
  return next;
}

export function savePendingFamilyAlerts(queue: PendingFamilyAlert[]): void {
  writeJson(KEYS.PENDING_ALERTS, queue);
}

/**
 * Deletes all stored call summaries, transcripts, and alerts immediately.
 */
export function clearAllStoredHistoryAndAlerts(): void {
  removeKey(KEYS.CALL_SUMMARIES);
  removeKey(KEYS.TRANSCRIPTS);
  removeKey(KEYS.FAMILY_ALERTS);
  removeKey(KEYS.PENDING_ALERTS);
}
