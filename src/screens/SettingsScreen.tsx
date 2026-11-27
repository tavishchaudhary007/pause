import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { usePause } from '../context/PauseContext';
import { registerPairingCodeOnWorker } from '../services/cloudApi';

export function SettingsScreen() {
  const {
    settings,
    updateSettings,
    navigate,
    runPermissionsVoiceOnboarding,
    firebaseReady,
  } = usePause();

  const isHi = settings.language === 'hi';
  const [workerDraft, setWorkerDraft] = useState(settings.workerUrl);
  const [sarvamDraft, setSarvamDraft] = useState(settings.sarvamApiKey);
  const [contactName, setContactName] = useState(settings.familyContactName);
  const [contactPhone, setContactPhone] = useState(settings.familyContactPhone);
  const [savedNote, setSavedNote] = useState('');

  const handleSave = () => {
    updateSettings({
      workerUrl: workerDraft.trim(),
      sarvamApiKey: sarvamDraft.trim(),
      familyContactName: contactName.trim() || 'Rohan',
      familyContactPhone: contactPhone.trim(),
    });
    if (workerDraft.trim()) {
      void registerPairingCodeOnWorker(workerDraft.trim(), settings.pairingCode, 'Papa');
    }
    setSavedNote(isHi ? 'Settings save ho gayi!' : 'Settings saved!');
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Text style={styles.title}>{isHi ? '⚙️ Settings' : '⚙️ Settings'}</Text>
        <Pressable style={styles.backBtn} onPress={() => navigate('home')}>
          <Text style={styles.backBtnText}>← Home</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>{isHi ? 'Language / भाषा' : 'Language'}</Text>
        <View style={styles.row}>
          <Pressable
            style={[styles.toggleBtn, settings.language === 'hi' && styles.toggleActive]}
            onPress={() => updateSettings({ language: 'hi', languageAskedOnce: true })}
          >
            <Text style={styles.toggleText}>हिंदी (Hindi)</Text>
          </Pressable>
          <Pressable
            style={[styles.toggleBtn, settings.language === 'en' && styles.toggleActive]}
            onPress={() => updateSettings({ language: 'en', languageAskedOnce: true })}
          >
            <Text style={styles.toggleText}>English (IN)</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>{isHi ? 'Family Alerts (Opt-in)' : 'Family Alerts (Opt-in)'}</Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            {isHi ? 'Khatre par bete/beti ko alert bhejein' : 'Auto-send family alert on scam'}
          </Text>
          <Switch
            value={settings.familyAlertsOptIn}
            onValueChange={(v) => updateSettings({ familyAlertsOptIn: v })}
          />
        </View>
        <TextInput
          style={styles.input}
          value={contactName}
          onChangeText={setContactName}
          placeholder="Family contact name (e.g. Rohan)"
          placeholderTextColor="#64748B"
        />
        <TextInput
          style={styles.input}
          value={contactPhone}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          placeholder="Family phone (for Call Papa / SMS fallback)"
          placeholderTextColor="#64748B"
        />
        <Text style={styles.helperText}>
          6-Digit Pairing Code: {settings.pairingCode} | Firebase FCM:{' '}
          {firebaseReady ? 'Enabled' : 'Add google-services.json'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Cloudflare Worker Proxy (Gemini Free Tier)</Text>
        <TextInput
          style={styles.input}
          value={workerDraft}
          onChangeText={setWorkerDraft}
          autoCapitalize="none"
          placeholder="https://pause-guardian-worker.<subdomain>.workers.dev"
          placeholderTextColor="#64748B"
        />
        <Text style={styles.helperText}>
          Leave blank for 100% offline rule-based detection.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardHeading}>Speech Recognition & Optional Sarvam Saaras</Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Prefer On-Device Offline STT</Text>
          <Switch
            value={settings.preferOnDeviceStt}
            onValueChange={(v) => updateSettings({ preferOnDeviceStt: v })}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Use Sarvam Saaras STT (Optional)</Text>
          <Switch
            value={settings.useSarvamStt}
            onValueChange={(v) => updateSettings({ useSarvamStt: v })}
          />
        </View>
        {settings.useSarvamStt && (
          <TextInput
            style={styles.input}
            value={sarvamDraft}
            onChangeText={setSarvamDraft}
            secureTextEntry
            placeholder="Sarvam API subscription key (free signup credits)"
            placeholderTextColor="#64748B"
          />
        )}
      </View>

      {savedNote ? <Text style={styles.savedNote}>{savedNote}</Text> : null}

      <Pressable style={styles.saveBtn} onPress={handleSave}>
        <Text style={styles.saveBtnText}>{isHi ? '💾 Save Settings' : '💾 Save Settings'}</Text>
      </Pressable>

      <Pressable style={styles.secondaryBtn} onPress={() => void runPermissionsVoiceOnboarding()}>
        <Text style={styles.secondaryBtnText}>
          {isHi ? '🔊 Voice Permission Setup Dubara Chalayein' : '🔊 Replay Voice Permission Setup'}
        </Text>
      </Pressable>

      <Pressable style={styles.secondaryBtn} onPress={() => navigate('mic_test')}>
        <Text style={styles.secondaryBtnText}>
          {isHi ? '🧪 Step 1: Speakerphone Call-Mic Test' : '🧪 Step 1: Speakerphone Call-Mic Test'}
        </Text>
      </Pressable>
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
  card: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#334155',
    gap: 10,
  },
  cardHeading: { color: '#7DD3FC', fontSize: 19, fontWeight: '900' },
  row: { flexDirection: 'row', gap: 10 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  switchLabel: { flex: 1, color: '#F8FAFC', fontSize: 17, fontWeight: '700' },
  toggleBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#475569',
  },
  toggleActive: { backgroundColor: '#0C4A6E', borderColor: '#38BDF8' },
  toggleText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  input: {
    backgroundColor: '#1E293B',
    color: '#FFFFFF',
    fontSize: 17,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#475569',
  },
  helperText: { color: '#94A3B8', fontSize: 14, lineHeight: 20 },
  savedNote: { color: '#86EFAC', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  saveBtn: {
    backgroundColor: '#16A34A',
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  secondaryBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#38BDF8',
  },
  secondaryBtnText: { color: '#F8FAFC', fontSize: 17, fontWeight: '800', textAlign: 'center' },
});
