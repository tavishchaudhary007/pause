import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RedHangupArrow } from '../components/RedHangupArrow';
import { usePause } from '../context/PauseContext';
import { SCAM_TYPE_LABELS } from '../i18n/strings';

export function LiveCallScreen() {
  const {
    settings,
    liveSession,
    entries,
    interimTranscript,
    riskScore,
    scamType,
    reasons,
    lastWarningText,
    riskFrozen,
    micBlockedDuringCall,
    showHangupArrow,
    waitingForRealCallEnd,
    endActiveCall,
    markFalseAlarm,
    sendFallbackWhatsApp,
    sendFallbackSms,
    isForegroundServiceRunning,
  } = usePause();

  const isHi = settings.language === 'hi';
  const isRed = riskScore >= 70;
  const isYellow = riskScore >= 40 && riskScore < 70;

  const meterColor = isRed ? '#DC2626' : isYellow ? '#EAB308' : '#16A34A';
  const riskLabel = isRed
    ? isHi
      ? 'खतरा! फ्रॉड लग रहा है'
      : 'HIGH DANGER: LIKELY SCAM'
    : isYellow
      ? isHi
        ? 'सावधान रहें'
        : 'CAUTION: BE CAREFUL'
      : isHi
        ? 'अभी सुरक्षित है'
        : 'LOOKS SAFE SO FAR';

  return (
    <ScrollView
      style={[styles.root, isRed && styles.rootRed]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.headerRow}>
        <Text style={styles.modeTag}>
          {liveSession?.mode === 'simulate'
            ? isHi
              ? 'DEMO CALL'
              : 'DEMO CALL'
            : isForegroundServiceRunning
              ? 'PAUSE ON • BACKGROUND ACTIVE'
              : 'LIVE CALL GUARD'}
        </Text>
        <Text style={styles.callerTitle}>{liveSession?.callerLabel ?? 'Call'}</Text>
      </View>

      {/* Risk Meter: Green 0-39, Yellow 40-69, Red 70-100 */}
      <View style={[styles.riskCard, { borderColor: meterColor }]}>
        <View style={styles.riskScoreRow}>
          <Text style={[styles.riskScoreNum, { color: meterColor }]}>{riskScore}</Text>
          <Text style={styles.riskOutOf}>/ 100</Text>
          {riskFrozen && (
            <View style={styles.frozenPill}>
              <Text style={styles.frozenText}>{isHi ? 'FROZEN (SHOR)' : 'FROZEN (NOISE)'}</Text>
            </View>
          )}
        </View>
        <View style={styles.meterTrack}>
          <View style={[styles.meterFill, { width: `${riskScore}%`, backgroundColor: meterColor }]} />
        </View>
        <Text style={styles.riskLabel}>{riskLabel}</Text>
        {scamType !== 'none' && (
          <Text style={styles.scamTypeText}>{SCAM_TYPE_LABELS[scamType][settings.language]}</Text>
        )}
      </View>

      {micBlockedDuringCall && (
        <View style={styles.alertBanner}>
          <Text style={styles.alertBannerText}>
            {isHi
              ? '⚠️ Ye phone call ke dauran mic block kar raha hai. Doosre phone par Pause chalaiye aur speaker ke paas rakhiye.'
              : '⚠️ This phone blocks mic access during a call. Run Pause on a second phone near the speaker.'}
          </Text>
        </View>
      )}

      {/* Last Warning in Large Text */}
      {lastWarningText ? (
        <View style={[styles.warningBox, isRed && styles.warningBoxRed]}>
          <Text style={styles.warningText}>{lastWarningText}</Text>
        </View>
      ) : null}

      {/* Giant Red Arrow Animation on Real Call Hangup */}
      {showHangupArrow && (
        <RedHangupArrow
          title={isHi ? 'लााल बटन दबाइए!' : 'PRESS THE RED BUTTON!'}
          subtitle={
            isHi
              ? 'फ़ोन काट दीजिए। कॉल कटते ही परिवार को अलर्ट चला जाएगा।'
              : 'Hang up the call. Family alert will send as soon as the call stops.'
          }
        />
      )}

      {waitingForRealCallEnd && (
        <Pressable style={styles.doneButton} onPress={() => void endActiveCall(false)}>
          <Text style={styles.doneButtonText}>
            {isHi ? '✅ कॉल कट गया / Summary देखें' : '✅ Call Ended / View Summary'}
          </Text>
        </Pressable>
      )}

      {/* Quick Accessible Action Buttons */}
      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          style={styles.hangupBtn}
          onPress={() => void endActiveCall(true)}
        >
          <Text style={styles.hangupBtnText}>
            {isHi ? '📵 Kaat Do' : '📵 Hang Up'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.safeBtn}
          onPress={markFalseAlarm}
        >
          <Text style={styles.safeBtnText}>
            {isHi ? '✓ Ye Asli Hai' : '✓ This Is Real'}
          </Text>
        </Pressable>
      </View>

      {reasons.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {isHi ? 'खतरे के कारण:' : 'Warning Reasons:'}
          </Text>
          {reasons.map((r, idx) => (
            <Text key={`${idx}_${r}`} style={styles.reasonText}>
              • {r}
            </Text>
          ))}
        </View>
      )}

      {/* Live Transcript */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {isHi ? 'लाइव बातचीत (Transcript)' : 'Live Caller Transcript'}
        </Text>
        {interimTranscript ? (
          <Text style={styles.interimText}>{interimTranscript}...</Text>
        ) : null}
        {entries.length === 0 && !interimTranscript ? (
          <Text style={styles.emptyText}>
            {isHi ? 'आवाज़ सुन रहा है...' : 'Waiting for caller speech...'}
          </Text>
        ) : (
          entries
            .slice()
            .reverse()
            .map((item) => (
              <View
                key={item.id}
                style={[
                  styles.transcriptRow,
                  item.matchedRuleIds.length > 0 && !item.markedSafe && styles.transcriptFlagged,
                  item.markedSafe && styles.transcriptSafe,
                ]}
              >
                <Text style={styles.transcriptText}>{item.text}</Text>
              </View>
            ))
        )}
      </View>

      {/* Offline Family Fallback Actions */}
      {isRed && (
        <View style={styles.actionRow}>
          <Pressable style={styles.waBtn} onPress={() => void sendFallbackWhatsApp()}>
            <Text style={styles.fallbackText}>WhatsApp Alert</Text>
          </Pressable>
          <Pressable style={styles.smsBtn} onPress={() => void sendFallbackSms()}>
            <Text style={styles.fallbackText}>SMS Alert</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  rootRed: { backgroundColor: '#450A0A' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 40, gap: 14 },
  headerRow: { gap: 4 },
  modeTag: { color: '#7DD3FC', fontSize: 15, fontWeight: '900', letterSpacing: 0.8 },
  callerTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  riskCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    borderWidth: 3,
    padding: 16,
    gap: 10,
  },
  riskScoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  riskScoreNum: { fontSize: 56, fontWeight: '900' },
  riskOutOf: { color: '#94A3B8', fontSize: 22, fontWeight: '700' },
  frozenPill: {
    marginLeft: 'auto',
    backgroundColor: '#78350F',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  frozenText: { color: '#FEF3C7', fontSize: 13, fontWeight: '800' },
  meterTrack: { height: 22, backgroundColor: '#1E293B', borderRadius: 11, overflow: 'hidden' },
  meterFill: { height: '100%' },
  riskLabel: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  scamTypeText: { color: '#FCA5A5', fontSize: 18, fontWeight: '800' },
  alertBanner: {
    backgroundColor: '#78350F',
    borderColor: '#F59E0B',
    borderWidth: 2,
    borderRadius: 16,
    padding: 14,
  },
  alertBannerText: { color: '#FEF3C7', fontSize: 18, fontWeight: '800', lineHeight: 25 },
  warningBox: {
    backgroundColor: '#422006',
    borderColor: '#FACC15',
    borderWidth: 2,
    borderRadius: 18,
    padding: 16,
  },
  warningBoxRed: {
    backgroundColor: '#7F1D1D',
    borderColor: '#FCA5A5',
  },
  warningText: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', lineHeight: 32 },
  actionRow: { flexDirection: 'row', gap: 12 },
  hangupBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FCA5A5',
  },
  hangupBtnText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  safeBtn: {
    flex: 1,
    backgroundColor: '#166534',
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#86EFAC',
  },
  safeBtnText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  doneButton: {
    backgroundColor: '#0284C7',
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
  },
  doneButtonText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#334155',
    gap: 8,
  },
  cardTitle: { color: '#7DD3FC', fontSize: 19, fontWeight: '900' },
  reasonText: { color: '#FDE047', fontSize: 18, fontWeight: '700', lineHeight: 25 },
  interimText: { color: '#FDE047', fontSize: 20, fontWeight: '700' },
  emptyText: { color: '#94A3B8', fontSize: 18 },
  transcriptRow: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
  },
  transcriptFlagged: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1.5,
    borderColor: '#F87171',
  },
  transcriptSafe: {
    backgroundColor: '#14532D',
    borderWidth: 1.5,
    borderColor: '#4ADE80',
  },
  transcriptText: { color: '#FFFFFF', fontSize: 19, lineHeight: 26, fontWeight: '600' },
  waBtn: {
    flex: 1,
    backgroundColor: '#15803D',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  smsBtn: {
    flex: 1,
    backgroundColor: '#1D4ED8',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  fallbackText: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
});
