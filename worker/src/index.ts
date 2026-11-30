/**
 * Cloudflare Worker proxy for Pause ("A calm voice before you pay.")
 * Zero-cost architecture (Cloudflare Workers Free Plan + Workers KV + Gemini Free Tier + FCM HTTP v1).
 *
 * Endpoints:
 * - GET  /health               -> Health check
 * - POST /analyze              -> Calls Gemini with transcript / SMS text and returns strict JSON
 * - POST /stt                  -> Forwards multipart audio chunk to Sarvam Saaras v4 STT
 * - POST /pair/create          -> Registers a 6-digit family pairing code
 * - POST /pair/join            -> Links family phone's FCM token to the 6-digit code
 * - POST /alert                -> Sends FCM push + stores metadata-only alert (NO transcript stored)
 * - GET  /alerts?code=XXXXXX   -> Returns recent alerts for Family Mode (metadata only, no transcript)
 */

export interface Env {
  PAUSE_KV?: KVNamespace;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  SARVAM_API_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  /** Comma-separated list of extra allowed origins, e.g. "https://my-app.pages.dev" */
  ALLOWED_ORIGINS?: string;
  /** Optional Expo access token (only if "enhanced push security" is on for the project). */
  EXPO_ACCESS_TOKEN?: string;
}

const VALID_SCAM_TYPES = [
  'fake_bank_kyc',
  'electricity_cutoff',
  'digital_arrest',
  'courier_customs',
  'family_emergency',
  'investment',
  'none',
] as const;

type ScamType = (typeof VALID_SCAM_TYPES)[number];

type AnalyzeRequest = {
  transcript?: string;
  source?: 'call' | 'sms';
  userLanguage?: 'hi' | 'en';
  oneSided?: boolean;
};

type AnalyzeResponse = {
  risk: number;
  scam_type: ScamType;
  reasons: string[];
  language_detected: string;
};

type PairingRecord = {
  code: string;
  displayName?: string;
  familyToken?: string;
  /** Expo push tokens of every paired family phone. */
  expoTokens?: string[];
  createdAt: number;
  updatedAt: number;
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const SCAM_LABELS_EN: Record<ScamType, string> = {
  fake_bank_kyc: 'Fake Bank / KYC',
  electricity_cutoff: 'Electricity Cutoff',
  digital_arrest: 'Fake Police / Digital Arrest',
  courier_customs: 'Courier / Customs',
  family_emergency: 'Family Emergency',
  investment: 'Investment',
  none: 'Suspicious Call',
};

function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token.trim());
}

/**
 * Sends a family alert to every Expo token. Payload: name, scam type, risk points and
 * the alert id only, never transcript text or audio. Never throws.
 */
async function sendExpoFamilyPush(
  env: Env,
  tokens: string[],
  alert: { id: string; code: string; displayName: string; scamType: ScamType; riskScore: number }
): Promise<{ sent: number; failed: number; invalidTokens: string[] }> {
  const valid = Array.from(new Set(tokens.filter(isExpoPushToken)));
  if (valid.length === 0) return { sent: 0, failed: 0, invalidTokens: [] };
  const name = alert.displayName.trim() || 'Your family member';
  const body = `${name} may be on a scam call (${SCAM_LABELS_EN[alert.scamType]}, risk ${alert.riskScore}/100). Call them before they share an OTP or money.`;
  const messages = valid.map((to) => ({
    to,
    title: 'Pause safety alert',
    body,
    sound: 'default',
    priority: 'high',
    channelId: 'family-alerts',
    data: { type: 'family_alert', alertId: alert.id, code: alert.code },
  }));
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
  try {
    const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ status?: string; details?: { error?: string } }>;
    };
    const tickets = Array.isArray(json.data) ? json.data : [];
    let sent = 0;
    let failed = 0;
    const invalidTokens: string[] = [];
    valid.forEach((token, i) => {
      const ticket = tickets[i];
      if (ticket?.status === 'ok') {
        sent += 1;
      } else {
        failed += 1;
        if (ticket?.details?.error === 'DeviceNotRegistered') invalidTokens.push(token);
      }
    });
    return { sent, failed, invalidTokens };
  } catch {
    return { sent: 0, failed: valid.length, invalidTokens: [] };
  }
}

