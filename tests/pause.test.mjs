import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { APP_CONFIG, WAKE_WORD } = require('../.test-dist/constants/app.js');
const {
  computeRiskEvaluation,
  evaluateSmsLocally,
  matchRulesInText,
} = require('../.test-dist/engine/riskEngine.js');
const { matchVoiceCommand, parseWakeWordStart } = require('../.test-dist/engine/voiceCommands.js');
const {
  buildExpiryTimestamp,
  purgeExpiredTranscriptRecords,
} = require('../.test-dist/storage/transcriptRetention.js');

test('constants hold Pause name and all wake word variants', () => {
  assert.equal(APP_CONFIG.APP_NAME, 'Pause');
  assert.deepEqual(
    [...WAKE_WORD.VARIANTS],
    ['pause', 'paus', 'pauz', 'pose', 'पॉज़', 'पॉज']
  );
});

test('wake word only matches at the start of a phrase, not mid-sentence', () => {
  assert.deepEqual(parseWakeWordStart('Pause, suno'), {
    startsWithWakeWord: true,
    remainder: 'suno',
  });
  assert.deepEqual(parseWakeWordStart('Paus kaat do'), {
    startsWithWakeWord: true,
    remainder: 'kaat do',
  });
  assert.deepEqual(parseWakeWordStart('पॉज़, report karo'), {
    startsWithWakeWord: true,
    remainder: 'report karo',
  });
  assert.deepEqual(parseWakeWordStart('Sir please pause your bank transfer now'), {
    startsWithWakeWord: false,
    remainder: 'Sir please pause your bank transfer now',
  });
});

test('fuzzy command matcher requires confirmation below 0.7 confidence', () => {
  const exact = matchVoiceCommand('kaat do', 0.92);
  assert.ok(exact);
  assert.equal(exact.intent, 'kaat_do');
  assert.equal(exact.needsConfirmation, false);

  const lowConf = matchVoiceCommand('report karo', 0.58);
  assert.ok(lowConf);
  assert.equal(lowConf.intent, 'report_karo');
  assert.equal(lowConf.needsConfirmation, true);

  const noisyFuzzy = matchVoiceCommand('kat doo', 0.9);
  assert.ok(noisyFuzzy);
  assert.equal(noisyFuzzy.intent, 'kaat_do');
});

test('risk rules score OTP, UPI PIN, AnyDesk, arrest/CBI, urgency, and secrecy properly', () => {
  assert.equal(matchRulesInText('Please tell me your 6 digit OTP')[0]?.points, 30);
  assert.equal(matchRulesInText('Apna UPI PIN enter kariye')[0]?.points, 40);
  assert.equal(matchRulesInText('Install AnyDesk for screen share')[0]?.points, 40);
  assert.equal(matchRulesInText('CBI digital arrest police case registered')[0]?.points, 25);
  assert.equal(matchRulesInText('Abhi turant verify karo within 10 minutes')[0]?.points, 15);
  assert.equal(matchRulesInText('Kisi ko mat batana')[0]?.points, 30);
});

test('all 4 demo call scripts meet risk requirements (scams >= 70, normal < 40)', () => {
  const demoJsonPath = path.resolve(process.cwd(), 'demo-calls.json');
  const parsed = JSON.parse(fs.readFileSync(demoJsonPath, 'utf8'));

  assert.equal(parsed.calls.length, 4);

  for (const call of parsed.calls) {
    const entries = call.turns.map((t, idx) => ({
      id: `${call.id}_${idx}`,
      timestamp: Date.now(),
      text: t.text,
      confidence: t.confidence,
      isFinal: true,
      matchedRuleIds: matchRulesInText(t.text).map((m) => m.id),
      markedSafe: false,
    }));

    const evaluation = computeRiskEvaluation({
      entries,
      ignoredRuleIds: new Set(),
      llmResult: null,
      falseAlarmPenalty: 0,
      frozen: false,
      previousRisk: 0,
    });

    if (call.category === 'scam') {
      assert.ok(
        evaluation.finalRisk >= 70,
        `Expected scam call ${call.id} >= 70, got ${evaluation.finalRisk}`
      );
    } else {
      assert.ok(
        evaluation.finalRisk < 40,
        `Expected normal call ${call.id} < 40, got ${evaluation.finalRisk}`
      );
    }
  }
});

