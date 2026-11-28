import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Layers } from 'lucide-react-native';
import { triggerLightHaptic } from '../../../services/haptics';
import { usePauseTheme } from '../../../theme/pauseTheme';
import type { AppLanguage } from '../../../types/pause';
import type { StandardTheme } from '../theme';

type Props = {
  visible: boolean;
  language: AppLanguage;
  theme?: StandardTheme;
  onCancel: () => void;
  onContinue: () => void;
};

export function OverlayExplainModal({
  visible,
  language,
  onCancel,
  onContinue,
}: Props) {
  const { colors, radius, spacing, font } = usePauseTheme();
  const isHi = language === 'hi';

  const titleText = isHi ? 'डायलर के ऊपर छोटा रिस्क बबल' : 'Floating risk bubble over dialer';
  const bodyText = isHi
    ? 'कॉल के दौरान फ़ोन स्क्रीन से हटे बिना लाइव रिस्क स्कोर (जैसे "Safe 12" या "High risk 85") देखने के लिए Android की "Display over other apps" अनुमति ज़रूरी है।'
    : 'To show a quiet, draggable risk pill over your Phone dialer during calls, Android asks for "Display over other apps" permission.';
  const noteText = isHi
    ? 'यह पूरी तरह वैकल्पिक है। इसके बिना भी Pause नोटिफ़िकेशन और ऐप के अंदर पूरी सुरक्षा देता है।'
    : 'Completely optional. Pause works fully without it via notifications and in-app guidance.';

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
          <View style={styles.titleRow}>
            <Layers size={20} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.title, { color: colors.ink }, font('serif', language, titleText)]}>
              {titleText}
            </Text>
          </View>
          <Text style={[styles.body, { color: colors.muted }, font('body', language, bodyText)]}>
            {bodyText}
          </Text>
          <View style={[styles.noteBox, { borderColor: colors.hairline }]}>
            <Text style={[styles.noteText, { color: colors.muted }, font('body', language, noteText)]}>
              {noteText}
            </Text>
          </View>
          <View style={styles.actions}>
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
                {isHi ? 'अभी नहीं' : 'Not now'}
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.btn,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                onContinue();
              }}
            >
              <Text style={[styles.btnText, { color: colors.onInk }, font('semibold', language)]}>
                {isHi ? 'अनुमति दें' : 'Allow in Settings'}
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    flex: 1,
  },
  body: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  noteBox: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  btnText: {
    fontSize: 15,
  },
});
