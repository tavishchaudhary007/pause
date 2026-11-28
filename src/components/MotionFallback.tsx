import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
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
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export function FadeRiseView({ children, style, delayMs = 0 }: FadeRiseProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 260,
        delay: delayMs,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 260,
        delay: delayMs,
        easing: EASE_OUT,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [delayMs, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export function BreathingDot({ active, color, mutedColor, size = 10 }: BreathingDotProps) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1000,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1000,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.68, 1] });

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: active ? color : mutedColor,
        transform: [{ scale: active ? scale : 1 }],
        opacity: active ? opacity : 0.7,
      }}
    />
  );
}

export function BreathingRing({ active, color, size, children }: BreathingRingProps) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1000,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1000,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.32, 0.1] });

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
            opacity: active ? opacity : 0,
            transform: [{ scale: active ? scale : 1 }],
          },
        ]}
      />
      {children}
    </View>
  );
}

export function RiskMeterBar({ score, color, trackColor, height = 8 }: RiskMeterBarProps) {
  const clamped = Math.max(2, Math.min(100, score));
  const ratio = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(ratio, {
      toValue: clamped,
      duration: 280,
      easing: EASE_OUT,
      useNativeDriver: false,
    }).start();
  }, [clamped, ratio]);

  const width = ratio.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });

  return (
    <View style={[styles.track, { height, borderRadius: 999, backgroundColor: trackColor }]}>
      <Animated.View style={[styles.fill, { width, backgroundColor: color, borderRadius: 999 }]} />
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
  return (
    <View style={[styles.flex, style, { backgroundColor: dangerActive ? dangerBg : normalBg }]}>
      {children}
    </View>
  );
}

export function QuietThinkingLine({ color, size = 6 }: QuietDotsProps) {
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 900,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 900,
          easing: BREATHE_EASE,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.dotsRow}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            opacity: pulse,
          }}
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
