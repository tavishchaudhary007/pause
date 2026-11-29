import {
  onBands as onAccessibilityBands,
  onLevel as onAccessibilityLevel,
} from '../../modules/pause-audio';
import {
  normalizeDecibelLevel,
  normalizeNativeVolume,
} from '../engine/listeningStateMachine';
import { clearSpeechBands, publishSpeechBands } from '../engine/orbPhysics';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

export type ListeningLevelHandle = {
  stop: () => void;
};

export type StartListeningLevelOptions = {
  onLevel: (level: number) => void;
  stream?: MediaStream | null;
  stopTracksOnStop?: boolean;
};

export { normalizeNativeVolume };

/**
 * Android implementation: expo-speech-recognition `volumechange` events
 * (enabled at ~100 ms) plus the Accessibility/AudioRecord RMS dB events from
 * modules/pause-audio. Never records or stores audio.
 */
export function startListeningLevel(
  options: StartListeningLevelOptions
): ListeningLevelHandle {
  const { onLevel } = options;
  let stopped = false;
  const subscriptions: Array<{ remove: () => void }> = [];

  try {
    const sub = ExpoSpeechRecognitionModule.addListener('volumechange', (event) => {
      if (stopped) return;
      const value = typeof event?.value === 'number' ? event.value : -2;
      onLevel(normalizeNativeVolume(value));
    });
    subscriptions.push(sub);
  } catch {
    // Recognizer volume events are optional; the orb still works without levels.
  }

  try {
    const sub = onAccessibilityLevel((db) => {
      if (stopped) return;
      onLevel(normalizeDecibelLevel(db));
    });
    if (sub) subscriptions.push(sub);
  } catch {
    // PauseAudio may be unavailable on non-Android targets.
  }

  try {
    const bandSub = onAccessibilityBands((bands) => {
      if (stopped) return;
      publishSpeechBands(bands);
    });
    if (bandSub) subscriptions.push(bandSub);
  } catch {
    // Optional 16-band FFT stream; orb falls back to 3D noise when unavailable.
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearSpeechBands();
      subscriptions.forEach((sub) => {
        try {
          sub.remove();
        } catch {}
      });
      subscriptions.length = 0;
    },
  };
}
