import type { CantHearReason, ListeningState, UiMode } from '../types/pause';

/**
 * Pure listening-state machine shared by the Android app and the web build.
 * No audio, levels or transcripts are stored here: it only maps level samples
 * and recognition lifecycle events to the visible listening state.
 */

export const LISTENING_LEVEL_SMOOTHING = 0.3;
export const HEARING_LEVEL_THRESHOLD = 0.12;
export const SILENT_LEVEL_THRESHOLD = 0.04;
export const CANT_HEAR_SILENCE_MS = 8000;
export const PROCESSING_HOLD_MS = 900;
export const LISTENING_LEVEL_TICK_MS = 500;

export type ListeningSnapshot = {
  state: ListeningState;
  /** Smoothed normalized input level, 0 to 1. */
  level: number;
  cantHearReason: CantHearReason | null;
  errorMessage: string;
  /** Timestamp when the current state began. */
  stateSince: number;
  /** Timestamp when the level last dropped near zero, or null. */
  silentSince: number | null;
  /** Timestamp of the last real level sample (0 when the platform gives none). */
  lastLevelAt: number;
  /** False when the platform cannot report a live level. */
  levelAvailable: boolean;
};

export type ListeningEvent =
  | { type: 'start'; now: number }
  | { type: 'mic_open'; now: number }
  | { type: 'level'; level: number; now: number }
  | { type: 'final_text'; now: number }
  | { type: 'processing_done'; now: number }
  | { type: 'tick'; now: number }
  | { type: 'cant_hear'; reason: CantHearReason; now: number }
  | { type: 'error'; message: string; now: number }
  | { type: 'stop'; now: number };

export function createListeningSnapshot(now = 0): ListeningSnapshot {
  return {
    state: 'idle',
    level: 0,
    cantHearReason: null,
    errorMessage: '',
    stateSince: now,
    silentSince: null,
    lastLevelAt: 0,
    levelAvailable: false,
  };
}

