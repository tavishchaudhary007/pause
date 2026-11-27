import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePause } from '../context/PauseContext';
import { getPrompts, SCAM_TYPE_LABELS } from '../i18n/strings';
import { speakCalmly } from '../services/speechService';

export function FamilyModeScreen() {
  const {
    settings,
    updateSettings,
    familyAlerts,
    firebaseReady,
    linkFamilyPairingCode,
    refreshFamilyAlerts,
    simulateTestFamilyAlert,
    sendFallbackWhatsApp,
    sendFallbackSms,
    navigate,
  } = usePause();

  const isHi = settings.language === 'hi';
  const [codeInput, setCodeInput] = useState(settings.pairedFamilyCode || '');
  const [papaPhone, setPapaPhone] = useState(settings.familyContactPhone || '');
  const [linkStatus, setLinkStatus] = useState('');

  useEffect(() => {
    const spoken = isHi
      ? `Family mode khula hai. ${familyAlerts.length} alert mile hain.`
      : `Family mode is open. ${familyAlerts.length} alerts received.`;
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [familyAlerts.length, isHi, settings.language]);

  const handleCallPapa = async () => {
    const target = (papaPhone || settings.familyContactPhone).replace(/[^\d+]/g, '');
    if (!target) {
      const msg = isHi ? 'Kripya neeche Papa ka phone number daalein.' : 'Please enter Papa phone number below.';
      setLinkStatus(msg);
      await speakCalmly(msg, settings.language);
      return;
    }
    await Linking.openURL(`tel:${target}`);
  };

  const handleSpeakPairingCode = async () => {
    const spaced = settings.pairingCode.split('').join(' ');
    await speakCalmly(getPrompts(settings.language).pairingCodeSpoken(spaced), settings.language);
  };

  const handleLink = async () => {
    const ok = await linkFamilyPairingCode(codeInput);
    const msg = ok
      ? isHi
        ? 'Family phone jud gaya hai!'
        : 'Family phone linked successfully!'
      : isHi
        ? '6 ankon ka sahi code daalein.'
        : 'Please enter a valid 6-digit code.';
    setLinkStatus(msg);
    await speakCalmly(msg, settings.language);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.title}>{isHi ? '👨‍👩‍👦 Family Mode' : '👨‍👩‍👦 Family Mode'}</Text>
        <Pressable style={styles.backBtn} onPress={() => navigate('home')}>
          <Text style={styles.backBtnText}>{isHi ? '← Home' : '← Home'}</Text>
        </Pressable>
      </View>

      {/* Big "Call Papa" Button */}
      <Pressable accessibilityRole="button" style={styles.callPapaBtn} onPress={handleCallPapa}>
        <Text style={styles.callPapaText}>
          {isHi ? '📞 Call Papa (तुरंत कॉल करें)' : '📞 Call Papa'}
        </Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>
          {isHi ? '1. Papa के फोन का 6-अंकों का कोड' : '1. Pairing Code (6 Digits)'}
        </Text>
        <Text style={styles.codeBig}>{settings.pairingCode}</Text>
        <Pressable style={styles.secondaryBtn} onPress={handleSpeakPairingCode}>
          <Text style={styles.secondaryBtnText}>
            {isHi ? '🔊 कोड बोलकर सुनें' : '🔊 Speak Pairing Code'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>
          {isHi ? '2. Son / Daughter Phone Link' : '2. Link Family Phone'}
        </Text>
        <Text style={styles.helperText}>
          {isHi
            ? 'बेटे/बेटी के फोन पर नीचे 6-अंकों का कोड और पापा का नंबर डालें:'
            : 'On the son/daughter phone, enter the 6-digit code and Papa phone number:'}
        </Text>
        <TextInput
          style={styles.input}
          value={codeInput}
          onChangeText={setCodeInput}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="6-digit code (e.g. 482910)"
          placeholderTextColor="#64748B"
        />
        <TextInput
          style={styles.input}
          value={papaPhone}
          onChangeText={(val) => {
            setPapaPhone(val);
            updateSettings({ familyContactPhone: val });
          }}
          keyboardType="phone-pad"
          placeholder={isHi ? 'Papa / Rohan ka number' : 'Phone number for Call Papa'}
          placeholderTextColor="#64748B"
        />
        <View style={styles.row}>
          <Pressable style={styles.primaryBtn} onPress={handleLink}>
            <Text style={styles.primaryBtnText}>{isHi ? 'Code Link Karein' : 'Link Code'}</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={() => void refreshFamilyAlerts()}>
            <Text style={styles.secondaryBtnText}>{isHi ? 'Refresh' : 'Refresh'}</Text>
          </Pressable>
        </View>
        {linkStatus ? <Text style={styles.statusNote}>{linkStatus}</Text> : null}
        <Text style={styles.helperText}>
          FCM Push: {firebaseReady ? 'Active (google-services.json loaded)' : 'Worker Feed + SMS/WhatsApp Fallback (add google-services.json for FCM push)'}
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>
            {isHi ? 'मिले हुए अलर्ट (Alerts)' : 'Received Alerts'}
          </Text>
          <Pressable style={styles.testAlertPill} onPress={simulateTestFamilyAlert}>
            <Text style={styles.testAlertText}>{isHi ? '+ Test Alert' : '+ Test Alert'}</Text>
          </Pressable>
        </View>

        <Text style={styles.privacyNote}>
          {isHi
            ? '🔒 प्राइवेसी: केवल Risk Score, Scam Type और समय दिखता है — बातचीत कभी नहीं भेजी जाती।'
            : '🔒 Privacy: Only risk score, scam type, and time are shared — never transcripts.'}
        </Text>

        {familyAlerts.length === 0 ? (
          <Text style={styles.emptyText}>
            {isHi ? 'अभी कोई संदिग्ध कॉल अलर्ट नहीं आया है।' : 'No suspicious call alerts received yet.'}
          </Text>
        ) : (
          familyAlerts.map((item) => (
            <View
              key={item.id}
              style={[
                styles.alertCard,
                item.riskScore >= 70 ? styles.alertCardRed : styles.alertCardYellow,
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.alertScore}>Risk {item.riskScore}/100</Text>
                <Text style={styles.alertTime}>
                  {new Date(item.timestamp).toLocaleTimeString()}
                </Text>
              </View>
              <Text style={styles.alertType}>
                {SCAM_TYPE_LABELS[item.scamType][settings.language]}
              </Text>
              <Text style={styles.alertBody}>{item.message}</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.row}>
        <Pressable style={styles.waBtn} onPress={() => void sendFallbackWhatsApp()}>
          <Text style={styles.fallbackText}>WhatsApp Fallback</Text>
        </Pressable>
        <Pressable style={styles.smsBtn} onPress={() => void sendFallbackSms()}>
          <Text style={styles.fallbackText}>SMS Fallback</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070D18' },
  content: { paddingTop: 48, paddingHorizontal: 18, paddingBottom: 40, gap: 14 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  backBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  callPapaBtn: {
    backgroundColor: '#16A34A',
    borderRadius: 22,
    paddingVertical: 24,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#86EFAC',
  },
  callPapaText: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#334155',
    gap: 10,
  },
  cardHeading: { color: '#7DD3FC', fontSize: 20, fontWeight: '900' },
  codeBig: {
    color: '#FFFFFF',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: 8,
    textAlign: 'center',
    paddingVertical: 6,
  },
  helperText: { color: '#CBD5E1', fontSize: 15, lineHeight: 22 },
  input: {
    backgroundColor: '#1E293B',
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: '#475569',
  },
  row: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#0284C7',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#38BDF8',
  },
  secondaryBtnText: { color: '#F8FAFC', fontSize: 18, fontWeight: '800' },
  statusNote: { color: '#86EFAC', fontSize: 17, fontWeight: '800' },
  testAlertPill: {
    backgroundColor: '#312E81',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  testAlertText: { color: '#E0E7FF', fontSize: 15, fontWeight: '800' },
  privacyNote: { color: '#86EFAC', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  emptyText: { color: '#94A3B8', fontSize: 18 },
  alertCard: { borderRadius: 14, padding: 14, borderWidth: 2, gap: 4 },
  alertCardRed: { backgroundColor: '#450A0A', borderColor: '#F87171' },
  alertCardYellow: { backgroundColor: '#422006', borderColor: '#FACC15' },
  alertScore: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  alertTime: { color: '#CBD5E1', fontSize: 15, fontWeight: '700' },
  alertType: { color: '#FCA5A5', fontSize: 18, fontWeight: '800' },
  alertBody: { color: '#FFFFFF', fontSize: 18, lineHeight: 25, fontWeight: '600' },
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
  fallbackText: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
});
