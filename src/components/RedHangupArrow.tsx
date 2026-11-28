import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PhoneOff } from 'lucide-react-native';
import { usePause } from '../hooks/usePause';
import { usePauseTheme } from '../theme/pauseTheme';
import { FadeRiseView } from './Motion';

type Props = {
  title: string;
  subtitle: string;
};

/**
 * Calm, firm hang-up instruction banner displayed during active cellular calls when
 * prompting the user to end the call.
 */
export function RedHangupArrow({ title, subtitle }: Props) {
  const { settings } = usePause();
  const { colors, radius, spacing, font } = usePauseTheme();

  return (
    <FadeRiseView>
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.danger,
            borderRadius: radius.card,
            padding: spacing.lg,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={styles.row}>
          <PhoneOff size={24} strokeWidth={1.5} color={colors.onDanger} />
          <Text
            style={[
              styles.title,
              { color: colors.onDanger },
              font('serif', settings.language, title),
            ]}
          >
            {title}
          </Text>
        </View>
        <Text
          style={[
            styles.subtitle,
            { color: colors.onDanger },
            font('body', settings.language, subtitle),
          ]}
        >
          {subtitle}
        </Text>
      </View>
    </FadeRiseView>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
    flex: 1,
  },
  subtitle: {
    fontSize: 18,
    lineHeight: 26,
    opacity: 0.94,
  },
});
