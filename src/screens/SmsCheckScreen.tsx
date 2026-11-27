import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePause } from '../context/PauseContext';
import { SCAM_TYPE_LABELS } from '../i18n/strings';
import { speakCalmly } from '../services/speechService';

export function SmsCheckScreen() {
  const { settings, smsAnalysis, analyzeSmsText, navigate } = usePause();
  const [inputText, setInputText] = useState(smsAnalysis?.text ?? '');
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

  const badgeColor =
    (smsAnalysis?.riskScore ?? 0) >= 70
      ? '#DC2626'
      : (smsAnalysis?.riskScore ?? 0) >= 40
        ? '#EAB308'
        : '#16A34A';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.title}>{isHi ? '💬 SMS जांच (Check)' : '💬 SMS Check'}</Text>
        <Pressable style={styles.backBtn} onPress={() => navigate('home')}>
          <Text style={styles.backBtnText}>← Home</Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.textArea}
        multiline
        numberOfLines={5}
        value={inputText}
        onChangeText={setInputText}
        placeholder={
          isHi
            ? 'Yahan SMS paste karein... (e.g. "Dear user, your electricity will cut tonight, pay via bit.ly/...")'
            : 'Paste suspicious SMS text here...'
        }
        placeholderTextColor="#64748B"
      />

      <Pressable
        accessibilityRole="button"
        style={styles.checkBtn}
        onPress={() => void analyzeSmsText(inputText, false)}
      >
        <Text style={styles.checkBtnText}>
          {isHi ? '🔍 पढ़ कर बताओ (Check SMS)' : '🔍 Check SMS Aloud'}
        </Text>
      </Pressable>

      {smsAnalysis && (
        <View style={[styles.resultCard, { borderColor: badgeColor }]}>
          <Text style={[styles.riskText, { color: badgeColor }]}>
            Risk Score: {smsAnalysis.riskScore} / 100
          </Text>
          <Text style={styles.verdictText}>{smsAnalysis.spokenVerdict}</Text>
          <Text style={styles.typeText}>
            {SCAM_TYPE_LABELS[smsAnalysis.scamType][settings.language]}
          </Text>
          {smsAnalysis.reasons.map((r, i) => (
            <Text key={`${i}_${r}`} style={styles.reasonText}>
              • {r}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 40, gap: 16 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  backBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  textArea: {
    backgroundColor: '#0F172A',
    color: '#FFFFFF',
    fontSize: 19,
    lineHeight: 26,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#475569',
    padding: 16,
    minHeight: 140,
    textAlignVertical: 'top',
  },
  checkBtn: {
    backgroundColor: '#0284C7',
    borderRadius: 18,
    paddingVertical: 20,
    alignItems: 'center',
  },
  checkBtnText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  resultCard: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    borderWidth: 3,
    padding: 18,
    gap: 8,
  },
  riskText: { fontSize: 32, fontWeight: '900' },
  verdictText: { color: '#FFFFFF', fontSize: 21, lineHeight: 29, fontWeight: '800' },
  typeText: { color: '#7DD3FC', fontSize: 18, fontWeight: '800' },
  reasonText: { color: '#FDE047', fontSize: 17, fontWeight: '700' },
});
