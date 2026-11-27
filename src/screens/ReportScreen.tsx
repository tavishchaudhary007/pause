import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { APP_CONFIG } from '../constants/app';
import { usePause } from '../context/PauseContext';
import { SCAM_TYPE_LABELS } from '../i18n/strings';
import { speakCalmly } from '../services/speechService';

export function ReportScreen() {
  const { settings, activeSummary, navigate } = usePause();
  const [copiedBanner, setCopiedBanner] = useState(false);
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
    await Linking.openURL(`tel:${APP_CONFIG.CYBERCRIME_HELPLINE_NUMBER}`);
  };

  const handleOpenPortal = async () => {
    await Clipboard.setStringAsync(reportText);
    setCopiedBanner(true);
    await Linking.openURL(APP_CONFIG.CYBERCRIME_PORTAL_URL);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.title}>{isHi ? '🚨 1930 साइबर रिपोर्ट' : '🚨 Cybercrime Report'}</Text>
        <Pressable style={styles.backBtn} onPress={() => navigate('after_call')}>
          <Text style={styles.backBtnText}>{isHi ? '← Back' : '← Back'}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>
          {isHi ? 'भरा हुआ विवरण (Prefilled Details)' : 'Prefilled Report Details'}
        </Text>
        <Text style={styles.detailText}>{reportText}</Text>
      </View>

      {copiedBanner && (
        <View style={styles.copiedBox}>
          <Text style={styles.copiedText}>
            {isHi
              ? '✅ Report summary clipboard par copy ho gaya hai!'
              : '✅ Report summary copied to clipboard!'}
          </Text>
        </View>
      )}

      <Pressable accessibilityRole="button" style={styles.call1930Btn} onPress={handleCall1930}>
        <Text style={styles.call1930Text}>
          {isHi ? '📞 Call 1930 (अभी कॉल करें)' : '📞 Call 1930'}
        </Text>
      </Pressable>

      <Pressable accessibilityRole="button" style={styles.portalBtn} onPress={handleOpenPortal}>
        <Text style={styles.portalBtnText}>
          {isHi
            ? '🌐 cybercrime.gov.in खोलें (Summary Copy)'
            : '🌐 Open cybercrime.gov.in (Copy Summary)'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 40, gap: 16 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  backBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 18,
    borderWidth: 2,
    borderColor: '#334155',
    gap: 10,
  },
  cardHeading: { color: '#7DD3FC', fontSize: 20, fontWeight: '900' },
  detailText: { color: '#F8FAFC', fontSize: 18, lineHeight: 28, fontWeight: '600' },
  copiedBox: {
    backgroundColor: '#14532D',
    borderColor: '#4ADE80',
    borderWidth: 2,
    borderRadius: 14,
    padding: 14,
  },
  copiedText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  call1930Btn: {
    backgroundColor: '#DC2626',
    borderRadius: 20,
    paddingVertical: 24,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FCA5A5',
  },
  call1930Text: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  portalBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 18,
    paddingVertical: 20,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  portalBtnText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center' },
});
