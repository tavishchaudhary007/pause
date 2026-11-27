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
}): Promise<LlmAnalysisResult | null> {
  const base = cleanBaseUrl(params.workerUrl);
  if (!base || !params.transcript.trim()) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(`${base}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: params.transcript,
        source: params.source,
        userLanguage: params.userLanguage,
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

/**
 * Optional Sarvam Saaras STT upgrade (when enabled in settings with user's free signup key).
 * Note: Audio URI is passed transiently and never persisted by Pause.
 */
export async function transcribeWithSarvamSaaras(params: {
  audioUri: string;
  apiKey: string;
  languageCode?: 'hi-IN' | 'en-IN' | 'unknown';
}): Promise<string | null> {
  if (!params.apiKey.trim() || !params.audioUri) return null;
  try {
    const form = new FormData();
    form.append('file', {
      uri: params.audioUri,
      name: 'audio.wav',
      type: 'audio/wav',
    } as unknown as Blob);
    form.append('model', 'saaras:v4');
    form.append('mode', 'transcribe');
    form.append('language_code', params.languageCode ?? 'unknown');

    const res = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': params.apiKey.trim(),
      },
      body: form,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { transcript?: string };
    return data.transcript?.trim() || null;
  } catch {
    return null;
  }
}
