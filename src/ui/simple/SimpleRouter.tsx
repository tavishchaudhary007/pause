import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { usePause } from '../../hooks/usePause';
import { CallMicTestScreen } from '../../screens/CallMicTestScreen';
import { triggerLightHaptic } from '../../services/haptics';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';
import { AccessibilitySetupSheet } from '../shared/AccessibilitySetupSheet';
import { AfterCallScreen } from './AfterCallScreen';
import { FamilyModeScreen } from './FamilyModeScreen';
import { HomeScreen } from './HomeScreen';
import { LiveCallScreen } from './LiveCallScreen';
import { ReportScreen } from './ReportScreen';
import { SettingsScreen } from './SettingsScreen';
import { SmsCheckScreen } from './SmsCheckScreen';
import { LiveVoiceScreen } from '../web/LiveVoiceScreen';
import { WebCallRoomScreen } from '../web/WebCallRoomScreen';

export function SimpleRouter() {
  const { screen, navigate, goBack, settings } = usePause();
  const { colors, spacing, font } = usePauseTheme();
  const insets = useSystemInsets();

  const renderContent = () => {
    switch (screen) {
      case 'live_call':
        return <LiveCallScreen />;
      case 'live_voice':
        return <LiveVoiceScreen />;
      case 'web_call':
        return <WebCallRoomScreen />;
      case 'after_call':
        return <AfterCallScreen />;
      case 'family_mode':
        return <FamilyModeScreen />;
      case 'report':
        return <ReportScreen />;
      case 'sms_check':
        return <SmsCheckScreen />;
      case 'settings':
        return <SettingsScreen />;
      case 'mic_test':
        return (
          <View style={[styles.diagWrap, { backgroundColor: colors.bg }]}>
            <Pressable
              style={[
                styles.diagBack,
                {
                  paddingTop: Math.max(46, insets.top + 10),
                  paddingHorizontal: spacing.screen,
                  borderBottomColor: colors.hairline,
                },
              ]}
              onPress={() => {
                triggerLightHaptic();
                if (!goBack()) navigate('settings');
              }}
            >
              <ArrowLeft size={22} strokeWidth={1.5} color={colors.ink} />
              <Text style={[styles.diagBackText, { color: colors.ink }, font('medium', settings.language)]}>
                Back to Settings
              </Text>
            </Pressable>
            <CallMicTestScreen />
          </View>
        );
      case 'home':
      default:
        return <HomeScreen />;
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {renderContent()}
      <AccessibilitySetupSheet />
    </View>
  );
}

const styles = StyleSheet.create({
  diagWrap: { flex: 1 },
  diagBack: {
    paddingTop: 50,
    paddingBottom: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  diagBackText: { fontSize: 18, lineHeight: 24 },
});
