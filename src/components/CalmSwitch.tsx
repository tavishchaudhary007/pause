import React from 'react';
import { Switch } from 'react-native';
import { triggerLightHaptic } from '../services/haptics';
import { usePauseTheme } from '../theme/pauseTheme';

type Props = {
  value: boolean;
  onValueChange: (next: boolean) => void;
};

/**
 * Monochrome ink-and-hairline switch replacing bright Android default blue toggles.
 */
export function CalmSwitch({ value, onValueChange }: Props) {
  const { colors } = usePauseTheme();
  return (
    <Switch
      value={value}
      onValueChange={(next) => {
        triggerLightHaptic();
        onValueChange(next);
      }}
      trackColor={{ false: colors.hairline, true: colors.ink }}
      thumbColor={colors.surface}
      ios_backgroundColor={colors.hairline}
    />
  );
}
