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

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function resolveEndpointUrl(workerUrl: string, path: '/analyze' | '/stt'): string | null {
  const base = cleanBaseUrl(workerUrl);
  if (base) {
    return `${base}${path}`;
  }
  if (isBrowserRuntime()) {
    return `/api${path}`;
  }
  return null;
}

export type AnalyzeWorkerDetailedResult = {
  result: LlmAnalysisResult | null;
  keyNotSet: boolean;
};

export async function analyzeWithWorkerWithStatus(params: {
  workerUrl: string;
  transcript: string;
  source: 'call' | 'sms';
  userLanguage: AppLanguage;
  oneSided?: boolean;
}): Promise<AnalyzeWorkerDetailedResult> {
  const endpoint = resolveEndpointUrl(params.workerUrl, '/analyze');
  if (!endpoint || !params.transcript.trim()) {
    return { result: null, keyNotSet: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(endpoint, {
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
    const data = (await res.json().catch(() => ({}))) as Partial<LlmAnalysisResult> & {
      error?: string;
    };
    if (data?.error === 'key_not_set') {
      return { result: null, keyNotSet: true };
    }
    if (!res.ok || typeof data.risk !== 'number') {
      return { result: null, keyNotSet: false };
    }

    return {
      keyNotSet: false,
      result: {
        risk: Math.max(0, Math.min(100, Math.round(data.risk))),
        scam_type: (data.scam_type as ScamType) || 'none',
        reasons: Array.isArray(data.reasons) ? data.reasons : [],
        language_detected: data.language_detected || 'unknown',
      },
    };
  } catch {
    return { result: null, keyNotSet: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function analyzeWithWorker(params: {
  workerUrl: string;
  transcript: string;
  source: 'call' | 'sms';
  userLanguage: AppLanguage;
  oneSided?: boolean;
}): Promise<LlmAnalysisResult | null> {
  const detailed = await analyzeWithWorkerWithStatus(params);
  return detailed.result;
}

export async function fetchWebServerConfig(): Promise<{
  aiConfigured: boolean;
  sttConfigured: boolean;
  vapidPublicKey: string;
} | null> {
  if (!isBrowserRuntime()) return null;
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      aiConfigured?: boolean;
      sttConfigured?: boolean;
      vapidPublicKey?: string;
    };
    return {
      aiConfigured: Boolean(data.aiConfigured),
      sttConfigured: Boolean(data.sttConfigured),
      vapidPublicKey: typeof data.vapidPublicKey === 'string' ? data.vapidPublicKey : '',
    };
  } catch {
    return null;
  }
}

export async function subscribeWebFamilyAlerts(params: {
  code: string;
  subscription?: PushSubscriptionJSON | null;
}): Promise<{ ok: boolean; subscriptionCount?: number; alerts?: FamilyAlertItem[] }> {
  if (!isBrowserRuntime() || !/^\d{6}$/.test(params.code)) {
    return { ok: false };
  }
  try {
    const res = await fetch('/api/family/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: params.code,
        subscription: params.subscription ?? null,
      }),
    });
    if (!res.ok) return { ok: false };
    const json = (await res.json()) as {
      ok?: boolean;
      subscriptionCount?: number;
      alerts?: Array<{
        id: string;
        code: string;
        riskScore: number;
        scamType: ScamType;
        timestamp: number;
        message: string;
      }>;
    };
    return {
      ok: Boolean(json.ok),
      subscriptionCount: json.subscriptionCount,
      alerts: Array.isArray(json.alerts)
        ? json.alerts.map((a) => ({
            id: a.id,
            pairingCode: a.code,
            riskScore: a.riskScore,
            scamType: a.scamType,
            timestamp: a.timestamp,
            message: a.message,
            deliveredVia: 'web_push' as const,
          }))
        : [],
    };
  } catch {
    return { ok: false };
  }
}

export async function sendWebFamilyAlert(params: {
  code: string;
  riskScore: number;
  scamType: ScamType;
  timestamp: number;
  displayName?: string;
  message?: string;
}): Promise<{ ok: boolean; pushSent?: number }> {
  if (!isBrowserRuntime() || !/^\d{6}$/.test(params.code)) {
    return { ok: false };
  }
  try {
    // Privacy: strictly metadata + displayName + short calm alert message (NEVER transcript).
    const res = await fetch('/api/family/alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: params.code,
        riskScore: params.riskScore,
        scamType: params.scamType,
        timestamp: params.timestamp,
        displayName: params.displayName?.trim() || '',
        message: params.message,
      }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; pushSent?: number };
    return { ok: Boolean(data.ok), pushSent: data.pushSent };
  } catch {
    return { ok: false };
  }
}