type AlertPayload = {
  code?: string;
  riskScore?: number;
  scamType?: ScamType;
  timestamp?: number;
  displayName?: string;
  message?: string;
};

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

/** Origins always allowed regardless of ALLOWED_ORIGINS env var. */
const ALWAYS_ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://localhost:8081',
]);

/**
 * Returns CORS headers appropriate for this request's Origin.
 * - No Origin header (native Android): no ACAO restriction returned.
 * - Origin in ALWAYS_ALLOWED_ORIGINS or ALLOWED_ORIGINS env or *.pages.dev: reflect it.
 * - Any other Origin: omit ACAO so the browser blocks the cross-origin read.
 */
function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) {
    // Native Android request — no Origin header; no CORS restriction needed.
    return {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
  }
  const extraOrigins = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowed =
    ALWAYS_ALLOWED_ORIGINS.has(origin) ||
    extraOrigins.includes(origin) ||
    origin.endsWith('.pages.dev');
  return {
    'Access-Control-Allow-Origin': allowed ? origin : '',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

/**
 * Per-IP, per-endpoint rate limiter backed by Workers KV.
 * Minute bucket key: `rl_min:{ip}:{endpoint}:{minute_epoch}`
 * Day bucket key:    `rl_day:{ip}:{endpoint}:{day_epoch}`
 */
async function checkRateLimit(
  env: Env,
  ip: string,
  endpoint: string,
  limitPerMin: number,
  limitPerDay: number | null
): Promise<{ allowed: boolean; retryAfter: number }> {
  if (!env.PAUSE_KV) return { allowed: true, retryAfter: 0 };

  const now = Date.now();
  const minBucket = Math.floor(now / 60_000);
  const dayBucket = Math.floor(now / 86_400_000);
  const minKey = `rl_min:${ip}:${endpoint}:${minBucket}`;
  const dayKey = `rl_day:${ip}:${endpoint}:${dayBucket}`;

  const [minRaw, dayRaw] = await Promise.all([
    env.PAUSE_KV.get(minKey),
    limitPerDay !== null ? env.PAUSE_KV.get(dayKey) : Promise.resolve(null),
  ]);
  const minCount = minRaw ? Number(minRaw) : 0;
  const dayCount = dayRaw ? Number(dayRaw) : 0;

  if (minCount >= limitPerMin) return { allowed: false, retryAfter: 60 };
  if (limitPerDay !== null && dayCount >= limitPerDay) return { allowed: false, retryAfter: 86400 };

  await Promise.all([
    env.PAUSE_KV.put(minKey, String(minCount + 1), { expirationTtl: 61 }),
    limitPerDay !== null
      ? env.PAUSE_KV.put(dayKey, String(dayCount + 1), { expirationTtl: 86401 })
      : Promise.resolve(),
  ]);
  return { allowed: true, retryAfter: 0 };
}

function clampRisk(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeScamType(value: unknown): ScamType {
  if (typeof value === 'string' && (VALID_SCAM_TYPES as readonly string[]).includes(value)) {
    return value as ScamType;
  }
  return 'none';
}

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createServiceAccountJwt(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = JSON.stringify({ alg: 'RS256', typ: 'JWT' });
  const payload = JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  });

  const enc = new TextEncoder();
  const signingInput = `${b64url(enc.encode(header))}.${b64url(enc.encode(payload))}`;

  const pem = sa.private_key
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s+/g, '');
  const binaryDer = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    enc.encode(signingInput)
  );

  return `${signingInput}.${b64url(new Uint8Array(signature))}`;
}

