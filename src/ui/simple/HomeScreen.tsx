import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ChevronRight,
  FileText,
  MessageSquare,
  Mic,
  Phone,
  Play,
  Settings,
  Users,
  X,
} from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { ListeningOrb } from '../../components/ListeningOrb';
import { WakeStatusLine } from '../shared/WakeStatusLine';
import { BreathingDot, BreathingRing, FadeRiseView } from '../../components/Motion';
import { WebVoiceFallbackBar } from '../../components/WebVoiceFallbackBar';
import { Wordmark } from '../../components/Wordmark';
import { APP_CONFIG } from '../../constants/app';
import { LISTENING_HINTS, getListeningHint } from '../../i18n/strings';
import { usePause } from '../../hooks/usePause';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { navigateWebPath } from '../../services/webRoute';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function HomeScreen() {
  const {
    settings,
    updateSettings,
    navigate,
    isListeningMic,
    listeningState,
    listeningLevel,
    retryListening,
    toggleHomeMic,
    startRealGuardCall,
    startSimulatedCall,
    demoCalls,
    dialogPromptText,
    lastHeardCommand,
    pendingAlertCount,
    isOnline,
    accessibilityEnabled,
    openAccessibilitySettings,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const isHi = settings.language === 'hi';

  useEffect(() => {
    const spoken = isHi
      ? `${APP_CONFIG.APP_NAME} chalu hai. Madad ke liye bada mic button dabaiye ya Pause suno boliye.`
      : `${APP_CONFIG.APP_NAME} is ready. Tap the big mic button or say Pause listen.`;
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [isHi, settings.language]);

  const statusHeadline = isListeningMic
    ? isHi
      ? 'Pause सुन रहा है।'
      : 'Listening now.'
    : settings.pauseEnabled
      ? isHi
        ? 'Pause तैयार है।'
        : 'Pause is ready.'
      : isHi
        ? 'Pause रुका है।'
        : 'Pause is off.';

  const micActionLabel = isListeningMic
    ? isHi
      ? 'बोलिए... रोकें'
      : 'Listening — Tap to stop'
    : isHi
      ? 'बोलिए ("Pause, suno")'
      : 'Speak ("Pause, listen")';

  const navRows: Array<{
    key: 'sms_check' | 'after_call' | 'family_mode' | 'settings';
    title: string;
    Icon: typeof MessageSquare;
  }> = [
    {
      key: 'sms_check',
      title: isHi ? 'SMS जांचें' : 'Check SMS',
      Icon: MessageSquare,
    },
    {
      key: 'after_call',
      title: isHi ? 'पिछली कॉल की रिपोर्ट' : 'Last Call Summary',
      Icon: FileText,
    },
    {
      key: 'family_mode',
      title: isHi
        ? `परिवार मदद (${settings.pairingCode})${pendingAlertCount > 0 ? ` · ${pendingAlertCount}` : ''}`
        : `Family Help (${settings.pairingCode})${pendingAlertCount > 0 ? ` · ${pendingAlertCount}` : ''}`,
      Icon: Users,
    },
    {
      key: 'settings',
      title: isHi ? 'सेटिंग्स और माइक टेस्ट' : 'Settings & Mic Test',
      Icon: Settings,
    },
  ];

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(48, insets.top + 14),
          paddingBottom: 36 + insets.bottom,
          paddingHorizontal: spacing.screen,
        },
      ]}
    >
      {/* Top wordmark + high-contrast ON pill + language toggle */}
      <View style={styles.topBar}>
        <Wordmark size="md" />
        <View style={styles.topControls}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.topPill,
              { borderColor: colors.ink, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ pauseEnabled: !settings.pauseEnabled });
            }}
          >
            <BreathingDot
              active={settings.pauseEnabled}
              color={colors.safe}
              mutedColor={colors.muted}
              size={8}
            />
            <Text style={[styles.topPillText, { color: colors.ink }, font('semibold', 'en')]}>
              {settings.pauseEnabled ? 'ON' : 'OFF'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.topPill,
              { borderColor: colors.ink, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ language: isHi ? 'en' : 'hi', languageAskedOnce: true });
            }}
          >
            <Text style={[styles.topPillText, { color: colors.ink }, font('semibold', isHi ? 'hi' : 'en')]}>
              {isHi ? 'EN' : 'हिंदी'}
            </Text>
          </Pressable>
        </View>
      </View>

      {!isOnline && (
        <View style={[styles.noticeRow, { borderColor: colors.ink, borderLeftColor: colors.careful }]}>
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'इंटरनेट कमज़ोर है — बुनियादी सुरक्षा चालू है।'
              : 'Offline mode — local protection active.'}
          </Text>
        </View>
      )}

      <AiOfflineBanner />

      {settings.needsIdentitySetup && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            navigate('settings');
          }}
          style={[
            styles.noticeRow,
            { backgroundColor: colors.surface, borderColor: colors.ink, borderLeftColor: colors.careful },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('semibold', settings.language)]}>
            {isHi
              ? 'अपना नाम और परिवार का संपर्क अपडेट करें (टैप करें) ›'
              : 'Tap to confirm your name & family contact in Settings ›'}
          </Text>
        </Pressable>
      )}

      {Platform.OS === 'android' && !accessibilityEnabled && (
        <View
          style={[
            styles.noticeRow,
            {
              backgroundColor: colors.surface,
              borderColor: colors.ink,
              borderLeftColor: colors.careful,
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('semibold', settings.language)]}>
            {isHi
              ? 'कॉल सुरक्षा बंद है — Pause कॉल के दौरान सुन नहीं पा रहा।'
              : 'Call protection is off — Pause cannot listen during calls.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerLightHaptic();
              void openAccessibilitySettings();
            }}
            style={[styles.enableButton, { borderColor: colors.ink, borderRadius: radius.pill }]}
          >
            <Text style={[styles.enableButtonText, { color: colors.ink }, font('semibold', settings.language)]}>
              {isHi ? 'कॉल सुरक्षा चालू करें' : 'Enable call protection'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Huge Serif Status Hero */}
      <FadeRiseView>
        <View style={styles.heroBlock}>
          <Text
            style={[
              styles.displayTitle,
              { color: colors.ink },
              font('serif', settings.language, statusHeadline),
            ]}
          >
            {statusHeadline}
          </Text>
          {dialogPromptText ? (
            <Text
              style={[
                styles.promptBody,
                { color: colors.ink },
                font('medium', settings.language, dialogPromptText),
              ]}
            >
              {dialogPromptText}
            </Text>
          ) : (
            <Text style={[styles.promptBody, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'मदद के लिए नीचे दिया गोल बटन दबाएं।' : 'Tap the round button below to speak.'}
            </Text>
          )}
          {lastHeardCommand ? (
            <Text style={[styles.heardText, { color: colors.muted }, font('body', settings.language)]}>
              {isHi ? `सुना: "${lastHeardCommand}"` : `Heard: "${lastHeardCommand}"`}
            </Text>
          ) : null}
        </View>
      </FadeRiseView>

      {/* One Giant Round Ink Mic Button with Soft Breathing Ring */}
      <FadeRiseView delayMs={60}>
        <View style={styles.micHeroRow}>
          {listeningState !== 'idle' && (
            <View style={styles.orbWrap}>
              <ListeningOrb
                state={listeningState}
                level={listeningLevel}
                language={settings.language}
                size="large"
              />
              {getListeningHint(listeningState, settings.language) ? (
                <Text
                  style={[
                    styles.orbHint,
                    { color: colors.muted },
                    font('body', settings.language),
                  ]}
                >
                  {getListeningHint(listeningState, settings.language)}
                </Text>
              ) : null}
              {listeningState === 'error' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    triggerLightHaptic();
                    void retryListening();
                  }}
                  style={[styles.orbRetry, { borderColor: colors.ink, borderRadius: radius.pill }]}
                >
                  <Text
                    style={[
                      styles.orbRetryText,
                      { color: colors.ink },
                      font('semibold', settings.language),
                    ]}
                  >
                    {LISTENING_HINTS.retry[settings.language]}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          <BreathingRing active={isListeningMic} color={colors.ink} size={172}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={micActionLabel}
              onPress={() => {
                triggerLightHaptic();
                void toggleHomeMic();
              }}
              style={[
                styles.giantRoundMic,
                { backgroundColor: colors.ink },
              ]}
            >
              <Mic size={52} strokeWidth={1.5} color={colors.onInk} />
            </Pressable>
          </BreathingRing>

          <Text style={[styles.micLabel, { color: colors.ink }, font('semibold', settings.language, micActionLabel)]}>
            {micActionLabel}
          </Text>
          <WakeStatusLine />
          <WebVoiceFallbackBar />
        </View>
      </FadeRiseView>

      {/* Speaker Call & Demo Call Primary Actions */}
      <FadeRiseView delayMs={120}>
        <View style={[styles.sectionHairline, { borderTopColor: colors.hairline }]}>
          {Platform.OS === 'web' && (
            <Pressable
              accessibilityRole="button"
              testID="live-voice-test-button"
              style={[
                styles.bigActionPill,
                { borderColor: colors.ink, backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                navigate('live_voice');
              }}
            >
              <Mic size={22} strokeWidth={1.5} color={colors.onInk} />
              <Text style={[styles.bigBtnText, { color: colors.onInk }, font('semibold', 'en')]}>
                Live test: speak like a scammer
              </Text>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            style={[
              styles.bigActionPill,
              { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              void startRealGuardCall();
            }}
          >
            <Phone size={24} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.bigBtnText, { color: colors.ink }, font('semibold', settings.language)]}>
              {isHi ? 'स्पीकर कॉल सुनें' : 'Listen to Speaker Call'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.bigActionPill,
              { borderColor: colors.hairline, backgroundColor: colors.surface, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              setDemoPickerOpen(true);
            }}
          >
            <Play size={22} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.bigBtnText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'डेमो कॉल चलाएं' : 'Try a Demo Call'}
            </Text>
          </Pressable>

          {Platform.OS === 'web' && (
            <View style={{ gap: 8, paddingTop: 4 }}>
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.bigActionPill,
                  { borderColor: colors.hairline, backgroundColor: colors.surface, borderRadius: radius.pill },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  navigateWebPath('/call');
                }}
              >
                <Phone size={20} strokeWidth={1.5} color={colors.ink} />
                <Text style={[styles.bigBtnText, { color: colors.ink, fontSize: 19 }, font('medium', 'en')]}>
                  WebRTC Call Room (/call)
                </Text>
              </Pressable>

              <Text style={[styles.heardText, { color: colors.muted }, font('body', 'en')]}>
                Note: Browsers cannot monitor normal SIM calls (that requires the Android app via Accessibility on speakerphone). Web runs the same brain on your mic, demos, and /call.
              </Text>
            </View>
          )}
        </View>
      </FadeRiseView>

      {/* High-contrast Hairline Tool Rows */}
      <FadeRiseView delayMs={160}>
        <View style={[styles.navList, { borderTopColor: colors.hairline }]}>
          {navRows.map(({ key, title, Icon }) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              style={[styles.navRow, { borderBottomColor: colors.hairline }]}
              onPress={() => {
                triggerLightHaptic();
                navigate(key);
              }}
            >
              <View style={styles.navLeft}>
                <Icon size={24} strokeWidth={1.5} color={colors.ink} />
                <Text style={[styles.navText, { color: colors.ink }, font('medium', settings.language, title)]}>
                  {title}
                </Text>
              </View>
              <ChevronRight size={22} strokeWidth={1.5} color={colors.ink} />
            </Pressable>
          ))}
        </View>
      </FadeRiseView>

      <Modal visible={demoPickerOpen} transparent animationType="fade" onRequestClose={() => setDemoPickerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderTopLeftRadius: radius.card,
                borderTopRightRadius: radius.card,
                paddingHorizontal: spacing.screen,
              },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.modalTitle, { color: colors.ink }, font('serif', settings.language)]}>
                {isHi ? 'डेमो कॉल चुनें' : 'Choose a Demo Call'}
              </Text>
              <Pressable onPress={() => setDemoPickerOpen(false)} hitSlop={10}>
                <X size={24} strokeWidth={1.5} color={colors.ink} />
              </Pressable>
            </View>

            {demoCalls.map((call, idx) => {
              const isScam = call.category === 'scam';
              return (
                <Pressable
                  key={call.id}
                  accessibilityRole="button"
                  style={[
                    styles.demoRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                  ]}
                  onPress={() => {
                    triggerLightHaptic();
                    setDemoPickerOpen(false);
                    void startSimulatedCall(call.id);
                  }}
                >
                  <View
                    style={[
                      styles.demoDot,
                      { backgroundColor: isScam ? colors.danger : colors.safe },
                    ]}
                  />
                  <View style={styles.demoTextCol}>
                    <Text
                      style={[
                        styles.demoTitle,
                        { color: colors.ink },
                        font('semibold', settings.language, isHi ? call.titleHi : call.title),
                      ]}
                    >
                      {isHi ? call.titleHi : call.title}
                    </Text>
                    <Text style={[styles.demoSub, { color: colors.muted }, font('body', 'en')]}>
                      {call.callerLabel}
                    </Text>
                  </View>
                  <ChevronRight size={22} strokeWidth={1.5} color={colors.ink} />
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 52,
    paddingBottom: 44,
    gap: 28,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  topPillText: {
    fontSize: 16,
    lineHeight: 20,
  },
  noticeRow: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    padding: 14,
  },
  noticeText: {
    fontSize: 20,
    lineHeight: 28,
  },
  enableButton: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 10,
  },
  enableButtonText: {
    fontSize: 17,
    lineHeight: 24,
  },
  heroBlock: {
    alignItems: 'flex-start',
    gap: 10,
  },
  displayTitle: {
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -0.5,
  },
  promptBody: {
    fontSize: 24,
    lineHeight: 33.6,
  },
  heardText: {
    fontSize: 18,
    lineHeight: 25,
  },
  micHeroRow: {
    alignItems: 'flex-start',
    gap: 14,
  },
  orbWrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  orbHint: {
    fontSize: 18,
    lineHeight: 25,
    textAlign: 'center',
    maxWidth: 320,
  },
  orbRetry: {
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  orbRetryText: {
    fontSize: 18,
    lineHeight: 24,
  },
  giantRoundMic: {
    width: 172,
    height: 172,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micLabel: {
    fontSize: 26,
    lineHeight: 34,
  },
  sectionHairline: {
    borderTopWidth: 1,
    paddingTop: 24,
    gap: 14,
  },
  bigActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1.5,
    paddingVertical: 18,
    paddingHorizontal: 22,
  },
  bigBtnText: {
    fontSize: 24,
    lineHeight: 32,
  },
  navList: {
    borderTopWidth: 1,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 20,
    borderBottomWidth: 1,
    gap: 12,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  navText: {
    fontSize: 22,
    lineHeight: 30,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18,18,17,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopWidth: 1,
    paddingTop: 24,
    paddingBottom: 34,
    gap: 8,
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 30,
    lineHeight: 36,
  },
  demoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 18,
    gap: 14,
  },
  demoDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  demoTextCol: { flex: 1, gap: 3 },
  demoTitle: { fontSize: 22, lineHeight: 28 },
  demoSub: { fontSize: 16, lineHeight: 22 },
});
