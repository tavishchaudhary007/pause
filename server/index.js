const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const webpush = require('web-push');
const { WebSocketServer } = require('ws');
const { isExpoPushToken, sendExpoFamilyPush } = require('./expoPush');

const VALID_SCAM_TYPES = [
  'fake_bank_kyc',
  'electricity_cutoff',
  'digital_arrest',
  'courier_customs',
  'family_emergency',
  'investment',
  'none',
];

const SCAM_TYPE_LABELS = {
  fake_bank_kyc: 'Fake Bank KYC Scam',
  electricity_cutoff: 'Electricity Cutoff Scam',
  digital_arrest: 'Fake Police / Digital Arrest',
  courier_customs: 'Courier / Customs Scam',
  family_emergency: 'Family Emergency Scam',
  investment: 'Investment Scam',
  none: 'Suspicious Call',
};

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

function readOptionalSecret(name) {
  const raw = (process.env[name] || '').trim();
  if (!raw || raw.startsWith('your_')) return '';
  return raw;
}

function clampRisk(value) {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeScamType(value) {
  return typeof value === 'string' && VALID_SCAM_TYPES.includes(value) ? value : 'none';
}

function resolveVapidKeys() {
  const envPublic = readOptionalSecret('VAPID_PUBLIC_KEY');
  const envPrivate = readOptionalSecret('VAPID_PRIVATE_KEY');
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, ephemeral: false };
  }
  const generated = webpush.generateVAPIDKeys();
  console.log(
    '[Pause Web Push] VAPID keys not set; generated temporary keys for this session. Public key:',
    generated.publicKey
  );
  return {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    ephemeral: true,
  };
}

function createFamilyStore(storePath) {
  const state = {
    subscriptions: new Map(), // code -> Map<endpoint, subscription>
    alerts: new Map(), // code -> Alert[]
    expoTokens: new Map(), // code -> Set<ExpoPushToken>
  };

  if (storePath) {
    try {
      if (fs.existsSync(storePath)) {
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          for (const [code, list] of Object.entries(parsed.subscriptions || {})) {
            if (/^\d{6}$/.test(code) && Array.isArray(list)) {
              const map = new Map();
              for (const sub of list) {
                if (sub && typeof sub.endpoint === 'string') {
                  map.set(sub.endpoint, sub);
                }
              }
              state.subscriptions.set(code, map);
            }
          }
          for (const [code, list] of Object.entries(parsed.expoTokens || {})) {
            if (/^\d{6}$/.test(code) && Array.isArray(list)) {
              state.expoTokens.set(code, new Set(list.filter(isExpoPushToken)));
            }
          }
          for (const [code, list] of Object.entries(parsed.alerts || {})) {
            if (/^\d{6}$/.test(code) && Array.isArray(list)) {
              state.alerts.set(code, list.slice(0, 30));
            }
          }
        }
      }
    } catch {
      // Non-fatal: proceed with empty in-memory store.
    }
  }

  const persist = () => {
    if (!storePath) return;
    try {
      const serializable = {
        subscriptions: {},
        alerts: {},
        expoTokens: {},
      };
      for (const [code, map] of state.subscriptions.entries()) {
        serializable.subscriptions[code] = Array.from(map.values());
      }
      for (const [code, list] of state.alerts.entries()) {
        serializable.alerts[code] = list.slice(0, 30);
      }
      for (const [code, set] of state.expoTokens.entries()) {
        serializable.expoTokens[code] = Array.from(set);
      }
      fs.writeFileSync(storePath, JSON.stringify(serializable, null, 2), 'utf8');
    } catch {
      // Read-only filesystem safe fallback: stay in memory cleanly.
    }
  };

  return {
    addSubscription(code, subscription) {
      let map = state.subscriptions.get(code);
      if (!map) {
        map = new Map();
        state.subscriptions.set(code, map);
      }
      if (subscription && typeof subscription.endpoint === 'string') {
        map.set(subscription.endpoint, subscription);
      }
      persist();
      return map.size;
    },
    getSubscriptions(code) {
      const map = state.subscriptions.get(code);
      return map ? Array.from(map.values()) : [];
    },
    removeSubscription(code, endpoint) {
      const map = state.subscriptions.get(code);
      if (!map) return;
      map.delete(endpoint);
      persist();
    },
    prependAlert(code, alert) {
      const prev = state.alerts.get(code) || [];
      const next = [alert, ...prev].slice(0, 30);
      state.alerts.set(code, next);
      persist();
      return next;
    },
    getAlerts(code) {
      return state.alerts.get(code) || [];
    },
    addExpoToken(code, token) {
      let set = state.expoTokens.get(code);
      if (!set) {
        set = new Set();
        state.expoTokens.set(code, set);
      }
      set.add(token);
      persist();
      return set.size;
    },
    getExpoTokens(code) {
      return Array.from(state.expoTokens.get(code) || []);
    },
    removeExpoToken(code, token) {
      const set = state.expoTokens.get(code);
      if (!set) return;
      set.delete(token);
      persist();
    },
  };
}

