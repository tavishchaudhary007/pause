import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePause } from '../context/PauseContext';
import { SCAM_TYPE_LABELS } from '../i18n/strings';
import { speakCalmly } from '../services/speechService';

export function AfterCallScreen() {
  const {
    settings,
    activeSummary,
    navigate,
    triggerReportFlow,
    explainLatestCallAloud,
    dialogPromptText,
  } = usePause();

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
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyTitle}>
          {isHi ? 'Abhi koi call summary nahi hai.' : 'No call summary recorded yet.'}
        </Text>
        <Pressable style={styles.homeBtn} onPress={() => navigate('home')}>
          <Text style={styles.btnText}>{isHi ? 'Home Par Jayein' : 'Go Home'}</Text>
        </Pressable>
      </View>
    );
  }

  const isHigh = activeSummary.riskScore >= 70;
  const isMed = activeSummary.riskScore >= 40 && activeSummary.riskScore < 70;
  const badgeColor = isHigh ? '#DC2626' : isMed ? '#CA8A04' : '#16A34A';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{isHi ? 'कॉल का सारांश (Summary)' : 'Call Summary'}</Text>

      <View style={[styles.summaryCard, { borderColor: badgeColor }]}>
        <Text style={styles.callerText}>{activeSummary.callerLabel}</Text>
        <View style={styles.scoreRow}>
          <Text style={[styles.scoreVal, { color: badgeColor }]}>
            {activeSummary.riskScore} / 100
          </Text>
          <View style={[styles.badge, { backgroundColor: badgeColor }]}>
            <Text style={styles.badgeText}>
              {isHigh ? (isHi ? 'खतरा' : 'HIGH RISK') : isMed ? (isHi ? 'सावधान' : 'CAUTION') : isHi ? 'सुरक्षित' : 'SAFE'}
            </Text>
          </View>
        </View>

        <Text style={styles.typeLabel}>
          {SCAM_TYPE_LABELS[activeSummary.scamType][settings.language]}
        </Text>

        <Text style={styles.sectionHeading}>
          {isHi ? 'कारण (Reasons):' : 'Reasons:'}
        </Text>
        {activeSummary.reasons.length === 0 ? (
          <Text style={styles.reasonLine}>
            {isHi ? '• कोई संदिग्ध शब्द नहीं मिला।' : '• No suspicious words detected.'}
          </Text>
        ) : (
          activeSummary.reasons.map((r, i) => (
            <Text key={`${i}_${r}`} style={styles.reasonLine}>
              • {r}
            </Text>
          ))
        )}

        <Text style={styles.privacyNote}>
          {isHi
            ? '🔒 कोई ऑडियो सेव नहीं हुआ। ट्रांसक्रिप्ट 24 घंटे में अपने आप हट जाएगा।'
            : '🔒 Zero audio saved. Transcript auto-deletes after 24 hours.'}
        </Text>
      </View>

      {dialogPromptText ? (
        <View style={styles.explainBox}>
          <Text style={styles.explainText}>{dialogPromptText}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        style={styles.reportBtn}
        onPress={() => void triggerReportFlow(true)}
      >
        <Text style={styles.btnText}>
          {isHi ? '🚨 Report (1930 / Cybercrime)' : '🚨 Report'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.realBtn}
        onPress={() => void explainLatestCallAloud()}
      >
        <Text style={styles.btnText}>
          {isHi ? '🔊 Was it real? (Kya ye call asli tha?)' : '🔊 Was it real?'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.homeBtn}
        onPress={() => navigate('home')}
      >
        <Text style={styles.btnText}>{isHi ? '🏠 Home' : '🏠 Back to Home'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 40, gap: 16 },
  emptyWrap: {
    flex: 1,
    backgroundColor: '#070D18',
    justifyContent: 'center',
    padding: 24,
    gap: 18,
  },
  emptyTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  summaryCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    borderWidth: 3,
    padding: 18,
    gap: 10,
  },
  callerText: { color: '#CBD5E1', fontSize: 18, fontWeight: '700' },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreVal: { fontSize: 44, fontWeight: '900' },
  badge: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  badgeText: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  typeLabel: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' },
  sectionHeading: { color: '#7DD3FC', fontSize: 19, fontWeight: '800', marginTop: 6 },
  reasonLine: { color: '#F8FAFC', fontSize: 18, lineHeight: 26, fontWeight: '600' },
  privacyNote: { color: '#86EFAC', fontSize: 15, fontWeight: '700', marginTop: 6 },
  explainBox: {
    backgroundColor: '#0C2438',
    borderColor: '#38BDF8',
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
  },
  explainText: { color: '#FFFFFF', fontSize: 20, lineHeight: 28, fontWeight: '700' },
  reportBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
  },
  realBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
  },
  homeBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    paddingVertical: 18,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#475569',
  },
  btnText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
});
