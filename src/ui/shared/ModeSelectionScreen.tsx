import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Mic, Shield, Volume2 } from 'lucide-react-native';
import { IdentitySetupCard } from '../../components/IdentitySetupCard';
import { FadeRiseView } from '../../components/Motion';
import { Wordmark } from '../../components/Wordmark';
import { APP_CONFIG } from '../../constants/app';
import { usePause } from '../../hooks/usePause';
import { MODE_SELECTION_SPEECH_HI } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function ModeSelectionScreen() {
  const { selectInitialUiMode } = usePause();
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();

  useEffect(() => {
    void speakCalmly(MODE_SELECTION_SPEECH_HI, 'hi', { interrupt: false });
  }, []);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(48, insets.top + 16),
          paddingBottom: 32 + insets.bottom,
          paddingHorizontal: spacing.screen,
          gap: spacing.lg,
        },
      ]}
    >
      <FadeRiseView>
        <View style={styles.header}>
          <Wordmark size="md" />
          <Text
            style={[
              styles.tagline,
              { color: colors.muted },
              font('body', 'en'),
            ]}
          >
            {APP_CONFIG.APP_TAGLINE}
          </Text>
        </View>
      </FadeRiseView>

      <FadeRiseView delayMs={40}>
        <View style={styles.titleBlock}>
          <Text
            style={[
              styles.displayTitle,
              { color: colors.ink },
              font('serif', 'en'),
            ]}
          >
            Choose how Pause speaks with you.
          </Text>
          <Text
            style={[
              styles.chooseHi,
              { color: colors.muted },
              font('medium', 'hi', 'अपना मोड चुनें'),
            ]}
          >
            अपना मोड चुनें — आप इसे सेटिंग्स में कभी भी बदल सकते हैं।
          </Text>
        </View>
      </FadeRiseView>

      <FadeRiseView delayMs={80}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            void speakCalmly(MODE_SELECTION_SPEECH_HI, 'hi');
          }}
          style={[
            styles.listenPill,
            {
              borderColor: colors.hairline,
              backgroundColor: colors.surface,
              borderRadius: radius.pill,
            },
          ]}
        >
          <Volume2 size={18} strokeWidth={1.5} color={colors.ink} />
          <Text
            style={[
              styles.listenText,
              { color: colors.ink },
              font('medium', 'hi', 'सुनने के लिए दबाएं'),
            ]}
          >
            सुनने के लिए दबाएं · Listen in Hindi
          </Text>
        </Pressable>
      </FadeRiseView>

      <FadeRiseView delayMs={100}>
        <IdentitySetupCard compact />
      </FadeRiseView>

      <FadeRiseView delayMs={120}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            selectInitialUiMode('simple');
          }}
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
          ]}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.cardLabelRow}>
              <Mic size={18} strokeWidth={1.5} color={colors.ink} />
              <Text style={[styles.captionTag, { color: colors.muted }, font('medium', 'en')]}>
                VOICE-FIRST · HINDI / EN
              </Text>
            </View>
          </View>
          <Text style={[styles.cardTitle, { color: colors.ink }, font('serif', 'en')]}>
            Simple: big text, Pause talks to you
          </Text>
          <Text
            style={[
              styles.cardHi,
              { color: colors.ink },
              font('semibold', 'hi', 'सिम्पल: बड़े अक्षर'),
            ]}
          >
            सिम्पल: बड़े अक्षर, पॉज़ आपसे बोलकर बात करता है
          </Text>
          <Text style={[styles.cardDesc, { color: colors.muted }, font('body', 'en')]}>
            Built for parents and first-time users. One large mic button, spoken warnings, and voice confirmations.
          </Text>
        </Pressable>
      </FadeRiseView>

      <FadeRiseView delayMs={160}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerLightHaptic();
            selectInitialUiMode('standard');
          }}
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
          ]}
        >
          <View style={styles.cardTopRow}>
            <View style={styles.cardLabelRow}>
              <Shield size={18} strokeWidth={1.5} color={colors.ink} />
              <Text style={[styles.captionTag, { color: colors.muted }, font('medium', 'en')]}>
                QUIET · ON-SCREEN ALERTS
              </Text>
            </View>
          </View>
          <Text style={[styles.cardTitle, { color: colors.ink }, font('serif', 'en')]}>
            Standard: normal app, alerts on screen
          </Text>
          <Text
            style={[
              styles.cardHi,
              { color: colors.ink },
              font('semibold', 'hi', 'स्टैंडर्ड: सामान्य ऐप'),
            ]}
          >
            स्टैंडर्ड: सामान्य ऐप, स्क्रीन पर शांत और स्पष्ट अलर्ट
          </Text>
          <Text style={[styles.cardDesc, { color: colors.muted }, font('body', 'en')]}>
            Quiet reading layout with heads-up call notifications, 24-hour call summary notes, SMS check, and tap-first controls.
          </Text>
        </Pressable>
      </FadeRiseView>

      <View style={[styles.footerHairline, { borderTopColor: colors.hairline }]}>
        <Text style={[styles.footerNote, { color: colors.muted }, font('body', 'en')]}>
          Both modes share the same scam detection and 24-hour auto-delete privacy rules.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 56,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'flex-start',
    gap: 4,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 21,
  },
  titleBlock: {
    alignItems: 'flex-start',
    gap: 6,
  },
  displayTitle: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  chooseHi: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  listenPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  listenText: {
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderWidth: 1,
    alignItems: 'flex-start',
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  cardLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  captionTag: {
    fontSize: 12,
    letterSpacing: 0.7,
  },
  cardTitle: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.3,
  },
  cardHi: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  cardDesc: {
    fontSize: 15,
    lineHeight: 22,
  },
  footerHairline: {
    borderTopWidth: 1,
    paddingTop: 16,
  },
  footerNote: {
    fontSize: 13,
    lineHeight: 19,
  },
});
