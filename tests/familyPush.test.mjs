import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startPauseServer } = require('../server/index.js');
const { buildFamilyPushContent, sendExpoFamilyPush } = require('../server/expoPush.js');

const GOOD = 'ExponentPushToken[good-token-1]';
const DEAD = 'ExponentPushToken[dead-token-2]';

function fakeExpo(calls) {
  return async (url, init) => {
    const messages = JSON.parse(init.body);
    calls.push({ url, messages });
    return {
      json: async () => ({
        data: messages.map((m) =>
          m.to === DEAD
            ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
            : { status: 'ok', id: 'ticket' }
        ),
      }),
    };
  };
}

test('family push text matches the spec and never carries a transcript', () => {
  const { title, body } = buildFamilyPushContent({
    displayName: 'Papa',
    scamType: 'digital_arrest',
    riskScore: 85,
  });
  assert.equal(title, 'Pause safety alert');
  assert.equal(
    body,
    'Papa may be on a scam call (Fake Police / Digital Arrest, risk 85/100). Call them before they share an OTP or money.'
  );
});

test('server sends an alert to every paired phone, drops dead tokens, and keeps the alert if push fails', async () => {
  const calls = [];
  const { server } = startPauseServer(0, { storePath: null, fetch: fakeExpo(calls) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body) =>
    fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  try {
    assert.equal((await post('/api/family/expo-token', { code: '246810', token: 'not-a-token' })).error !== undefined, true);
    await post('/api/family/expo-token', { code: '246810', token: GOOD });
    await post('/api/family/expo-token', { code: '246810', token: DEAD });

    const first = await post('/api/family/alert', {
      code: '246810',
      riskScore: 85,
      scamType: 'digital_arrest',
      displayName: 'Papa',
      transcript: 'aapka OTP batayiye 123456',
    });
    assert.equal(first.ok, true);
    assert.equal(first.expoPushSent, 1);
    assert.equal(first.expoPushFailed, 1);
    const sent = calls[0].messages;
    assert.equal(sent.length, 2);
    assert.equal(sent[0].title, 'Pause safety alert');
    assert.equal(sent[0].data.type, 'family_alert');
    assert.ok(!JSON.stringify(sent).includes('123456'), 'no transcript in the push');

    await post('/api/family/alert', { code: '246810', riskScore: 90, scamType: 'fake_bank_kyc' });
    assert.deepEqual(calls[1].messages.map((m) => m.to), [GOOD], 'DeviceNotRegistered token removed');

    const alerts = await fetch(`${base}/api/family/alerts?code=246810`).then((r) => r.json());
    assert.equal(alerts.alerts.length, 2, 'alerts stay on the dashboard');
  } finally {
    server.close();
  }
});

test('a push outage never throws', async () => {
  const result = await sendExpoFamilyPush([GOOD], { id: 'a', code: '111111', riskScore: 85, scamType: 'none' }, {
    fetch: async () => {
      throw new Error('offline');
    },
  });
  assert.deepEqual(result, { sent: 0, failed: 1, invalidTokens: [] });
});
