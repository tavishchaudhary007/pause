import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, ClipboardPaste } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { ListeningOrb } from '../../components/ListeningOrb';
import { FadeRiseView, RiskMeterBar } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function SmsCheckScreen() {
  const {
    settings,
    smsAnalysis,
    analyzeSmsText,
    navigate,
    goBack,
    listeningState,
    listeningLevel,
  } = usePause();
  const [inputText, setInputText] = useState(smsAnalysis?.text ?? '');
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';

  useEffect(() => {
    if (smsAnalysis?.text) {
      setInputText(smsAnalysis.text);
    } else {
      const prompt = isHi
        ? 'Koi bhi sandigdh SMS yahan paste karein ya Messages se Share karein.'
        : 'Paste any suspicious SMS here or share it to Pause from Messages.';
      void speakCalmly(prompt, settings.language, { interrupt: false });
    }
  }, [smsAnalysis?.text, isHi, settings.language]);

  const handlePaste = async () => {
    triggerLightHaptic();
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) setInputText(clip);
    } catch {}
  };

  const risk = getRiskVisual(smsAnalysis?.riskScore ?? 0, colors);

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
      <Pressable
        style={styles.backRow}
        onPress={() => {
          triggerLightHaptic();
          if (!goBack()) navigate('home');
        }}
      >
        <ArrowLeft size={24} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.backText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'होम' : 'Home'}
        </Text>
      </Pressable>

      <FadeRiseView>
        <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'SMS जांचें' : 'Check SMS'}
        </Text>
      </FadeRiseView>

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

      <AiOfflineBanner />

      <TextInput
        style={[
          styles.textArea,
          {
            backgroundColor: colors.surface,
            color: colors.ink,
            borderColor: colors.ink,
            borderRadius: radius.input,
          },
          font('body', settings.language, inputText),
        ]}
        multiline
        numberOfLines={5}
        value={inputText}
        onChangeText={setInputText}
        placeholder={isHi ? 'यहां SMS पेस्ट करें...' : 'Paste SMS text here...'}
        placeholderTextColor={colors.muted}
      />

      <Pressable
        accessibilityRole="button"
        style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
        onPress={() => void handlePaste()}
      >
        <ClipboardPaste size={22} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'पेस्ट करें' : 'Paste SMS'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
        onPress={() => {
          triggerLightHaptic();
          void analyzeSmsText(inputText, false);
        }}
      >
        <Text style={[styles.bigBtnText, { color: colors.onInk }, font('semibold', settings.language)]}>
          {isHi ? 'पढ़कर बताएं (Check SMS)' : 'Check SMS Aloud'}
        </Text>
      </Pressable>

      {smsAnalysis && (
        <FadeRiseView>
          <View style={[styles.verdictSection, { borderTopColor: colors.hairline }]}>
            <View style={styles.scoreRow}>
              <Text style={[styles.scoreVal, { color: colors.ink }, font('digits', 'en')]}>
                {smsAnalysis.riskScore}/100
              </Text>
              <Text style={[styles.riskWord, { color: risk.color }, font('semibold', settings.language)]}>
                {SCAM_TYPE_LABELS[smsAnalysis.scamType][settings.language]}
              </Text>
            </View>
            <RiskMeterBar
              score={smsAnalysis.riskScore}
              color={risk.color}
              trackColor={colors.hairline}
              height={10}
            />
            <Text
              style={[
                styles.verdictSerif,
                { color: colors.ink },
                font('serif', settings.language, smsAnalysis.spokenVerdict),
              ]}
            >
              {smsAnalysis.spokenVerdict}
            </Text>
            {smsAnalysis.reasons.map((r, i) => (
              <Text key={`${i}_${r}`} style={[styles.reasonLine, { color: colors.ink }, font('body', settings.language, r)]}>
                {r}
              </Text>
            ))}
          </View>
        </FadeRiseView>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 52,
    paddingBottom: 44,
    gap: 20,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 20, lineHeight: 26 },
  displayTitle: {
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -0.5,
  },
  listeningRow: { alignItems: 'flex-start', paddingVertical: 4 },
  textArea: {
    borderWidth: 1.5,
    padding: 18,
    minHeight: 156,
    fontSize: 22,
    lineHeight: 30,
    textAlignVertical: 'top',
  },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.5,
    paddingVertical: 16,
  },
  medBtnText: { fontSize: 22, lineHeight: 28 },
  primaryPill: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  bigBtnText: { fontSize: 26, lineHeight: 34 },
  verdictSection: {
    borderTopWidth: 1,
    paddingTop: 22,
    gap: 14,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 14,
    flexWrap: 'wrap',
  },
  scoreVal: { fontSize: 34, lineHeight: 40 },
  riskWord: { fontSize: 20, lineHeight: 28 },
  verdictSerif: { fontSize: 32, lineHeight: 40, letterSpacing: -0.4 },
  reasonLine: { fontSize: 22, lineHeight: 30 },
});
