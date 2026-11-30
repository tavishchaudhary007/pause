/**
 * Expo Push API helper for family alerts. The Cloudflare Worker has the same logic in
 * worker/src/index.ts. Privacy: the payload carries name, scam type, risk points and the
 * alert id only, never transcript text or audio.
 */
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const SCAM_LABELS_EN = {
  fake_bank_kyc: 'Fake Bank / KYC',
  electricity_cutoff: 'Electricity Cutoff',
  digital_arrest: 'Fake Police / Digital Arrest',
  courier_customs: 'Courier / Customs',
  family_emergency: 'Family Emergency',
  investment: 'Investment',
  none: 'Suspicious Call',
};

function isExpoPushToken(token) {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token.trim());
}

function buildFamilyPushContent({ displayName, scamType, riskScore }) {
  const name = typeof displayName === 'string' && displayName.trim() ? displayName.trim() : 'Your family member';
  const label = SCAM_LABELS_EN[scamType] || SCAM_LABELS_EN.none;
  return {
    title: 'Pause safety alert',
    body: `${name} may be on a scam call (${label}, risk ${riskScore}/100). Call them before they share an OTP or money.`,
  };
}

/**
 * Sends one alert to every token. Returns { sent, failed, invalidTokens } so the caller
 * can drop tokens Expo reports as DeviceNotRegistered. Never throws.
 */
async function sendExpoFamilyPush(tokens, alert, options = {}) {
  const valid = Array.from(new Set((tokens || []).filter(isExpoPushToken)));
  if (valid.length === 0) return { sent: 0, failed: 0, invalidTokens: [] };
  const fetchImpl = options.fetch || fetch;
  const { title, body } = buildFamilyPushContent(alert);
  const messages = valid.map((to) => ({
    to,
    title,
    body,
    sound: 'default',
    priority: 'high',
    channelId: 'family-alerts',
    data: { type: 'family_alert', alertId: alert.id, code: alert.code },
  }));
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    const tickets = Array.isArray(json.data) ? json.data : [];
    let sent = 0;
    let failed = 0;
    const invalidTokens = [];
    valid.forEach((token, i) => {
      const ticket = tickets[i];
      if (ticket && ticket.status === 'ok') {
        sent += 1;
      } else {
        failed += 1;
        if (ticket && ticket.details && ticket.details.error === 'DeviceNotRegistered') {
          invalidTokens.push(token);
        }
      }
    });
    return { sent, failed, invalidTokens };
  } catch {
    return { sent: 0, failed: valid.length, invalidTokens: [] };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { buildFamilyPushContent, isExpoPushToken, sendExpoFamilyPush, SCAM_LABELS_EN };
