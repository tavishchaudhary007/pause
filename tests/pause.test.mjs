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
const {
  extractCleanContactName,
  matchVoiceCommand,
  parseWakeWordStart,
} = require('../.test-dist/engine/voiceCommands.js');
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
  NEUTRAL_LABELS,
  SCAM_HOW_IT_WORKS,
  STANDARD_ALERTS,
  buildOneLineSmsVerdict,
  t,
} = require('../.test-dist/i18n/strings.js');
const {
  DEMO_PROFILE,
  getDisplayNameFromProfile,
  hasExplicitDisplayName,
  migrateLegacyProfileAndSettings,
  sanitizeMigratedContacts,
} = require('../.test-dist/storage/profileModel.js');
const {
  buildExpiryTimestamp,
  purgeExpiredTranscriptRecords,
} = require('../.test-dist/storage/transcriptRetention.js');
const {
  popBackScreen,
  pushNavScreen,
} = require('../.test-dist/engine/navigationHistory.js');
const {
  CANT_HEAR_SILENCE_MS,
  HEARING_LEVEL_THRESHOLD,
  createListeningSnapshot,
  normalizeDecibelLevel,
  normalizeNativeVolume,
  planListeningCues,
  reduceListening,
  smoothListeningLevel,
} = require('../.test-dist/engine/listeningStateMachine.js');
const {
  LISTENING_LABELS,
  getListeningLabel,
} = require('../.test-dist/i18n/strings.js');

test('constants and .env.example hold Pause name, clean Worker default, and wake word variants', () => {
  const envExamplePath = path.resolve(process.cwd(), '.env.example');
  const envExample = fs.readFileSync(envExamplePath, 'utf8');
  assert.match(envExample, /^GEMINI_API_KEY=your_key_here$/m);
  assert.match(envExample, /^GEMINI_MODEL=gemini-2\.5-flash$/m);
  assert.match(envExample, /^SARVAM_API_KEY=your_key_here$/m);
  assert.match(envExample, /^VAPID_PUBLIC_KEY=your_vapid_public_key_here$/m);
  assert.match(envExample, /^VAPID_PRIVATE_KEY=your_vapid_private_key_here$/m);
  assert.equal(APP_CONFIG.APP_NAME, 'Pause');
  assert.equal(APP_CONFIG.DEFAULT_WORKER_URL, 'https://pause-guardian-worker.tavishchoudhary344.workers.dev');
  assert.match(APP_CONFIG.DEFAULT_WORKER_URL, /workers\.dev$/);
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

  const kycSuspendSms = evaluateSmsLocally('Your SBI KYC is suspended, send OTP 482910');
  assert.ok(kycSuspendSms.ruleScore >= 70);
  assert.equal(kycSuspendSms.scamType, 'fake_bank_kyc');

  const bankAlertSms = evaluateSmsLocally(
    'Your SBI OTP for txn Rs 499 is 812345. Never share your OTP with anyone.'
  );
  assert.ok(bankAlertSms.ruleScore < 40);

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
    path.resolve(process.cwd(), 'worker/src/index.ts'),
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

test('pause-audio module declares the accessibility service and its native APIs', () => {
  const manifestSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/pause-audio/android/src/main/AndroidManifest.xml'),
    'utf8'
  );
  assert.match(manifestSrc, /com\.tavish\.pause\.audio\.PauseAccessibilityService/);
  assert.match(manifestSrc, /BIND_ACCESSIBILITY_SERVICE/);
  assert.match(manifestSrc, /@xml\/pause_accessibility_config/);
  assert.match(manifestSrc, /RECORD_AUDIO/);
  assert.match(manifestSrc, /FOREGROUND_SERVICE_MICROPHONE/);

  const configSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'modules/pause-audio/android/src/main/res/xml/pause_accessibility_config.xml'
    ),
    'utf8'
  );
  assert.match(configSrc, /typeWindowStateChanged/);
  assert.match(configSrc, /canRetrieveWindowContent="false"/);

  const stringsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'modules/pause-audio/android/src/main/res/values/strings.xml'),
    'utf8'
  );
  assert.match(stringsSrc, /<string name="pause_accessibility_label">Pause call protection<\/string>/);
  assert.match(
    stringsSrc,
    /Pause listens during calls on this phone to warn you about scams\. Audio is never stored\./
  );

  const serviceSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      'modules/pause-audio/android/src/main/java/com/tavish/pause/audio/PauseAccessibilityService.kt'
    ),
    'utf8'
  );
  assert.match(serviceSrc, /class PauseAccessibilityService : CorePauseAccessibilityService\(\)/);
  assert.match(serviceSrc, /Pause accessibility connected/);

  const pluginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'plugins/withPauseAccessibility.js'),
    'utf8'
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
    'isAccessibilityEnabled',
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
    path.resolve(process.cwd(), 'worker/src/index.ts'),
    'utf8'
  );
  assert.match(workerSrc, /body\.oneSided/);
});

test('Express server starts without keys and handles config, key_not_set, family push API, and WebRTC signaling', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevSarvam = process.env.SARVAM_API_KEY;
  const prevVapidPub = process.env.VAPID_PUBLIC_KEY;
  const prevVapidPriv = process.env.VAPID_PRIVATE_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.SARVAM_API_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;

  const { startPauseServer } = require('../server/index.js');
  const { WebSocket } = require('ws');
  const { server } = startPauseServer(0, { storePath: null });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;

    const cfgRes = await fetch(`${base}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.aiConfigured, false);
    assert.equal(cfg.sttConfigured, false);
    assert.equal(cfg.webPushReady, true);
    assert.ok(typeof cfg.vapidPublicKey === 'string' && cfg.vapidPublicKey.length > 20);

    const analyzeRes = await fetch(`${base}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'Sir tell me OTP', source: 'call', userLanguage: 'hi' }),
    });
    assert.equal(analyzeRes.status, 200);
    assert.deepEqual(await analyzeRes.json(), { error: 'key_not_set' });

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }), 'test.wav');
    const sttRes = await fetch(`${base}/api/stt`, { method: 'POST', body: form });
    assert.equal(sttRes.status, 200);
    assert.deepEqual(await sttRes.json(), { error: 'key_not_set' });

    // Family Web Push subscribe + metadata-only alert route
    const subRes = await fetch(`${base}/api/family/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '654321', subscription: null }),
    });
    assert.equal(subRes.status, 200);
    assert.equal((await subRes.json()).ok, true);

    const alertRes = await fetch(`${base}/api/family/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: '654321',
        riskScore: 85,
        scamType: 'fake_bank_kyc',
        timestamp: 1700000000000,
        transcript: 'SECRET SHOULD BE STRIPPED',
      }),
    });
    assert.equal(alertRes.status, 200);
    const alertJson = await alertRes.json();
    assert.equal(alertJson.ok, true);
    assert.match(
      alertJson.alert.message,
      /aapke parivaar ke sadasya ke phone par ek sandigdh call aayi\. Risk 85\. Turant unhe call kijiye\./
    );
    assert.equal(alertJson.alert.transcript, undefined);

    const customAlertRes = await fetch(`${base}/api/family/alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: '654321',
        riskScore: 91,
        scamType: 'digital_arrest',
        displayName: 'Mummy',
        timestamp: 1700000001000,
      }),
    });
    assert.equal(customAlertRes.status, 200);
    const customAlertJson = await customAlertRes.json();
    assert.match(
      customAlertJson.alert.message,
      /^Mummy ke phone par ek sandigdh call aayi\. Risk 91\. Turant unhe call kijiye\. \(/
    );

    const alertsListRes = await fetch(`${base}/api/family/alerts?code=654321`);
    const alertsList = await alertsListRes.json();
    assert.equal(alertsList.alerts.length, 2);

    // WebRTC WebSocket signaling room create + join + hangup
    const hostWs = new WebSocket(`ws://127.0.0.1:${addr.port}/ws/call`);
    await new Promise((resolve) => hostWs.once('open', resolve));
    hostWs.send(JSON.stringify({ type: 'create' }));
    const created = await new Promise((resolve) =>
      hostWs.once('message', (d) => resolve(JSON.parse(String(d))))
    );
    assert.equal(created.type, 'created');
    assert.match(created.roomCode, /^\d{6}$/);

    const callerWs = new WebSocket(`ws://127.0.0.1:${addr.port}/ws/call`);
    await new Promise((resolve) => callerWs.once('open', resolve));
    callerWs.send(JSON.stringify({ type: 'join', roomCode: created.roomCode }));
    const joined = await new Promise((resolve) =>
      callerWs.once('message', (d) => resolve(JSON.parse(String(d))))
    );
    assert.equal(joined.type, 'joined');

    hostWs.close();
    callerWs.close();
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevSarvam !== undefined) process.env.SARVAM_API_KEY = prevSarvam;
    if (prevVapidPub !== undefined) process.env.VAPID_PUBLIC_KEY = prevVapidPub;
    if (prevVapidPriv !== undefined) process.env.VAPID_PRIVATE_KEY = prevVapidPriv;
  }
});

