import { TurboModuleRegistry } from 'react-native';

type MotionImpl = typeof import('./MotionFallback');

let impl: MotionImpl;

try {
  const hasNativeReanimated = Boolean(TurboModuleRegistry.get('ReanimatedModule'));
  if (hasNativeReanimated) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    impl = require('./MotionReanimated') as MotionImpl;
  } else {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    impl = require('./MotionFallback') as MotionImpl;
  }
} catch {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  impl = require('./MotionFallback') as MotionImpl;
}

export const FadeRiseView = impl.FadeRiseView;
export const BreathingDot = impl.BreathingDot;
export const BreathingRing = impl.BreathingRing;
export const RiskMeterBar = impl.RiskMeterBar;
export const AnimatedDangerSurface = impl.AnimatedDangerSurface;
export const QuietThinkingLine = impl.QuietThinkingLine;
