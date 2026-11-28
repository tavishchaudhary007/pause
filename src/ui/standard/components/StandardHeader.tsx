import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft, Settings } from 'lucide-react-native';
import { Wordmark } from '../../../components/Wordmark';
import { triggerLightHaptic } from '../../../services/haptics';
import { usePauseTheme } from '../../../theme/pauseTheme';
import { useSystemInsets } from '../../../theme/useSystemInsets';
import type { AppLanguage } from '../../../types/pause';

type Props = {
  isHome: boolean;
  language: AppLanguage;
  title?: string;
  onBack?: () => void;
  onOpenSettings: () => void;
  dangerSurface?: boolean;
};

export function StandardHeader({
  isHome,
  language,
  title,
  onBack,
  onOpenSettings,
  dangerSurface = false,
}: Props) {
  const { colors, spacing, font } = usePauseTheme();
  const insets = useSystemInsets();
  const topPad = Math.max(44, insets.top + 10);

  if (isHome) {
    return (
      <View
        style={[
          styles.header,
          { paddingTop: topPad, paddingHorizontal: spacing.screen, backgroundColor: 'transparent' },
        ]}
      >
        <Wordmark size="sm" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          onPress={() => {
            triggerLightHaptic();
            onOpenSettings();
          }}
          style={styles.iconBtn}
          hitSlop={10}
        >
          <Settings size={21} strokeWidth={1.5} color={colors.ink} />
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: topPad,
          paddingHorizontal: spacing.screen,
          borderBottomWidth: dangerSurface ? 0 : 1,
          borderBottomColor: colors.hairline,
          backgroundColor: 'transparent',
        },
      ]}
    >
      <View style={styles.left}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => {
              triggerLightHaptic();
              onBack();
            }}
            style={styles.iconBtn}
            hitSlop={10}
          >
            <ArrowLeft size={21} strokeWidth={1.5} color={colors.ink} />
          </Pressable>
        ) : (
          <Wordmark size="sm" />
        )}

        {onBack && title ? (
          <Text
            style={[
              styles.subTitle,
              { color: colors.ink },
              font('medium', language, title),
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
        ) : null}
      </View>

      {!onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          onPress={() => {
            triggerLightHaptic();
            onOpenSettings();
          }}
          style={styles.iconBtn}
          hitSlop={10}
        >
          <Settings size={20} strokeWidth={1.5} color={colors.muted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: 50,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTitle: {
    fontSize: 17,
    lineHeight: 24,
  },
});