async function getFcmAccessToken(env: Env, sa: ServiceAccount): Promise<string> {
  const cacheKey = 'fcm_oauth_token';
  if (env.PAUSE_KV) {
    const cached = await env.PAUSE_KV.get(cacheKey);
    if (cached) return cached;
  }

  const assertion = await createServiceAccountJwt(sa);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`OAuth token exchange failed (${res.status}): ${detail}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth response missing access_token');
  }

  if (env.PAUSE_KV) {
    await env.PAUSE_KV.put(cacheKey, data.access_token, { expirationTtl: 3000 });
  }
  return data.access_token;
}

async function sendFcmPush(
  env: Env,
  token: string,
  alert: {
    code: string;
    riskScore: number;
    scamType: ScamType;
    timestamp: number;
    displayName: string;
    message: string;
  }
): Promise<{ sent: boolean; detail?: string }> {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return { sent: false, detail: 'FIREBASE_SERVICE_ACCOUNT_JSON secret not configured' };
  }

  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
  const sendWithToken = async (accessToken: string) =>
    fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: {
            title: `Pause Alert (Risk ${alert.riskScore}/100)`,
            body: alert.message,
          },
          android: {
            priority: 'high',
          },
          data: {
            type: 'pause_scam_alert',
            pairingCode: alert.code,
            riskScore: String(alert.riskScore),
            scamType: alert.scamType,
            timestamp: String(alert.timestamp),
            displayName: alert.displayName,
            message: alert.message,
          },
        },
      }),
    });

  let accessToken = await getFcmAccessToken(env, sa);
  let res = await sendWithToken(accessToken);

  if (res.status === 401 && env.PAUSE_KV) {
    await env.PAUSE_KV.delete('fcm_oauth_token');
    accessToken = await getFcmAccessToken(env, sa);
    res = await sendWithToken(accessToken);
  }

  if (!res.ok) {
    return { sent: false, detail: `FCM HTTP ${res.status}: ${await res.text()}` };
  }

  return { sent: true };
}

async function handleAnalyze(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>
): Promise<Response> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const rl = await checkRateLimit(env, ip, 'analyze', 30, null);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'rate_limit_exceeded', retry_after: rl.retryAfter },
      429,
      corsHeaders
    );
  }

  if (!env.GEMINI_API_KEY) {
    return jsonResponse({ error: 'GEMINI_API_KEY secret is not configured on Worker' }, 503, corsHeaders);
  }

  const body = (await request.json().catch(() => ({}))) as AnalyzeRequest;
  const transcript = (body.transcript ?? '').trim();
  if (!transcript) {
    return jsonResponse(
      {
        risk: 0,
        scam_type: 'none',
        reasons: [],
        language_detected: 'unknown',
      } satisfies AnalyzeResponse,
      200,
      corsHeaders
    );
  }

  const primaryModel = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const candidateModels = Array.from(new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-3.8-flash']));
  const contextLabel =
    body.source === 'sms'
      ? 'SMS message'
      : body.oneSided
        ? "last 30 seconds of ONLY the user's own speech during an earpiece/headset call (caller audio is NOT captured)"
        : 'last 30 seconds of phone call transcript';

  const systemInstruction = [
    'You protect elderly Indian smartphone users (55+) from phone and SMS scams in Hindi, Hinglish, and Indian English.',
    `Analyze the ${contextLabel}.`,
    body.oneSided
      ? 'This transcript is ONE-SIDED (only what the user said on earpiece/headset). Treat reading 4-8 digits out loud, mentioning OTP/PIN/CVV/AnyDesk/QR scan/payment transfer, repeating KYC/arrest/CBI claims, or fearful pleading as high-risk scam compliance indicators.'
      : '',
    'Return ONLY JSON matching the schema: {risk: 0-100, scam_type: one of [fake_bank_kyc, electricity_cutoff, digital_arrest, courier_customs, family_emergency, investment, none], reasons: [short strings], language_detected}.',
    'Keep each reason short, plain, and clear (max 12 words).',
    'Normal delivery, medical, or family calls with no request for OTP, PIN, money, remote access, or threats must score below 35 with scam_type "none".',
    'An isolated mention of "OTP" without bank/KYC/account/threat context, or a routine delivery/cab/service OTP (e.g., courier, Zomato, Uber), must score 35 or below with scam_type "none".',
    'Only score 70+ as fake_bank_kyc when the caller asks for a bank/UPI/card OTP, PIN, or CVV, or links OTP to KYC expiry, account block, refund, or urgency.',
  ]
    .filter(Boolean)
    .join(' ');

  let geminiRes: Response | null = null;
  let lastStatus = 502;
  let lastErrText = 'Unknown Gemini upstream error';

  for (const model of candidateModels) {
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          risk: { type: 'INTEGER' },
          scam_type: {
            type: 'STRING',
            enum: [...VALID_SCAM_TYPES],
          },
          reasons: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          language_detected: { type: 'STRING' },
        },
        required: ['risk', 'scam_type', 'reasons', 'language_detected'],
      },
    };

    if (model === 'gemini-3.8-flash') {
      generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    try {
      const attempt = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${systemInstruction}\n\nTranscript/Text:\n"""\n${transcript.slice(-3000)}\n"""`,
                },
              ],
            },
          ],
          generationConfig,
        }),
        signal: controller.signal,
      });

      if (attempt.ok) {
        geminiRes = attempt;
        break;
      }

      lastStatus = attempt.status;
      lastErrText = await attempt.text();
    } catch (err) {
      lastStatus = 504;
      lastErrText = err instanceof Error ? err.message : 'Upstream timeout';
    } finally {
      clearTimeout(timeout);
    }
  }

  if (!geminiRes) {
    return jsonResponse({ error: `Gemini upstream ${lastStatus}`, detail: lastErrText }, 502, corsHeaders);
  }

  const payload = (await geminiRes.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  let parsed: Partial<AnalyzeResponse> = {};
  try {
    parsed = JSON.parse(rawText) as Partial<AnalyzeResponse>;
  } catch {
    parsed = {};
  }

  const result: AnalyzeResponse = {
    risk: clampRisk(parsed.risk),
    scam_type: normalizeScamType(parsed.scam_type),
    reasons: Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 4)
      : [],
    language_detected:
      typeof parsed.language_detected === 'string' && parsed.language_detected.trim().length > 0
        ? parsed.language_detected.trim()
        : 'unknown',
  };

  return jsonResponse(result, 200, corsHeaders);
}

