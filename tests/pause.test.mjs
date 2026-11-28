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
  hasSpokenDigitsSequence,
  matchRulesInText,
  shouldTriggerOneSidedDigitAlert,
} = require('../.test-dist/engine/riskEngine.js');
const { matchVoiceCommand, parseWakeWordStart } = require('../.test-dist/engine/voiceCommands.js');
const {
  ACCESSIBILITY_FLAT_MIC_WINDOW_MS,
  ONE_SIDED_CHEEK_VIBRATION,
  SARVAM_CHUNK_CONFIG,
  buildSarvamFallbackMessage,
  canSwitchFromSimpleMode,
  canUseSarvamStt,
  computeWeeklyStats,
  evaluateAccessibilityFlatMic,
  filterLast24HoursSummaries,
  getInitialModePatch,
  getModeSwitchPatch,
  hashPin,
  isPhoneBlocked,
  isPhoneInSafeNumbers,
  isValidFourDigitPin,
  selectRealCallChunkEngine,
  shouldFallbackToOnDeviceStt,
  verifyPin,
} = require('../.test-dist/engine/modeHelpers.js');
const {
  SCAM_HOW_IT_WORKS,
  STANDARD_ALERTS,
  buildOneLineSmsVerdict,
} = require('../.test-dist/i18n/strings.js');
const {
  buildExpiryTimestamp,
  purgeExpiredTranscriptRecords,
} = require('../.test-dist/storage/transcriptRetention.js');
const {
  popBackScreen,
  pushNavScreen,
} = require('../.test-dist/engine/navigationHistory.js');