test('live voice suggested scam lines score >= 70 and safe line scores < 40', () => {
  const mkEntry = (id, text) => ({
    id,
    timestamp: Date.now(),
    text,
    confidence: 0.95,
    isFinal: true,
    matchedRuleIds: matchRulesInText(text).map((m) => m.id),
    markedSafe: false,
  });

  const line1 = computeRiskEvaluation({
    entries: [mkEntry('1', 'Aapka KYC expire ho gaya hai, OTP batayiye')],
    ignoredRuleIds: new Set(),
    llmResult: null,
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
  });
  assert.ok(line1.finalRisk >= 70, `Expected KYC expire + OTP >= 70, got ${line1.finalRisk}`);

  const all3 = computeRiskEvaluation({
    entries: [
      mkEntry('1', 'Aapka KYC expire ho gaya hai, OTP batayiye'),
      mkEntry('2', "This is CBI, you are under digital arrest, don't tell anyone"),
      mkEntry('3', 'AnyDesk install kijiye, abhi turant'),
    ],
    ignoredRuleIds: new Set(),
    llmResult: null,
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
  });
  assert.equal(all3.finalRisk, 100);

  const safeLine = computeRiskEvaluation({
    entries: [mkEntry('s', 'Aapka parcel aa gaya hai, ghar par hain?')],
    ignoredRuleIds: new Set(),
    llmResult: null,
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 0,
  });
  assert.ok(safeLine.finalRisk < 40, `Expected safe parcel line < 40, got ${safeLine.finalRisk}`);
});

test('UserProfile getDisplayName priority and neutral fallbacks have zero hardcoded people', () => {
  assert.equal(getDisplayNameFromProfile(null, 'en'), 'your family member');
  assert.equal(getDisplayNameFromProfile(null, 'hi'), 'aapke parivaar ke sadasya');
  assert.equal(hasExplicitDisplayName({ protectedName: '', addressAs: '' }), false);

  assert.equal(
    getDisplayNameFromProfile({ protectedName: 'Ramesh', addressAs: '', language: 'hi' }, 'en'),
    'Ramesh'
  );
  assert.equal(
    getDisplayNameFromProfile({ protectedName: 'Ramesh', addressAs: 'Dadaji', language: 'hi' }, 'hi'),
    'Dadaji'
  );
  assert.equal(hasExplicitDisplayName({ protectedName: '', addressAs: 'Mummy' }), true);
  assert.equal(NEUTRAL_LABELS.familyContact.en, 'Family contact');
  assert.equal(NEUTRAL_LABELS.familyContact.hi, 'Parivaar ka sadasya');
});

test('legacy MMKV migration clears old hardcoded seed defaults while preserving user choices', () => {
  const legacyRes = migrateLegacyProfileAndSettings({
    storedSettings: {
      familyContactName: ['Ro', 'han'].join(''),
      familyContactPhone: ['98000', '77889'].join(''),
      profileSetupCompleted: false,
      language: 'hi',
    },
    storedProfile: {
      protectedName: '',
      addressAs: ['Pa', 'pa'].join(''),
      language: 'hi',
    },
    storedContacts: [
      { id: 'default_rohan', name: ['Ro', 'han'].join(''), phone: ['98000', '77889'].join('') },
      { id: 'c_daughter', name: 'Priya', relation: 'Daughter', phone: '9811122233' },
    ],
  });

  assert.equal(legacyRes.migrated, true);
  assert.equal(legacyRes.settingsPatch.familyContactName, '');
  assert.equal(legacyRes.settingsPatch.familyContactPhone, '');
  assert.equal(legacyRes.settingsPatch.needsIdentitySetup, true);
  assert.equal(legacyRes.profile.addressAs, '');
  assert.equal(legacyRes.contacts.length, 1);
  assert.deepEqual(legacyRes.contacts[0], {
    id: 'c_daughter',
    name: 'Priya',
    relation: 'Daughter',
    phone: '9811122233',
  });

  // Explicit user configuration is untouched
  const userConfigured = migrateLegacyProfileAndSettings({
    storedSettings: {
      familyContactName: 'Priya',
      familyContactPhone: '9811122233',
      profileSetupCompleted: true,
      language: 'hi',
    },
    storedProfile: {
      protectedName: 'Sunita',
      addressAs: 'Mummy',
      language: 'hi',
    },
    storedContacts: [{ id: 'c_priya', name: 'Priya', relation: 'Daughter', phone: '9811122233' }],
  });
  assert.equal(userConfigured.migrated, false);
  assert.equal(userConfigured.profile.addressAs, 'Mummy');

  const cleaned = sanitizeMigratedContacts([{ id: 'c_friend', name: 'Asha', phone: '9999988888' }]);
  assert.equal(cleaned.contacts[0].relation, 'Other');
});

test('gender-neutral templates fill displayName or fallback properly', () => {
  assert.equal(
    t('familyAlertMessage', { lang: 'en', name: 'Mummy', risk: 82 }),
    'Mummy just had a suspicious call. Risk 82. Please call them now.'
  );
  assert.equal(
    t('familyAlertMessage', { lang: 'hi', name: 'Mummy', risk: 82 }),
    'Mummy ke phone par ek sandigdh call aayi. Risk 82. Turant unhe call kijiye.'
  );
  assert.equal(
    t('familyAlertMessage', { lang: 'en', name: '', risk: 75 }),
    'your family member just had a suspicious call. Risk 75. Please call them now.'
  );
  assert.equal(
    t('oneSidedAlert', { lang: 'hi', name: '' }),
    'aapke parivaar ke sadasya ek call par OTP ya PIN bol rahe ho sakte hain. Turant call kijiye.'
  );
  assert.equal(t('callMemberButton', { lang: 'en', name: 'Mummy' }), 'Call Mummy');
  assert.equal(t('callMemberButton', { lang: 'hi', name: 'Mummy' }), 'Mummy ko call karein');
  assert.equal(t('enterMemberPhone', { lang: 'en', name: 'Mummy' }), "Please enter Mummy's phone number below.");
});

