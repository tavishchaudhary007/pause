type AssetModule = number | string | { uri?: string; default?: string | number } | undefined;

function resolveAssetUrl(mod: AssetModule): string | null {
  if (!mod) return null;
  if (typeof mod === 'string') return mod;
  if (typeof mod === 'object') {
    if (typeof mod.uri === 'string') return mod.uri;
    if (typeof mod.default === 'string') return mod.default;
  }
  return null;
}

let audioContext: AudioContext | null = null;

/**
 * Web fallback when the bundled asset URL cannot be resolved by the bundler:
 * the same rising/falling tones synthesized with Web Audio.
 */
function playSynthTone(rising: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioContext) audioContext = new AudioCtx();
    const ctx = audioContext;
    void ctx.resume?.().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const from = rising ? 480 : 720;
    const to = rising ? 720 : 480;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  } catch {
    // Ignore when Web Audio is blocked before a user gesture.
  }
}

function playEarcon(mod: AssetModule, rising: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    const url = resolveAssetUrl(mod);
    if (!url) {
      playSynthTone(rising);
      return;
    }
    const audio = new Audio(url);
    audio.volume = 0.4;
    const fallback = () => playSynthTone(rising);
    audio.addEventListener?.('error', fallback, { once: true });
    void audio.play().catch(fallback);
  } catch {
    playSynthTone(rising);
  }
}

export function playStartEarcon(): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  playEarcon(require('../../assets/earcon-start.wav') as AssetModule, true);
}

export function playStopEarcon(): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  playEarcon(require('../../assets/earcon-stop.wav') as AssetModule, false);
}