export async function fetchWebFamilyAlerts(code: string): Promise<FamilyAlertItem[]> {
  if (!isBrowserRuntime() || !/^\d{6}$/.test(code)) return [];
  try {
    const res = await fetch(`/api/family/alerts?code=${encodeURIComponent(code)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      alerts?: Array<{
        id: string;
        code: string;
        riskScore: number;
        scamType: ScamType;
        timestamp: number;
        message: string;
      }>;
    };
    if (!Array.isArray(data.alerts)) return [];
    return data.alerts.map((a) => ({
      id: a.id,
      pairingCode: a.code,
      riskScore: a.riskScore,
      scamType: a.scamType,
      timestamp: a.timestamp,
      message: a.message,
      deliveredVia: 'web_push',
    }));
  } catch {
    return [];
  }
}

export async function transcribeBlobWithServerStt(params: {
  blob: Blob;
  filename?: string;
  timeoutMs?: number;
  /** When set, the chunk goes to the Worker's /stt (Sarvam key on Cloudflare). */
  workerUrl?: string;
}): Promise<WorkerSttResult> {
  if (!isBrowserRuntime()) {
    return {
      ok: false,
      status: 400,
      reason: 'unavailable',
      error: 'Web audio blob upload only supported in browser',
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 6000);
  try {
    const form = new FormData();
    form.append('file', params.blob, params.filename ?? 'chunk.webm');
    const endpoint = resolveEndpointUrl(params.workerUrl ?? '', '/stt') ?? '/api/stt';
    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      transcript?: string;
      language_code?: string;
      error?: string;
    };
    if (data.error === 'key_not_set') {
      return {
        ok: false,
        status: res.status,
        reason: 'unavailable',
        error: 'key_not_set',
        keyNotSet: true,
      };
    }
    if (res.status === 403 || res.status === 429) {
      return {
        ok: false,
        status: res.status,
        reason: res.status === 403 ? 'bad_key' : 'rate_limit',
        error: data.error || `HTTP ${res.status}`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        reason: 'unavailable',
        error: data.error || `HTTP ${res.status}`,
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
      error: isAbort ? 'Server /stt timed out' : 'Network request to /api/stt failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function registerPairingCodeOnWorker(
  workerUrl: string,
  code: string,
  displayName: string
): Promise<boolean> {
  const base = cleanBaseUrl(workerUrl);
  if (!base || !/^\d{6}$/.test(code)) return false;
  try {
    const res = await fetch(`${base}/pair/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, displayName: displayName.trim() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function joinFamilyPairingOnWorker(
  workerUrl: string,
  code: string,
  fcmToken: string,
  expoPushToken?: string
): Promise<boolean> {
  const base = cleanBaseUrl(workerUrl);
  if (!base || !/^\d{6}$/.test(code)) return false;
  try {
    const res = await fetch(`${base}/pair/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, fcmToken, expoPushToken: expoPushToken || undefined }),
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
  displayName?: string;
  message: string;
}): Promise<{ ok: boolean; fcmSent: boolean }> {
  const base = cleanBaseUrl(params.workerUrl);
  if (!base || !/^\d{6}$/.test(params.code)) {
    return { ok: false, fcmSent: false };
  }
  try {
    // Privacy: strictly send riskScore, scamType, timestamp, code, displayName, short message (NEVER transcript).
    const res = await fetch(`${base}/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: params.code,
        riskScore: params.riskScore,
        scamType: params.scamType,
        timestamp: params.timestamp,
        displayName: params.displayName?.trim() || '',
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
      keyNotSet?: boolean;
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
  const endpoint = resolveEndpointUrl(params.workerUrl, '/stt');
  if (!endpoint || !params.audioUri) {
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
    // Native WAV chunks arrive as bare paths; React Native's uploader needs a URI scheme
    // or it cannot read the file.
    const uploadUri = params.audioUri.startsWith('/') ? `file://${params.audioUri}` : params.audioUri;
    form.append('file', {
      uri: uploadUri,
      name: `chunk.${ext}`,
      type: mimeType,
    } as unknown as Blob);

    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      transcript?: string;
      language_code?: string;
      error?: string;
    };

    if (data.error === 'key_not_set') {
      return {
        ok: false,
        status: res.status,
        reason: 'unavailable',
        error: 'key_not_set',
        keyNotSet: true,
      };
    }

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
