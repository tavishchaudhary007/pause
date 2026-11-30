import React, { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Mic, Users, X } from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { CalmSwitch } from '../../components/CalmSwitch';
import { BreathingDot, FadeRiseView } from '../../components/Motion';
import { ListeningOrb } from '../../components/ListeningOrb';
import { WakeStatusLine } from '../shared/WakeStatusLine';
import { WebVoiceFallbackBar } from '../../components/WebVoiceFallbackBar';
import { usePause } from '../../hooks/usePause';
import { triggerLightHaptic } from '../../services/haptics';
import { navigateWebPath } from '../../services/webRoute';
import { usePauseTheme } from '../../theme/pauseTheme';

export function HomeScreen() {
  const {
    settings,
    updateSettings,
    navigate,
    weeklyStats,
    isOnline,
    isListeningMic,
    listeningState,
    listeningLevel,
    toggleHomeMic,
    liveSession,
    startRealGuardCall,
    startSimulatedCall,
    demoCalls,
    pendingAlertCount,
    accessibilityEnabled,
    openAccessibilitySettings,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const isHi = settings.language === 'hi';
  const isProtected = settings.pauseEnabled;
  const dotActive = isProtected || isListeningMic;

  const statusHeadline = isProtected
    ? isHi
      ? 'आप सुरक्षित हैं।'
      : "You're protected."
    : isHi
      ? 'सुरक्षा रुकी है।'
      : 'Protection paused.';

  const statusSub = isHi
    ? 'जब आप किसी अनजान कॉल को स्पीकर पर रखते हैं, तो Pause चुपचाप सुनकर जांच करता है।'
    : 'Pause listens when you put an unknown call on speaker.';

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingHorizontal: spacing.screen }]}
    >
      {/* Subtle non-alarmist notices */}
      {!isOnline && (
        <View style={[styles.noticeRow, { borderColor: colors.hairline, borderLeftColor: colors.careful }]}>
          <Text style={[styles.noticeText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'ऑफ़लाइन मोड — लोकल नियम आधारित सुरक्षा सक्रिय है।'
              : 'Offline mode — local rule checks remain active.'}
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
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.careful },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'कृपया सेटिंग्स में अपना नाम और परिवार का संपर्क जोड़ें ›'
              : 'Tap to confirm how family addresses you in Settings ›'}
          </Text>
        </Pressable>
      )}

      {Platform.OS === 'android' && !accessibilityEnabled && (
        <View
          style={[
            styles.noticeRow,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderLeftColor: colors.careful,
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', settings.language)]}>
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

      {liveSession ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            navigate('live_call');
          }}
          style={[styles.noticeRow, { borderColor: colors.hairline, borderLeftColor: colors.danger }]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'कॉल सुरक्षा सक्रिय है — लाइव स्क्रीन देखने के लिए टैप करें'
              : 'Live call monitor active — tap to return'}
          </Text>
        </Pressable>
      ) : null}

      {/* Editorial Hero */}
      <FadeRiseView>
        <View style={styles.heroBlock}>
          <View style={styles.statusRow}>
            <Text
              style={[
                styles.heroHeadline,
                { color: colors.ink },
                font('serif', settings.language, statusHeadline),
              ]}
            >
              {statusHeadline}
            </Text>
            <View style={styles.dotWrap}>
              <BreathingDot
                active={dotActive}
                color={colors.safe}
                mutedColor={colors.muted}
                size={10}
              />
            </View>
          </View>
          <Text style={[styles.heroSub, { color: colors.muted }, font('body', settings.language)]}>
            {statusSub}
          </Text>
        </View>
      </FadeRiseView>

      {/* Primary Action & Quiet Demo Link */}
      <FadeRiseView delayMs={60}>
        <View style={styles.ctaBlock}>
          {Platform.OS === 'web' && (
            <Pressable
              accessibilityRole="button"
              testID="live-voice-test-button"
              onPress={() => {
                triggerLightHaptic();
                navigate('live_voice');
              }}
              style={[
                styles.primaryPill,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
            >
              <Mic size={19} strokeWidth={1.5} color={colors.onInk} />
              <Text style={[styles.primaryPillText, { color: colors.onInk }, font('semibold', 'en')]}>
                Live test: speak like a scammer
              </Text>
            </Pressable>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerLightHaptic();
              void startRealGuardCall();
            }}
            style={[
              styles.primaryPill,
              Platform.OS === 'web'
                ? { backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.pill }
                : { backgroundColor: colors.ink, borderRadius: radius.pill },
            ]}
          >
            <Mic size={19} strokeWidth={1.5} color={Platform.OS === 'web' ? colors.ink : colors.onInk} />
            <Text
              style={[
                styles.primaryPillText,
                { color: Platform.OS === 'web' ? colors.ink : colors.onInk },
                font('semibold', settings.language),
              ]}
            >
              {isHi ? 'इस कॉल को सुनें' : 'Listen to this call'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerLightHaptic();
              setDemoPickerOpen(true);
            }}
            style={styles.quietLink}
          >
            <Text style={[styles.quietLinkText, { color: colors.muted }, font('medium', settings.language)]}>
              {isHi ? 'डेमो कॉल चलाकर देखें' : 'Try a demo call'}
            </Text>
          </Pressable>

          {Platform.OS === 'web' && (
            <View style={{ gap: 6, marginTop: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
                <Pressable onPress={() => navigateWebPath(`/family?code=${settings.pairingCode}`)}>
                  <Text style={[styles.quietLinkText, { color: colors.ink, textDecorationLine: 'underline' }, font('medium', 'en')]}>
                    Open /family Push
                  </Text>
                </Pressable>
                <Pressable onPress={() => navigateWebPath('/call')}>
                  <Text style={[styles.quietLinkText, { color: colors.ink, textDecorationLine: 'underline' }, font('medium', 'en')]}>
                    Open /call WebRTC
                  </Text>
                </Pressable>
              </View>
              <Text style={[styles.controlSub, { color: colors.muted, textAlign: 'center' }, font('body', 'en')]}>
                Web cannot monitor normal SIM calls (requires Android APK Accessibility). Web runs live mic, demos & /call.
              </Text>
            </View>
          )}
        </View>
      </FadeRiseView>

      {/* Hairline divider + This Week Stats */}
      <FadeRiseView delayMs={120}>
        <View style={[styles.sectionHairline, { borderTopColor: colors.hairline }]}>
          <Text style={[styles.sectionEyebrow, { color: colors.muted }, font('medium', settings.language)]}>
            {isHi ? 'इस सप्ताह' : 'This week'}
          </Text>
          <View style={styles.statsPair}>
            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.ink }, font('serif', 'en')]}>
                {weeklyStats.callsCheckedThisWeek}
              </Text>
              <Text style={[styles.statLabel, { color: colors.muted }, font('body', settings.language)]}>
                {isHi ? 'जांचे गए कॉल' : 'Calls checked'}
              </Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: colors.hairline }]} />

            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.ink }, font('serif', 'en')]}>
                {weeklyStats.scamsFlagged}
              </Text>
              <Text style={[styles.statLabel, { color: colors.muted }, font('body', settings.language)]}>
                {isHi ? 'स्कैम रोके गए' : 'Scams stopped'}
              </Text>
            </View>
          </View>
        </View>
      </FadeRiseView>

      {/* Quiet Controls below hairline */}
      <FadeRiseView delayMs={160}>
        <View style={[styles.controlsSection, { borderTopColor: colors.hairline }]}>
          <View style={styles.controlRow}>
            <View style={styles.controlTextCol}>
              <Text style={[styles.controlTitle, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'सुरक्षा चालू रखें' : 'Call protection'}
              </Text>
              <Text style={[styles.controlSub, { color: colors.muted }, font('body', settings.language)]}>
                {isProtected
                  ? isHi
                    ? 'अज्ञात कॉल की निगरानी के लिए तैयार'
                    : 'Ready to monitor unknown calls'
                  : isHi
                    ? 'अस्थायी रूप से रोकी गई'
                    : 'Temporarily paused'}
              </Text>
            </View>
            <CalmSwitch
              value={isProtected}
              onValueChange={(val) => updateSettings({ pauseEnabled: val })}
            />
          </View>

          <View style={[styles.rowHairline, { backgroundColor: colors.hairline }]} />

          <View style={styles.controlRow}>
            <View style={styles.controlTextCol}>
              <Text style={[styles.controlTitle, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'अनजान कॉल पर स्वतः सुनें' : 'Auto-listen on unknown calls'}
              </Text>
              <Text style={[styles.controlSub, { color: colors.muted }, font('body', settings.language)]}>
                {isHi
                  ? 'कॉल उठते ही स्पीकर पर निगरानी शुरू करें'
                  : 'Starts automatically when an unknown call connects'}
              </Text>
            </View>
            <CalmSwitch
              value={settings.autoListenUnknownCalls}
              onValueChange={(val) =>
                updateSettings({
                  autoListenUnknownCalls: val,
                  pauseEnabled: val || settings.pauseEnabled,
                })
              }
            />
          </View>

          <View style={[styles.rowHairline, { backgroundColor: colors.hairline }]} />

          <View style={styles.controlRow}>
            <View style={styles.controlTextCol}>
              <Text style={[styles.controlTitle, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'वॉइस कमांड ("Pause, suno")' : 'Voice commands ("Pause, suno")'}
              </Text>
              <Text style={[styles.controlSub, { color: colors.muted }, font('body', settings.language)]}>
                {isHi ? 'वैकल्पिक — बोलकर भी नियंत्रित करें' : 'Optional hands-free voice wake word'}
              </Text>
            </View>
            <CalmSwitch value={isListeningMic} onValueChange={() => void toggleHomeMic()} />
          </View>

          {listeningState !== 'idle' && (
            <View style={styles.listeningRow}>
              <ListeningOrb
                state={listeningState}
                level={listeningLevel}
                language={settings.language}
                size="compact"
              />
            </View>
          )}

          <WakeStatusLine />
          <WebVoiceFallbackBar compact />

          <View style={[styles.rowHairline, { backgroundColor: colors.hairline }]} />

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerLightHaptic();
              navigate('family_mode');
            }}
            style={styles.navRow}
          >
            <View style={styles.navLeft}>
              <Users size={18} strokeWidth={1.5} color={colors.muted} />
              <View style={styles.controlTextCol}>
                <Text style={[styles.controlTitle, { color: colors.ink }, font('medium', settings.language)]}>
                  {isHi ? 'फैमिली अलर्ट और पेयरिंग' : 'Family alerts & pairing'}
                </Text>
                <Text style={[styles.controlSub, { color: colors.muted }, font('digits', 'en')]}>
                  {`Code ${settings.pairingCode}`}
                  {pendingAlertCount > 0 ? ` · ${pendingAlertCount} queued` : ''}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} strokeWidth={1.5} color={colors.muted} />
          </Pressable>
        </View>
      </FadeRiseView>

      {/* Demo Call Picker Bottom Sheet */}
      <Modal
        visible={demoPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDemoPickerOpen(false)}
      >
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
            <View style={styles.sheetTop}>
              <Text style={[styles.sheetTitle, { color: colors.ink }, font('serif', settings.language)]}>
                {isHi ? 'डेमो कॉल चुनें' : 'Choose a demo call'}
              </Text>
              <Pressable
                onPress={() => {
                  triggerLightHaptic();
                  setDemoPickerOpen(false);
                }}
                hitSlop={10}
              >
                <X size={20} strokeWidth={1.5} color={colors.muted} />
              </Pressable>
            </View>

            <Text style={[styles.sheetSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'सभी 4 कॉल वास्तविक नियम और स्कैम पहचान इंजन का उपयोग करते हैं।'
                : 'All 4 calls run live through Pause rules and transcript detection.'}
            </Text>

            <View style={styles.demoList}>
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
                          font('medium', settings.language, isHi ? call.titleHi : call.title),
                        ]}
                      >
                        {isHi ? call.titleHi : call.title}
                      </Text>
                      <Text style={[styles.demoCaller, { color: colors.muted }, font('body', 'en')]}>
                        {call.callerLabel}
                      </Text>
                    </View>
                    <ChevronRight size={18} strokeWidth={1.5} color={colors.muted} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 16,
    paddingBottom: 40,
    gap: 28,
  },
  noticeRow: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
  },
  enableButton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 10,
  },
  enableButtonText: {
    fontSize: 14,
    lineHeight: 20,
  },
  heroBlock: {
    alignItems: 'flex-start',
    gap: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  heroHeadline: {
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.5,
  },
  dotWrap: {
    paddingTop: 4,
  },
  heroSub: {
    fontSize: 16,
    lineHeight: 22.4,
    maxWidth: '92%',
  },
  ctaBlock: {
    alignItems: 'flex-start',
    gap: 14,
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
    paddingHorizontal: 26,
  },
  primaryPillText: {
    fontSize: 16,
    lineHeight: 22,
  },
  quietLink: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  quietLinkText: {
    fontSize: 15,
    lineHeight: 21,
    textDecorationLine: 'underline',
  },
  sectionHairline: {
    borderTopWidth: 1,
    paddingTop: 24,
    gap: 14,
  },
  sectionEyebrow: {
    fontSize: 13,
    lineHeight: 18.2,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  statsPair: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCol: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 4,
  },
  statDivider: {
    width: 1,
    height: 44,
    marginHorizontal: 20,
  },
  statNumber: {
    fontSize: 38,
    lineHeight: 42,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 14,
    lineHeight: 20,
  },
  controlsSection: {
    borderTopWidth: 1,
    paddingTop: 8,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    gap: 16,
  },
  controlTextCol: {
    flex: 1,
    gap: 2,
  },
  controlTitle: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  controlSub: {
    fontSize: 13,
    lineHeight: 18.2,
  },
  listeningRow: {
    paddingVertical: 10,
    alignItems: 'flex-start',
  },
  rowHairline: {
    height: 1,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    gap: 12,
  },
  navLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18,18,17,0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopWidth: 1,
    paddingTop: 24,
    paddingBottom: 32,
    gap: 10,
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
  },
  sheetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
  },
  sheetSub: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  demoList: {
    marginTop: 4,
  },
  demoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    gap: 14,
  },
  demoDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  demoTextCol: {
    flex: 1,
    gap: 2,
  },
  demoTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  demoCaller: {
    fontSize: 13,
    lineHeight: 18,
  },
});
