import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import type { AppLanguage } from '../types/pause';
import { selfEchoGuard } from '../engine/callSafety';

let cachedVoices: Speech.Voice[] = [];
let chimePlayer: AudioPlayer | null = null;

async function ensureVoicesLoaded(): Promise<Speech.Voice[]> {
  if (cachedVoices.length > 0) return cachedVoices;
  try {
    cachedVoices = await Speech.getAvailableVoicesAsync();
  } catch {
    cachedVoices = [];
  }
  return cachedVoices;
}

function pickBestVoice(voices: Speech.Voice[], targetLang: 'hi-IN' | 'en-IN'): string | undefined {
  const exact = voices.find((v) => v.language.toLowerCase() === targetLang.toLowerCase());
  if (exact) return exact.identifier;
  const prefix = targetLang.split('-')[0].toLowerCase();
  const fallback = voices.find((v) => v.language.toLowerCase().startsWith(prefix));
  return fallback?.identifier;
}

function clampSpeechText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const maxLen =
    typeof Speech.maxSpeechInputLength === 'number' &&
    Number.isFinite(Speech.maxSpeechInputLength) &&
    Speech.maxSpeechInputLength > 0
      ? Speech.maxSpeechInputLength
      : 3900;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

async function speakUtterance(
  rawText: string,
  locale: 'hi-IN' | 'en-IN',
  options: { rate: number; pitch: number; interrupt?: boolean; onDone?: () => void; echoGuard?: boolean }
): Promise<void> {
  const text = clampSpeechText(rawText);
  if (!text) {
    options.onDone?.();
    return;
  }

  // Android's ExpoSpeech calls textToSpeech.voices without a null guard when `voice` is set,
  // rejecting asynchronously with "NullPointerException: getVoices(...) must not be null" on some
  // TTS engines; its Locale.Builder.setLanguage(...) also expects base codes ("hi"/"en").
  const isAndroid = Platform.OS === 'android';
  const voiceId = isAndroid ? undefined : pickBestVoice(await ensureVoicesLoaded(), locale);
  const speechLanguage = isAndroid ? locale.split('-')[0] : locale;

  if (options.interrupt !== false) {
    try {
      await Speech.stop();
    } catch {}
  }

  return new Promise((resolve) => {
    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    // Half-duplex: recognizers ignore input while Pause speaks and for 700 ms after.
    if (options.echoGuard) selfEchoGuard.startSpeaking(text);
    const finish = () => {
      if (settled) return;
      settled = true;
      if (options.echoGuard) selfEchoGuard.stopSpeaking();
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      options.onDone?.();
      resolve();
    };

    const timeoutMs = Math.max(8000, Math.min(60000, text.length * 220));
    fallbackTimer = setTimeout(finish, timeoutMs);

    const speechOptions: Speech.SpeechOptions = {
      language: speechLanguage,
      rate: options.rate,
      pitch: options.pitch,
      onDone: finish,
      onStopped: finish,
      onError: finish,
    };
    if (voiceId) {
      speechOptions.voice = voiceId;
    }

    try {
      Speech.speak(text, speechOptions);
    } catch {
      finish();
    }
  });
}

/**
 * Speaks Pause's calm guidance at rate 0.9 in the user's saved language.
 */
export async function speakCalmly(
  text: string,
  language: AppLanguage,
  options?: { interrupt?: boolean; pitch?: number; onDone?: () => void }
): Promise<void> {
  const locale: 'hi-IN' | 'en-IN' = language === 'hi' ? 'hi-IN' : 'en-IN';
  return speakUtterance(text, locale, {
    rate: 0.9,
    pitch: options?.pitch ?? 1.0,
    interrupt: options?.interrupt,
    onDone: options?.onDone,
    echoGuard: true,
  });
}

/**
 * Speaks a simulated caller line using a slightly faster, lower-pitched caller voice
 * so it sounds distinct from Pause's calm 0.9 guardian voice.
 */
export async function speakCallerSimulation(
  text: string,
  locale: 'hi-IN' | 'en-IN'
): Promise<void> {
  return speakUtterance(text, locale, {
    rate: 1.05,
    pitch: 0.88,
    interrupt: false,
  });
}

export async function stopAllSpeech(): Promise<void> {
  try {
    await Speech.stop();
  } catch {}
}

/**
 * Plays a short chime after each recognized voice command.
 */
export function playCommandChime(): void {
  try {
    if (!chimePlayer) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      chimePlayer = createAudioPlayer(require('../../assets/chime.wav'));
    }
    void chimePlayer.seekTo(0);
    chimePlayer.play();
  } catch {
    // Non-fatal if audio device is busy.
  }
}
