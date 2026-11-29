import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ADDRESS_AS_PRESETS } from '../constants/profileOptions';
import { ListeningOrb } from './ListeningOrb';
import { usePause } from '../hooks/usePause';
import { t } from '../i18n/strings';
import { triggerLightHaptic } from '../services/haptics';
import { usePauseTheme } from '../theme/pauseTheme';

type Props = {
  compact?: boolean;
  onSaved?: () => void;
};

export function IdentitySetupCard({ compact = false, onSaved }: Props) {
  const { profile, updateProfile, settings, updateSettings, getDisplayName, listeningState, listeningLevel } =
    usePause();
  const { colors, radius, font } = usePauseTheme();
  const isHi = settings.language === 'hi';

  const [nameDraft, setNameDraft] = useState(profile.protectedName);
  const [addressDraft, setAddressDraft] = useState(profile.addressAs);
  const [nameOnlySelected, setNameOnlySelected] = useState(
    Boolean(profile.protectedName && !profile.addressAs)
  );
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    setNameDraft(profile.protectedName);
    setAddressDraft(profile.addressAs);
  }, [profile.protectedName, profile.addressAs]);

  const handleSelectPreset = (presetValue: string, isNameOnly?: boolean) => {
    triggerLightHaptic();
    if (isNameOnly) {
      setNameOnlySelected(true);
      setAddressDraft('');
      updateProfile({ protectedName: nameDraft.trim(), addressAs: '' });
    } else {
      setNameOnlySelected(false);
      setAddressDraft(presetValue);
      updateProfile({ protectedName: nameDraft.trim(), addressAs: presetValue });
    }
    setSavedFlag(true);
    onSaved?.();
  };

  const handleSaveProfile = () => {
    triggerLightHaptic();
    updateProfile({
      protectedName: nameDraft.trim(),
      addressAs: nameOnlySelected ? '' : addressDraft.trim(),
    });
    updateSettings({ profileSetupCompleted: true, needsIdentitySetup: false });
    setSavedFlag(true);
    onSaved?.();
  };

  const previewName = getDisplayName(settings.language);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: radius.card,
          padding: compact ? 14 : 18,
        },
      ]}
    >
      <Text style={[styles.heading, { color: colors.ink }, font('semibold', settings.language)]}>
        {t('askAddressAs', { lang: settings.language })}
      </Text>
      <Text style={[styles.sub, { color: colors.muted }, font('body', settings.language)]}>
        {isHi
          ? `परिवार को जाने वाले अलर्ट में नाम दिखेगा: "${previewName}"`
          : `Family alerts will refer to: "${previewName}"`}
      </Text>

      {listeningState !== 'idle' && (
        <View style={styles.listeningRow}>
          <ListeningOrb
            state={listeningState}
            level={listeningLevel}
            language={settings.language}
            size="compact"
          />
        </View>
      )}

      <TextInput
        testID="profile-protected-name-input"
        style={[
          styles.input,
          {
            backgroundColor: colors.bg,
            color: colors.ink,
            borderColor: colors.hairline,
            borderRadius: radius.input,
          },
          font('body', settings.language),
        ]}
        value={nameDraft}
        onChangeText={(val) => {
          setNameDraft(val);
          setSavedFlag(false);
        }}
        placeholder={isHi ? 'आपका नाम (जैसे रमेश / कविता)' : 'Your name (e.g. Ramesh / Kavita)'}
        placeholderTextColor={colors.muted}
      />

      <View style={styles.chipGrid}>
        {ADDRESS_AS_PRESETS.map((preset) => {
          const active = preset.isNameOnly
            ? nameOnlySelected
            : !nameOnlySelected && addressDraft.trim() === preset.value;
          return (
            <Pressable
              key={preset.labelEn}
              accessibilityRole="button"
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.ink : colors.bg,
                  borderColor: active ? colors.ink : colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => handleSelectPreset(preset.value, preset.isNameOnly)}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? colors.onInk : colors.ink },
                  font('medium', settings.language),
                ]}
              >
                {isHi ? preset.labelHi : preset.labelEn}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!nameOnlySelected && (
        <TextInput
          testID="profile-address-as-input"
          style={[
            styles.input,
            {
              backgroundColor: colors.bg,
              color: colors.ink,
              borderColor: colors.hairline,
              borderRadius: radius.input,
            },
            font('body', settings.language),
          ]}
          value={addressDraft}
          onChangeText={(val) => {
            setAddressDraft(val);
            setSavedFlag(false);
          }}
          placeholder={isHi ? 'या कोई अन्य संबोधन लिखें...' : 'Or type custom family name...'}
          placeholderTextColor={colors.muted}
        />
      )}

      {!compact && (
        <Pressable
          accessibilityRole="button"
          style={[styles.savePill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
          onPress={handleSaveProfile}
        >
          <Text style={[styles.saveText, { color: colors.onInk }, font('semibold', settings.language)]}>
            {savedFlag
              ? isHi
                ? 'नाम सेव हो गया ✓'
                : 'Profile saved ✓'
              : isHi
                ? 'नाम सेव करें'
                : 'Save profile'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, gap: 10 },
  heading: { fontSize: 16, lineHeight: 22 },
  sub: { fontSize: 13, lineHeight: 19 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  listeningRow: { paddingVertical: 6, alignItems: 'flex-start' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, lineHeight: 18 },
  savePill: { paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  saveText: { fontSize: 14 },
});
