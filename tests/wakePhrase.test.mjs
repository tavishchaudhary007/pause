import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { matchWakePhrase } = require('../.test-dist/engine/wakePhrase.js');
const { createSelfEchoGuard } = require('../.test-dist/engine/callSafety.js');

test('wake phrase variants start listening', () => {
  for (const text of [
    'pause suno',
    'Pause suno',
    'PAUSE, SUNO!',
    'pause sunno',
    'pos suno',
    'paus suno',
    'पॉज़ सुनो',
    'पॉज सुनो',
    'पॉज़ सुनो',
    'pause listen',
    'Pause, listen.',
    'pause',
    'listen',
    'Pause.',
  ]) {
    assert.equal(matchWakePhrase(text).matched, true, text);
  }
});

test('near spellings of pause count only with suno or listen', () => {
  assert.equal(matchWakePhrase('paose suno').kind, 'near');
  assert.equal(matchWakePhrase('pase listen').kind, 'near');
  assert.equal(matchWakePhrase('paose').matched, false);
  assert.equal(matchWakePhrase('pase karo').matched, false);
});

test('other speech does not start listening', () => {
  for (const text of [
    '',
    'suno',
    'pause report karo',
    'pause kaat do',
    'mujhe suno pause',
    'aapka KYC expire ho gaya hai',
    'house suno',
    'police suno',
  ]) {
    assert.equal(matchWakePhrase(text).matched, false, text);
  }
});

test('"Pause suno" is not dropped as echo after Pause said "...Pause suno boliye"', () => {
  let t = 1_000_000;
  const guard = createSelfEchoGuard(() => t);
  guard.startSpeaking('Pause ruk gaya hai. Dobara shuru karne ke liye Pause suno boliye.');
  t += 4000;
  guard.stopSpeaking();
  t += 500;
  assert.equal(guard.shouldIgnore('pause suno'), true, 'right after Pause spoke it is an echo');
  t += 2500;
  assert.equal(guard.shouldIgnore('pause suno'), false, 'a few seconds later it is the user');
});
