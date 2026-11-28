import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { APP_CONFIG } from '../constants/app';
import { usePauseTheme } from '../theme/pauseTheme';

type Props = {
  size?: 'sm' | 'md' | 'lg';
  color?: string;
  style?: StyleProp<TextStyle>;
};

/**
 * Plain editorial serif "Pause" wordmark used inside the app header.
 */
export function Wordmark({ size = 'sm', color, style }: Props) {
  const { colors, font } = usePauseTheme();
  const sizeStyle =
    size === 'lg'
      ? { fontSize: 34, lineHeight: 40, letterSpacing: -0.5 }
      : size === 'md'
        ? { fontSize: 26, lineHeight: 32, letterSpacing: -0.4 }
        : { fontSize: 22, lineHeight: 28, letterSpacing: -0.3 };

  return (
    <Text
      style={[
        sizeStyle,
        font('wordmark', 'en'),
        { color: color ?? colors.ink },
        style,
      ]}
    >
      {APP_CONFIG.APP_NAME}
    </Text>
  );
}
