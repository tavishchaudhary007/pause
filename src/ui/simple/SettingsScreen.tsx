import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Lock } from 'lucide-react-native';
import { CalmSwitch } from '../../components/CalmSwitch';
import { IdentitySetupCard } from '../../components/IdentitySetupCard';
import { FadeRiseView } from '../../components/Motion';
import { CONTACT_RELATIONS } from '../../constants/profileOptions';
import { usePause } from '../../hooks/usePause';
import { t } from '../../i18n/strings';
import { registerPairingCodeOnWorker } from '../../services/cloudApi';
import { triggerLightHaptic } from '../../services/haptics';
import { hasExplicitDisplayName } from '../../storage/profileModel';
import { usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';
import type { ContactRelation } from '../../types/pause';
import { OfflineModelsRow } from '../shared/OfflineModelsRow';
import { PinLockModal } from '../shared/PinLockModal';

export function SettingsScreen() {
  const {
    settings,
    profile,
    contacts,
    updateSettings,
    switchUiMode,
    lockSimpleModeWithPin,
    unlockSimpleModeWithPin,
    navigate,
    goBack,
    runPermissionsVoiceOnboarding,
    accessibilityEnabled,
    setAccessibilitySetupOpen,
    callScreeningRoleAvailable,
    callScreeningRoleHeld,
    requestCallScreeningPermission,
    overlayPermissionGranted,
    requestOverlayPermission,
    firebaseReady,
    getDisplayName,
    saveFamilyContact,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const [workerDraft, setWorkerDraft] = useState(settings.workerUrl);
  const [contactName, setContactName] = useState(settings.familyContactName);
  const [contactRelation, setContactRelation] = useState<ContactRelation>(
    settings.familyContactRelation ?? contacts[0]?.relation ?? 'Other'
  );
  const [contactPhone, setContactPhone] = useState(settings.familyContactPhone);
  const [savedNote, setSavedNote] = useState('');
  const [pinModalAction, setPinModalAction] = useState<
    null | 'setup_lock' | 'unlock_pin' | 'switch_standard'
  >(null);

  const handleSave = () => {
    triggerLightHaptic();
    const trimmedName = contactName.trim();
    const trimmedPhone = contactPhone.trim();

    updateSettings({
      workerUrl: workerDraft.trim(),
      workerUrlCustomized: true,
      familyContactRelation: contactRelation,
      ...(!trimmedName && !trimmedPhone
        ? { familyContactName: '', familyContactPhone: '' }
        : {}),
    });

    if (trimmedPhone && !trimmedName) {
      setSavedNote(t('blankContactPrompt', { lang: settings.language }));
      return;
    }

    if (trimmedName) {
      saveFamilyContact({
        name: trimmedName,
        relation: contactRelation,
        phone: trimmedPhone,
      });
    }

    if (workerDraft.trim()) {
      if (!hasExplicitDisplayName(profile)) {
        setSavedNote(t('askAddressAs', { lang: settings.language }));
        return;
      }
      void registerPairingCodeOnWorker(
        workerDraft.trim(),
        settings.pairingCode,
        getDisplayName(settings.language)
      );
    }

    setSavedNote(isHi ? 'सेटिंग्स सेव हो गईं।' : 'Settings saved.');
  };

  const handleSwitchToStandard = () => {
    triggerLightHaptic();
    const res = switchUiMode('standard');
    if (!res.ok && res.reason === 'pin_required') {
      setPinModalAction('switch_standard');
    }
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
          if (!goBack()) navigate('home');
        }}
      >
        <ArrowLeft size={24} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.backText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'होम' : 'Home'}
        </Text>
      </Pressable>

      <FadeRiseView>
        <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'सेटिंग्स' : 'Settings'}
        </Text>
      </FadeRiseView>

      {/* Mode Switch & Parent PIN Lock */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'ऐप मोड और PIN लॉक' : 'App Mode & PIN Lock'}
        </Text>
        <Text style={[styles.helperText, { color: colors.ink }, font('body', settings.language)]}>
          {settings.simpleModePinLocked
            ? isHi
              ? 'Simple मोड 4-अंकों के PIN से लॉक है।'
              : 'Simple mode is locked with a 4-digit PIN.'
            : isHi
              ? 'अभी Simple मोड चालू है (बड़े अक्षर, बोलकर मदद)।'
              : 'Currently using Simple mode.'}
        </Text>

        <View style={styles.row}>
          <Pressable style={[styles.segFill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}>
            <Text style={[styles.segText, { color: colors.onInk }, font('semibold', 'en')]}>Simple</Text>
          </Pressable>
          <Pressable
            style={[styles.segOutline, { borderColor: colors.ink, borderRadius: radius.pill }]}
            onPress={handleSwitchToStandard}
          >
            <Text style={[styles.segText, { color: colors.ink }, font('medium', 'en')]}>Standard</Text>
          </Pressable>
        </View>

        {!settings.simpleModePinLocked ? (
          <Pressable
            style={[styles.outlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              setPinModalAction('setup_lock');
            }}
          >
            <Lock size={20} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? '4-अंकों PIN से लॉक करें' : 'Lock Simple mode with PIN'}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.outlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              setPinModalAction('unlock_pin');
            }}
          >
            <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'PIN लॉक हटाएं' : 'Remove PIN lock'}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'भाषा' : 'Language'}
        </Text>
        <View style={styles.row}>
          <Pressable
            style={[
              settings.language === 'hi'
                ? [styles.segFill, { backgroundColor: colors.ink, borderRadius: radius.pill }]
                : [styles.segOutline, { borderColor: colors.hairline, borderRadius: radius.pill }],
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ language: 'hi', languageAskedOnce: true });
            }}
          >
            <Text style={[styles.segText, { color: settings.language === 'hi' ? colors.onInk : colors.ink }, font('semibold', 'hi', 'हिंदी')]}>
              हिंदी
            </Text>
          </Pressable>
          <Pressable
            style={[
              settings.language === 'en'
                ? [styles.segFill, { backgroundColor: colors.ink, borderRadius: radius.pill }]
                : [styles.segOutline, { borderColor: colors.hairline, borderRadius: radius.pill }],
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ language: 'en', languageAskedOnce: true });
            }}
          >
            <Text style={[styles.segText, { color: settings.language === 'en' ? colors.onInk : colors.ink }, font('semibold', 'en')]}>
              English
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'परिवार अलर्ट' : 'Family alerts'}
        </Text>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.ink }, font('body', settings.language)]}>
            {isHi ? 'खतरे पर परिवार को अलर्ट भेजें' : 'Alert family on high risk'}
          </Text>
          <CalmSwitch
            value={settings.familyAlertsOptIn}
            onValueChange={(v) => updateSettings({ familyAlertsOptIn: v })}
          />
        </View>
        <View style={styles.chipGrid}>
          {CONTACT_RELATIONS.map((rel) => {
            const active = contactRelation === rel.value;
            return (
              <Pressable
                key={rel.value}
                accessibilityRole="button"
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.ink : colors.bg,
                    borderColor: active ? colors.ink : colors.hairline,
                    borderRadius: radius.pill,
                  },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setContactRelation(rel.value);
                }}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.onInk : colors.ink },
                    font('medium', settings.language),
                  ]}
                >
                  {isHi ? rel.hi : rel.en}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          style={[styles.input, { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input }, font('body', settings.language)]}
          value={contactName}
          onChangeText={setContactName}
          placeholder={isHi ? 'परिवार के संपर्क का नाम' : 'Family contact name'}
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={[styles.input, { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input }, font('digits', 'en')]}
          value={contactPhone}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          placeholder={isHi ? 'परिवार का फ़ोन नंबर' : 'Family phone number'}
          placeholderTextColor={colors.muted}
        />
        <Text style={[styles.smallHelper, { color: colors.muted }, font('digits', 'en')]}>
          Code {settings.pairingCode} · FCM {firebaseReady ? 'Ready' : 'Fallback'}
        </Text>
      </View>

      <IdentitySetupCard />

      {Platform.OS === 'android' && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
          <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'कॉल पर Pause कार्ड' : 'Pause card on calls'}
          </Text>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'कॉल के ऊपर कार्ड दिखाएं' : 'Show Pause card on calls'}
            </Text>
            <CalmSwitch
              value={settings.showCallOverlay}
              onValueChange={(v) => {
                updateSettings({ showCallOverlay: v });
                if (v && !overlayPermissionGranted) {
                  requestOverlayPermission();
                }
              }}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'केवल अनजान नंबर' : 'Only for unknown numbers'}
            </Text>
            <CalmSwitch
              value={settings.overlayOnlyUnknown}
              onValueChange={(v) => updateSettings({ overlayOnlyUnknown: v })}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'खतरे पर अपने आप खोलें' : 'Auto-expand on danger'}
            </Text>
            <CalmSwitch
              value={settings.overlayAutoExpandDanger}
              onValueChange={(v) => updateSettings({ overlayAutoExpandDanger: v })}
            />
          </View>
          {!overlayPermissionGranted ? (
            <Text style={[styles.smallHelper, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'कार्ड दिखाने के लिए "अन्य ऐप्स के ऊपर दिखाएं" अनुमति दें।'
                : 'Allow "Display over other apps" to show the card.'}
            </Text>
          ) : null}
        </View>
      )}

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}>
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', 'en')]}>
          Speech & Detection
        </Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input }, font('body', 'en')]}
          value={workerDraft}
          onChangeText={setWorkerDraft}
          autoCapitalize="none"
          placeholder="Worker API URL"
          placeholderTextColor={colors.muted}
        />
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.ink }, font('body', 'en')]}>
            Prefer on-device offline STT
          </Text>
          <CalmSwitch
            value={settings.preferOnDeviceStt}
            onValueChange={(v) => updateSettings({ preferOnDeviceStt: v })}
          />
        </View>
        <OfflineModelsRow isHi={isHi} />
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: colors.ink }, font('body', settings.language)]}>
            {isHi ? 'बेहतर उच्चारण पहचान (Sarvam)' : 'Better accent recognition (Sarvam)'}
          </Text>
          <CalmSwitch
            value={settings.useSarvamStt}
            onValueChange={(v) => updateSettings({ useSarvamStt: v })}
          />
        </View>
        <Text style={[styles.smallHelper, { color: colors.muted }, font('body', 'en')]}>
          Off by default. Sends 5s 16 kHz mono chunks via Worker /stt, then deletes immediately; falls back to on-device STT.
        </Text>
      </View>

      {savedNote ? (
        <Text style={[styles.savedNote, { color: colors.safe }, font('medium', settings.language)]}>
          {savedNote}
        </Text>
      ) : null}

      <Pressable style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]} onPress={handleSave}>
        <Text style={[styles.bigBtnText, { color: colors.onInk }, font('semibold', settings.language)]}>
          {isHi ? 'सेटिंग्स सेव करें' : 'Save Settings'}
        </Text>
      </Pressable>

      <Pressable
        style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
        onPress={() => {
          triggerLightHaptic();
          setAccessibilitySetupOpen(true);
        }}
      >
        <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
          {accessibilityEnabled
            ? isHi
              ? '✓ कॉल Accessibility चालू है'
              : '✓ Call Accessibility Enabled'
            : isHi
              ? 'कॉल सुनने का Accessibility सेटअप करें'
              : 'Set up Call Accessibility'}
        </Text>
      </Pressable>

      {callScreeningRoleAvailable && (
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            void requestCallScreeningPermission();
          }}
        >
          <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {callScreeningRoleHeld
              ? isHi
                ? '✓ अनजान नंबर वॉइस अलर्ट चालू है'
                : '✓ Unknown Caller Alerts Active'
              : isHi
                ? 'अनजान नंबर वॉइस अलर्ट चालू करें'
                : 'Enable Unknown Caller Alerts'}
          </Text>
        </Pressable>
      )}

      <Pressable
        style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
        onPress={() => {
          triggerLightHaptic();
          void runPermissionsVoiceOnboarding();
        }}
      >
        <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'वॉइस अनुमति सेटअप चलाएं' : 'Replay voice setup'}
        </Text>
      </Pressable>

      <Pressable
        style={[styles.outlinePill, { borderColor: colors.hairline, backgroundColor: colors.surface, borderRadius: radius.pill }]}
        onPress={() => {
          triggerLightHaptic();
          navigate('mic_test');
        }}
      >
        <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', 'en')]}>
          Speakerphone call-mic test
        </Text>
      </Pressable>

      <PinLockModal
        visible={pinModalAction !== null}
        mode={pinModalAction === 'setup_lock' ? 'setup' : 'verify'}
        language={settings.language}
        onCancel={() => setPinModalAction(null)}
        onSubmit={(pin) => {
          if (pinModalAction === 'setup_lock') {
            const ok = lockSimpleModeWithPin(pin);
            if (ok) {
              setSavedNote(isHi ? 'PIN लॉक सेट हो गया।' : 'PIN lock enabled.');
              setPinModalAction(null);
            }
            return ok;
          }
          if (pinModalAction === 'unlock_pin') {
            const ok = unlockSimpleModeWithPin(pin);
            if (ok) {
              setSavedNote(isHi ? 'PIN लॉक हटा दिया गया।' : 'PIN lock removed.');
              setPinModalAction(null);
            }
            return ok;
          }
          const res = switchUiMode('standard', pin);
          if (res.ok) setPinModalAction(null);
          return res.ok;
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 52,
    paddingBottom: 48,
    gap: 20,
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
    gap: 14,
  },
  cardHeading: { fontSize: 22, lineHeight: 30 },
  helperText: { fontSize: 20, lineHeight: 28 },
  smallHelper: { fontSize: 16, lineHeight: 22.4 },
  row: { flexDirection: 'row', gap: 12 },
  segFill: { flex: 1, paddingVertical: 15, alignItems: 'center' },
  segOutline: { flex: 1, borderWidth: 1.5, paddingVertical: 15, alignItems: 'center' },
  segText: { fontSize: 20, lineHeight: 26 },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.5,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  medBtnText: { fontSize: 20, lineHeight: 28, textAlign: 'center' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  switchLabel: { flex: 1, fontSize: 22, lineHeight: 30 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 16, lineHeight: 22 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 19,
  },
  savedNote: { fontSize: 22, lineHeight: 30 },
  primaryPill: { paddingVertical: 20, alignItems: 'center' },
  bigBtnText: { fontSize: 26, lineHeight: 34 },
});
