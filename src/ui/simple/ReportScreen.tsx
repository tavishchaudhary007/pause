import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ArrowLeft, ExternalLink, Phone } from 'lucide-react-native';
import { FadeRiseView } from '../../components/Motion';
import { APP_CONFIG } from '../../constants/app';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function ReportScreen() {
  const { settings, activeSummary, navigate, goBack } = usePause();
  const [copiedBanner, setCopiedBanner] = useState(false);
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';

  const reportText = useMemo(() => {
    if (!activeSummary) {
      return 'Suspected scam call reported via Pause app.';
    }
    const time = new Date(activeSummary.startedAt).toLocaleString();
    const typeLabel = SCAM_TYPE_LABELS[activeSummary.scamType].en;
    return [
      `Suspected Scam Call Report (${APP_CONFIG.APP_NAME})`,
      `Caller Number: ${activeSummary.callerNumber}`,
      `Time: ${time}`,
      `Scam Type: ${typeLabel} (${activeSummary.scamType})`,
      `Risk Score: ${activeSummary.riskScore}/100`,
      `Reasons: ${activeSummary.reasons.join('; ') || 'Suspicious social engineering indicators'}`,
    ].join('\n');
  }, [activeSummary]);

  useEffect(() => {
    const spoken = isHi
      ? 'Cybercrime report taiyar hai. 1930 par call karne ke liye laal button dabaiye.'
      : 'Cybercrime report is ready. Tap Call 1930 or open the portal with summary copied.';
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [isHi, settings.language]);

  const handleCall1930 = async () => {
    triggerLightHaptic();
    await Linking.openURL(`tel:${APP_CONFIG.CYBERCRIME_HELPLINE_NUMBER}`);
  };

  const handleOpenPortal = async () => {
    triggerLightHaptic();
    await Clipboard.setStringAsync(reportText);
    setCopiedBanner(true);
    await Linking.openURL(APP_CONFIG.CYBERCRIME_PORTAL_URL);
  };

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
          if (!goBack()) navigate('after_call');
        }}
      >
        <ArrowLeft size={24} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.backText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'वापस' : 'Back'}
        </Text>
      </Pressable>

      <FadeRiseView>
        <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? '1930 साइबर रिपोर्ट' : 'Report to 1930'}
        </Text>
      </FadeRiseView>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'तैयार विवरण' : 'Prefilled details'}
        </Text>
        <Text style={[styles.detailText, { color: colors.ink }, font('body', 'en')]}>{reportText}</Text>
      </View>

      {copiedBanner && (
        <View style={[styles.noticeRow, { borderColor: colors.ink, borderLeftColor: colors.safe }]}>
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'सारांश क्लिपबोर्ड पर कॉपी हो गया।' : 'Report summary copied to clipboard.'}
          </Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        style={[styles.primaryPill, { backgroundColor: colors.danger, borderRadius: radius.pill }]}
        onPress={() => void handleCall1930()}
      >
        <Phone size={24} strokeWidth={1.5} color={colors.onDanger} />
        <Text style={[styles.bigBtnText, { color: colors.onDanger }, font('semibold', settings.language)]}>
          {isHi ? '1930 पर कॉल करें' : 'Call 1930'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
        onPress={() => void handleOpenPortal()}
      >
        <ExternalLink size={22} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'cybercrime.gov.in खोलें' : 'Open cybercrime.gov.in'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 52,
    paddingBottom: 44,
    gap: 22,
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
  card: {
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  cardHeading: { fontSize: 20, lineHeight: 28 },
  detailText: { fontSize: 20, lineHeight: 30 },
  noticeRow: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    padding: 16,
  },
  noticeText: { fontSize: 20, lineHeight: 28 },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 22,
  },
  bigBtnText: { fontSize: 26, lineHeight: 34 },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderWidth: 1.5,
    paddingVertical: 18,
    paddingHorizontal: 18,
  },
  medBtnText: { fontSize: 22, lineHeight: 30, textAlign: 'center' },
});