function buildFamilyAlertMessage(riskScore, scamType, timestamp, displayName, customMessage) {
  const safeName =
    typeof displayName === 'string' && displayName.trim()
      ? displayName.trim()
      : 'aapke parivaar ke sadasya';
  const baseLine =
    typeof customMessage === 'string' && customMessage.trim()
      ? customMessage.trim()
      : `${safeName} ke phone par ek sandigdh call aayi. Risk ${riskScore}. Turant unhe call kijiye.`;
  const scamLabel = SCAM_TYPE_LABELS[scamType] || 'Suspicious Call';
  const timeText = new Date(timestamp).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return baseLine.includes(scamLabel)
    ? baseLine
    : `${baseLine} (${scamLabel} · ${timeText})`;
}

function createPauseServerApp(options = {}) {
  const app = express();
  const distDir = options.distDir || path.resolve(__dirname, '..', 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const storePath =
    options.storePath !== undefined
      ? options.storePath
      : process.env.FAMILY_STORE_PATH || path.join(os.tmpdir(), 'pause-family-store.json');

  const vapidKeys = resolveVapidKeys();
  let webPushReady = false;
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:pause@localhost',
      vapidKeys.publicKey,
      vapidKeys.privateKey
    );
    webPushReady = true;
  } catch {
    const fallbackKeys = webpush.generateVAPIDKeys();
    webpush.setVapidDetails(
      'mailto:pause@localhost',
      fallbackKeys.publicKey,
      fallbackKeys.privateKey
    );
    vapidKeys.publicKey = fallbackKeys.publicKey;
    vapidKeys.privateKey = fallbackKeys.privateKey;
    webPushReady = true;
  }

  const familyStore = createFamilyStore(storePath);
  const sseClientsByCode = new Map(); // code -> Set<res>

  const broadcastSseAlert = (code, alert) => {
    const clients = sseClientsByCode.get(code);
    if (!clients) return;
    const payload = `event: alert\ndata: ${JSON.stringify(alert)}\n\n`;
    for (const clientRes of clients) {
      try {
        clientRes.write(payload);
      } catch {
        clients.delete(clientRes);
      }
    }
  };

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      aiConfigured: Boolean(readOptionalSecret('GEMINI_API_KEY')),
      sttConfigured: Boolean(readOptionalSecret('SARVAM_API_KEY')),
      vapidPublicKey: vapidKeys.publicKey,
      webPushReady,
    });
  });

  app.get('/api/family/vapid-public-key', (_req, res) => {
    res.json({ publicKey: vapidKeys.publicKey });
  });

  app.post('/api/family/subscribe', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Valid 6-digit pairing code required' });
    }

    const subscription =
      body.subscription &&
      typeof body.subscription === 'object' &&
      typeof body.subscription.endpoint === 'string'
        ? body.subscription
        : null;

    const subscriptionCount = familyStore.addSubscription(code, subscription);
    return res.json({
      ok: true,
      code,
      subscriptionCount,
      alerts: familyStore.getAlerts(code),
    });
  });

  // Family phone registers its Expo push token for a pairing code.
  app.post('/api/family/expo-token', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Valid 6-digit pairing code required' });
    }
    if (!isExpoPushToken(token)) {
      return res.status(400).json({ error: 'Valid Expo push token required' });
    }
    const tokenCount = familyStore.addExpoToken(code, token);
    return res.json({ ok: true, code, tokenCount });
  });

  app.get('/api/family/alerts', (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Valid 6-digit code query required' });
    }
    return res.json({ alerts: familyStore.getAlerts(code) });
  });

  app.get('/api/family/stream', (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Valid 6-digit code query required' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clients = sseClientsByCode.get(code);
    if (!clients) {
      clients = new Set();
      sseClientsByCode.set(code, clients);
    }
    clients.add(res);

    res.write(`event: ready\ndata: ${JSON.stringify({ code, alerts: familyStore.getAlerts(code) })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      clients.delete(res);
    });
  });

  app.post('/api/family/alert', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Valid 6-digit pairing code required' });
    }

    // Strict metadata-only payload: NEVER store or forward transcript text.
    const riskScore = clampRisk(body.riskScore !== undefined ? body.riskScore : 85);
    const scamType = normalizeScamType(body.scamType);
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim()
        : '';
    const timestamp =
      typeof body.timestamp === 'number' && Number.isFinite(body.timestamp)
        ? body.timestamp
        : Date.now();
    const message = buildFamilyAlertMessage(
      riskScore,
      scamType,
      timestamp,
      displayName,
      body.message
    );

    const alert = {
      id: `fam_${timestamp}_${crypto.randomBytes(3).toString('hex')}`,
      code,
      riskScore,
      scamType,
      scamTypeLabel: SCAM_TYPE_LABELS[scamType] || 'Suspicious Call',
      displayName,
      timestamp,
      message,
    };

    familyStore.prependAlert(code, alert);
    broadcastSseAlert(code, alert);

    const subscriptions = familyStore.getSubscriptions(code);
    let pushSent = 0;
    let pushFailed = 0;

    if (webPushReady && subscriptions.length > 0) {
      const pushPayload = JSON.stringify({
        title: `Pause Alert • Risk ${riskScore}/100`,
        body: message,
        code,
        riskScore,
        scamType,
        displayName,
        timestamp,
        url: `/family?code=${code}`,
      });

      await Promise.all(
        subscriptions.map(async (sub) => {
          try {
            await webpush.sendNotification(sub, pushPayload);
            pushSent += 1;
          } catch (err) {
            pushFailed += 1;
            const statusCode = err && typeof err === 'object' ? err.statusCode : 0;
            if (statusCode === 404 || statusCode === 410) {
              familyStore.removeSubscription(code, sub.endpoint);
            }
          }
        })
      );
    }

    // Phone notifications through the Expo Push API. A failure never blocks the alert:
    // it is already stored and streamed to the dashboard above.
    const expoResult = await sendExpoFamilyPush(familyStore.getExpoTokens(code), alert, {
      fetch: options.fetch,
      accessToken: readOptionalSecret('EXPO_ACCESS_TOKEN'),
    });
    for (const bad of expoResult.invalidTokens) {
      familyStore.removeExpoToken(code, bad);
    }

    return res.json({
      ok: true,
      pushSent,
      pushFailed,
      expoPushSent: expoResult.sent,
      expoPushFailed: expoResult.failed,
      alert,
    });
  });

  app.post('/api/analyze', async (req, res) => {
    const geminiKey = readOptionalSecret('GEMINI_API_KEY');
    if (!geminiKey) {
      return res.json({ error: 'key_not_set' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    if (!transcript) {
      return res.json({
        risk: 0,
        scam_type: 'none',
        reasons: [],
        language_detected: 'unknown',
      });
    }

    const primaryModel = readOptionalSecret('GEMINI_MODEL') || 'gemini-2.5-flash';
    const candidateModels = Array.from(new Set([primaryModel, 'gemini-2.5-flash']));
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

    for (const model of candidateModels) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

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
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
              responseSchema: {
                type: 'OBJECT',
                properties: {
                  risk: { type: 'INTEGER' },
                  scam_type: { type: 'STRING', enum: VALID_SCAM_TYPES },
                  reasons: { type: 'ARRAY', items: { type: 'STRING' } },
                  language_detected: { type: 'STRING' },
                },
                required: ['risk', 'scam_type', 'reasons', 'language_detected'],
              },
            },
          }),
          signal: controller.signal,
        });

        if (!attempt.ok) {
          continue;
        }

        const payload = await attempt.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
        let parsed = {};
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = {};
        }

        return res.json({
          risk: clampRisk(parsed.risk),
          scam_type: normalizeScamType(parsed.scam_type),
          reasons: Array.isArray(parsed.reasons)
            ? parsed.reasons.filter((r) => typeof r === 'string' && r.trim().length > 0).slice(0, 4)
            : [],
          language_detected:
            typeof parsed.language_detected === 'string' && parsed.language_detected.trim().length > 0
              ? parsed.language_detected.trim()
              : 'unknown',
        });
      } catch {
        // Try next candidate model or fail gracefully below
      } finally {
        clearTimeout(timeout);
      }
    }

    return res.status(502).json({ error: 'gemini_upstream_unavailable' });
  });

  app.post('/api/stt', upload.single('file'), async (req, res) => {
    const sarvamKey = readOptionalSecret('SARVAM_API_KEY');
    if (!sarvamKey) {
      return res.json({ error: 'key_not_set' });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Multipart form field "file" is required' });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const form = new FormData();
      const blob = new Blob([req.file.buffer], {
        type: req.file.mimetype || 'audio/webm',
      });
      form.append('file', blob, req.file.originalname || 'chunk.webm');
      form.append('model', 'saaras:v4');
      form.append('mode', 'codemix');
      form.append('language_code', 'unknown');
      form.append('keyterms', JSON.stringify(SARVAM_KEYTERMS));

      const sarvamRes = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: {
          'api-subscription-key': sarvamKey,
        },
        body: form,
        signal: controller.signal,
      });

      if (sarvamRes.status === 403 || sarvamRes.status === 429) {
        return res.status(sarvamRes.status).json({
          error: `Sarvam upstream returned HTTP ${sarvamRes.status}`,
          code: sarvamRes.status,
        });
      }

      if (!sarvamRes.ok) {
        return res.status(502).json({ error: `Sarvam upstream ${sarvamRes.status}` });
      }

      const data = await sarvamRes.json().catch(() => ({}));
      return res.json({
        transcript: typeof data.transcript === 'string' ? data.transcript.trim() : '',
        language_code:
          typeof data.language_code === 'string' && data.language_code.trim().length > 0
            ? data.language_code.trim()
            : 'unknown',
      });
    } catch {
      return res.status(502).json({ error: 'sarvam_upstream_unavailable' });
    } finally {
      clearTimeout(timeout);
    }
  });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
      return next();
    }
    if (fs.existsSync(indexHtmlPath)) {
      // dotfiles: 'allow' so deep links work even when the clone sits under a dot folder.
      return res.sendFile(indexHtmlPath, { dotfiles: 'allow' });
    }
    return res
      .status(503)
      .send('Pause web bundle (dist/) not found. Run "npx expo export -p web" first.');
  });

  return app;
}

function attachCallSignalingWebSocket(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/call' });
  const rooms = new Map(); // code -> { host: WebSocket | null, caller: WebSocket | null }

  const generateUnusedRoomCode = () => {
    for (let i = 0; i < 20; i += 1) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      if (!rooms.has(code)) return code;
    }
    return String(Math.floor(100000 + Math.random() * 900000));
  };

  const safeSend = (ws, payload) => {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  };

  wss.on('connection', (ws) => {
    let joinedRoom = null;
    let role = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'create') {
        const requested = typeof msg.roomCode === 'string' ? msg.roomCode.trim() : '';
        const roomCode = /^\d{6}$/.test(requested) ? requested : generateUnusedRoomCode();
        const existing = rooms.get(roomCode);
        if (existing?.host && existing.host !== ws && existing.host.readyState === 1) {
          safeSend(existing.host, { type: 'replaced' });
        }
        rooms.set(roomCode, { host: ws, caller: existing?.caller || null });
        joinedRoom = roomCode;
        role = 'host';
        safeSend(ws, { type: 'created', roomCode });
        return;
      }

      if (msg.type === 'join') {
        const roomCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim() : '';
        const room = rooms.get(roomCode);
        if (!room || !room.host || room.host.readyState !== 1) {
          safeSend(ws, { type: 'error', message: 'Room not found or host offline' });
          return;
        }
        room.caller = ws;
        joinedRoom = roomCode;
        role = 'caller';
        safeSend(ws, { type: 'joined', roomCode });
        safeSend(room.host, { type: 'peer_joined', roomCode });
        return;
      }

      if (['offer', 'answer', 'ice', 'hangup'].includes(msg.type)) {
        const code = (typeof msg.roomCode === 'string' ? msg.roomCode.trim() : '') || joinedRoom;
        const room = code ? rooms.get(code) : null;
        if (!room) return;
        const target = role === 'host' ? room.caller : room.host;
        safeSend(target, { ...msg, roomCode: code });
        if (msg.type === 'hangup') {
          rooms.delete(code);
        }
      }
    });

    ws.on('close', () => {
      if (!joinedRoom) return;
      const room = rooms.get(joinedRoom);
      if (!room) return;
      const peer = role === 'host' ? room.caller : room.host;
      safeSend(peer, { type: 'peer_left', roomCode: joinedRoom });
      if (role === 'host') {
        rooms.delete(joinedRoom);
      } else {
        room.caller = null;
      }
    });
  });

  return wss;
}

function startPauseServer(port = Number(process.env.PORT || 3000), options = {}) {
  const app = createPauseServerApp(options);
  const server = http.createServer(app);
  attachCallSignalingWebSocket(server);
  return { app, server, port };
}

if (require.main === module) {
  const { server, port } = startPauseServer(Number(process.env.PORT || 3000));
  server.listen(port, '0.0.0.0', () => {
    console.log(`Pause web server listening on http://localhost:${port}`);
  });
}

module.exports = {
  attachCallSignalingWebSocket,
  buildFamilyAlertMessage,
  createPauseServerApp,
  startPauseServer,
};