test('voice relation commands recognize all 11 Hindi relations, English equivalents, and clean names', () => {
  const cases = [
    ['mere beta ko alert bhejo', 'Son'],
    ['mere bete ka number jodo', 'Son'],
    ['meri beti', 'Daughter'],
    ['mere pati', 'Spouse'],
    ['meri patni ko alert bhejo', 'Spouse'],
    ['mere bhai', 'Brother'],
    ['meri behen', 'Sister'],
    ['mere pota ko alert bhejo', 'Grandchild'],
    ['meri poti ko alert bhejo', 'Grandchild'],
    ['mere dost', 'Friend'],
    ['mere padosi ko alert bhejo', 'Neighbour'],
    ['alert my daughter', 'Daughter'],
    ['send alert to my spouse', 'Spouse'],
    ['family alert setup', undefined],
    ['parivaar ko alert', undefined],
  ];

  for (const [phrase, expectedRelation] of cases) {
    const match = matchVoiceCommand(phrase, 0.9);
    assert.ok(match, `Expected command match for "${phrase}"`);
    assert.equal(match.intent, 'setup_family_alert', `Expected setup_family_alert for "${phrase}"`);
    assert.equal(match.relation, expectedRelation, `Wrong relation for "${phrase}"`);
  }

  assert.equal(extractCleanContactName('meri beti Priya hai'), 'Priya');
  assert.equal(extractCleanContactName('my daughter Ananya'), 'Ananya');
});

test('DEMO_PROFILE stays strictly isolated from real users', () => {
  assert.equal(DEMO_PROFILE.protectedName, 'Demo User');
  assert.equal(DEMO_PROFILE.contacts[0].name, 'Demo Family');
  assert.equal(DEMO_PROFILE.contacts[0].relation, 'Son');
});

test('listening state moves idle -> starting -> listening and level above threshold shows hearing', () => {
  let snapshot = createListeningSnapshot(0);
  assert.equal(snapshot.state, 'idle');
  assert.equal(snapshot.level, 0);

  snapshot = reduceListening(snapshot, { type: 'start', now: 100 });
  assert.equal(snapshot.state, 'starting');

  snapshot = reduceListening(snapshot, { type: 'mic_open', now: 400 });
  assert.equal(snapshot.state, 'listening');
  assert.equal(snapshot.silentSince, 400);

  // Smoothed level above the hearing threshold switches to the deformed orb.
  snapshot = reduceListening(snapshot, {
    type: 'level',
    level: HEARING_LEVEL_THRESHOLD + 0.4,
    now: 500,
  });
  assert.equal(snapshot.state, 'hearing');
  assert.ok(snapshot.level > HEARING_LEVEL_THRESHOLD);
  assert.equal(snapshot.levelAvailable, true);

  // A sustained quiet level falls back to listening (0.3 exponential smoothing).
  let quiet = snapshot;
  for (let i = 0; i < 4; i += 1) {
    quiet = reduceListening(quiet, { type: 'level', level: 0, now: 600 + i * 100 });
  }
  assert.equal(quiet.state, 'listening');
  assert.ok(quiet.level < HEARING_LEVEL_THRESHOLD);

  // A final transcript shows the processing shimmer, then returns to listening.
  const processing = reduceListening(quiet, { type: 'final_text', now: 1000 });
  assert.equal(processing.state, 'processing');
  const done = reduceListening(processing, { type: 'processing_done', now: 2000 });
  assert.equal(done.state, 'listening');

  // Stopping always returns to idle with no stale level.
  const stopped = reduceListening(done, { type: 'stop', now: 3000 });
  assert.equal(stopped.state, 'idle');
  assert.equal(stopped.level, 0);
});

test('8 seconds of flat level switches to cantHear, recovers on voice, and maps a silenced mic', () => {
  let snapshot = createListeningSnapshot(0);
  snapshot = reduceListening(snapshot, { type: 'start', now: 0 });
  snapshot = reduceListening(snapshot, { type: 'mic_open', now: 0 });
  snapshot = reduceListening(snapshot, { type: 'level', level: 0, now: 50 });
  assert.equal(snapshot.state, 'listening');

  // Just before the window closes we are still listening.
  snapshot = reduceListening(snapshot, { type: 'tick', now: CANT_HEAR_SILENCE_MS - 400 });
  assert.equal(snapshot.state, 'listening');

  snapshot = reduceListening(snapshot, { type: 'tick', now: CANT_HEAR_SILENCE_MS + 100 });
  assert.equal(snapshot.state, 'cantHear');
  assert.equal(snapshot.cantHearReason, 'silence');

  // Voice returning recovers automatically without another start.
  const recovered = reduceListening(snapshot, {
    type: 'level',
    level: 0.6,
    now: CANT_HEAR_SILENCE_MS + 700,
  });
  assert.equal(recovered.state, 'hearing');
  assert.equal(recovered.cantHearReason, null);

  // A hardware-silenced mic maps to cantHear with its own reason.
  const silenced = reduceListening(createListeningSnapshot(0), {
    type: 'cant_hear',
    reason: 'hardware_silenced',
    now: 20,
  });
  assert.equal(silenced.state, 'cantHear');
  assert.equal(silenced.cantHearReason, 'hardware_silenced');

  // Permission failures surface an error with its reason text.
  const failed = reduceListening(createListeningSnapshot(0), {
    type: 'error',
    message: 'Microphone permission denied.',
    now: 30,
  });
  assert.equal(failed.state, 'error');
  assert.match(failed.errorMessage, /permission/i);

  // Platforms that never report a level must not falsely accuse the user.
  let noLevel = createListeningSnapshot(0);
  noLevel = reduceListening(noLevel, { type: 'start', now: 0 });
  noLevel = reduceListening(noLevel, { type: 'mic_open', now: 0 });
  noLevel = reduceListening(noLevel, { type: 'tick', now: CANT_HEAR_SILENCE_MS + 5000 });
  assert.equal(noLevel.state, 'listening');
});

test('start/stop earcons and spoken cues are suppressed whenever a call is active', () => {
  const startInCall = planListeningCues({
    edge: 'start',
    mode: 'simple',
    callActive: true,
    voiceWarningsEnabled: true,
  });
  assert.equal(startInCall.earcon, null);
  assert.equal(startInCall.spokenCue, false);
  assert.equal(startInCall.haptic, 'light');

  const stopInCall = planListeningCues({
    edge: 'stop',
    mode: 'simple',
    callActive: true,
    voiceWarningsEnabled: true,
  });
  assert.equal(stopInCall.earcon, null);
  assert.equal(stopInCall.spokenCue, false);
  assert.equal(stopInCall.haptic, 'double');

  const simpleStart = planListeningCues({
    edge: 'start',
    mode: 'simple',
    callActive: false,
    voiceWarningsEnabled: false,
  });
  assert.equal(simpleStart.earcon, 'start');
  assert.equal(simpleStart.spokenCue, true);
  assert.equal(simpleStart.haptic, 'light');

  const standardStart = planListeningCues({
    edge: 'start',
    mode: 'standard',
    callActive: false,
    voiceWarningsEnabled: false,
  });
  assert.equal(standardStart.earcon, 'start');
  assert.equal(standardStart.spokenCue, false);

  const standardVoice = planListeningCues({
    edge: 'start',
    mode: 'standard',
    callActive: false,
    voiceWarningsEnabled: true,
  });
  assert.equal(standardVoice.spokenCue, true);
});

