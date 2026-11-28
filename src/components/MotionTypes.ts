import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type FadeRiseProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  delayMs?: number;
};

export type BreathingDotProps = {
  active: boolean;
  color: string;
  mutedColor: string;
  size?: number;
};

export type BreathingRingProps = {
  active: boolean;
  color: string;
  size: number;
  children: ReactNode;
};

export type RiskMeterBarProps = {
  score: number;
  color: string;
  trackColor: string;
  height?: number;
};

export type DangerSurfaceProps = {
  dangerActive: boolean;
  normalBg: string;
  dangerBg: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export type QuietDotsProps = {
  color: string;
  size?: number;
};
