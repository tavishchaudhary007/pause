import React, { useEffect, useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ChevronRight, Layers, PhoneIncoming, Shield, Settings, X } from 'lucide-react-native';
import { usePause } from '../../hooks/usePause';
import { getPrompts } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

/**
 * Guided setup modal for Android Accessibility (needed on Android 10+ so
 * Pause can capture speakerphone call audio) and Call Screening (ROLE_CALL_SCREENING).
 */
export function AccessibilitySetupSheet() {
  const {
    settings,
    accessibilityEnabled,
    accessibilitySetupOpen,
    setAccessibilitySetupOpen,
    callScreeningRoleAvailable,
    callScreeningRoleHeld,
    openAccessibilitySettings,
    openAppInfoSettings,
    requestCallScreeningPermission,
    overlayPermissionGranted,
    requestOverlayPermission,
    refreshSystemAccessStates,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const [roleFeedback, setRoleFeedback] = useState('');

  useEffect(() => {
    if (accessibilitySetupOpen && settings.uiMode === 'simple') {
      void speakCalmly(getPrompts(settings.language).permAccessibility, settings.language);
    }
    if (accessibilitySetupOpen) {
      refreshSystemAccessStates();
      setRoleFeedback('');
    }
  }, [accessibilitySetupOpen, refreshSystemAccessStates, settings.language, settings.uiMode]);

  const handleOpenAccessibility = () => {
    triggerLightHaptic();
    void openAccessibilitySettings().then(opened => {
      if (!opened) Alert.alert('Pause', isHi ? 'सेटिंग्स → Accessibility → Installed apps → Pause चालू करें।' : 'Open Settings → Accessibility → Installed apps → Pause → Use Pause.');
    });
  };

  const handleOpenAppInfo = () => {
    triggerLightHaptic();
    void openAppInfoSettings().then(opened => {
      if (!opened) Alert.alert('Pause', isHi ? 'सेटिंग्स → Apps → Pause → ⋮ → Allow restricted settings खोलें।' : 'Open Settings → Apps → Pause → ⋮ → Allow restricted settings.');
    });
  };

  const handleEnableScreening = async () => {
    triggerLightHaptic();
    const ok = await requestCallScreeningPermission();
    setRoleFeedback(
      ok
        ? isHi
          ? 'अनजान कॉल अलर्ट सक्रिय हो गया।'
          : 'Unknown caller alerts enabled.'
        : isHi
          ? 'अनजान कॉल अलर्ट के लिए अनुमति नहीं मिली।'
          : 'Caller screening permission was not granted.'
    );
  };

  const handleOpenOverlayPermission = () => {
    triggerLightHaptic();
    requestOverlayPermission();
  };

  const isAndroid13Plus = Platform.OS === 'android' && Number(Platform.Version) >= 33;

  return (
    <Modal
      visible={accessibilitySetupOpen}
      transparent
      animationType="fade"
      onRequestClose={() => setAccessibilitySetupOpen(false)}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderTopLeftRadius: radius.card,
              borderTopRightRadius: radius.card,
              paddingHorizontal: spacing.screen,
              paddingBottom: Math.max(28, insets.bottom + 16),
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <Shield size={20} strokeWidth={1.5} color={colors.ink} />
              <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
                {isHi ? 'कॉल सुनने का सेटअप' : 'Listen during phone calls'}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Close setup"
              onPress={() => {
                triggerLightHaptic();
                setAccessibilitySetupOpen(false);
              }}
              hitSlop={10}
            >
              <X size={22} strokeWidth={1.5} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
            {/* Why Pause needs Accessibility */}
            <Text style={[styles.lead, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi
                ? 'Call ke dauraan sunne ke liye Pause ko Accessibility chahiye.'
                : 'Why Pause needs Accessibility'}
            </Text>
            <Text style={[styles.body, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'Android 10+ में सामान्य ऐप फ़ोन कॉल के दौरान माइक से चुप रहते हैं। Accessibility चालू होने पर ही Pause स्पीकरफ़ोन कॉल की आवाज़ सुन पाता है। कोई भी ऑडियो कभी सेव नहीं होता।'
                : 'On Android 10+, ordinary apps receive silence from the mic during active phone calls. Enabling Accessibility lets Pause listen to speakerphone calls to warn you about scams. No audio is ever saved.'}
            </Text>

            {/* Current status pill */}
            <View
              style={[
                styles.statusBox,
                {
                  backgroundColor: colors.bg,
                  borderColor: accessibilityEnabled ? colors.safe : colors.hairline,
                  borderLeftColor: accessibilityEnabled ? colors.safe : colors.careful,
                  borderRadius: radius.input,
                },
              ]}
            >
              <CheckCircle2
                size={18}
                strokeWidth={1.5}
                color={accessibilityEnabled ? colors.safe : colors.muted}
              />
              <Text style={[styles.statusText, { color: colors.ink }, font('medium', settings.language)]}>
                {accessibilityEnabled
                  ? isHi
                    ? 'Accessibility चालू है — कॉल के दौरान सुनने के लिए तैयार।'
                    : 'Accessibility is On — ready to capture call audio.'
                  : isHi
                    ? 'Accessibility अभी बंद है।'
                    : 'Accessibility is currently Off.'}
              </Text>
            </View>

            {/* Step-by-step Visual Path */}
            <View style={[styles.guideCard, { backgroundColor: colors.bg, borderColor: colors.hairline, borderRadius: radius.input }]}>
              <Text style={[styles.stepHeading, { color: colors.muted }, font('medium', settings.language)]}>
                {isHi ? 'कैसे चालू करें' : 'HOW TO TURN IT ON'}
              </Text>

              <View style={styles.pathRow}>
                <View style={[styles.pathChip, { backgroundColor: colors.surface, borderColor: colors.hairline }]}>
                  <Text style={[styles.pathChipText, { color: colors.ink }, font('medium', settings.language)]}>
                    {isHi ? 'Installed apps' : 'Installed apps'}
                  </Text>
                </View>
                <ChevronRight size={16} strokeWidth={1.5} color={colors.muted} />
                <View style={[styles.pathChip, { backgroundColor: colors.surface, borderColor: colors.hairline }]}>
                  <Text style={[styles.pathChipText, { color: colors.ink }, font('medium', 'en')]}>
                    Pause
                  </Text>
                </View>
                <ChevronRight size={16} strokeWidth={1.5} color={colors.muted} />
                <View style={[styles.pathChip, { backgroundColor: colors.ink, borderColor: colors.ink }]}>
                  <Text style={[styles.pathChipText, { color: colors.onInk }, font('semibold', settings.language)]}>
                    {isHi ? 'On' : 'On'}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepDetail, { color: colors.muted }, font('body', settings.language)]}>
                {isHi
                  ? 'फ़ोन सेटिंग्स → Accessibility → "Installed apps" या "Downloaded apps" खोलें → Pause चुनें → चालू करें।'
                  : 'In your phone’s Settings, open Accessibility, pick Installed apps (or Downloaded apps), select Pause, and toggle it On.'}
              </Text>
            </View>

            {/* Android 13+ Sideload Restricted Settings Note */}
            <View
              style={[
                styles.guideCard,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.hairline,
                  borderRadius: radius.input,
                },
              ]}
            >
              <Text style={[styles.stepHeading, { color: colors.muted }, font('medium', settings.language)]}>
                {isAndroid13Plus
                  ? isHi
                    ? 'Android 13+ साइडलोड निर्देश (ज़रूरी हो सकता है)'
                    : 'ANDROID 13+ SIDELOAD GUIDE'
                  : isHi
                    ? 'यदि Pause बंद (greyed out) दिखे'
                    : 'IF PAUSE APPEARS GREYED OUT (ANDROID 13+)'}
              </Text>
              <Text style={[styles.stepDetail, { color: colors.ink }, font('body', settings.language)]}>
                {isHi
                  ? '1. फ़ोन सेटिंग्स → Apps → Pause खोलें।\n2. ऊपर दाईं ओर ⋮ मेनू दबाएं → "Allow restricted settings" चुनें।\n3. वापस आकर Accessibility में Pause को On करें।'
                  : '1. Open phone Settings → Apps → Pause.\n2. Tap the ⋮ menu in the top-right corner → Allow restricted settings.\n3. Return and open Accessibility settings to switch Pause On.'}
              </Text>

              <Pressable
                accessibilityRole="button"
                style={[
                  styles.outlinePill,
                  { borderColor: colors.hairline, backgroundColor: colors.surface, borderRadius: radius.pill },
                ]}
                onPress={handleOpenAppInfo}
              >
                <Settings size={16} strokeWidth={1.5} color={colors.ink} />
                <Text style={[styles.outlineText, { color: colors.ink }, font('medium', settings.language)]}>
                  {isHi ? 'App Info खोलें (Android 13+)' : 'Open App Info (Allow restricted settings)'}
                </Text>
              </Pressable>
            </View>

            {/* Primary CTA: Open Accessibility Settings */}
            <Pressable
              accessibilityRole="button"
              style={[
                styles.primaryPill,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={handleOpenAccessibility}
            >
              <Text style={[styles.primaryText, { color: colors.onInk }, font('semibold', settings.language)]}>
                {accessibilityEnabled
                  ? isHi
                    ? 'Accessibility सेटिंग्स जांचें'
                    : 'Open Accessibility Settings'
                  : isHi
                    ? 'Accessibility सेटिंग्स खोलें'
                    : 'Open Accessibility Settings'}
              </Text>
            </Pressable>

            {/* Display over other apps: floating Pause card during calls */}
            {Platform.OS === 'android' && (
              <View
                style={[
                  styles.guideCard,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.hairline,
                    borderRadius: radius.input,
                  },
                ]}
              >
                <View style={styles.screeningHeader}>
                  <Layers size={18} strokeWidth={1.5} color={colors.ink} />
                  <Text style={[styles.lead, { color: colors.ink }, font('medium', settings.language)]}>
                    {isHi ? 'कॉल के ऊपर Pause का छोटा कार्ड' : 'Pause card on top of your calls'}
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.muted }, font('body', settings.language)]}>
                  {isHi
                    ? 'कॉल के ऊपर Pause का छोटा कार्ड दिखाने के लिए "अन्य ऐप्स के ऊपर दिखाएं" अनुमति दें। अनुमति न देने पर Pause हेड्स-अप नोटिफ़िकेशन से चेतावनी देगा।'
                    : 'To show Pause\'s card on top of your calls, allow "Display over other apps". If you skip this, Pause still warns you with a heads-up notification.'}
                </Text>
                {overlayPermissionGranted ? (
                  <Text style={[styles.statusText, { color: colors.safe }, font('medium', settings.language)]}>
                    {isHi ? '✓ कॉल कार्ड अनुमति चालू है।' : '✓ Display over other apps is allowed.'}
                  </Text>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.outlinePill,
                      { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill },
                    ]}
                    onPress={handleOpenOverlayPermission}
                  >
                    <Text style={[styles.outlineText, { color: colors.ink }, font('semibold', settings.language)]}>
                      {isHi ? 'कॉल कार्ड की अनुमति दें' : 'Allow Pause card on calls'}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Extra No-Mic Protection: CallScreeningService */}
            {callScreeningRoleAvailable && (
              <View
                style={[
                  styles.screeningBox,
                  { borderTopColor: colors.hairline },
                ]}
              >
                <View style={styles.screeningHeader}>
                  <PhoneIncoming size={18} strokeWidth={1.5} color={colors.ink} />
                  <Text style={[styles.lead, { color: colors.ink }, font('medium', settings.language)]}>
                    {isHi ? 'अनजान कॉल की तुरंत चेतावनी (बिना माइक के)' : 'Identify unknown callers'}
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.muted }, font('body', settings.language)]}>
                  {isHi
                    ? 'Pause को अपना Caller ID और स्पैम ऐप चुनें ताकि अनजान नंबर की घंटी बजते ही कार्ड दिख सके।'
                    : 'Choose Pause as your caller ID and spam app so it can show the card for unknown callers while your phone is ringing.'}
                </Text>

                {!callScreeningRoleHeld ? (
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.outlinePill,
                      { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill },
                    ]}
                    onPress={() => void handleEnableScreening()}
                  >
                    <Text style={[styles.outlineText, { color: colors.ink }, font('semibold', settings.language)]}>
                      {isHi ? 'अनजान कॉल अलर्ट चालू करें' : 'Enable Unknown Caller Screening'}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.statusText, { color: colors.safe }, font('medium', settings.language)]}>
                    {isHi ? '✓ अनजान कॉल स्क्रीनिंग सक्रिय है।' : '✓ Caller screening role is active.'}
                  </Text>
                )}

                {roleFeedback ? (
                  <Text style={[styles.body, { color: colors.muted }, font('body', settings.language)]}>
                    {roleFeedback}
                  </Text>
                ) : null}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18,18,17,0.54)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopWidth: 1,
    paddingTop: 22,
    maxHeight: '88%',
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
  },
  scrollBody: {
    gap: 14,
    paddingBottom: 8,
  },
  lead: {
    fontSize: 16,
    lineHeight: 22.4,
    flex: 1,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  statusText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
  },
  guideCard: {
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  stepHeading: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  pathChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pathChipText: {
    fontSize: 13,
    lineHeight: 18,
  },
  stepDetail: {
    fontSize: 14,
    lineHeight: 21,
  },
  primaryPill: {
    paddingVertical: 15,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  primaryText: {
    fontSize: 16,
    lineHeight: 22,
  },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  outlineText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  screeningBox: {
    borderTopWidth: 1,
    paddingTop: 14,
    gap: 10,
  },
  screeningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
