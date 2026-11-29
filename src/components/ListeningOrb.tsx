import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { getListeningLabel } from '../i18n/strings';
import { usePauseTheme } from '../theme/pauseTheme';
import type { AppLanguage, ListeningState } from '../types/pause';
import { ListeningOrbCanvas } from './listeningOrb/ListeningOrbCanvas';

type OrbSize = 'large' | 'compact' | 'badge';

type Props = {
  state: ListeningState;
  /** Smoothed 0..1 level from PauseContext. */
  level: number;
  language: AppLanguage;
  size?: OrbSize;
  style?: StyleProp<ViewStyle>;
};

const SIZES: Record<
  OrbSize,
  { sphere: number; dot: number; dots: number; label: number; gap: number }
> = {
  large: { sphere: 208, dot: 3.2, dots: 460, label: 20, gap: 14 },
  compact: { sphere: 84, dot: 2, dots: 260, label: 13, gap: 8 },
  badge: { sphere: 30, dot: 1.4, dots: 96, label: 11, gap: 7 },
};

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        return false;
      }
    }
    return false;
  });

  useEffect(() => {
    let mounted = true;

    try {
      const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
        if (mounted) setReduced(value);
      });
      AccessibilityInfo.isReduceMotionEnabled()
        .then((value) => {
          if (mounted) setReduced(value);
        })
        .catch(() => {});
      return () => {
        mounted = false;
        sub?.remove?.();
      };
    } catch {
      return () => {
        mounted = false;
      };
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return;
    try {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const handleChange = () => setReduced(query.matches);
      query.addEventListener?.('change', handleChange);
      return () => query.removeEventListener?.('change', handleChange);
    } catch {
      return;
    }
  }, []);

  return reduced;
}

/**
 * One voice-reactive dotted globe for both platforms. Every dot is displaced
 * on its own from the speech bands and a 3D noise field, so the sphere ripples
 * with the voice instead of breathing as one shape. Colors are always neutral
 * (ink/muted) because green, amber and red mean risk in Pause. Reduced motion
 * replaces the deformation with a simple opacity pulse.
 */
export function ListeningOrb({ state, level, language, size = 'compact', style }: Props) {
  const { colors } = usePauseTheme();
  const dims = SIZES[size];
  const reducedMotion = useReduceMotion();

  const fade = React.useRef(new Animated.Value(0)).current;

  const idle = state === 'idle';
  const flat = state === 'cantHear';
  const dimmed = flat || state === 'error' || idle;
  const dotColor = dimmed ? colors.muted : colors.ink;
  const label = getListeningLabel(state, language);

  // Fade the orb in while the mic opens, and dim it when idle or broken.
  useEffect(() => {
    const target = idle ? 0.32 : state === 'starting' ? 0.62 : state === 'error' ? 0.5 : 0.96;
    Animated.timing(fade, {
      toValue: target,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [fade, idle, state]);

  // Reduced-motion fallback: a soft opacity pulse instead of deformation.
  const [reducedPulse] = useState(() => new Animated.Value(0.7));
  useEffect(() => {
    if (!reducedMotion || idle || state === 'error') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(reducedPulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(reducedPulse, {
          toValue: 0.6,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [idle, reducedMotion, reducedPulse, state]);

  const horizontal = size === 'badge';

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[styles.root, horizontal ? styles.row : styles.column, { gap: dims.gap }, style]}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          width: dims.sphere,
          height: dims.sphere,
          opacity: reducedMotion && !idle && state !== 'error' ? reducedPulse : fade,
        }}
      >
        <ListeningOrbCanvas
          state={state}
          level={level}
          diameter={dims.sphere}
          dotSize={dims.dot}
          dotCount={dims.dots}
          color={dotColor}
          reducedMotion={reducedMotion}
        />
      </Animated.View>

      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: dimmed ? colors.muted : colors.ink,
            fontSize: dims.label,
            lineHeight: Math.round(dims.label * 1.3),
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
  },
  column: {
    flexDirection: 'column',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    textAlign: 'center',
  },
});
