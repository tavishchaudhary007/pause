import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ExternalLink, Phone } from 'lucide-react-native';
import { FadeRiseView } from '../../components/Motion';
import { APP_CONFIG } from '../../constants/app';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function ReportScreen() {
  const { settings, activeSummary } = usePause();
  const [copied, setCopied] = useState(false);
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';

  const reportText = useMemo(() => {
    if (!activeSummary) {
      return 'Suspected scam call reported via Pause.';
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

  const handleCall1930 = async () => {
    triggerLightHaptic();
    await Linking.openURL(`tel:${APP_CONFIG.CYBERCRIME_HELPLINE_NUMBER}`);
  };

  const handleOpenPortal = async () => {
    triggerLightHaptic();
    await Clipboard.setStringAsync(reportText);
    setCopied(true);
    await Linking.openURL(APP_CONFIG.CYBERCRIME_PORTAL_URL);
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.screen, paddingBottom: 36 + insets.bottom },
      ]}
    >
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
            {isHi ? '1930 साइबर क्राइम रिपोर्ट' : 'Report to 1930'}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'नीचे दिया गया सारांश पोर्टल पर सीधे पेस्ट करने के लिए तैयार है।'
              : 'Prefilled summary ready to share with the helpline or cybercrime portal.'}
          </Text>
        </View>
      </FadeRiseView>

      <FadeRiseView delayMs={50}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
          ]}
        >
          <Text style={[styles.cardLabel, { color: colors.muted }, font('medium', settings.language)]}>
            {isHi ? 'रिपोर्ट विवरण' : 'Prefilled details'}
          </Text>
          <Text style={[styles.detailText, { color: colors.ink }, font('body', 'en')]}>
            {reportText}
          </Text>
        </View>
      </FadeRiseView>

      {copied && (
        <View style={[styles.noticeRow, { borderColor: colors.hairline, borderLeftColor: colors.safe }]}>
          <Text style={[styles.noticeText, { color: colors.ink }, font('body', settings.language)]}>
            {isHi ? 'रिपोर्ट सारांश क्लिपबोर्ड पर कॉपी हो गया।' : 'Report summary copied to clipboard.'}
          </Text>
        </View>
      )}

      <FadeRiseView delayMs={90}>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            style={[styles.primaryPill, { backgroundColor: colors.danger, borderRadius: radius.pill }]}
            onPress={() => void handleCall1930()}
          >
            <Phone size={18} strokeWidth={1.5} color={colors.onDanger} />
            <Text style={[styles.primaryPillText, { color: colors.onDanger }, font('semibold', settings.language)]}>
              {isHi ? '1930 हेल्पलाइन पर कॉल करें' : 'Call 1930 helpline'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.outlinePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: radius.pill,
              },
            ]}
            onPress={() => void handleOpenPortal()}
          >
            <ExternalLink size={17} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.outlinePillText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'cybercrime.gov.in खोलें (कॉपी सहित)' : 'Open cybercrime.gov.in & copy'}
            </Text>
          </Pressable>
        </View>
      </FadeRiseView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 20,
    paddingBottom: 40,
    gap: 22,
  },
  headerBlock: { gap: 6 },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  cardLabel: {
    fontSize: 13,
    lineHeight: 18,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  detailText: {
    fontSize: 15,
    lineHeight: 23,
  },
  noticeRow: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    gap: 12,
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
  },
  primaryPillText: {
    fontSize: 16,
    lineHeight: 22,
  },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  outlinePillText: {
    fontSize: 15,
    lineHeight: 21,
  },
});
