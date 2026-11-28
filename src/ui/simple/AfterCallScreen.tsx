import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FadeRiseView, RiskMeterBar } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function AfterCallScreen() {
  const {
    settings,
    activeSummary,
    navigate,
    goBack,
    triggerReportFlow,
    explainLatestCallAloud,
    dialogPromptText,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';

  useEffect(() => {
    if (!activeSummary) return;
    const typeLabel = SCAM_TYPE_LABELS[activeSummary.scamType][settings.language];
    const spoken = isHi
      ? `Call khatam ho gayi. Risk score ${activeSummary.riskScore} hai. ${typeLabel}.`
      : `Call finished. Risk score is ${activeSummary.riskScore}. ${typeLabel}.`;
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [activeSummary, isHi, settings.language]);

  if (!activeSummary) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.bg, paddingHorizontal: spacing.screen }]}>
        <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'कोई कॉल रिपोर्ट नहीं है।' : 'No call summary yet.'}
        </Text>
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            navigate('home');
          }}
        >
          <Text style={[styles.bigBtnText, { color: colors.ink }, font('semibold', settings.language)]}>
            {isHi ? 'होम पर जाएं' : 'Go Home'}
          </Text>
        </Pressable>
      </View>
    );
  }

  const risk = getRiskVisual(activeSummary.riskScore, colors);
  const headline = SCAM_TYPE_LABELS[activeSummary.scamType][settings.language];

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
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.callerMeta, { color: colors.ink }, font('body', settings.language)]}>
            {activeSummary.callerLabel}
          </Text>
          <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language, headline)]}>
            {headline}
          </Text>

          <View style={styles.scoreRow}>
            <Text style={[styles.scoreVal, { color: colors.ink }, font('digits', 'en')]}>
              {activeSummary.riskScore}/100
            </Text>
            <Text style={[styles.riskWord, { color: risk.color }, font('semibold', settings.language)]}>
              {isHi ? risk.labelHi : risk.labelEn}
            </Text>
          </View>

          <RiskMeterBar
            score={activeSummary.riskScore}
            color={risk.color}
            trackColor={colors.hairline}
            height={10}
          />
        </View>
      </FadeRiseView>

      <View style={[styles.sectionHairline, { borderTopColor: colors.hairline }]}>
        <Text style={[styles.sectionEyebrow, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'कारण' : 'Reasons'}
        </Text>
        {activeSummary.reasons.length === 0 ? (
          <Text style={[styles.reasonLine, { color: colors.ink }, font('body', settings.language)]}>
            {isHi ? 'कोई संदिग्ध शब्द नहीं मिला।' : 'No suspicious words detected.'}
          </Text>
        ) : (
          activeSummary.reasons.slice(0, 3).map((r, i) => (
            <View
              key={`${i}_${r}`}
              style={[
                styles.reasonRow,
                i > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
              ]}
            >
              <Text style={[styles.reasonLine, { color: colors.ink }, font('body', settings.language, r)]}>
                {r}
              </Text>
            </View>
          ))
        )}
        <Text style={[styles.privacyNote, { color: colors.muted }, font('body', settings.language)]}>
          {isHi
            ? 'कोई ऑडियो सेव नहीं हुआ। ट्रांसक्रिप्ट 24 घंटे में अपने आप हट जाएगा।'
            : 'Zero audio saved. Transcript deletes after 24 hours.'}
        </Text>
      </View>

      {dialogPromptText ? (
        <View
          style={[
            styles.explainNote,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.ink },
          ]}
        >
          <Text style={[styles.explainText, { color: colors.ink }, font('body', settings.language, dialogPromptText)]}>
            {dialogPromptText}
          </Text>
        </View>
      ) : null}

      <View style={styles.actionsCol}>
        <Pressable
          accessibilityRole="button"
          style={[
            styles.primaryPill,
            {
              backgroundColor: activeSummary.riskScore >= 70 ? colors.danger : colors.ink,
              borderRadius: radius.pill,
            },
          ]}
          onPress={() => {
            triggerLightHaptic();
            void triggerReportFlow(true);
          }}
        >
          <Text style={[styles.bigBtnText, { color: colors.onDanger }, font('semibold', settings.language)]}>
            {isHi ? '1930 पर रिपोर्ट करें' : 'Report to 1930'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={[styles.outlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            void explainLatestCallAloud();
          }}
        >
          <Text style={[styles.bigBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'क्या यह कॉल असली था?' : 'Was it real?'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={[styles.outlinePill, { borderColor: colors.hairline, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            if (!goBack()) navigate('home');
          }}
        >
          <Text style={[styles.bigBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'होम पर वापस जाएं' : 'Back to Home'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 54,
    paddingBottom: 48,
    gap: 26,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 24,
  },
  headerBlock: { gap: 10 },
  callerMeta: { fontSize: 20, lineHeight: 28 },
  displayTitle: {
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -0.5,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 14,
  },
  scoreVal: { fontSize: 34, lineHeight: 40 },
  riskWord: { fontSize: 22, lineHeight: 28 },
  sectionHairline: {
    borderTopWidth: 1,
    paddingTop: 22,
    gap: 10,
  },
  sectionEyebrow: { fontSize: 18, lineHeight: 24 },
  reasonRow: { paddingVertical: 10 },
  reasonLine: { fontSize: 24, lineHeight: 33.6 },
  privacyNote: { fontSize: 18, lineHeight: 25, marginTop: 6 },
  explainNote: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 16,
    padding: 18,
  },
  explainText: { fontSize: 24, lineHeight: 33.6 },
  actionsCol: { gap: 14 },
  primaryPill: {
    paddingVertical: 20,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  outlinePill: {
    borderWidth: 1.5,
    paddingVertical: 18,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  bigBtnText: { fontSize: 26, lineHeight: 34, textAlign: 'center' },
});