test('constants and .env hold Pause name, Worker URL, and all wake word variants', () => {
  const envPath = path.resolve(process.cwd(), '.env');
  const envContent = fs.readFileSync(envPath, 'utf8');
  assert.match(
    envContent,
    /^EXPO_PUBLIC_WORKER_URL=https:\/\/pause-guardian-worker\.tavishchoudhary344\.workers\.dev$/m
  );
  assert.equal(APP_CONFIG.APP_NAME, 'Pause');
  assert.equal(
    APP_CONFIG.DEFAULT_WORKER_URL,
    'https://pause-guardian-worker.tavishchoudhary344.workers.dev'
  );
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

test('false alarm ("Ye asli hai" / "It\'s safe") lowers risk by 30 and ignores phrase rules; freeze holds score', () => {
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

test('mode selection defaults set English + quiet alerts for Standard and Hindi for Simple', () => {
  const simplePatch = getInitialModePatch('simple');
  assert.equal(simplePatch.uiMode, 'simple');
  assert.equal(simplePatch.language, 'hi');
  assert.equal(simplePatch.modeSelectedOnce, true);

  const standardPatch = getInitialModePatch('standard');
  assert.equal(standardPatch.uiMode, 'standard');
  assert.equal(standardPatch.language, 'en');
  assert.equal(standardPatch.voiceWarningsEnabled, false);
  assert.equal(standardPatch.vibrationEnabled, true);
  assert.equal(standardPatch.silenceAutoAlertEnabled, false);
  assert.equal(standardPatch.modeSelectedOnce, true);

  const firstSwitchToStandard = getModeSwitchPatch(
    { uiMode: 'simple', standardInitialized: false },
    'standard'
  );
  assert.equal(firstSwitchToStandard.language, 'en');
  assert.equal(firstSwitchToStandard.voiceWarningsEnabled, false);
  assert.equal(firstSwitchToStandard.silenceAutoAlertEnabled, false);
});

test('4-digit PIN lock validates, hashes, verifies, and blocks mode switching until unlocked', () => {
  assert.equal(isValidFourDigitPin('1234'), true);
  assert.equal(isValidFourDigitPin('123'), false);
  assert.equal(isValidFourDigitPin('abcd'), false);

  const pinHash = hashPin('2580');
  assert.notEqual(pinHash, '2580');
  assert.equal(verifyPin('2580', pinHash), true);
  assert.equal(verifyPin('0000', pinHash), false);

  const lockedSettings = {
    uiMode: 'simple',
    simpleModePinLocked: true,
    simpleModePinHash: pinHash,
  };
  assert.equal(canSwitchFromSimpleMode(lockedSettings), false);
  assert.equal(canSwitchFromSimpleMode(lockedSettings, '1111'), false);
  assert.equal(canSwitchFromSimpleMode(lockedSettings, '2580'), true);
  assert.equal(
    canSwitchFromSimpleMode({ uiMode: 'simple', simpleModePinLocked: false, simpleModePinHash: '' }),
    true
  );
});

test('weekly stats and 24-hour history filtering match retention windows', () => {
  const now = 1_700_000_000_000;
  const makeSummary = (id, ageHours, riskScore) => ({
    id,
    startedAt: now - ageHours * 60 * 60 * 1000,
    endedAt: now - ageHours * 60 * 60 * 1000 + 5000,
    callerLabel: `Caller ${id}`,
    callerNumber: '+919800011223',
    mode: 'simulate',
    riskScore,
    scamType: riskScore >= 40 ? 'fake_bank_kyc' : 'none',
    reasons: [],
    languageDetected: 'en-IN',
    transcriptSnippetCount: 2,
    transcriptExpiresAt: now + 1000,
    transcriptDeleted: false,
    reportedTo1930: false,
    familyAlertSent: false,
  });

  const summaries = [
    makeSummary('recent_scam', 2, 85),
    makeSummary('recent_safe', 10, 10),
    makeSummary('older_week_scam', 48, 75),
    makeSummary('last_month', 240, 90),
  ];

  const stats = computeWeeklyStats(summaries, now);
  assert.equal(stats.callsCheckedThisWeek, 3);
  assert.equal(stats.scamsFlagged, 2);

  const last24h = filterLast24HoursSummaries(summaries, now);
  assert.deepEqual(
    last24h.map((s) => s.id),
    ['recent_scam', 'recent_safe']
  );
});

test('safe numbers and blocked numbers normalize Indian phone formats', () => {
  const safeList = [{ id: 's1', label: 'Rohan', phone: '+91 98000-77889', addedAt: 1 }];
  assert.equal(isPhoneInSafeNumbers('9800077889', safeList), true);
  assert.equal(isPhoneInSafeNumbers('09800077889', safeList), true);
  assert.equal(isPhoneInSafeNumbers('9800011111', safeList), false);
  assert.equal(isPhoneInSafeNumbers('Unknown', safeList), false);

  assert.equal(isPhoneBlocked('9800011223', ['+919800011223']), true);
  assert.equal(isPhoneBlocked('9800011999', ['+919800011223']), false);
});

test('Standard mode alert copy, scam explanations, and one-line SMS verdicts are well-formed', () => {
  assert.equal(
    STANDARD_ALERTS.yellowBody.en,
    "Careful: this caller may be a scammer. Don't share OTP or PIN."
  );
  const redMsg = STANDARD_ALERTS.redBody('en', 'digital_arrest');
  assert.match(redMsg, /Likely scam: Fake Police \/ Digital Arrest/);
  assert.match(redMsg, /Banks and police never ask for OTP or money on calls\. Hang up\./);
  assert.ok(SCAM_HOW_IT_WORKS.digital_arrest.en.length > 30);

  const riskyVerdict = buildOneLineSmsVerdict('en', 85, 'fake_bank_kyc', ['Asked for OTP']);
  assert.match(riskyVerdict, /High risk \(85\/100\)/);
  const safeVerdict = buildOneLineSmsVerdict('en', 0, 'none', []);
  assert.match(safeVerdict, /Looks safe \(0\/100\)/);
});

test('Sarvam STT chunk config, fallback rules, and Worker /stt route match requirements', () => {
  assert.equal(SARVAM_CHUNK_CONFIG.sampleRateHz, 16000);
  assert.equal(SARVAM_CHUNK_CONFIG.channels, 1);
  assert.equal(SARVAM_CHUNK_CONFIG.chunkDurationMs, 5000);
  assert.ok(SARVAM_CHUNK_CONFIG.maxDurationMs < 30000);
  assert.equal(SARVAM_CHUNK_CONFIG.sttTimeoutMs, 4000);

  assert.equal(canUseSarvamStt({ useSarvamStt: false, workerUrl: 'https://x.workers.dev' }, true), false);
  assert.equal(canUseSarvamStt({ useSarvamStt: true, workerUrl: '' }, true), false);
  assert.equal(canUseSarvamStt({ useSarvamStt: true, workerUrl: 'https://x.workers.dev' }, false), false);
  assert.equal(canUseSarvamStt({ useSarvamStt: true, workerUrl: 'https://x.workers.dev' }, true), true);

  assert.equal(shouldFallbackToOnDeviceStt({ ok: true }), false);
  assert.equal(shouldFallbackToOnDeviceStt({ ok: false, status: 429, reason: 'rate_limit' }), true);
  assert.equal(shouldFallbackToOnDeviceStt({ ok: false, status: 408, reason: 'timeout' }), true);
  assert.equal(shouldFallbackToOnDeviceStt({ ok: false, status: 403, reason: 'bad_key' }), true);

  assert.match(buildSarvamFallbackMessage('en', 'rate_limit'), /429/);
  assert.match(buildSarvamFallbackMessage('en', 'timeout'), />4s/);

  const workerSource = fs.readFileSync(
    path.resolve(process.cwd(), 'cloudflare-worker/src/index.ts'),
    'utf8'
  );
  assert.match(workerSource, /url\.pathname === '\/stt'/);
  assert.match(workerSource, /api\.sarvam\.ai\/speech-to-text/);
  assert.match(workerSource, /'api-subscription-key': env\.SARVAM_API_KEY/);
  assert.match(workerSource, /'model', 'saaras:v4'/);
  assert.match(workerSource, /'mode', 'codemix'/);
  assert.match(workerSource, /'language_code', 'unknown'/);
  for (const term of [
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
  ]) {
    assert.ok(workerSource.includes(term), `Missing Sarvam keyterm ${term}`);
  }
});

test('navigation history stack returns to previous screen and exits only at home', () => {
  let stack = [];
  stack = pushNavScreen(stack, 'home', 'history');
  stack = pushNavScreen(stack, 'history', 'after_call');
  stack = pushNavScreen(stack, 'after_call', 'report');
  assert.deepEqual(stack, ['home', 'history', 'after_call']);

  let res = popBackScreen(stack, 'report', { hasLiveSession: false, uiMode: 'standard' });
  assert.equal(res.handled, true);
  assert.equal(res.target, 'after_call');

  res = popBackScreen(res.nextStack, 'after_call', { hasLiveSession: false, uiMode: 'standard' });
  assert.equal(res.handled, true);
  assert.equal(res.target, 'history');

  res = popBackScreen(res.nextStack, 'history', { hasLiveSession: false, uiMode: 'standard' });
  assert.equal(res.handled, true);
  assert.equal(res.target, 'home');

  const atHome = popBackScreen(res.nextStack, 'home', { hasLiveSession: false, uiMode: 'standard' });
  assert.equal(atHome.handled, false);
  assert.equal(atHome.target, null);

  // Skips finished live_call when stepping back from after_call
  const postCallStack = pushNavScreen(['home'], 'live_call', 'after_call');
  const skipLive = popBackScreen(postCallStack, 'after_call', { hasLiveSession: false, uiMode: 'standard' });
  assert.equal(skipLive.handled, true);
  assert.equal(skipLive.target, 'home');
});

test('Accessibility 8-second flat-mic detector and real-call STT routing work properly', () => {
  assert.equal(ACCESSIBILITY_FLAT_MIC_WINDOW_MS, 8000);

  // Under 8 seconds is still collecting
  assert.deepEqual(
    evaluateAccessibilityFlatMic({
      elapsedMs: 6500,
      minDb: -90,
      maxDb: -90,
      sampleCount: 30,
      transcriptCount: 0,
    }),
    { isFlat: false, reason: 'collecting' }
  );

  // At 8+ seconds with silenced/flat PCM zeroes and 0 transcripts, triggers flat fallback
  assert.deepEqual(
    evaluateAccessibilityFlatMic({
      elapsedMs: 8100,
      minDb: -90,
      maxDb: -90,
      sampleCount: 40,
      transcriptCount: 0,
    }),
    { isFlat: true, reason: 'flat_level' }
  );

  // Varying room/speech dB does NOT false-trigger
  assert.deepEqual(
    evaluateAccessibilityFlatMic({
      elapsedMs: 9000,
      minDb: -54,
      maxDb: -18,
      sampleCount: 45,
      transcriptCount: 0,
    }),
    { isFlat: false, reason: 'active_audio' }
  );

  // Transcript already received never triggers flat_mic
  assert.equal(
    evaluateAccessibilityFlatMic({
      elapsedMs: 12000,
      minDb: -90,
      maxDb: -90,
      sampleCount: 50,
      transcriptCount: 1,
    }).isFlat,
    false
  );

  // Real call routing: Sarvam online, Vosk offline
  assert.equal(
    selectRealCallChunkEngine({ isOnline: true, workerUrl: 'https://x.workers.dev' }),
    'sarvam'
  );
  assert.equal(
    selectRealCallChunkEngine({ isOnline: false, workerUrl: 'https://x.workers.dev' }),
    'vosk'
  );
  assert.equal(selectRealCallChunkEngine({ isOnline: true, workerUrl: '' }), 'vosk');
});

test('withPauseAccessibility plugin and pause-audio native files declare required services and APIs', () => {
  const pluginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'plugins/withPauseAccessibility.js'),
    'utf8'
  );
  assert.match(pluginSrc, /PauseAccessibilityService/);
  assert.match(pluginSrc, /BIND_ACCESSIBILITY_SERVICE/);
  assert.match(pluginSrc, /accessibility_service_config/);
  assert.match(
    pluginSrc,
    /Pause listens to speakerphone calls to warn you about scams\. No audio is stored\./
  );
  assert.match(pluginSrc, /PauseCallScreeningService/);
  assert.match(pluginSrc, /BIND_SCREENING_SERVICE/);

  const moduleSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/pause-audio/index.ts'),
    'utf8'
  );
  for (const symbol of [
    'isServiceEnabled',
    'openAccessibilitySettings',
    'startCapture',
    'stopCapture',
    'onChunk',
    'onLevel',
    'onError',
    'onRouteChange',
    'getAudioRoute',
    'speakThroughCallStream',
    'requestCallScreeningRole',
    'transcribeChunkOffline',
  ]) {
    assert.ok(moduleSrc.includes(symbol), `Missing pause-audio export ${symbol}`);
  }
});

test('one-sided mode catches user speech patterns, caps non-PIN/non-digit risk at 85, and alerts family on digits after OTP/PIN', () => {
  assert.equal(hasSpokenDigitsSequence('482910'), true);
  assert.equal(hasSpokenDigitsSequence('ek do teen chaar'), true);
  assert.equal(hasSpokenDigitsSequence('one two three four five six'), true);
  assert.equal(hasSpokenDigitsSequence('पांच छह सात आठ'), true);
  assert.equal(hasSpokenDigitsSequence('Mera mobile number 9800011223 hai'), false);
  assert.equal(hasSpokenDigitsSequence('ek min ruko'), false);

  assert.equal(matchRulesInText('Code aaya hai', new Set(), true)[0]?.points, 40);
  assert.equal(matchRulesInText('App download kar raha hoon AnyDesk', new Set(), true)[0]?.points, 50);
  assert.equal(matchRulesInText('Main payment kar deta hoon QR scan se', new Set(), true)[0]?.points, 35);
  assert.equal(matchRulesInText('Haan account band aur CBI arrest bol rahe hain', new Set(), true)[0]?.points, 25);
  assert.equal(matchRulesInText('Sir please maine kuch nahi kiya', new Set(), true)[0]?.points, 30);

  // Capped at 85 when no digits or PIN spoken
  const cappedEval = computeRiskEvaluation({
    entries: [
      {
        id: 'u1',
        timestamp: 1000,
        text: 'AnyDesk app download kar raha hoon, payment kar deta hoon sir please',
        confidence: 0.9,
        isFinal: true,
        matchedRuleIds: [],
        markedSafe: false,
      },
    ],
    ignoredRuleIds: new Set(),
    llmResult: { risk: 96, scam_type: 'digital_arrest', reasons: ['App download'], language_detected: 'hi' },
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
    oneSided: true,
  });
  assert.equal(cappedEval.digitsOrPinSpoken, false);
  assert.equal(cappedEval.finalRisk, 85);

  // Uncapped above 85 when digits or PIN ARE spoken
  const uncappedDigits = computeRiskEvaluation({
    entries: [
      {
        id: 'u2',
        timestamp: 1000,
        text: 'OTP aaya hai ek do teen chaar paanch chhe',
        confidence: 0.9,
        isFinal: true,
        matchedRuleIds: [],
        markedSafe: false,
      },
    ],
    ignoredRuleIds: new Set(),
    llmResult: null,
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
    oneSided: true,
  });
  assert.equal(uncappedDigits.digitsOrPinSpoken, true);
  assert.equal(uncappedDigits.finalRisk, 90);

  // Immediate family alert after OTP/PIN mention + spoken digits
  assert.equal(
    shouldTriggerOneSidedDigitAlert([
      { id: '1', timestamp: 1, text: 'Haan OTP code aaya hai', confidence: 0.9, isFinal: true, matchedRuleIds: [], markedSafe: false },
      { id: '2', timestamp: 2, text: 'ek do teen chaar paanch chhe', confidence: 0.9, isFinal: true, matchedRuleIds: [], markedSafe: false },
    ]),
    true
  );
  assert.equal(
    shouldTriggerOneSidedDigitAlert([
      { id: '1', timestamp: 1, text: 'Mera flat number 1042 hai', confidence: 0.9, isFinal: true, matchedRuleIds: [], markedSafe: false },
    ]),
    false
  );

  // Long-short-long repeated twice pattern & Worker oneSided prompt check
  assert.deepEqual(ONE_SIDED_CHEEK_VIBRATION, [0, 500, 120, 180, 120, 500, 350, 500, 120, 180, 120, 500]);
  const workerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'cloudflare-worker/src/index.ts'),
    'utf8'
  );
  assert.match(workerSrc, /body\.oneSided/);
});