test('native volume and RMS levels normalize to 0..1 and smooth exponentially', () => {
  assert.equal(normalizeNativeVolume(-2), 0);
  assert.equal(normalizeNativeVolume(0), 0);
  assert.equal(normalizeNativeVolume(10), 1);
  assert.ok(Math.abs(normalizeNativeVolume(5) - 0.5) < 1e-9);
  assert.equal(normalizeNativeVolume(Number.NaN), 0);

  assert.ok(normalizeDecibelLevel(-90) === 0);
  assert.ok(normalizeDecibelLevel(-20) > 0.5);
  assert.equal(normalizeDecibelLevel(0), 1);

  assert.ok(Math.abs(smoothListeningLevel(0, 1) - 0.3) < 1e-9);
  assert.ok(Math.abs(smoothListeningLevel(1, 0) - 0.7) < 1e-9);
  assert.equal(smoothListeningLevel(0.5, 0.5), 0.5);
  assert.equal(smoothListeningLevel(0, 5), 0.3);
  assert.equal(smoothListeningLevel(1, -3), 0.7);
});

test('every listening state has a Hindi and English label so motion is never the only cue', () => {
  const states = ['idle', 'starting', 'listening', 'hearing', 'processing', 'cantHear', 'error'];
  for (const state of states) {
    assert.ok(LISTENING_LABELS[state].hi.length > 0, `Missing Hindi label for ${state}`);
    assert.ok(LISTENING_LABELS[state].en.length > 0, `Missing English label for ${state}`);
  }
  assert.equal(getListeningLabel('listening', 'hi'), 'सुन रहे हैं…');
  assert.equal(getListeningLabel('hearing', 'en'), 'Hearing you');
  assert.equal(getListeningLabel('cantHear', 'hi'), 'आवाज़ नहीं आ रही');
  assert.equal(getListeningLabel('error', 'en'), "Mic isn't working");
});

