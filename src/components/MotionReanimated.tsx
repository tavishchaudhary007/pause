import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type {
  BreathingDotProps,
  BreathingRingProps,
  DangerSurfaceProps,
  FadeRiseProps,
  QuietDotsProps,
  RiskMeterBarProps,
} from './MotionTypes';

const EASE_OUT = Easing.out(Easing.cubic);
const BREATHE_EASE = Easing.inOut(Easing.sin);

export function FadeRiseView({ children, style, delayMs = 0 }: FadeRiseProps) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(8);

  useEffect(() => {
    opacity.value = withDelay(delayMs, withTiming(1, { duration: 260, easing: EASE_OUT }));
    translateY.value = withDelay(delayMs, withTiming(0, { duration: 260, easing: EASE_OUT }));
  }, [delayMs, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

export function BreathingDot({ active, color, mutedColor, size = 10 }: BreathingDotProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (active) {
      progress.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1000, easing: BREATHE_EASE }),
          withTiming(0, { duration: 1000, easing: BREATHE_EASE })
        ),
        -1,
        false
      );
    } else {
      progress.value = withTiming(0, { duration: 240, easing: EASE_OUT });
    }
  }, [active, progress]);

  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: active ? 0.9 + progress.value * 0.25 : 1 }],
    opacity: active ? 0.68 + progress.value * 0.32 : 0.7,
  }));

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: active ? color : mutedColor,
        },
        dotStyle,
      ]}
    />
  );
}

export function BreathingRing({ active, color, size, children }: BreathingRingProps) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (active) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1000, easing: BREATHE_EASE }),
          withTiming(0, { duration: 1000, easing: BREATHE_EASE })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(0, { duration: 240, easing: EASE_OUT });
    }
  }, [active, pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: active ? 1 + pulse.value * 0.14 : 1 }],
    opacity: active ? 0.32 - pulse.value * 0.22 : 0,
  }));

  return (
    <View style={[styles.ringContainer, { width: size + 36, height: size + 36 }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: size + 24,
            height: size + 24,
            borderRadius: (size + 24) / 2,
            borderColor: color,
          },
          ringStyle,
        ]}
      />
      {children}
    </View>
  );
}

export function RiskMeterBar({ score, color, trackColor, height = 8 }: RiskMeterBarProps) {
  const clamped = Math.max(2, Math.min(100, score));
  const widthPct = useSharedValue(clamped);

  useEffect(() => {
    widthPct.value = withTiming(clamped, { duration: 280, easing: EASE_OUT });
  }, [clamped, widthPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
    backgroundColor: color,
  }));

  return (
    <View style={[styles.track, { height, borderRadius: 999, backgroundColor: trackColor }]}>
      <Animated.View style={[styles.fill, { borderRadius: 999 }, fillStyle]} />
    </View>
  );
}

export function AnimatedDangerSurface({
  dangerActive,
  normalBg,
  dangerBg,
  style,
  children,
}: DangerSurfaceProps) {
  const level = useSharedValue(dangerActive ? 1 : 0);

  useEffect(() => {
    level.value = withTiming(dangerActive ? 1 : 0, { duration: 300, easing: EASE_OUT });
  }, [dangerActive, level]);

  const bgStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(level.value, [0, 1], [normalBg, dangerBg]),
  }));

  return <Animated.View style={[styles.flex, style, bgStyle]}>{children}</Animated.View>;
}

export function QuietThinkingLine({ color, size = 6 }: QuietDotsProps) {
  const p = useSharedValue(0);

  useEffect(() => {
    p.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900, easing: BREATHE_EASE }),
        withTiming(0, { duration: 900, easing: BREATHE_EASE })
      ),
      -1,
      false
    );
  }, [p]);

  const dot0 = useAnimatedStyle(() => ({ opacity: 0.25 + p.value * 0.65 }));
  const dot1 = useAnimatedStyle(() => ({ opacity: 0.55 }));
  const dot2 = useAnimatedStyle(() => ({ opacity: 0.9 - p.value * 0.65 }));

  return (
    <View style={styles.dotsRow}>
      {[dot0, dot1, dot2].map((anim, i) => (
        <Animated.View
          key={i}
          style={[
            { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
            anim,
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  track: { width: '100%', overflow: 'hidden' },
  fill: { height: '100%' },
  ringContainer: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2 },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
