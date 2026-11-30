import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { selfEchoGuard } from '../engine/callSafety';

/**
 * Two very short bundled earcons (< 300 ms, soft): a rising tone when listening
 * starts and a falling tone when it stops. Never played during an active call.
 */
let startPlayer: AudioPlayer | null = null;
let stopPlayer: AudioPlayer | null = null;

/** Earcons are < 300 ms; mute recognizers for that plus the 700 ms tail. */
const EARCON_MS = 300;

function play(player: AudioPlayer | null): void {
  if (!player) return;
  try {
    selfEchoGuard.startSpeaking();
    setTimeout(() => selfEchoGuard.stopSpeaking(), EARCON_MS);
    void player.seekTo(0);
    player.play();
  } catch {
    // Non-fatal if the audio device is busy.
  }
}

export function playStartEarcon(): void {
  try {
    if (!startPlayer) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      startPlayer = createAudioPlayer(require('../../assets/earcon-start.wav'));
    }
    play(startPlayer);
  } catch {}
}

export function playStopEarcon(): void {
  try {
    if (!stopPlayer) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      stopPlayer = createAudioPlayer(require('../../assets/earcon-stop.wav'));
    }
    play(stopPlayer);
  } catch {}
}
