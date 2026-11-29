import { normalizeRmsLevel } from '../engine/listeningStateMachine';
import {
  ORB_BAND_COUNT,
  clearSpeechBands,
  computeSpeechBandRanges,
  extractSpeechBandsFromBins,
  publishSpeechBands,
} from '../engine/orbPhysics';

export type ListeningLevelHandle = {
  stop: () => void;
};

export type StartListeningLevelOptions = {
  onLevel: (level: number) => void;
  /** Web only: the same MediaStream used for recognition or the WebRTC call. */
  stream?: MediaStream | null;
  /** Stop the stream's tracks when the monitor is closed (only when we own it). */
  stopTracksOnStop?: boolean;
};

export { normalizeRmsLevel };

/**
 * Web implementation: feed the session's MediaStream to a Web Audio
 * AnalyserNode, compute RMS on requestAnimationFrame, then normalize.
 * The AudioContext is closed (and, optionally, the tracks stopped) on stop.
 */
export function startListeningLevel(
  options: StartListeningLevelOptions
): ListeningLevelHandle {
  const { stream, onLevel, stopTracksOnStop } = options;
  if (
    !stream ||
    typeof window === 'undefined' ||
    typeof requestAnimationFrame === 'undefined'
  ) {
    return { stop: () => {} };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { stop: () => {} };
  }

  let ctx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let frame = 0;
  let stopped = false;

  try {
    ctx = new AudioCtx();
    void ctx.resume?.().catch(() => {});
    source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    // Light browser-side smoothing; per-dot & per-band smoothing runs on top.
    analyser.smoothingTimeConstant = 0.45;
    source.connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    const freqBytes = new Uint8Array(analyser.frequencyBinCount);
    const bandRanges = computeSpeechBandRanges(
      ctx.sampleRate || 48000,
      analyser.fftSize,
      ORB_BAND_COUNT
    );
    const smoothedBands = new Array<number>(ORB_BAND_COUNT).fill(0);
    let lastEmit = 0;
    const tick = () => {
      if (stopped) return;
      try {
        analyser.getFloatTimeDomainData(samples);
        analyser.getByteFrequencyData(freqBytes);
        extractSpeechBandsFromBins(freqBytes, bandRanges, smoothedBands);
        publishSpeechBands(smoothedBands);

        let sumSquares = 0;
        for (let i = 0; i < samples.length; i += 1) {
          sumSquares += samples[i] * samples[i];
        }
        // Publish scalar RMS at ~10 Hz so the shared context does not re-render
        // React consumers 60 times a second, while orb bands update at 60 Hz.
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - lastEmit >= 100) {
          lastEmit = now;
          onLevel(normalizeRmsLevel(Math.sqrt(sumSquares / samples.length)));
        }
      } catch {
        // Ignore transient analyser errors while the stream is tearing down.
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  } catch {
    // A blocked AudioContext simply means no live level; states still work.
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (frame) {
        try {
          cancelAnimationFrame(frame);
        } catch {}
        frame = 0;
      }
      try {
        source?.disconnect();
      } catch {}
      try {
        void ctx?.close().catch(() => {});
      } catch {}
      ctx = null;
      source = null;
      clearSpeechBands();
      if (stopTracksOnStop) {
        try {
          stream.getTracks().forEach((track) => track.stop());
        } catch {}
      }
    },
  };
}
