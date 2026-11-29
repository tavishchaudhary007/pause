import type { ListeningState } from '../../types/pause';

export type ListeningOrbCanvasProps = {
  state: ListeningState;
  /** Smoothed 0..1 level from PauseContext (web: ~10 Hz). */
  level: number;
  /** Sphere diameter in CSS points. */
  diameter: number;
  /** Front-facing dot diameter in points. */
  dotSize: number;
  dotCount: number;
  /** Neutral ink or muted color from the theme. */
  color: string;
  reducedMotion: boolean;
};
