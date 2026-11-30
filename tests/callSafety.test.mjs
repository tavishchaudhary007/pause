import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createInCallCommandGate,
  createSelfEchoGuard,
  createRiskRatchet,
  createInterimRuleConfirmer,
  smoothAiRisk,
  selfEchoGuard,
} = require('../.test-dist/engine/callSafety.js');
const { createOverlayPipeline } = require('../.test-dist/engine/overlayPipeline.js');

const LABELS = new Proxy({}, { get: () => ({ hi: 'x', en: 'x' }) });
const SCAM = 'Aapka KYC expire ho gaya hai, OTP batayiye';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('caller audio with pause / pose / ruk jao / band karo never changes state during a call', () => {
  const c = clock();
  const gate = createInCallCommandGate(c.now);
  for (const text of [
    'pause ruk jao',
    'aap pose kijiye aur OTP batayiye',
    'ruk jao main bank se bol raha hoon',
    'band karo apna phone aur suno',
    'Pause suno',
    'ruk jao',
    'band karo',
    'stop',
  ]) {
    const r = gate.handle({ text, isFinal: true, confidence: 0.95 });
    assert.equal(r.action, 'ignore', text);
    c.advance(6000);
  }
});

test('kaat do needs a final, confident, exact phrase plus confirmation, then a 5 s cooldown', () => {
  const c = clock();
  const gate = createInCallCommandGate(c.now);
  assert.equal(gate.handle({ text: 'kaat do', isFinal: false, confidence: 0.95 }).action, 'ignore');
  assert.equal(gate.handle({ text: 'kaat do', isFinal: true, confidence: 0.7 }).action, 'ignore');
  assert.equal(
    gate.handle({ text: 'phone mat kaat do abhi', isFinal: true, confidence: 0.95 }).action,
    'ignore',
    'mid-sentence phrase must not match'
  );
  assert.deepEqual(gate.handle({ text: 'kaat do', isFinal: true, confidence: 0.9 }), {
    action: 'confirm',
    intent: 'kaat_do',
  });
  c.advance(1500);
  assert.deepEqual(gate.handle({ text: 'haan', isFinal: true, confidence: 0.9 }), {
    action: 'execute',
    intent: 'kaat_do',
  });
  c.advance(1000);
  assert.equal(gate.handle({ text: 'ye asli hai', isFinal: true, confidence: 0.95 }).action, 'ignore');
  c.advance(5000);
  assert.equal(gate.handle({ text: 'ये असली है', isFinal: true, confidence: 0.95 }).action, 'confirm');
  assert.equal(gate.confirmByTap(), 'ye_asli_hai');
});

test("Pause's own TTS fed back to the recognizer is ignored", () => {
  const c = clock();
  const guard = createSelfEchoGuard(c.now);
  const spoken = 'Savdhaan, ye call fraud ho sakta hai. OTP mat batayiye.';
  guard.startSpeaking(spoken);
  assert.equal(guard.shouldIgnore('kuch bhi'), true, 'muted while speaking');
  c.advance(3000);
  guard.stopSpeaking();
  c.advance(500);
  assert.equal(guard.shouldIgnore('bilkul alag baat'), true, 'muted for the 700 ms tail');
  c.advance(500);
  assert.equal(guard.shouldIgnore('ye call fraud ho sakta hai OTP mat batayiye'), true);
  assert.equal(guard.shouldIgnore('main aapke bank se bol raha hoon'), false);
  c.advance(11_000);
  assert.equal(guard.shouldIgnore('ye call fraud ho sakta hai'), false, 'memory is 10 s');

  const gate = createInCallCommandGate(c.now);
  assert.equal(gate.handle({ text: spoken, isFinal: true, confidence: 0.99 }).action, 'ignore');
});

test('ratchet: the call score only rises until mark safe', () => {
  const r = createRiskRatchet();
  assert.equal(r.apply(40), 40);
  assert.equal(r.apply(85), 85);
  assert.equal(r.apply(20), 85);
  assert.equal(r.resetTo(55), 55);
  assert.equal(r.apply(30), 55);
  assert.equal(r.apply(70), 70);
});

test('interim rules need two consecutive interims', () => {
  const c = createInterimRuleConfirmer();
  assert.deepEqual(c.confirm(['otp']), []);
  assert.deepEqual(c.confirm(['otp', 'kyc']), ['otp']);
  assert.deepEqual(c.confirm(['kyc']), ['kyc']);
  c.reset();
  assert.deepEqual(c.confirm(['kyc']), []);
});

test('AI only raises, and a lone 30+ point AI jump needs a local rule', () => {
  assert.equal(smoothAiRisk({ aiRisk: 20, localScore: 40, localRuleMatched: true }), null);
  assert.equal(smoothAiRisk({ aiRisk: 90, localScore: 10, localRuleMatched: false }), null);
  assert.equal(smoothAiRisk({ aiRisk: 90, localScore: 40, localRuleMatched: true }), 90);
  assert.equal(smoothAiRisk({ aiRisk: 55, localScore: 40, localRuleMatched: false }), 55);
});

test('call card: one misheard interim does not spike, finals persist, score never drops', () => {
  const p = createOverlayPipeline({ callId: 'a', language: 'en', route: 'speaker', scamTypeLabels: LABELS });
  assert.equal(p.accept({ text: SCAM, final: false, confidence: 0.6 }).riskScore, 0);
  const confirmed = p.accept({ text: SCAM, final: false, confidence: 0.6 }).riskScore;
  assert.ok(confirmed >= 70, `two interims confirm (${confirmed})`);
  const fin = p.accept({ text: SCAM, final: true, confidence: 0.9 }).riskScore;
  assert.ok(fin >= confirmed);
  assert.equal(p.accept({ text: 'achha theek hai', final: false, confidence: 0.9 }).riskScore, fin);
  assert.equal(p.accept({ text: 'haan ji', final: true, confidence: 0.9 }).riskScore, fin);
  const safe = p.markSafe().riskScore;
  assert.ok(safe < fin, 'mark safe is the only way down');
});

test('call card: route changes do not flip the scoring mode mid-call', () => {
  const p = createOverlayPipeline({ callId: 'b', language: 'en', route: 'speaker', scamTypeLabels: LABELS });
  const before = p.accept({ text: SCAM, final: true, confidence: 0.9 }).riskScore;
  assert.equal(p.setRoute('earpiece').riskScore, before);
  assert.equal(p.setRoute('speaker').riskScore, before);
});

test('call card: low-confidence text is not scored and shows the cannot-hear state after 10 s', () => {
  const c = clock();
  const p = createOverlayPipeline({ callId: 'c', language: 'en', route: 'speaker', scamTypeLabels: LABELS, now: c.now });
  assert.equal(p.accept({ text: SCAM, final: true, confidence: 0.3 }).riskScore, 0);
  c.advance(10_500);
  const u = p.accept({ text: SCAM, final: true, confidence: 0.3 });
  assert.equal(u.riskScore, 0);
  assert.equal(u.cantHear, true);
});

test("call card ignores Pause's own spoken warning picked up by the mic", () => {
  const p = createOverlayPipeline({ callId: 'd', language: 'en', route: 'speaker', scamTypeLabels: LABELS });
  selfEchoGuard.startSpeaking('Aapka KYC expire ho gaya hai, OTP batayiye');
  try {
    assert.equal(p.accept({ text: SCAM, final: true, confidence: 0.95 }).riskScore, 0);
  } finally {
    selfEchoGuard.stopSpeaking();
  }
});
