import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePause } from '../hooks/usePause';
import { usePauseTheme } from '../theme/pauseTheme';

export function AiOfflineBanner() {
  const { aiKeyNotSetBanner } = usePause();
  const { colors, radius, font } = usePauseTheme();

  if (!aiKeyNotSetBanner) return null;

  return (
    <View
      testID="ai-key-not-set-banner"
      style={[
        styles.banner,
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderLeftColor: colors.careful,
          borderRadius: radius.input,
        },
      ]}
    >
      <Text style={[styles.text, { color: colors.ink }, font('body', 'en')]}>
        AI check off: key not set. Using built-in scam rules.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  text: {
    fontSize: 13,
    lineHeight: 19,
  },
});