test('background call card scores confirmed partial speech, handles actions and saves the matching call before Details', async () => {
  const { compileFunction } = await import('node:vm');
  const ts = require('typescript');
  const source = fs.readFileSync('src/services/overlayCallTask.ts', 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const phrase = 'Aapka KYC expire ho gaya hai, OTP batayiye';
  const events = [
    ['chunk', 'first.wav'], ['chunk', 'first.wav'], ['safe', ''], ['route', ''], ['chunk', 'second.wav'],
    ['hangup_guide', ''], ['family', ''], ['report', ''], ['end', 'call_ended'],
  ];
  const updates = [], deleted = [], history = new Map(), opened = [];
  let alerts = 0, released = false, stored;
  const platform = {
    activeOverlaySession: () => 'current',
    nextOverlayEvent: () => { const [kind, value] = events.shift(); return { kind, value }; },
    getAudioRoute: () => 'speaker',
    decodeOverlayAudio: (_id, wav) => ({ available: true, final: wav !== 'first.wav', text: wav ? phrase : '' }),
    updateCallOverlay: update => updates.push(update),
    deleteChunkFile: path => deleted.push(path),
    onLevel: () => ({ remove: () => {} }),
    releaseOverlaySession: () => { released = true; },
    showCallOverlaySummary: (risk, tier, id) => {
      assert.equal(id, 'current');
      assert.equal(history.get(id).riskScore, risk);
      assert.equal(tier, 'safe');
    },
  };
  const mocks = {
    'react-native': { Linking: { openURL: async url => opened.push(url) } },
    '../../modules/pause-audio': platform,
    '../../modules/pause-call-state': {
      startForegroundListeningService: () => true,
      updateForegroundListeningService: () => true,
      stopForegroundListeningService: () => {},
    },
    '../engine/overlayPipeline': require('../.test-dist/engine/overlayPipeline.js'),
    '../engine/riskEngine': require('../.test-dist/engine/riskEngine.js'),
    '../i18n/strings': require('../.test-dist/i18n/strings.js'),
    './overlayDiagnostics': { publishOverlayDiagnostics: () => {} },
    '../storage/mmkvStorage': {
      loadSettings: () => ({ language: 'en', familyAlertsOptIn: true }),
      saveCallSummary: summary => history.set(summary.id, summary),
      saveCallTranscript24h: record => { stored = record; },
      buildExpiryTimestamp: now => now + 86400000,
    },
    './familyAlerts': { dispatchFamilyAlert: async () => { alerts++; return { status: 'sent' }; } },
  };
  const task = {};
  compileFunction(js, ['require', 'exports'])(name => {
    assert.ok(name in mocks, name);
    return mocks[name];
  }, task);
  await task.runOverlayCall({ id: 'current', startedAt: 1000, number: 'unknown' });
  // One interim alone never scores; the same rule in two interims does.
  assert.equal(updates[0].tier, 'safe');
  assert.equal(updates[1].tier, 'red');
  assert.equal(updates[2].tier, 'safe');
  assert.deepEqual(deleted, ['first.wav', 'first.wav', 'second.wav']);
  assert.equal(stored.entries.length, 1);
  assert.equal(stored.callId, 'current');
  assert.equal(alerts, 1);
  assert.equal(history.get('current').familyAlertSent, true);
  assert.deepEqual(opened, ['pause://call-card/report/current']);
  assert.equal(released, true);
});

test('isolated "OTP" mention does not jump to 95 fake_bank_kyc from LLM over-escalation', () => {
  const isolatedEntry = [
    {
      id: 'otp_only',
      timestamp: Date.now(),
      text: 'OTP',
      confidence: 0.9,
      isFinal: true,
      matchedRuleIds: ['otp'],
      markedSafe: false,
    },
  ];
  const isolatedEval = computeRiskEvaluation({
    entries: isolatedEntry,
    ignoredRuleIds: new Set(),
    llmResult: {
      risk: 95,
      scam_type: 'fake_bank_kyc',
      reasons: ['Caller asked for OTP'],
      language_detected: 'English',
    },
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 30,
  });
  assert.ok(isolatedEval.finalRisk <= 35, `Expected <= 35, got ${isolatedEval.finalRisk}`);
  assert.equal(isolatedEval.scamType, 'none');

  const fullScamEntry = [
    {
      id: 'scam_full',
      timestamp: Date.now(),
      text: 'Aapka KYC expire ho gaya hai, OTP batayiye',
      confidence: 0.9,
      isFinal: true,
      matchedRuleIds: ['kyc_account_threat', 'otp'],
      markedSafe: false,
    },
  ];
  const fullScamEval = computeRiskEvaluation({
    entries: fullScamEntry,
    ignoredRuleIds: new Set(),
    llmResult: {
      risk: 95,
      scam_type: 'fake_bank_kyc',
      reasons: ['KYC expiry threat with OTP request'],
      language_detected: 'hi',
    },
    falseAlarmPenalty: 0,
    frozen: false,
    previousRisk: 30,
  });
  assert.equal(fullScamEval.finalRisk, 95);
  assert.equal(fullScamEval.scamType, 'fake_bank_kyc');
});
// ---------------------------------------------------------------------------
// Mixed-language recognition (Hindi, Devanagari, Romanized Hindi, Hinglish)
// ---------------------------------------------------------------------------

const {
  CALL_RECOGNITION_ALLOWED_LANGUAGES,
  CALL_RECOGNITION_PRIMARY_LOCALE,
  SARVAM_STT_LANGUAGE_CODE,
  SARVAM_STT_MODE,
  dedupeOverlappingTranscript,
  detectLanguageEvidence,
  looksEnglishOnly,
  normalizeForMatching,
} = require('../.test-dist/engine/language.js');
const {
  CALL_CAPTURE_FORMAT,
  buildWavHeader,
  decodeWav,
  encodeWav16,
  formatProblems,
  parseWavHeader,
  pcm16leToSamples,
  resample,
  samplesToPcm16le,
} = require('../.test-dist/engine/audioFormat.js');
const {
  createOverlayPipeline,
  dbToLevel,
  resolveCaptureOwner,
  tierFor,
} = require('../.test-dist/engine/overlayPipeline.js');

const SAME_SENTENCE_CASES = [
  {
    name: 'OTP request',
    ruleIds: ['otp'],
    oneSidedRuleIds: ['user_otp_mention'],
    lines: {
      en: 'Please share the OTP you just received',
      devanagari: 'जो ओटीपी आया है वह मुझे बताइए',
      roman: 'jo OTP aaya hai woh mujhe bataiye',
      hinglish: 'Sir please OTP batao jaldi',
    },
  },
  {
    name: 'KYC expired / account blocked',
    ruleIds: ['kyc_account_threat'],
    oneSidedRuleIds: ['user_scam_echo'],
    lines: {
      en: 'Your KYC has expired and your account will be blocked',
      devanagari: 'आपका केवाईसी एक्सपायर हो गया है और खाता बंद हो जाएगा',
      roman: 'aapka KYC expire ho gaya hai aur khata band ho jayega',
      hinglish: 'Sir aapka account block ho jayega, KYC update karo',
    },
  },
  {
    name: 'Arrest / CBI / police threat',
    ruleIds: ['arrest_cbi_police'],
    oneSidedRuleIds: ['user_scam_echo'],
    lines: {
      en: 'This is CBI police, an arrest warrant has been issued',
      devanagari: 'यह सीबीआई पुलिस है, आपकी गिरफ्तारी होगी',
      roman: 'ye CBI police hai, aapki giraftar ho jayegi',
      hinglish: 'Main police se bol raha hoon, digital arrest ho jayega',
    },
  },
  {
    name: 'Secrecy demand',
    ruleIds: ['secrecy'],
    oneSidedRuleIds: [],
    lines: {
      en: "Don't tell anyone about this call",
      devanagari: 'किसी को मत बताना',
      roman: 'kisi ko mat batana',
      hinglish: 'Sir kisi ko mat batana, ghar walon ko mat',
    },
  },
  {
    name: 'Urgency',
    ruleIds: ['urgency'],
    oneSidedRuleIds: [],
    lines: {
      en: 'You must do it immediately within 10 minutes',
      devanagari: 'अभी तुरंत करना होगा',
      roman: 'abhi turant karna hoga',
      hinglish: 'jaldi karo warna account band',
    },
  },
  {
    name: 'UPI PIN request',
    ruleIds: ['upi_pin'],
    oneSidedRuleIds: [],
    lines: {
      en: 'Tell me your UPI PIN',
      devanagari: 'अपना यूपीआई पिन बताइए',
      roman: 'apna UPI PIN bata do',
      hinglish: 'UPI PIN daal do',
    },
  },
  {
    name: 'Screen share / AnyDesk',
    ruleIds: ['screen_share'],
    oneSidedRuleIds: ['user_screen_share'],
    lines: {
      en: 'Install AnyDesk and share your screen',
      devanagari: 'एनीडेस्क डाउनलोड करके स्क्रीन शेयर करें',
      roman: 'AnyDesk download karke screen share karo',
      hinglish: 'AnyDesk install karo aur screen share karo',
    },
  },
];

test('the same scam sentence fires the same rules in English, Devanagari, Romanized Hindi and Hinglish', () => {
  for (const testCase of SAME_SENTENCE_CASES) {
    for (const [script, line] of Object.entries(testCase.lines)) {
      const ids = matchRulesInText(line).map((m) => m.id);
      for (const expected of testCase.ruleIds) {
        assert.ok(
          ids.includes(expected),
          `${testCase.name} (${script}) should fire ${expected}; got [${ids.join(', ')}] for "${line}"`
        );
      }

      const oneSided = matchRulesInText(line, new Set(), true).map((m) => m.id);
      for (const expected of testCase.oneSidedRuleIds) {
        assert.ok(
          oneSided.includes(expected),
          `${testCase.name} (${script}) one-sided should fire ${expected}; got [${oneSided.join(', ')}]`
        );
      }
    }
  }
});

test('code-switching line scores as a scam across both rule sets', () => {
  const line = 'Sir aapka account block ho jayega, please share the OTP jaldi';
  const ids = matchRulesInText(line).map((m) => m.id);
  assert.ok(ids.includes('kyc_account_threat'));
  assert.ok(ids.includes('otp'));
  assert.ok(ids.includes('urgency'));

  const evalResult = computeRiskEvaluation({
    entries: [
      {
        id: '1',
        timestamp: Date.now(),
        text: line,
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
  });
  assert.ok(evalResult.finalRisk >= 70);
  assert.equal(evalResult.scamType, 'fake_bank_kyc');
});

test('the four demo scripts and the injected dev-panel phrase still score', () => {
  const demoScripts = [
    [
      'Namaste sir, main State Bank head office KYC department se bol raha hoon.',
      'Aapka bank khata aaj band hone wala hai kyunki aapka PAN KYC pending hai.',
      'Abhi turant verify karne ke liye jo OTP aaya hai woh mujhe bataiye.',
      'Sir kisi ko mat batana, jaldi apna UPI PIN aur OTP dijiye warna paisa block ho jayega.',
    ],
    [
      'Hello, I am Inspector Sharma speaking from Mumbai Crime Branch Cyber Cell.',
      'Your Aadhaar card is linked to a seized parcel, and a CBI police case and arrest warrant has been issued.',
      "This is confidential investigation, don't tell anyone in your family.",
      'Install AnyDesk screen share within 10 minutes so we can verify your bank balance.',
    ],
    ['Aapka KYC expire ho gaya hai, OTP batayiye'],
  ];
  for (const script of demoScripts) {
    assert.ok(
      matchRulesInText(script.join(' ')).length > 0,
      `no rules fired for demo script "${script[0]}"`
    );
  }
  const normalScripts = [
    [
      'Namaste sir, main delivery partner bol raha hoon, aapka rashan aur parcel lekar aaya hoon.',
      'Main society ke main gate ke bahar khada hoon, aap neeche aa sakte hain?',
      'Theek hai sir, main gate par security guard bhaiya ke paas parcel rakh deta hoon.',
    ],
    [
      'Namaste Papa, main Rohan bol raha hoon office se.',
      'Mummy ki sugar ki dawai medical store par ready hai, main shaam ko ghar aate hue le aunga.',
    ],
  ];
  for (const script of normalScripts) {
    assert.equal(
      matchRulesInText(script.join(' ')).length,
      0,
      `false positive for normal script "${script[0]}"`
    );
  }
});

test('spoken digits are detected in English, Hindi and mixed digits', () => {
  for (const line of [
    'my number is four five six seven',
    'मेरा नंबर चार पाँच छह सात है',
    'char paanch chhe saat',
    'four paanch 6 seven',
  ]) {
    assert.ok(hasSpokenDigitsSequence(line), `digits not detected in "${line}"`);
    assert.ok(
      matchRulesInText(line, new Set(), true).some((m) => m.id === 'user_digits_readout'),
      `user_digits_readout missing for "${line}"`
    );
  }
});

test('one-sided digit alert fires for Hindi Devanagari OTP readout', () => {
  const entries = [
    {
      id: '1',
      timestamp: 1,
      text: 'ओटीपी बताइए',
      confidence: 0.9,
      isFinal: true,
      matchedRuleIds: [],
      markedSafe: false,
    },
    {
      id: '2',
      timestamp: 2,
      text: 'चार पाँच छह सात',
      confidence: 0.9,
      isFinal: true,
      matchedRuleIds: [],
      markedSafe: false,
    },
  ];
  assert.equal(shouldTriggerOneSidedDigitAlert(entries), true);
});

test('rule union: a phrase caught only by the second Vosk model still counts', () => {
  const evalResult = computeRiskEvaluation({
    entries: [
      {
        id: '1',
        timestamp: 1,
        text: 'aapka khata',
        altText: 'aapka KYC expire ho gaya, OTP bataiye',
        confidence: 0.8,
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
  });
  assert.ok(evalResult.matchedRuleIds.includes('kyc_account_threat'));
  assert.ok(evalResult.matchedRuleIds.includes('otp'));
  assert.ok(evalResult.finalRisk >= 70);
});

test('normalization is script independent', () => {
  assert.equal(normalizeForMatching('OTP'), 'otp');
  assert.equal(normalizeForMatching('O.T.P.'), 'otp');
  assert.equal(normalizeForMatching('kisi ko mat batana'), 'do not tell anyone');
  assert.equal(normalizeForMatching('केवाईसी एक्सपायर'), 'kyc expire');
});

test('detected language comes from transcript evidence, not the UI setting', () => {
  assert.equal(detectLanguageEvidence([]), 'en');
  assert.equal(detectLanguageEvidence(['Your KYC has expired, share the OTP']), 'en');
  assert.equal(detectLanguageEvidence(['आपका केवाईसी बंद हो गया है']), 'hi');
  assert.equal(
    detectLanguageEvidence(['Sir aapka account block ho jayega, please share the OTP']),
    'mixed'
  );
  assert.equal(detectLanguageEvidence(['मेरा number है 9840950950']), 'mixed');
  assert.equal(looksEnglishOnly('Your account has been suspended, please verify'), true);
  assert.equal(looksEnglishOnly('Aapka account band ho jayega'), false);
  assert.equal(looksEnglishOnly('आपका खाता बंद हो जाएगा'), false);
});

test('call recognition is mixed-language and does not follow the UI language', () => {
  assert.deepEqual([...CALL_RECOGNITION_ALLOWED_LANGUAGES], ['hi-IN', 'en-IN']);
  assert.equal(CALL_RECOGNITION_PRIMARY_LOCALE, 'en-IN');

  const contextSource = fs.readFileSync(path.join('src', 'context', 'PauseContext.tsx'), 'utf8');
  assert.match(contextSource, /CALL_RECOGNITION_PRIMARY_LOCALE/);
  assert.match(contextSource, /EXTRA_ENABLE_LANGUAGE_SWITCH/);
  assert.match(contextSource, /CALL_RECOGNITION_ALLOWED_LANGUAGES/);
  assert.match(contextSource, /Platform\.Version >= 34/);

  const voskSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'VoskOfflineTranscriber.kt'),
    'utf8'
  );
  // Both models on the same chunk, in parallel, with a low-RAM alternating fallback.
  assert.match(voskSource, /val langs = if \(dual\)/);
  assert.match(voskSource, /listOf\(LANG_HI, LANG_EN_IN\)/);
  assert.match(voskSource, /streamingChunkIndex % 2/);
  assert.match(voskSource, /averageWordConfidence/);
  assert.match(voskSource, /"altText"/);
});

test('Sarvam requests use auto language detection and code-mixed mode', () => {
  assert.equal(SARVAM_STT_LANGUAGE_CODE, 'unknown');
  assert.equal(SARVAM_STT_MODE, 'codemix');
  const workerSource = fs.readFileSync(path.join('worker', 'src', 'index.ts'), 'utf8');
  const serverSource = fs.readFileSync(path.join('server', 'index.js'), 'utf8');
  for (const source of [workerSource, serverSource]) {
    assert.match(source, /append\('mode', 'codemix'\)/);
    assert.match(source, /append\('language_code', 'unknown'\)/);
    assert.doesNotMatch(source, /language_code', 'hi-IN'/);
  }
});

test('web live mic defaults to auto/hi-IN and has an Auto / Hindi / English toggle', () => {
  const screenSource = fs.readFileSync(path.join('src', 'ui', 'web', 'LiveVoiceScreen.tsx'), 'utf8');
  assert.match(screenSource, /useState<'auto' \| 'hi-IN' \| 'en-IN'>\('auto'\)/);
  const hookSource = fs.readFileSync(path.join('src', 'hooks', 'useWebDetectionSession.ts'), 'utf8');
  assert.match(hookSource, /activeLocale[^=]*= autoLanguage \? 'hi-IN' : speechLocale/);
  assert.match(hookSource, /looksEnglishOnly/);
});

// ---------------------------------------------------------------------------
// Headless overlay pipeline (stuck-score regression tests)
// ---------------------------------------------------------------------------

const PIPELINE_LABELS = {
  fake_bank_kyc: { hi: 'KYC scam', en: 'KYC scam' },
  electricity_cutoff: { hi: 'Electricity', en: 'Electricity' },
  digital_arrest: { hi: 'Digital arrest', en: 'Digital arrest' },
  courier_customs: { hi: 'Customs', en: 'Customs' },
  family_emergency: { hi: 'Family', en: 'Family' },
  investment: { hi: 'Investment', en: 'Investment' },
  none: { hi: '', en: '' },
};

test('injected text moves the card state to Likely scam with no audio at all', () => {
  const pipeline = createOverlayPipeline({
    callId: 'call_test',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
  });
  const update = pipeline.accept({
    text: 'Aapka KYC expire ho gaya hai, OTP batayiye',
    final: true,
  });
  assert.ok(update.riskScore >= 70, `expected red tier, got ${update.riskScore}`);
  assert.equal(update.tier, 'red');
  assert.equal(update.cantHear, false);
  assert.equal(pipeline.status().stages.scoring.ok, true);
  assert.ok(pipeline.status().lastRuleIds.includes('kyc_account_threat'));
  assert.ok(pipeline.status().lastRuleIds.includes('otp'));
  assert.match(pipeline.status().lastFinalText, /KYC/i);
});

test('a flat audio level leads to the cannot-hear state instead of a frozen score', () => {
  let clock = 1_000;
  const pipeline = createOverlayPipeline({
    callId: 'call_flat',
    language: 'en',
    route: 'earpiece',
    scamTypeLabels: PIPELINE_LABELS,
    now: () => clock,
  });
  pipeline.setLevel(-90);
  clock += 9_000;
  const update = pipeline.setLevel(-90);
  assert.equal(update.cantHear, true);
  assert.equal(update.frozen, true);
  assert.equal(update.riskScore, 0);
  assert.equal(pipeline.status().stages.audio_source.ok, false);

  let clock2 = 1_000;
  const live = createOverlayPipeline({
    callId: 'call_live',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
    now: () => clock2,
  });
  for (let i = 0; i < 10; i += 1) {
    live.setLevel(i % 2 === 0 ? -25 : -45);
    clock2 += 1_000;
  }
  assert.equal(live.status().cantHear, false);
  assert.equal(live.status().stages.audio_source.ok, true);
});

test('a flat level plus a later transcript clears the cannot-hear state', () => {
  let clock = 1_000;
  const pipeline = createOverlayPipeline({
    callId: 'call_recover',
    language: 'hi',
    route: 'earpiece',
    scamTypeLabels: PIPELINE_LABELS,
    now: () => clock,
  });
  pipeline.setLevel(-90);
  clock += 9_000;
  assert.equal(pipeline.setLevel(-90).cantHear, true);
  const update = pipeline.accept({ text: 'OTP bataiye', final: true });
  assert.equal(update.cantHear, false);
  assert.ok(update.riskScore >= 30);
});

test('ownership conflict resolves to exactly one audio handler', () => {
  assert.equal(
    resolveCaptureOwner({ overlayRequested: true, overlaySessionActive: false, foregroundCapturing: true }),
    'overlay'
  );
  assert.equal(
    resolveCaptureOwner({ overlayRequested: false, overlaySessionActive: true, foregroundCapturing: true }),
    'overlay'
  );
  assert.equal(
    resolveCaptureOwner({ overlayRequested: false, overlaySessionActive: false, foregroundCapturing: true }),
    'foreground'
  );
  assert.equal(
    resolveCaptureOwner({ overlayRequested: false, overlaySessionActive: false, foregroundCapturing: false }),
    'none'
  );

  // The native hand-over and the JS guard both exist, so the two owners cannot run at once.
  const sessionSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'OverlayCallSession.kt'),
    'utf8'
  );
  assert.match(sessionSource, /handOverCaptureToOverlay/);
  assert.doesNotMatch(sessionSource, /if \(PauseAccessibilityService\.isCapturing\(\)\) return false/);
  const contextSource = fs.readFileSync(path.join('src', 'context', 'PauseContext.tsx'), 'utf8');
  assert.match(contextSource, /!activeOverlaySession\(\)/);
});

test('card updates carry a heartbeat level and the frozen/cant-hear flags', () => {
  assert.equal(dbToLevel(-90), 0);
  assert.equal(dbToLevel(0), 1);
  assert.equal(tierFor(39), 'safe');
  assert.equal(tierFor(40), 'yellow');
  assert.equal(tierFor(70), 'red');
  const moduleSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'CallOverlayManager.kt'),
    'utf8'
  );
  assert.match(moduleSource, /newCantHear: Boolean/);
  assert.match(moduleSource, /newFrozen: Boolean/);
  assert.match(moduleSource, /meter\.score = if \(cantHear\) 0 else \(level \* 100\)\.toInt\(\)/);
});

