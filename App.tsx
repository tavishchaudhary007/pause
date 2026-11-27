import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { PauseProvider, usePause } from './src/context/PauseContext';
import { AfterCallScreen } from './src/screens/AfterCallScreen';
import { CallMicTestScreen } from './src/screens/CallMicTestScreen';
import { FamilyModeScreen } from './src/screens/FamilyModeScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LiveCallScreen } from './src/screens/LiveCallScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SmsCheckScreen } from './src/screens/SmsCheckScreen';

function PauseRouter() {
  const { screen, navigate } = usePause();

  switch (screen) {
    case 'live_call':
      return <LiveCallScreen />;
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
        <View style={styles.diagWrap}>
          <Pressable style={styles.diagBack} onPress={() => navigate('settings')}>
            <Text style={styles.diagBackText}>← Back to Settings</Text>
          </Pressable>
          <CallMicTestScreen />
        </View>
      );
    case 'home':
    default:
      return <HomeScreen />;
  }
}

export default function App() {
  return (
    <ShareIntentProvider>
      <PauseProvider>
        <StatusBar style="light" />
        <PauseRouter />
      </PauseProvider>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  diagWrap: { flex: 1, backgroundColor: '#090F1A' },
  diagBack: {
    marginTop: 42,
    marginHorizontal: 18,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  diagBackText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
});
