import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Clock, Home, MessageSquare, Settings } from 'lucide-react-native';
import { triggerLightHaptic } from '../../../services/haptics';
import { usePauseTheme } from '../../../theme/pauseTheme';
import { useSystemInsets } from '../../../theme/useSystemInsets';
import type { AppLanguage, StandardTab } from '../../../types/pause';

type Props = {
  activeTab: StandardTab;
  language: AppLanguage;
  onSelect: (tab: StandardTab) => void;
};

const TABS: Array<{
  id: StandardTab;
  en: string;
  hi: string;
  Icon: typeof Home;
}> = [
  { id: 'home', en: 'Home', hi: 'होम', Icon: Home },
  { id: 'history', en: 'History', hi: 'इतिहास', Icon: Clock },
  { id: 'sms_check', en: 'Check SMS', hi: 'SMS जांच', Icon: MessageSquare },
  { id: 'settings', en: 'Settings', hi: 'सेटिंग्स', Icon: Settings },
];

export function StandardTabBar({ activeTab, language, onSelect }: Props) {
  const { colors, font } = usePauseTheme();
  const insets = useSystemInsets();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.hairline,
          paddingBottom: Math.max(18, insets.bottom + 10),
        },
      ]}
    >
      {TABS.map(({ id, en, hi, Icon }) => {
        const active = id === activeTab;
        const label = language === 'hi' ? hi : en;
        const tint = active ? colors.ink : colors.muted;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              triggerLightHaptic();
              onSelect(id);
            }}
            style={styles.tabItem}
          >
            <Icon size={20} strokeWidth={1.5} color={tint} />
            <Text
              style={[
                styles.label,
                { color: tint },
                font(active ? 'semibold' : 'body', language, label),
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 10,
    paddingBottom: 18,
    paddingHorizontal: 12,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
  },
});