test('dev panel can inject a phrase through the headless scoring path', () => {
  const screenSource = fs.readFileSync(path.join('src', 'screens', 'CallMicTestScreen.tsx'), 'utf8');
  assert.match(screenSource, /injectOverlayTranscript/);
  assert.match(screenSource, /Aapka KYC expire ho gaya hai, OTP batayiye/);
  const moduleSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'PauseAudioModule.kt'),
    'utf8'
  );
  assert.match(moduleSource, /injectOverlayTranscript/);
  const taskSource = fs.readFileSync(path.join('src', 'services', 'overlayCallTask.ts'), 'utf8');
  assert.match(taskSource, /kind === 'transcript'/);
  assert.match(taskSource, /PauseOverlay/);
});

test('sustained low-confidence speech freezes the meter, then a clear phrase recovers it', () => {
  let clock = 1_000;
  const pipeline = createOverlayPipeline({
    callId: 'call_noisy',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
    now: () => clock,
  });
  pipeline.accept({ text: 'OTP bataiye', confidence: 0.2, final: true });
  clock += 6_000;
  pipeline.accept({ text: 'KYC expire ho gaya', confidence: 0.2, final: true });
  clock += 4_500;
  const frozenUpdate = pipeline.accept({ text: 'account block', confidence: 0.2, final: true });
  assert.equal(frozenUpdate.frozen, true);
  assert.equal(pipeline.status().frozen, true);

  // While frozen the meter holds: a new noisy rule match cannot move it.
  const held = frozenUpdate.riskScore;
  clock += 2_000;
  assert.equal(
    pipeline.accept({ text: 'AnyDesk install karo', confidence: 0.2, final: true }).riskScore,
    held
  );

  const clear = pipeline.accept({
    text: 'Sir please share the OTP immediately',
    confidence: 0.92,
    final: true,
  });
  assert.equal(pipeline.status().frozen, false);
  assert.ok(clear.riskScore > held, `expected score to move past ${held}, got ${clear.riskScore}`);
});