const SARVAM_KEYTERMS = [
  'OTP',
  'UPI PIN',
  'AnyDesk',
  'TeamViewer',
  'KYC',
  'CBI',
  'digital arrest',
  'RBI',
  'customs',
  'bijli',
  'account block',
];

async function handleStt(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>
): Promise<Response> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const rl = await checkRateLimit(env, ip, 'stt', 20, 100);
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'rate_limit_exceeded', retry_after: rl.retryAfter },
      429,
      corsHeaders
    );
  }

  if (!env.SARVAM_API_KEY) {
    return jsonResponse({ error: 'SARVAM_API_KEY secret is not configured on Worker' }, 503, corsHeaders);
  }

  const incomingForm = await request.formData().catch(() => null);
  const file = incomingForm?.get('file');
  if (!file || typeof file === 'string') {
    return jsonResponse({ error: 'Multipart form field "file" is required' }, 400, corsHeaders);
  }

  const outgoingForm = new FormData();
  const filename = (file as File).name || 'chunk.m4a';
  outgoingForm.append('file', file, filename);
  outgoingForm.append('model', 'saaras:v4');
  outgoingForm.append('mode', 'codemix');
  outgoingForm.append('language_code', 'unknown');
  outgoingForm.append('keyterms', JSON.stringify(SARVAM_KEYTERMS));

  const sarvamRes = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: {
      'api-subscription-key': env.SARVAM_API_KEY,
    },
    body: outgoingForm,
  });

  if (sarvamRes.status === 403) {
    const detail = await sarvamRes.text().catch(() => '');
    return jsonResponse(
      {
        error: 'Sarvam API key is invalid or unauthorized (403). Check SARVAM_API_KEY on Worker.',
        code: 403,
        detail,
      },
      403,
      corsHeaders
    );
  }

  if (sarvamRes.status === 429) {
    const detail = await sarvamRes.text().catch(() => '');
    return jsonResponse(
      {
        error: 'Sarvam rate limit reached or credits exhausted (429).',
        code: 429,
        detail,
      },
      429,
      corsHeaders
    );
  }

  if (!sarvamRes.ok) {
    const detail = await sarvamRes.text().catch(() => '');
    return jsonResponse(
      { error: `Sarvam upstream ${sarvamRes.status}`, detail },
      502,
      corsHeaders
    );
  }

  const data = (await sarvamRes.json().catch(() => ({}))) as {
    transcript?: string;
    language_code?: string;
  };

  return jsonResponse(
    {
      transcript: typeof data.transcript === 'string' ? data.transcript.trim() : '',
      language_code:
        typeof data.language_code === 'string' && data.language_code.trim().length > 0
          ? data.language_code.trim()
          : 'unknown',
    },
    200,
    corsHeaders
  );
}

