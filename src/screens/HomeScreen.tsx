import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ShieldPauseIcon } from '../components/ShieldPauseIcon';
import { APP_CONFIG } from '../constants/app';
import { usePause } from '../context/PauseContext';
import { speakCalmly } from '../services/speechService';

export function HomeScreen() {
  const {
    settings,
    updateSettings,
    navigate,
    isListeningMic,
    toggleHomeMic,
    startRealGuardCall,
    startSimulatedCall,
    demoCalls,
    dialogPromptText,
    lastHeardCommand,
    pendingAlertCount,
    isOnline,
  } = usePause();

  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const isHi = settings.language === 'hi';

  useEffect(() => {
    const spoken = isHi
      ? `${APP_CONFIG.APP_NAME} chalu hai. Madad ke liye bada mic button dabaiye ya Pause suno boliye.`
      : `${APP_CONFIG.APP_NAME} is ready. Tap the big mic button or say Pause listen.`;
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [isHi, settings.language]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topRow}>
        <View style={[styles.statusBadge, settings.pauseEnabled ? styles.badgeOn : styles.badgeOff]}>
          <Text style={styles.statusText}>
            {settings.pauseEnabled ? `${APP_CONFIG.APP_NAME} ON` : `${APP_CONFIG.APP_NAME} OFF`}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          style={styles.langPill}
          onPress={() => updateSettings({ language: isHi ? 'en' : 'hi', languageAskedOnce: true })}
        >
          <Text style={styles.langPillText}>{isHi ? 'हिंदी / EN' : 'EN / हिंदी'}</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => updateSettings({ pauseEnabled: !settings.pauseEnabled })}
        style={styles.shieldBox}
      >
        <ShieldPauseIcon size={136} active={settings.pauseEnabled} />
        <Text style={styles.brandTitle}>{APP_CONFIG.APP_NAME}</Text>
        <Text style={styles.tagline}>{APP_CONFIG.APP_TAGLINE}</Text>
      </Pressable>

      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineText}>
            {isHi
              ? 'Internet kamzor hai — basic suraksha ON hai'
              : 'Offline mode — rule-based protection active'}
          </Text>
        </View>
      )}

      {dialogPromptText ? (
        <View style={styles.promptBox}>
          <Text style={styles.promptText}>{dialogPromptText}</Text>
        </View>
      ) : null}

      {lastHeardCommand ? (
        <Text style={styles.heardText}>
          {isHi ? `Suna: "${lastHeardCommand}"` : `Heard: "${lastHeardCommand}"`}
        </Text>
      ) : null}

      {/* One Big Mic Button */}
      <Pressable
        accessibilityRole="button"
        onPress={toggleHomeMic}
        style={[styles.micButton, isListeningMic && styles.micButtonActive]}
      >
        <Text style={styles.micIcon}>{isListeningMic ? '🎙️' : '🎤'}</Text>
        <Text style={styles.micLabel}>
          {isListeningMic
            ? isHi
              ? 'SUN RAHA HOON...'
              : 'LISTENING...'
            : isHi
              ? 'BOLIYE ("Pause, suno")'
              : 'SPEAK ("Pause, listen")'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.guardCallBtn}
        onPress={startRealGuardCall}
      >
        <Text style={styles.guardCallText}>
          {isHi ? '📞 Speaker Call Sunna Shuru Karein' : '📞 Start Guarding Speaker Call'}
        </Text>
      </Pressable>

      {/* Simulate scam call button for demos */}
      <Pressable
        accessibilityRole="button"
        style={styles.simButton}
        onPress={() => setDemoPickerOpen(true)}
      >
        <Text style={styles.simButtonText}>
          {isHi ? '🎭 Simulate scam call (Demo)' : '🎭 Simulate scam call'}
        </Text>
      </Pressable>

      <View style={styles.bottomGrid}>
        <Pressable style={styles.navCard} onPress={() => navigate('family_mode')}>
          <Text style={styles.navCardTitle}>
            {isHi ? '👨‍👩‍👦 Family Mode' : '👨‍👩‍👦 Family Mode'}
          </Text>
          <Text style={styles.navCardSub}>
            {isHi ? `Code: ${settings.pairingCode}` : `Code: ${settings.pairingCode}`}
            {pendingAlertCount > 0 ? ` (${pendingAlertCount} queued)` : ''}
          </Text>
        </Pressable>

        <Pressable style={styles.navCard} onPress={() => navigate('sms_check')}>
          <Text style={styles.navCardTitle}>{isHi ? '💬 SMS Check' : '💬 Check SMS'}</Text>
          <Text style={styles.navCardSub}>
            {isHi ? '"Ye SMS padh ke batao"' : 'Paste or share SMS'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.bottomGrid}>
        <Pressable style={styles.navCard} onPress={() => navigate('after_call')}>
          <Text style={styles.navCardTitle}>
            {isHi ? '📋 Pichli Call Report' : '📋 Last Call Summary'}
          </Text>
          <Text style={styles.navCardSub}>
            {isHi ? '1930 Report aur jaankari' : '1930 Report & explanation'}
          </Text>
        </Pressable>

        <Pressable style={styles.navCard} onPress={() => navigate('settings')}>
          <Text style={styles.navCardTitle}>{isHi ? '⚙️ Settings & Mic Test' : '⚙️ Settings & Mic Test'}</Text>
          <Text style={styles.navCardSub}>
            {isHi ? 'Worker, Sarvam, Mic Test' : 'Worker, Sarvam, Step 1 Test'}
          </Text>
        </Pressable>
      </View>

      <Modal visible={demoPickerOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>
              {isHi ? 'Demo Call Chuniye' : 'Choose a Demo Call'}
            </Text>
            {demoCalls.map((call) => (
              <Pressable
                key={call.id}
                style={[
                  styles.demoItem,
                  call.category === 'scam' ? styles.demoScam : styles.demoSafe,
                ]}
                onPress={() => {
                  setDemoPickerOpen(false);
                  void startSimulatedCall(call.id);
                }}
              >
                <Text style={styles.demoItemTitle}>
                  {isHi ? call.titleHi : call.title}
                </Text>
                <Text style={styles.demoItemSub}>{call.callerLabel}</Text>
              </Pressable>
            ))}
            <Pressable
              style={styles.modalCancel}
              onPress={() => setDemoPickerOpen(false)}
            >
              <Text style={styles.modalCancelText}>{isHi ? 'Band Karein' : 'Close'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 36, gap: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusBadge: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  badgeOn: { backgroundColor: '#14532D', borderWidth: 2, borderColor: '#22C55E' },
  badgeOff: { backgroundColor: '#334155', borderWidth: 2, borderColor: '#94A3B8' },
  statusText: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  langPill: {
    backgroundColor: '#172554',
    borderWidth: 2,
    borderColor: '#60A5FA',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  langPillText: { color: '#EFF6FF', fontSize: 18, fontWeight: '800' },
  shieldBox: { alignItems: 'center', paddingVertical: 8, gap: 6 },
  brandTitle: { color: '#FFFFFF', fontSize: 38, fontWeight: '900', letterSpacing: 0.5 },
  tagline: { color: '#93C5FD', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  offlineBanner: {
    backgroundColor: '#451A03',
    borderColor: '#F59E0B',
    borderWidth: 2,
    borderRadius: 14,
    padding: 12,
  },
  offlineText: { color: '#FEF3C7', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  promptBox: {
    backgroundColor: '#0C2438',
    borderColor: '#38BDF8',
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
  },
  promptText: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', textAlign: 'center' },
  heardText: { color: '#A7F3D0', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  micButton: {
    backgroundColor: '#0284C7',
    borderRadius: 28,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#7DD3FC',
    gap: 8,
  },
  micButtonActive: {
    backgroundColor: '#15803D',
    borderColor: '#86EFAC',
  },
  micIcon: { fontSize: 44 },
  micLabel: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', textAlign: 'center' },
  guardCallBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: '#38BDF8',
    alignItems: 'center',
  },
  guardCallText: { color: '#F8FAFC', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  simButton: {
    backgroundColor: '#312E81',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: '#A5B4FC',
    alignItems: 'center',
  },
  simButtonText: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', textAlign: 'center' },
  bottomGrid: { flexDirection: 'row', gap: 12 },
  navCard: {
    flex: 1,
    backgroundColor: '#111A2E',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#334155',
    gap: 4,
  },
  navCardTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  navCardSub: { color: '#CBD5E1', fontSize: 14, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
    borderTopWidth: 2,
    borderColor: '#38BDF8',
  },
  modalTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginBottom: 4 },
  demoItem: { padding: 16, borderRadius: 14, borderWidth: 2, gap: 4 },
  demoScam: { backgroundColor: '#3B0D14', borderColor: '#F87171' },
  demoSafe: { backgroundColor: '#0D2E1E', borderColor: '#4ADE80' },
  demoItemTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  demoItemSub: { color: '#E2E8F0', fontSize: 16, fontWeight: '600' },
  modalCancel: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  modalCancelText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
});