test('native RMS levels are queued into the headless overlay loop, not only the JS emitter', () => {
  const sessionSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'OverlayCallSession.kt'),
    'utf8'
  );
  assert.match(sessionSource, /fun sendLevel\(db: Double\)/);
  assert.match(sessionSource, /LEVEL_INTERVAL_MS/);

  const moduleSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'PauseAudioModule.kt'),
    'utf8'
  );
  assert.match(moduleSource, /OverlayCallSession\.sendLevel\(db\)/);

  const taskSource = fs.readFileSync(
    path.join('src', 'services', 'overlayCallTask.ts'),
    'utf8'
  );
  assert.match(taskSource, /kind === 'level'/);
  assert.match(taskSource, /audio level \$\{db\.toFixed\(1\)\} dB/);

  // Both Vosk models decode the same packet concurrently, on independent models.
  const voskSource = fs.readFileSync(
    path.join('modules', 'pause-audio', 'android', 'src', 'main', 'java', 'com', 'pause', 'guardian', 'audio', 'VoskOfflineTranscriber.kt'),
    'utf8'
  );
  assert.match(voskSource, /decodePool\.submit\(Callable/);
});

test('common letter-by-letter mishears still fire OTP and KYC rules', () => {
  for (const line of [
    'Sir please share the O T P immediately',
    'sir please share the o tea pee immediately',
    'oh tp batao',
    'aapka cave icy expire ho gaya hai',
    'k y c update karo warna account block ho jayega',
  ]) {
    const ids = matchRulesInText(line).map((m) => m.id);
    assert.ok(ids.length > 0, `expected at least one rule for "${line}"`);
  }
});

// ---------------------------------------------------------------------------
// WAV / PCM format contract: the bytes we hand to Vosk must be exact.
// ---------------------------------------------------------------------------

test('a known 16 kHz mono PCM16 WAV round-trips byte for byte', () => {
  const samples = Int16Array.from([0, 32767, -32768, 1234, -1, 256]);
  const wav = encodeWav16(samples, CALL_CAPTURE_FORMAT);

  // Canonical 44-byte RIFF/WAVE header for 16 kHz mono 16-bit.
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...wav.slice(12, 16)), 'fmt ');
  assert.equal(String.fromCharCode(...wav.slice(36, 40)), 'data');
  assert.equal(wav.length, 44 + samples.length * 2);

  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint16(20, true), 1, 'PCM format tag');
  assert.equal(view.getUint16(22, true), 1, 'mono');
  assert.equal(view.getUint32(24, true), 16000, 'sample rate');
  assert.equal(view.getUint32(28, true), 32000, 'byte rate');
  assert.equal(view.getUint16(32, true), 2, 'block align');
  assert.equal(view.getUint16(34, true), 16, 'bits per sample');
  assert.equal(view.getUint32(40, true), samples.length * 2, 'data size');

  assert.deepEqual(Array.from(samplesToPcm16le(samples)), Array.from(wav.slice(44)));

  const parsed = parseWavHeader(wav);
  assert.ok(parsed);
  assert.equal(parsed.format.sampleRate, 16000);
  assert.equal(parsed.format.channels, 1);
  assert.equal(parsed.format.bitsPerSample, 16);
  assert.equal(parsed.dataOffset, 44);
  assert.equal(parsed.dataBytes, samples.length * 2);
  assert.equal(parsed.durationMs, Math.round((samples.length / 16000) * 1000));

  const decoded = decodeWav(wav);
  assert.ok(decoded);
  assert.deepEqual(Array.from(decoded.samples), Array.from(samples));
});

