import type { SttFallbackReason } from '../engine/modeHelpers';
import type {
  AppLanguage,
  FamilyAlertItem,
  LlmAnalysisResult,
  ScamType,
} from '../types/pause';

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export async function analyzeWithWorker(params: {
  workerUrl: string;
  transcript: string;
  source: 'call' | 'sms';
  userLanguage: AppLanguage;
  oneSided?: boolean;
}): Promise<LlmAnalysisResult | null> {
  const base = cleanBaseUrl(params.workerUrl);
  if (!base || !params.transcript.trim()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${base}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: params.transcript,
        source: params.source,
        userLanguage: params.userLanguage,
        oneSided: Boolean(params.oneSided),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LlmAnalysisResult>;
    if (typeof data.risk !== 'number') return null;

    return {
      risk: Math.max(0, Math.min(100, Math.round(data.risk))),
      scam_type: (data.scam_type as ScamType) || 'none',
      reasons: Array.isArray(data.reasons) ? data.reasons : [],
      language_detected: data.language_detected || 'unknown',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function registerPairingCodeOnWorker(
  workerUrl: string,
  code: string,
  elderName = 'Papa'
): Promise<boolean> {
  const base = cleanBaseUrl(workerUrl);
  if (!base || !/^\d{6}$/.test(code)) return false;
  try {
    const res = await fetch(`${base}/pair/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, elderName }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function joinFamilyPairingOnWorker(
  workerUrl: string,
  code: string,
  fcmToken: string
): Promise<boolean> {
  const base = cleanBaseUrl(workerUrl);
  if (!base || !/^\d{6}$/.test(code)) return false;
  try {
    const res = await fetch(`${base}/pair/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, fcmToken }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendFamilyAlertToWorker(params: {
  workerUrl: string;
  code: string;
  riskScore: number;
  scamType: ScamType;
  timestamp: number;
  message: string;
}): Promise<{ ok: boolean; fcmSent: boolean }> {
  const base = cleanBaseUrl(params.workerUrl);
  if (!base || !/^\d{6}$/.test(params.code)) {
    return { ok: false, fcmSent: false };
  }
  try {
    // Privacy: strictly send riskScore, scamType, timestamp, code, short message (NEVER transcript).
    const res = await fetch(`${base}/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: params.code,
        riskScore: params.riskScore,
        scamType: params.scamType,
        timestamp: params.timestamp,
        message: params.message,
      }),
    });
    if (!res.ok) return { ok: false, fcmSent: false };
    const json = (await res.json()) as { ok?: boolean; fcmSent?: boolean };
    return { ok: Boolean(json.ok), fcmSent: Boolean(json.fcmSent) };
  } catch {
    return { ok: false, fcmSent: false };
  }
}

export async function fetchFamilyAlertsFromWorker(
  workerUrl: string,
  code: string
): Promise<FamilyAlertItem[]> {
  const base = cleanBaseUrl(workerUrl);
  if (!base || !/^\d{6}$/.test(code)) return [];
  try {
    const res = await fetch(`${base}/alerts?code=${encodeURIComponent(code)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { alerts?: Array<Omit<FamilyAlertItem, 'deliveredVia'>> };
    if (!Array.isArray(data.alerts)) return [];
    return data.alerts.map((a) => ({
      ...a,
      deliveredVia: 'worker_feed',
    }));
  } catch {
    return [];
  }
}

export type WorkerSttResult =
  | {
      ok: true;
      transcript: string;
      languageCode: string;
    }
  | {
      ok: false;
      status: number;
      reason: SttFallbackReason;
      error: string;
    };

/**
 * Uploads a short transient audio chunk (~5s, 16 kHz mono) to the Worker's /stt route.
 * Enforces a strict 4-second timeout so calls automatically fall back to on-device STT.
 */
export async function transcribeAudioChunkWithWorker(params: {
  workerUrl: string;
  audioUri: string;
  timeoutMs?: number;
}): Promise<WorkerSttResult> {
  const base = cleanBaseUrl(params.workerUrl);
  if (!base || !params.audioUri) {
    return {
      ok: false,
      status: 400,
      reason: 'unavailable',
      error: 'Worker URL or audio URI missing',
    };
  }

  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 4000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const extMatch = params.audioUri.match(/\.([a-z0-9]+)(?:\?|$)/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'm4a';
    const mimeType =
      ext === 'wav'
        ? 'audio/wav'
        : ext === 'amr'
          ? 'audio/amr'
          : ext === 'webm'
            ? 'audio/webm'
            : 'audio/mp4';

    const form = new FormData();
    form.append('file', {
      uri: params.audioUri,
      name: `chunk.${ext}`,
      type: mimeType,
    } as unknown as Blob);

    const res = await fetch(`${base}/stt`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      transcript?: string;
      language_code?: string;
      error?: string;
    };

    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        reason: 'bad_key',
        error: data.error || 'Sarvam API key invalid (403)',
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        status: 429,
        reason: 'rate_limit',
        error: data.error || 'Sarvam rate limit or credits exhausted (429)',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        reason: 'unavailable',
        error: data.error || `Worker /stt returned HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      transcript: typeof data.transcript === 'string' ? data.transcript.trim() : '',
      languageCode:
        typeof data.language_code === 'string' && data.language_code.trim()
          ? data.language_code.trim()
          : 'unknown',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 408 : 0,
      reason: isAbort ? 'timeout' : 'network',
      error: isAbort ? 'Worker /stt timed out after 4s' : 'Network request to Worker /stt failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}
