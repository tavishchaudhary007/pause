import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { isValidFourDigitPin } from '../../engine/modeHelpers';
import { triggerLightHaptic } from '../../services/haptics';
import { usePauseTheme } from '../../theme/pauseTheme';
import type { AppLanguage } from '../../types/pause';

type Props = {
  visible: boolean;
  mode: 'setup' | 'verify';
  language: AppLanguage;
  dark?: boolean;
  title?: string;
  subtitle?: string;
  onCancel: () => void;
  onSubmit: (pin: string) => boolean;
};

export function PinLockModal({
  visible,
  mode,
  language,
  title,
  subtitle,
  onCancel,
  onSubmit,
}: Props) {
  const { colors, radius, spacing, font } = usePauseTheme();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const isHi = language === 'hi';

  useEffect(() => {
    if (visible) {
      setPin('');
      setConfirmPin('');
      setError('');
    }
  }, [visible]);

  const handleConfirm = () => {
    triggerLightHaptic();
    if (!isValidFourDigitPin(pin)) {
      setError(isHi ? 'कृपया 4 अंकों का PIN दर्ज करें।' : 'Please enter a valid 4-digit PIN.');
      return;
    }
    if (mode === 'setup' && pin !== confirmPin) {
      setError(isHi ? 'दोनों PIN मेल नहीं खाते।' : 'PINs do not match.');
      return;
    }
    const ok = onSubmit(pin);
    if (!ok) {
      setError(isHi ? 'गलत PIN। कृपया फिर से प्रयास करें।' : 'Incorrect PIN. Please try again.');
    }
  };

  const defaultTitle =
    mode === 'setup'
      ? isHi
        ? 'Simple मोड 4-अंकों से लॉक करें'
        : 'Lock Simple Mode with PIN'
      : isHi
        ? '4-अंकों का PIN दर्ज करें'
        : 'Enter 4-Digit PIN';

  const defaultSubtitle =
    mode === 'setup'
      ? isHi
        ? 'परिवार का सदस्य इस PIN से Simple मोड को सुरक्षित रख सकता है।'
        : 'Prevents accidentally switching out of Simple mode.'
      : isHi
        ? 'Simple मोड बदलने या अनलॉक करने के लिए PIN आवश्यक है।'
        : 'A 4-digit PIN is required to switch mode or unlock Simple mode.';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
          ]}
        >
          <View style={styles.titleRow}>
            <Lock size={20} strokeWidth={1.5} color={colors.ink} />
            <Text
              style={[
                styles.title,
                { color: colors.ink },
                font('serif', language, title ?? defaultTitle),
              ]}
            >
              {title ?? defaultTitle}
            </Text>
          </View>
          <Text
            style={[
              styles.subtitle,
              { color: colors.muted },
              font('body', language, subtitle ?? defaultSubtitle),
            ]}
          >
            {subtitle ?? defaultSubtitle}
          </Text>

          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.bg,
                color: colors.ink,
                borderColor: colors.hairline,
                borderRadius: radius.input,
              },
              font('digits', 'en'),
            ]}
            value={pin}
            onChangeText={(val) => {
              setPin(val.replace(/\D/g, '').slice(0, 4));
              setError('');
            }}
            keyboardType="number-pad"
            maxLength={4}
            secureTextEntry
            placeholder="••••"
            placeholderTextColor={colors.muted}
          />

          {mode === 'setup' && (
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.bg,
                  color: colors.ink,
                  borderColor: colors.hairline,
                  borderRadius: radius.input,
                },
                font('digits', 'en'),
              ]}
              value={confirmPin}
              onChangeText={(val) => {
                setConfirmPin(val.replace(/\D/g, '').slice(0, 4));
                setError('');
              }}
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              placeholder={isHi ? 'PIN दोबारा लिखें' : 'Confirm 4-digit PIN'}
              placeholderTextColor={colors.muted}
            />
          )}

          {error ? (
            <Text style={[styles.errorText, { color: colors.danger }, font('medium', language, error)]}>
              {error}
            </Text>
          ) : null}

          <View style={styles.row}>
            <Pressable
              style={[
                styles.btn,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.hairline,
                  borderWidth: 1,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => {
                triggerLightHaptic();
                onCancel();
              }}
            >
              <Text style={[styles.btnText, { color: colors.ink }, font('medium', language)]}>
                {isHi ? 'रद्द करें' : 'Cancel'}
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.btn,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={handleConfirm}
            >
              <Text style={[styles.btnText, { color: colors.onInk }, font('semibold', language)]}>
                {mode === 'setup'
                  ? isHi
                    ? 'लॉक करें'
                    : 'Set PIN'
                  : isHi
                    ? 'सत्यापित करें'
                    : 'Unlock'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18,18,17,0.52)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    borderWidth: 1,
    gap: 14,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    flex: 1,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 22,
    letterSpacing: 8,
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  btn: {
    flex: 1,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnText: {
    fontSize: 15,
  },
});
