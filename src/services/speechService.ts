import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import type { AppLanguage } from '../types/pause';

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

/**
 * Speaks Pause's calm guidance at rate 0.9 in the user's saved language.
 */
export async function speakCalmly(
  text: string,
  language: AppLanguage,
  options?: { interrupt?: boolean; pitch?: number; onDone?: () => void }
): Promise<void> {
  if (!text.trim()) {
    options?.onDone?.();
    return;
  }

  const locale: 'hi-IN' | 'en-IN' = language === 'hi' ? 'hi-IN' : 'en-IN';
  const voices = await ensureVoicesLoaded();
  const voiceId = pickBestVoice(voices, locale);

  if (options?.interrupt !== false) {
    try {
      await Speech.stop();
    } catch {}
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      options?.onDone?.();
      resolve();
    };

    try {
      Speech.speak(text, {
        language: locale,
        voice: voiceId,
        rate: 0.9,
        pitch: options?.pitch ?? 1.0,
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      finish();
    }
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
  if (!text.trim()) return;
  const voices = await ensureVoicesLoaded();
  const voiceId = pickBestVoice(voices, locale);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    try {
      Speech.speak(text, {
        language: locale,
        voice: voiceId,
        rate: 1.05,
        pitch: 0.88,
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      finish();
    }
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
