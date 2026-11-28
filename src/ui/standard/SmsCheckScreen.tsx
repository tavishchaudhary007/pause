import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ClipboardPaste, X } from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { FadeRiseView, RiskMeterBar } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';

export function SmsCheckScreen() {
  const { settings, smsAnalysis, analyzeSmsText } = usePause();
  const [inputText, setInputText] = useState(smsAnalysis?.text ?? '');
  const { colors, spacing, radius, font } = usePauseTheme();
  const isHi = settings.language === 'hi';

  useEffect(() => {
    if (smsAnalysis?.text) {
      setInputText(smsAnalysis.text);
    }
  }, [smsAnalysis?.text]);

  const handlePaste = async () => {
    triggerLightHaptic();
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) {
        setInputText(clip);
      }
    } catch {}
  };

  const risk = getRiskVisual(smsAnalysis?.riskScore ?? 0, colors);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingHorizontal: spacing.screen }]}
    >
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
            {isHi ? 'SMS सुरक्षा जांच' : 'Check SMS'}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'कोई भी SMS यहां पेस्ट करें या किसी भी ऐप से Pause में शेयर करें।'
              : 'Paste a message below or Share → Pause from Messages or WhatsApp.'}
          </Text>
        </View>
      </FadeRiseView>

      <AiOfflineBanner />

      <FadeRiseView delayMs={50}>
        <View style={styles.inputGroup}>
          <TextInput
            style={[
              styles.textArea,
              {
                backgroundColor: colors.surface,
                color: colors.ink,
                borderColor: colors.hairline,
                borderRadius: radius.input,
              },
              font('body', settings.language, inputText),
            ]}
            multiline
            numberOfLines={6}
            value={inputText}
            onChangeText={setInputText}
            placeholder={
              isHi ? 'संदिग्ध SMS यहां लिखें या पेस्ट करें...' : 'Paste suspicious SMS text here...'
            }
            placeholderTextColor={colors.muted}
          />

          <View style={styles.actionRow}>
            <Pressable
              accessibilityRole="button"
              style={[
                styles.pastePill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => void handlePaste()}
            >
              <ClipboardPaste size={16} strokeWidth={1.5} color={colors.ink} />
              <Text style={[styles.pasteText, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'पेस्ट करें' : 'Paste'}
              </Text>
            </Pressable>

            {inputText.length > 0 && (
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.clearPill,
                  { borderColor: colors.hairline, borderRadius: radius.pill },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setInputText('');
                }}
              >
                <X size={16} strokeWidth={1.5} color={colors.muted} />
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              style={[
                styles.checkPill,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                void analyzeSmsText(inputText, false);
              }}
            >
              <Text style={[styles.checkText, { color: colors.onInk }, font('semibold', settings.language)]}>
                {isHi ? 'जांचें' : 'Check SMS'}
              </Text>
            </Pressable>
          </View>
        </View>
      </FadeRiseView>

      {smsAnalysis && (
        <FadeRiseView>
          <View style={[styles.verdictSection, { borderTopColor: colors.hairline }]}>
            <View style={styles.verdictTop}>
              <Text style={[styles.scoreVal, { color: colors.ink }, font('digits', 'en')]}>
                {smsAnalysis.riskScore}/100
              </Text>
              <View style={styles.tierRow}>
                <View style={[styles.dot, { backgroundColor: risk.color }]} />
                <Text style={[styles.tierText, { color: risk.color }, font('medium', settings.language)]}>
                  {SCAM_TYPE_LABELS[smsAnalysis.scamType][settings.language]}
                </Text>
              </View>
            </View>

            <RiskMeterBar
              score={smsAnalysis.riskScore}
              color={risk.color}
              trackColor={colors.hairline}
              height={7}
            />

            <Text
              style={[
                styles.verdictSerif,
                { color: colors.ink },
                font('serif', settings.language, smsAnalysis.oneLineVerdict),
              ]}
            >
              {smsAnalysis.oneLineVerdict}
            </Text>

            {smsAnalysis.reasons.length > 0 && (
              <View style={styles.reasonWrap}>
                {smsAnalysis.reasons.map((r, idx) => (
                  <View
                    key={`${idx}_${r}`}
                    style={[
                      styles.reasonPill,
                      { borderColor: colors.hairline, borderRadius: radius.pill },
                    ]}
                  >
                    <Text style={[styles.reasonText, { color: colors.muted }, font('body', settings.language, r)]}>
                      {r}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </FadeRiseView>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 20,
    paddingBottom: 40,
    gap: 24,
  },
  headerBlock: {
    alignItems: 'flex-start',
    gap: 6,
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
  },
  inputGroup: {
    gap: 14,
  },
  textArea: {
    borderWidth: 1,
    padding: 16,
    minHeight: 156,
    fontSize: 16,
    lineHeight: 22.4,
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pastePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  pasteText: {
    fontSize: 15,
    lineHeight: 20,
  },
  clearPill: {
    borderWidth: 1,
    padding: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkPill: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    fontSize: 15,
    lineHeight: 20,
  },
  verdictSection: {
    borderTopWidth: 1,
    paddingTop: 22,
    gap: 14,
  },
  verdictTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  scoreVal: {
    fontSize: 22,
    lineHeight: 28,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tierText: {
    fontSize: 14,
    lineHeight: 20,
  },
  verdictSerif: {
    fontSize: 26,
    lineHeight: 33,
    letterSpacing: -0.3,
  },
  reasonWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  reasonPill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  reasonText: {
    fontSize: 13,
    lineHeight: 18,
  },
});