async function handlePairCreate(request: Request, env: Env): Promise<Response> {
  if (!env.PAUSE_KV) {
    return jsonResponse({ error: 'PAUSE_KV binding not configured' }, 503);
  }
  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    displayName?: string;
  };
  const code = String(body.code ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Pairing code must be 6 digits' }, 400);
  }

  const existingRaw = await env.PAUSE_KV.get(`pair:${code}`);
  const existing = existingRaw ? (JSON.parse(existingRaw) as PairingRecord) : null;

  const record: PairingRecord = {
    code,
    displayName: body.displayName?.trim() || existing?.displayName || '',
    familyToken: existing?.familyToken,
    expoTokens: existing?.expoTokens,
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };

  await env.PAUSE_KV.put(`pair:${code}`, JSON.stringify(record), {
    expirationTtl: 60 * 60 * 24 * 30,
  });

  return jsonResponse({ ok: true, code });
}

async function handlePairJoin(request: Request, env: Env): Promise<Response> {
  if (!env.PAUSE_KV) {
    return jsonResponse({ error: 'PAUSE_KV binding not configured' }, 503);
  }
  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    fcmToken?: string;
    expoPushToken?: string;
  };
  const code = String(body.code ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Pairing code must be 6 digits' }, 400);
  }

  const existingRaw = await env.PAUSE_KV.get(`pair:${code}`);
  const existing = existingRaw ? (JSON.parse(existingRaw) as PairingRecord) : null;

  const record: PairingRecord = {
    code,
    displayName: existing?.displayName || '',
    familyToken: body.fcmToken?.trim() || existing?.familyToken,
    expoTokens: Array.from(
      new Set([
        ...(existing?.expoTokens ?? []),
        ...(isExpoPushToken(body.expoPushToken) ? [body.expoPushToken.trim()] : []),
      ])
    ).slice(-10),
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };

  await env.PAUSE_KV.put(`pair:${code}`, JSON.stringify(record), {
    expirationTtl: 60 * 60 * 24 * 30,
  });

  return jsonResponse({
    ok: true,
    code,
    fcmLinked: Boolean(record.familyToken),
    expoLinked: (record.expoTokens ?? []).length > 0,
  });
}

