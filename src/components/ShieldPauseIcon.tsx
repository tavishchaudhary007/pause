import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

type Props = {
  size?: number;
  active?: boolean;
};

export function ShieldPauseIcon({ size = 128, active = true }: Props) {
  const shieldFill = active ? '#0F2B46' : '#1E293B';
  const shieldStroke = active ? '#38BDF8' : '#64748B';
  const barColor = active ? '#F8FAFC' : '#94A3B8';

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Path
          d="M60 8 L104 24 V56 C104 84 85 104 60 113 C35 104 16 84 16 56 V24 Z"
          fill={shieldFill}
          stroke={shieldStroke}
          strokeWidth={5}
          strokeLinejoin="round"
        />
        <Rect x="41" y="39" width="13" height="42" rx="5" fill={barColor} />
        <Rect x="66" y="39" width="13" height="42" rx="5" fill={barColor} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
