import { kvGetString, kvRemove, kvSetString } from './kvStore';
import { APP_CONFIG } from '../constants/app';
import {
  DEFAULT_USER_PROFILE,
  getDisplayNameFromProfile,
  hasExplicitDisplayName,
  migrateLegacyProfileAndSettings,
  sanitizeMigratedContacts,
} from './profileModel';
import {
  buildExpiryTimestamp,
  purgeExpiredTranscriptRecords,
} from './transcriptRetention';
import type {
  AppLanguage,
  AppSettings,
  CallSummary,
  FamilyAlertItem,
  PendingFamilyAlert,
  StoredTranscriptRecord,
  TrustedContact,
  UserProfile,
} from '../types/pause';

export {
  buildExpiryTimestamp,
  getDisplayNameFromProfile,
  hasExplicitDisplayName,
};

const KEYS = {
  SETTINGS: 'pause.settings.v1',
  PROFILE: 'pause.profile.v1',
  CONTACTS: 'pause.contacts.v1',
  CALL_SUMMARIES: 'pause.summaries.v1',
  TRANSCRIPTS: 'pause.transcripts.v1',
  FAMILY_ALERTS: 'pause.family_alerts.v1',
  PENDING_ALERTS: 'pause.pending_alerts.v1',
  MIGRATION_V2: 'pause.migration_no_defaults.v1',
} as const;

function readJson<T>(key: string, fallback: T): T {
  const raw = kvGetString(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  kvSetString(key, JSON.stringify(value));
}

function removeKey(key: string): void {
  kvRemove(key);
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
  showCallOverlay: true,
  overlayOnlyUnknown: true,
  overlayAutoExpandDanger: true,
  safeNumbers: [],
  blockedNumbers: [],
  familyModeActive: false,
  familyAlertsOptIn: false,
  pairingCode: generateSixDigitPairingCode(),
  pairedFamilyCode: '',
  familyContactName: '',
  familyContactRelation: undefined,
  familyContactPhone: '',
  profileSetupCompleted: false,
  needsIdentitySetup: false,
  workerUrl: APP_CONFIG.DEFAULT_WORKER_URL,
  workerUrlCustomized: false,
  useSarvamStt: false,
  sarvamApiKey: '',
  preferOnDeviceStt: false,
  fcmToken: '',
  permissionsExplained: false,
};

export function runLegacyMigrationOnce(): void {
  if (kvGetString(KEYS.MIGRATION_V2) === '1') return;

  const storedSettings = readJson<Partial<AppSettings>>(KEYS.SETTINGS, {});
  const rawProfile = kvGetString(KEYS.PROFILE)
    ? readJson<Partial<UserProfile>>(KEYS.PROFILE, {})
    : null;
  const rawContacts = readJson<unknown>(KEYS.CONTACTS, []);

  const migrated = migrateLegacyProfileAndSettings({
    storedSettings,
    storedProfile: rawProfile,
    storedContacts: rawContacts,
  });

  if (migrated.migrated) {
    writeJson(KEYS.PROFILE, migrated.profile);
    writeJson(KEYS.CONTACTS, migrated.contacts);
    writeJson(KEYS.SETTINGS, {
      ...DEFAULT_SETTINGS,
      ...storedSettings,
      ...migrated.settingsPatch,
    });
  } else if (rawContacts && Array.isArray(rawContacts) && migrated.contacts.length > 0) {
    writeJson(KEYS.CONTACTS, migrated.contacts);
  }

  kvSetString(KEYS.MIGRATION_V2, '1');
}

export function loadProfile(): UserProfile {
  runLegacyMigrationOnce();
  const stored = readJson<Partial<UserProfile>>(KEYS.PROFILE, {});
  const settingsLang = readJson<Partial<AppSettings>>(KEYS.SETTINGS, {}).language;
  return {
    protectedName: stored.protectedName?.trim() ?? DEFAULT_USER_PROFILE.protectedName,
    addressAs: stored.addressAs?.trim() ?? DEFAULT_USER_PROFILE.addressAs,
    language: stored.language ?? settingsLang ?? DEFAULT_USER_PROFILE.language,
  };
}

export function saveProfile(next: UserProfile): UserProfile {
  const normalized: UserProfile = {
    protectedName: next.protectedName.trim(),
    addressAs: next.addressAs.trim(),
    language: next.language,
  };
  writeJson(KEYS.PROFILE, normalized);
  return normalized;
}

export function getDisplayName(
  profile?: Partial<UserProfile> | null,
  lang?: AppLanguage
): string {
  const resolvedProfile = profile ?? loadProfile();
  return getDisplayNameFromProfile(resolvedProfile, lang ?? resolvedProfile.language);
}

export function loadSettings(): AppSettings {
  runLegacyMigrationOnce();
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
  runLegacyMigrationOnce();
  const raw = readJson<unknown>(KEYS.CONTACTS, []);
  return sanitizeMigratedContacts(raw).contacts;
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