test('false alarm ("Ye asli hai") lowers risk by 30 and ignores phrase rules; freeze holds score', () => {
  const entries = [
    {
      id: 'e1',
      timestamp: Date.now(),
      text: 'Sir OTP share karo abhi turant',
      confidence: 0.9,
      isFinal: true,
      matchedRuleIds: ['otp', 'urgency'],
      markedSafe: false,
    },
  ];

  const initial = computeRiskEvaluation({
    entries,
    ignoredRuleIds: new Set(),
    llmResult: { risk: 75, scam_type: 'fake_bank_kyc', reasons: ['Asked OTP'], language_detected: 'hi' },
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
  });
  assert.equal(initial.finalRisk, 75);

  const afterFalseAlarm = computeRiskEvaluation({
    entries: entries.map((e) => ({ ...e, markedSafe: true })),
    ignoredRuleIds: new Set(['otp', 'urgency']),
    llmResult: { risk: 75, scam_type: 'fake_bank_kyc', reasons: ['Asked OTP'], language_detected: 'hi' },
    falseAlarmPenalty: 30,
    frozen: false,
    previousRisk: initial.finalRisk,
  });
  assert.equal(afterFalseAlarm.finalRisk, 45);

  const frozen = computeRiskEvaluation({
    entries: [],
    ignoredRuleIds: new Set(),
    llmResult: { risk: 95, scam_type: 'digital_arrest', reasons: ['Threat'], language_detected: 'en' },
    falseAlarmPenalty: 0,
    frozen: true,
    previousRisk: 30,
  });
  assert.equal(frozen.finalRisk, 30);
});

test('SMS local evaluator flags suspicious phishing SMS and allows benign SMS', () => {
  const scamSms = evaluateSmsLocally(
    'Your bank account blocked! Verify KYC within 10 minutes at http://bit.ly/fakekyc with OTP'
  );
  assert.ok(scamSms.ruleScore >= 70);

  const benignSms = evaluateSmsLocally('Your Amazon parcel has been delivered to your security guard.');
  assert.ok(benignSms.ruleScore < 40);
});

test('24-hour transcript purge deletes expired transcripts and marks summary deleted', () => {
  const now = 1_700_000_000_000;
  const oldTime = now - 25 * 60 * 60 * 1000;
  const expiresAt = buildExpiryTimestamp(oldTime);

  const summaries = [
    {
      id: 'expired_call_1',
      startedAt: oldTime,
      endedAt: oldTime + 1000,
      callerLabel: 'Test Caller',
      callerNumber: '9800000000',
      mode: 'simulate',
      riskScore: 80,
      scamType: 'fake_bank_kyc',
      reasons: ['Asked OTP'],
      languageDetected: 'hi-IN',
      transcriptSnippetCount: 1,
      transcriptExpiresAt: expiresAt,
      transcriptDeleted: false,
      reportedTo1930: false,
      familyAlertSent: false,
    },
  ];

  const records = [
    {
      callId: 'expired_call_1',
      createdAt: oldTime,
      expiresAt,
      entries: [
        {
          id: 't1',
          timestamp: oldTime,
          text: 'OTP bataiye',
          confidence: 0.9,
          isFinal: true,
          matchedRuleIds: ['otp'],
          markedSafe: false,
        },
      ],
    },
  ];

  const result = purgeExpiredTranscriptRecords(records, summaries, now);
  assert.equal(result.removedCount, 1);
  assert.equal(result.validRecords.length, 0);
  assert.equal(result.updatedSummaries[0].transcriptDeleted, true);
});