export function clampListeningLevel(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * expo-speech-recognition's `volumechange.value` is a float between -2 and 10,
 * where anything at or below 0 is inaudible.
 */
export function normalizeNativeVolume(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.min(10, Math.max(0, raw));
  return clampListeningLevel(clamped / 10);
}

/** Accessibility AudioRecord RMS is reported as dBFS (-90..0). */
export function normalizeDecibelLevel(db: number): number {
  if (!Number.isFinite(db)) return 0;
  if (db <= -60) return 0;
  const clamped = Math.min(0, db);
  return clampListeningLevel(Math.pow(10, clamped / 20) * 6);
}

/** Web AnalyserNode time-domain RMS (0..1) mapped to a usable 0..1 level. */
export function normalizeRmsLevel(rms: number): number {
  if (!Number.isFinite(rms)) return 0;
  return clampListeningLevel(rms * 8);
}

export function smoothListeningLevel(
  previous: number,
  next: number,
  alpha = LISTENING_LEVEL_SMOOTHING
): number {
  const weight = Math.min(1, Math.max(0, alpha));
  return clampListeningLevel(previous + (clampListeningLevel(next) - previous) * weight);
}

/** True while the mic is open (or opening) and the orb should be visible. */
export function isListeningActive(state: ListeningState): boolean {
  return state !== 'idle' && state !== 'error';
}

export function reduceListening(
  previous: ListeningSnapshot,
  event: ListeningEvent
): ListeningSnapshot {
  switch (event.type) {
    case 'start': {
      if (
        previous.state === 'starting' ||
        previous.state === 'listening' ||
        previous.state === 'hearing' ||
        previous.state === 'processing'
      ) {
        return previous;
      }
      return { ...createListeningSnapshot(event.now), state: 'starting' };
    }

    case 'mic_open': {
      if (
        previous.state === 'listening' ||
        previous.state === 'hearing' ||
        previous.state === 'processing'
      ) {
        return previous;
      }
      return {
        ...previous,
        state: 'listening',
        stateSince: event.now,
        silentSince: event.now,
        cantHearReason: null,
        errorMessage: '',
      };
    }

    case 'level': {
      const level = smoothListeningLevel(previous.level, event.level);
      if (previous.state === 'starting') {
        if (Math.abs(level - previous.level) < 0.01) return previous;
        return { ...previous, level, levelAvailable: true, lastLevelAt: event.now };
      }
      if (
        previous.state !== 'listening' &&
        previous.state !== 'hearing' &&
        previous.state !== 'cantHear'
      ) {
        return previous;
      }

      let state: ListeningState = previous.state;
      let silentSince = previous.silentSince;

      if (level >= HEARING_LEVEL_THRESHOLD) {
        state = 'hearing';
        silentSince = null;
      } else {
        if (state === 'hearing') state = 'listening';
        if (state === 'cantHear' && level > SILENT_LEVEL_THRESHOLD) {
          state = 'listening';
          silentSince = event.now;
        }
        if (level <= SILENT_LEVEL_THRESHOLD) {
          if (silentSince === null) silentSince = event.now;
        } else if (state !== 'cantHear') {
          silentSince = null;
        }
      }

      const stateChanged = state !== previous.state;
      const levelChanged = Math.abs(level - previous.level) >= 0.01;
      const silenceChanged = silentSince !== previous.silentSince;
      if (!stateChanged && !levelChanged && !silenceChanged && previous.levelAvailable) {
        return previous;
      }

      return {
        ...previous,
        state,
        level,
        levelAvailable: true,
        silentSince,
        lastLevelAt: event.now,
        stateSince: stateChanged ? event.now : previous.stateSince,
        cantHearReason: state === 'cantHear' ? previous.cantHearReason : null,
      };
    }

    case 'final_text': {
      if (previous.state === 'idle' || previous.state === 'error') return previous;
      if (previous.state === 'processing') return previous;
      return {
        ...previous,
        state: 'processing',
        stateSince: event.now,
        silentSince: null,
        cantHearReason: null,
      };
    }

    case 'processing_done': {
      if (previous.state !== 'processing') return previous;
      return {
        ...previous,
        state: 'listening',
        stateSince: event.now,
        silentSince: event.now,
        cantHearReason: null,
      };
    }

    case 'tick': {
      if (
        previous.state === 'processing' &&
        event.now - previous.stateSince >= PROCESSING_HOLD_MS
      ) {
        return {
          ...previous,
          state: 'listening',
          stateSince: event.now,
          silentSince: event.now,
          cantHearReason: null,
        };
      }

      if (
        previous.state === 'listening' &&
        previous.levelAvailable &&
        previous.silentSince !== null &&
        event.now - previous.silentSince >= CANT_HEAR_SILENCE_MS
      ) {
        return {
          ...previous,
          state: 'cantHear',
          stateSince: event.now,
          cantHearReason: 'silence',
        };
      }

      return previous;
    }

    case 'cant_hear': {
      if (previous.state === 'cantHear' && previous.cantHearReason === event.reason) {
        return previous;
      }
      return {
        ...previous,
        state: 'cantHear',
        cantHearReason: event.reason,
        stateSince: event.now,
        silentSince: null,
        errorMessage: '',
      };
    }

    case 'error': {
      if (previous.state === 'error' && previous.errorMessage === event.message) return previous;
      return {
        ...previous,
        state: 'error',
        errorMessage: event.message,
        stateSince: event.now,
        silentSince: null,
        level: 0,
      };
    }

    case 'stop': {
      if (previous.state === 'idle') return previous;
      return { ...createListeningSnapshot(event.now), lastLevelAt: previous.lastLevelAt };
    }

    default:
      return previous;
  }
}

export type ListeningCuePlan = {
  earcon: 'start' | 'stop' | null;
  spokenCue: boolean;
  haptic: 'light' | 'double' | null;
};

/**
 * Decides which start/stop cues may play. During any active call or
 * speakerphone session the caller would hear a tone or spoken line, so only
 * haptics are allowed (the orb still communicates the state visually).
 */
export function planListeningCues(options: {
  edge: 'start' | 'stop' | null;
  mode: UiMode;
  callActive: boolean;
  voiceWarningsEnabled: boolean;
}): ListeningCuePlan {
  if (options.edge === null) {
    return { earcon: null, spokenCue: false, haptic: null };
  }

  const haptic = options.edge === 'start' ? 'light' : 'double';
  if (options.callActive) {
    return { earcon: null, spokenCue: false, haptic };
  }

  return {
    earcon: options.edge,
    spokenCue:
      options.edge === 'start' &&
      (options.mode === 'simple' || options.voiceWarningsEnabled),
    haptic,
  };
}
