import { APP_CONFIG } from '../constants/app';
import type { AppLanguage, AppSettings, CallSummary, SafeNumberEntry, UiMode } from '../types/pause';

export const SARVAM_CHUNK_CONFIG = {
  sampleRateHz: 16000,
  channels: 1,
  chunkDurationMs: 5000,
  maxDurationMs: 29000,
  sttTimeoutMs: 4000,
} as const;

export const ACCESSIBILITY_FLAT_MIC_WINDOW_MS = 8000;

/**
 * Distinct long-short-long cheek vibration pattern repeated twice for earpiece warnings.
 */
export const ONE_SIDED_CHEEK_VIBRATION = [
  0, 500, 120, 180, 120, 500,
  350, 500, 120, 180, 120, 500,
];

export type SttFallbackReason = 'timeout' | 'rate_limit' | 'bad_key' | 'network' | 'unavailable';

export function evaluateAccessibilityFlatMic(params: {
  elapsedMs: number;
  minDb: number;
  maxDb: number;
  sampleCount: number;
  transcriptCount: number;
}): { isFlat: boolean; reason: 'transcript_received' | 'collecting' | 'active_audio' | 'flat_level' } {
  if (params.transcriptCount > 0) {
    return { isFlat: false, reason: 'transcript_received' };
  }
  if (params.elapsedMs < ACCESSIBILITY_FLAT_MIC_WINDOW_MS || params.sampleCount === 0) {
    return { isFlat: false, reason: 'collecting' };
  }
  const dbSpan = params.maxDb - params.minDb;
  const isDigitalSilence = params.maxDb <= -72;
  const isStuckFloor = dbSpan < 1.2 && params.maxDb < -55;
  if (isDigitalSilence || isStuckFloor) {
    return { isFlat: true, reason: 'flat_level' };
  }
  return { isFlat: false, reason: 'active_audio' };
}

export function selectRealCallChunkEngine(params: {
  isOnline: boolean;
  workerUrl: string;
  /** Settings "Prefer on-device offline STT": real-call chunks go to Vosk. */
  preferOffline?: boolean;
}): 'sarvam' | 'vosk' {
  if (params.preferOffline) return 'vosk';
  return params.isOnline && params.workerUrl.trim().length > 0 ? 'sarvam' : 'vosk';
}

export function canUseSarvamStt(
  settings: Pick<AppSettings, 'useSarvamStt' | 'workerUrl'>,
  isOnline: boolean
): boolean {
  return Boolean(settings.useSarvamStt && settings.workerUrl.trim() && isOnline);
}

export function shouldFallbackToOnDeviceStt(result: {
  ok: boolean;
  status?: number;
  reason?: SttFallbackReason;
}): boolean {
  return !result.ok;
}

export function buildSarvamFallbackMessage(
  lang: AppLanguage,
  reason: SttFallbackReason
): string {
  if (lang === 'hi') {
    if (reason === 'rate_limit') {
      return 'Sarvam सीमा/क्रेडिट समाप्त — इस कॉल के लिए ऑन-डिवाइस पहचान चालू है।';
    }
    if (reason === 'timeout') {
      return 'Sarvam धीमा है (>4s) — इस कॉल के लिए ऑन-डिवाइस पहचान चालू है।';
    }
    if (reason === 'bad_key') {
      return 'Sarvam कुंजी अमान्य (403) — ऑन-डिवाइस पहचान चालू है।';
    }
    return 'Sarvam उपलब्ध नहीं है — इस कॉल के लिए ऑन-डिवाइस पहचान चालू है।';
  }

  if (reason === 'rate_limit') {
    return 'Sarvam rate limit/credits reached (429) — using on-device speech for this call.';
  }
  if (reason === 'timeout') {
    return 'Sarvam STT timed out (>4s) — switched to on-device speech for this call.';
  }
  if (reason === 'bad_key') {
    return 'Sarvam key invalid (403) — switched to on-device speech for this call.';
  }
  return 'Sarvam STT unavailable — switched to on-device speech for this call.';
}

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PIN_SALT = 'pause_pin_v1_salt';

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

/**
 * Deterministic pure-JS digest for 4-digit parent-lock PINs.
 * Avoids storing raw PIN digits in local MMKV storage.
 */
export function hashPin(pin: string): string {
  const clean = pin.trim();
  const input = `${PIN_SALT}:${clean}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  if (!isValidFourDigitPin(pin) || !storedHash) return false;
  return hashPin(pin) === storedHash;
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function isPhoneInSafeNumbers(phone: string, safeNumbers: SafeNumberEntry[]): boolean {
  const target = normalizePhoneDigits(phone);
  if (!target || target === 'unknown') return false;
  return safeNumbers.some((entry) => {
    const normalized = normalizePhoneDigits(entry.phone);
    return normalized.length > 0 && normalized === target;
  });
}

export function isPhoneBlocked(phone: string, blockedNumbers: string[]): boolean {
  const target = normalizePhoneDigits(phone);
  if (!target) return false;
  return blockedNumbers.some((entry) => normalizePhoneDigits(entry) === target);
}

export function computeWeeklyStats(
  summaries: CallSummary[],
  now = Date.now()
): { callsCheckedThisWeek: number; scamsFlagged: number } {
  const cutoff = now - ONE_WEEK_MS;
  const weekCalls = summaries.filter((s) => s.startedAt >= cutoff && s.startedAt <= now + 60_000);
  const scamsFlagged = weekCalls.filter((s) => s.riskScore >= 40).length;
  return {
    callsCheckedThisWeek: weekCalls.length,
    scamsFlagged,
  };
}

export function filterLast24HoursSummaries(
  summaries: CallSummary[],
  now = Date.now()
): CallSummary[] {
  const cutoff = now - APP_CONFIG.TRANSCRIPT_RETENTION_MS;
  return summaries
    .filter((s) => s.startedAt >= cutoff)
    .slice()
    .sort((a, b) => b.startedAt - a.startedAt);
}

export function getInitialModePatch(mode: UiMode): Partial<AppSettings> {
  if (mode === 'standard') {
    return {
      uiMode: 'standard',
      modeSelectedOnce: true,
      standardInitialized: true,
      language: 'en',
      languageAskedOnce: true,
      voiceWarningsEnabled: false,
      vibrationEnabled: true,
      silenceAutoAlertEnabled: false,
    };
  }
  return {
    uiMode: 'simple',
    modeSelectedOnce: true,
    language: 'hi',
    voiceWarningsEnabled: false,
    vibrationEnabled: true,
    silenceAutoAlertEnabled: false,
  };
}

export function getModeSwitchPatch(
  current: AppSettings,
  nextMode: UiMode
): Partial<AppSettings> {
  if (nextMode === 'standard') {
    if (!current.standardInitialized) {
      return {
        uiMode: 'standard',
        modeSelectedOnce: true,
        standardInitialized: true,
        language: 'en',
        languageAskedOnce: true,
        voiceWarningsEnabled: false,
        silenceAutoAlertEnabled: false,
      };
    }
    return {
      uiMode: 'standard',
      modeSelectedOnce: true,
    };
  }
  return {
    uiMode: 'simple',
    modeSelectedOnce: true,
  };
}

export function canSwitchFromSimpleMode(settings: AppSettings, enteredPin?: string): boolean {
  if (settings.uiMode !== 'simple' || !settings.simpleModePinLocked) {
    return true;
  }
  return typeof enteredPin === 'string' && verifyPin(enteredPin, settings.simpleModePinHash);
}
