import type { AppLanguage } from '../types/pause';

function getSynthesis(): SpeechSynthesis | null {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return window.speechSynthesis;
  }
  return null;
}

function pickBestWebVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: 'hi-IN' | 'en-IN'
): SpeechSynthesisVoice | undefined {
  const lower = targetLang.toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase() === lower);
  if (exact) return exact;
  const prefix = lower.split('-')[0];
  return voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
}

async function speakUtteranceWeb(
  rawText: string,
  locale: 'hi-IN' | 'en-IN',
  options: { rate: number; pitch: number; interrupt?: boolean; onDone?: () => void }
): Promise<void> {
  const text = rawText.trim().slice(0, 3900);
  if (!text) {
    options.onDone?.();
    return;
  }

  const synth = getSynthesis();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    options.onDone?.();
    return;
  }

  if (options.interrupt !== false) {
    try {
      synth.cancel();
    } catch {
      // Ignore browser quirks
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      options.onDone?.();
      resolve();
    };

    // Guard against browsers/headless tabs where SpeechSynthesis never fires onend.
    const timeoutMs = Math.max(2200, Math.min(10000, text.length * 85));
    fallbackTimer = setTimeout(finish, timeoutMs);

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      utterance.rate = options.rate;
      utterance.pitch = options.pitch;
      const voices = synth.getVoices?.() ?? [];
      const bestVoice = pickBestWebVoice(voices, locale);
      if (bestVoice) {
        utterance.voice = bestVoice;
      }
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.speak(utterance);
    } catch {
      finish();
    }
  });
}

export async function speakCalmly(
  text: string,
  language: AppLanguage,
  options?: { interrupt?: boolean; pitch?: number; onDone?: () => void }
): Promise<void> {
  const locale: 'hi-IN' | 'en-IN' = language === 'hi' ? 'hi-IN' : 'en-IN';
  return speakUtteranceWeb(text, locale, {
    rate: 0.9,
    pitch: options?.pitch ?? 1.0,
    interrupt: options?.interrupt,
    onDone: options?.onDone,
  });
}

export async function speakCallerSimulation(
  text: string,
  locale: 'hi-IN' | 'en-IN'
): Promise<void> {
  return speakUtteranceWeb(text, locale, {
    rate: 1.05,
    pitch: 0.88,
    interrupt: false,
  });
}

export async function stopAllSpeech(): Promise<void> {
  try {
    getSynthesis()?.cancel();
  } catch {
    // Ignore
  }
}

export function playCommandChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore when Web Audio is blocked before user gesture.
  }
}