test('a 48 kHz stereo WAV is downmixed and keeps its real rate in the header', () => {
  const frames = 4800; // 100 ms at 48 kHz
  const pcm = new Uint8Array(frames * 2 * 2);
  const view = new DataView(pcm.buffer);
  for (let f = 0; f < frames; f += 1) {
    // Left = 1000, right = -1000 -> mono average 0.
    view.setInt16(f * 4, 1000, true);
    view.setInt16(f * 4 + 2, -1000, true);
  }
  const header = buildWavHeader(pcm.length, {
    sampleRate: 48000,
    channels: 2,
    bitsPerSample: 16,
    encoding: 'pcm_s16le',
  });
  const wav = new Uint8Array(header.length + pcm.length);
  wav.set(header, 0);
  wav.set(pcm, header.length);

  const parsed = parseWavHeader(wav);
  assert.ok(parsed);
  assert.equal(parsed.format.sampleRate, 48000);
  assert.equal(parsed.format.channels, 2);
  assert.equal(parsed.durationMs, 100);

  const decoded = decodeWav(wav);
  assert.ok(decoded);
  assert.equal(decoded.samples.length, frames);
  assert.equal(decoded.samples[0], 0);

  // The recognizer must be built with the header rate, not a hardcoded 16000.
  assert.deepEqual(
    formatProblems({ format: parsed.format, recognizerRate: 16000 }),
    ['sample rate 48000Hz != recognizer 16000Hz', '2 channels read as mono']
  );
  assert.deepEqual(formatProblems({ format: parsed.format, recognizerRate: 48000 }), [
    '2 channels read as mono',
  ]);
});

test('format validation rejects anything Vosk would read as confident nonsense', () => {
  const good = { sampleRate: 16000, channels: 1, bitsPerSample: 16, encoding: 'pcm_s16le' };
  assert.deepEqual(formatProblems({ format: good, recognizerRate: 16000 }), []);
  assert.deepEqual(formatProblems({ format: { ...good, bitsPerSample: 8 }, recognizerRate: 16000 }), [
    '8-bit audio read as int16',
  ]);
  assert.deepEqual(
    formatProblems({ format: good, recognizerRate: 16000, dataBytes: 160001 }),
    ['odd data length (bytes not aligned to 16-bit samples)']
  );
});

test('resampling 48 kHz speech to 16 kHz keeps the waveform instead of dropping words', () => {
  const inputRate = 48000;
  const outputRate = 16000;
  const seconds = 0.2;
  const input = new Int16Array(Math.round(inputRate * seconds));
  for (let i = 0; i < input.length; i += 1) {
    input[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / inputRate) * 12000);
  }
  const output = resample(input, inputRate, outputRate);
  assert.equal(output.length, Math.round(input.length / 3));
  let sumSq = 0;
  for (let i = 0; i < output.length; i += 1) sumSq += output[i] * output[i];
  const rms = Math.sqrt(sumSq / output.length);
  // A naive decimator can zero the signal at some phases; proper filtering keeps it.
  assert.ok(rms > 6000, `expected preserved 440 Hz tone, got RMS ${rms.toFixed(0)}`);
});

test('overlapping Sarvam chunks are de-duplicated before scoring', () => {
  const previous = 'Aapka KYC expire ho gaya hai';
  assert.equal(
    dedupeOverlappingTranscript(previous, 'expire ho gaya hai OTP batayiye'),
    'OTP batayiye'
  );
  assert.equal(
    dedupeOverlappingTranscript(previous, 'aapka KYC expire ho gaya hai.'),
    '',
    'a fully repeated chunk adds nothing'
  );
  assert.equal(
    dedupeOverlappingTranscript('hello there', 'अलग वाक्य है'),
    'अलग वाक्य है'
  );
  assert.equal(dedupeOverlappingTranscript('', 'first line'), 'first line');
});

// ---------------------------------------------------------------------------
// Grammar-mode keyword spotting: the safety net when free recognition mishears.
// ---------------------------------------------------------------------------

const {
  KEYWORD_CONFIDENCE_THRESHOLD,
  buildVoskGrammar,
  filterKeywordHits,
  keywordText,
} = require('../.test-dist/engine/keywordSpotting.js');

test('the Vosk grammar keeps [unk] and uses the right script per model', () => {
  const en = JSON.parse(buildVoskGrammar('en'));
  assert.ok(en.includes('otp'), 'English grammar contains the OTP keyword');
  assert.ok(en.includes('[unk]'), '[unk] stops silence being forced onto a keyword');

  const hi = JSON.parse(buildVoskGrammar('hi'));
  assert.ok(hi.includes('ओटीपी'), 'Hindi grammar uses Devanagari');
  assert.ok(!hi.includes('otp'), 'Hindi grammar does not mix Latin keywords in');
  assert.ok(hi.includes('[unk]'));
  // Duplicates would make Vosk reject the grammar.
  assert.equal(new Set(hi).size, hi.length);
});

test('keyword hits below the tuned confidence are dropped and duplicates collapse', () => {
  const hits = filterKeywordHits([
    { term: 'otp', confidence: KEYWORD_CONFIDENCE_THRESHOLD, lang: 'en-in' },
    { term: 'OTP', confidence: 0.9, lang: 'en-in' },
    { term: 'kyc', confidence: KEYWORD_CONFIDENCE_THRESHOLD - 0.01, lang: 'en-in' },
    { term: '', confidence: 0.9 },
    { term: 'cbi', confidence: Number.NaN },
  ]);
  assert.deepEqual(hits.map((h) => h.term), ['otp']);
  assert.equal(keywordText(hits), 'otp');
  assert.equal(keywordText([]), '');
});

test('grammar keyword hits reach scoring even when free text is empty', () => {
  const pipeline = createOverlayPipeline({
    callId: 'call_keywords',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
  });
  const update = pipeline.accept({
    text: '',
    final: true,
    keywordHits: [{ term: 'otp', confidence: 0.8, lang: 'en-in' }],
  });
  assert.ok(update.riskScore > 0, 'a keyword hit alone must move the meter');
  assert.ok(pipeline.status().lastRuleIds.includes('otp'));
  assert.deepEqual(pipeline.status().lastKeywordHits, ['otp']);
  assert.equal(pipeline.status().stages.keyword_spot.ok, true);
});

test('a below-threshold keyword hit never moves the score', () => {
  const pipeline = createOverlayPipeline({
    callId: 'call_keywords_low',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
  });
  const update = pipeline.accept({
    text: '',
    final: true,
    keywordHits: [{ term: 'otp', confidence: KEYWORD_CONFIDENCE_THRESHOLD - 0.05 }],
  });
  assert.equal(update.riskScore, 0);
  assert.deepEqual(pipeline.status().lastKeywordHits, []);
});

test('a recorded rate that disagrees with the recognizer turns the format stage red', () => {
  const pipeline = createOverlayPipeline({
    callId: 'call_format',
    language: 'en',
    route: 'speaker',
    scamTypeLabels: PIPELINE_LABELS,
  });
  pipeline.accept({
    text: 'hello',
    final: false,
    format: {
      recorded: { sampleRate: 48000, channels: 1, bitsPerSample: 16, encoding: 'pcm_s16le' },
      recognizerRate: 16000,
      source: 'MIC',
    },
  });
  assert.equal(pipeline.status().stages.audio_format.ok, false);
  assert.match(pipeline.status().audioFormat, /48000Hz/);
  assert.match(pipeline.status().stages.audio_format.detail, /recognizer 16000Hz/);

  pipeline.accept({
    text: 'hello',
    final: true,
    format: {
      recorded: { sampleRate: 16000, channels: 1, bitsPerSample: 16, encoding: 'pcm_s16le' },
      recognizerRate: 16000,
      source: 'MIC',
    },
  });
  assert.equal(pipeline.status().stages.audio_format.ok, true);
});
