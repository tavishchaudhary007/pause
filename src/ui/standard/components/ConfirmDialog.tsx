import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { triggerLightHaptic } from '../../../services/haptics';
import { usePauseTheme } from '../../../theme/pauseTheme';
import type { AppLanguage } from '../../../types/pause';
import type { StandardTheme } from '../theme';

type Props = {
  visible: boolean;
  theme?: StandardTheme;
  language?: AppLanguage;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  visible,
  language = 'en',
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  onCancel,
  onConfirm,
}: Props) {
  const { colors, radius, spacing, font } = usePauseTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
          ]}
        >
          <Text
            style={[
              styles.title,
              { color: colors.ink },
              font('serif', language, title),
            ]}
          >
            {title}
          </Text>
          <Text
            style={[
              styles.message,
              { color: colors.muted },
              font('body', language, message),
            ]}
          >
            {message}
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                onCancel();
              }}
              style={[
                styles.btn,
                {
                  borderColor: colors.hairline,
                  borderWidth: 1,
                  backgroundColor: colors.bg,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.ink }, font('medium', language, cancelLabel)]}>
                {cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                onConfirm();
              }}
              style={[
                styles.btn,
                {
                  backgroundColor: destructive ? colors.danger : colors.ink,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  styles.btnText,
                  { color: destructive ? colors.onDanger : colors.onInk },
                  font('semibold', language, confirmLabel),
                ]}
              >
                {confirmLabel}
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
  dialog: {
    borderWidth: 1,
    gap: 12,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
  },
  message: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  btnText: {
    fontSize: 15,
  },
});