async function handleAlertSend(request: Request, env: Env): Promise<Response> {
  if (!env.PAUSE_KV) {
    return jsonResponse({ error: 'PAUSE_KV binding not configured' }, 503);
  }

  // Privacy: strictly accept only riskScore, scamType, timestamp, code, displayName, and short alert message — never transcript.
  const body = (await request.json().catch(() => ({}))) as AlertPayload;
  const code = String(body.code ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Valid 6-digit pairing code required' }, 400);
  }

  const pairRaw = await env.PAUSE_KV.get(`pair:${code}`);
  const pair = pairRaw ? (JSON.parse(pairRaw) as PairingRecord) : null;

  const riskScore = clampRisk(body.riskScore);
  const scamType = normalizeScamType(body.scamType);
  const timestamp = typeof body.timestamp === 'number' ? body.timestamp : Date.now();
  const displayName =
    body.displayName?.trim() || pair?.displayName?.trim() || 'aapke parivaar ke sadasya';
  const message =
    typeof body.message === 'string' && body.message.trim().length > 0
      ? body.message.trim().slice(0, 220)
      : `${displayName} ke phone par ek sandigdh call aayi. Risk ${riskScore}. Turant unhe call kijiye.`;

  const alertEntry = {
    id: `${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    pairingCode: code,
    riskScore,
    scamType,
    timestamp,
    displayName,
    message,
  };

  const alertsKey = `alerts:${code}`;
  const prevRaw = await env.PAUSE_KV.get(alertsKey);
  const prev = prevRaw ? (JSON.parse(prevRaw) as Array<typeof alertEntry>) : [];
  const next = [alertEntry, ...prev].slice(0, 25);

  await env.PAUSE_KV.put(alertsKey, JSON.stringify(next), {
    expirationTtl: 60 * 60 * 24 * 7,
  });

  let fcmResult: { sent: boolean; detail?: string } = {
    sent: false,
    detail: 'Family device has not linked an FCM token yet; stored in KV feed.',
  };

  if (pair?.familyToken) {
    fcmResult = await sendFcmPush(env, pair.familyToken, {
      code,
      riskScore,
      scamType,
      timestamp,
      displayName,
      message,
    });
  }

  // Phone notifications via Expo Push. A failure never blocks the alert: it is already
  // in the KV feed the dashboard reads.
  const expoResult = await sendExpoFamilyPush(env, pair?.expoTokens ?? [], {
    id: alertEntry.id,
    code,
    displayName: body.displayName?.trim() || pair?.displayName?.trim() || '',
    scamType,
    riskScore,
  });
  if (pair && expoResult.invalidTokens.length > 0) {
    const kept = (pair.expoTokens ?? []).filter((t) => !expoResult.invalidTokens.includes(t));
    await env.PAUSE_KV.put(`pair:${code}`, JSON.stringify({ ...pair, expoTokens: kept, updatedAt: Date.now() }), {
      expirationTtl: 60 * 60 * 24 * 30,
    });
  }

  return jsonResponse({
    ok: true,
    alertId: alertEntry.id,
    fcmSent: fcmResult.sent,
    fcmDetail: fcmResult.detail,
    expoPushSent: expoResult.sent,
    expoPushFailed: expoResult.failed,
  });
}

async function handleAlertsFetch(request: Request, env: Env): Promise<Response> {
  if (!env.PAUSE_KV) {
    return jsonResponse({ error: 'PAUSE_KV binding not configured' }, 503);
  }
  const url = new URL(request.url);
  const code = String(url.searchParams.get('code') ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    return jsonResponse({ error: 'Valid 6-digit code query parameter required' }, 400);
  }

  const raw = await env.PAUSE_KV.get(`alerts:${code}`);
  const alerts = raw ? JSON.parse(raw) : [];
  return jsonResponse({ alerts });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        return jsonResponse({ ok: true, service: 'pause-guardian-worker' }, 200, cors);
      }
      if (request.method === 'POST' && url.pathname === '/analyze') {
        return await handleAnalyze(request, env, cors);
      }
      if (request.method === 'POST' && url.pathname === '/stt') {
        return await handleStt(request, env, cors);
      }
      if (request.method === 'POST' && url.pathname === '/pair/create') {
        return await handlePairCreate(request, env);
      }
      if (request.method === 'POST' && url.pathname === '/pair/join') {
        return await handlePairJoin(request, env);
      }
      if (request.method === 'POST' && url.pathname === '/alert') {
        return await handleAlertSend(request, env);
      }
      if (request.method === 'GET' && url.pathname === '/alerts') {
        return await handleAlertsFetch(request, env);
      }

      return jsonResponse({ error: 'Not found' }, 404, cors);
    } catch (error) {
      return jsonResponse(
        { error: error instanceof Error ? error.message : 'Internal worker error' },
        500,
        cors
      );
    }
  },
};
