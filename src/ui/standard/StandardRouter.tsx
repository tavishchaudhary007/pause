import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AnimatedDangerSurface } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { CallMicTestScreen } from '../../screens/CallMicTestScreen';
import { usePauseTheme } from '../../theme/pauseTheme';
import { AccessibilitySetupSheet } from '../shared/AccessibilitySetupSheet';
import { CallSummaryScreen } from './CallSummaryScreen';
import { FamilyModeScreen } from './FamilyModeScreen';
import { HistoryScreen } from './HistoryScreen';
import { HomeScreen } from './HomeScreen';
import { LiveCallScreen } from './LiveCallScreen';
import { ReportScreen } from './ReportScreen';
import { SettingsScreen } from './SettingsScreen';
import { SmsCheckScreen } from './SmsCheckScreen';
import { StandardHeader } from './components/StandardHeader';
import { StandardTabBar } from './components/StandardTabBar';
import { LiveVoiceScreen } from '../web/LiveVoiceScreen';
import { WebCallRoomScreen } from '../web/WebCallRoomScreen';

export function StandardRouter() {
  const { screen, standardTab, navigate, goBack, settings, riskScore } = usePause();
  const { colors } = usePauseTheme();
  const isHi = settings.language === 'hi';

  const isTabScreen =
    screen === 'home' ||
    screen === 'history' ||
    screen === 'sms_check' ||
    screen === 'settings';

  const isDangerLive = screen === 'live_call' && riskScore >= 70;

  const handleBack = () => {
    if (!goBack()) {
      navigate('home');
    }
  };

  const getHeaderMeta = (): {
    title?: string;
    onBack?: () => void;
  } => {
    if (screen === 'live_call') {
      return {
        title: isHi ? 'लाइव कॉल' : 'Live Call',
        onBack: handleBack,
      };
    }
    if (screen === 'after_call') {
      return {
        title: isHi ? 'कॉल सारांश' : 'Call Summary',
        onBack: handleBack,
      };
    }
    if (screen === 'report') {
      return {
        title: isHi ? '1930 रिपोर्ट' : 'Report to 1930',
        onBack: handleBack,
      };
    }
    if (screen === 'family_mode') {
      return {
        title: isHi ? 'फैमिली अलर्ट' : 'Family Alerts',
        onBack: handleBack,
      };
    }
    if (screen === 'mic_test') {
      return {
        title: 'Speakerphone Call-Mic Test',
        onBack: handleBack,
      };
    }
    return {};
  };

  const renderScreen = () => {
    switch (screen) {
      case 'history':
        return <HistoryScreen />;
      case 'sms_check':
        return <SmsCheckScreen />;
      case 'settings':
        return <SettingsScreen />;
      case 'live_call':
        return <LiveCallScreen />;
      case 'live_voice':
        return <LiveVoiceScreen />;
      case 'web_call':
        return <WebCallRoomScreen />;
      case 'after_call':
        return <CallSummaryScreen />;
      case 'report':
        return <ReportScreen />;
      case 'family_mode':
        return <FamilyModeScreen />;
      case 'mic_test':
        return <CallMicTestScreen />;
      case 'home':
      default:
        return <HomeScreen />;
    }
  };

  const headerMeta = getHeaderMeta();

  return (
    <AnimatedDangerSurface
      dangerActive={isDangerLive}
      normalBg={colors.bg}
      dangerBg={colors.dangerBg}
      style={styles.container}
    >
      {screen !== 'live_voice' && screen !== 'web_call' && (
        <StandardHeader
          isHome={screen === 'home'}
          language={settings.language}
          title={headerMeta.title}
          onBack={headerMeta.onBack}
          onOpenSettings={() => navigate('settings')}
          dangerSurface={isDangerLive}
        />
      )}

      <View style={styles.body}>{renderScreen()}</View>

      {isTabScreen && (
        <StandardTabBar
          activeTab={standardTab}
          language={settings.language}
          onSelect={(tab) => navigate(tab)}
        />
      )}

      <AccessibilitySetupSheet />
    </AnimatedDangerSurface>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1 },
});
