import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Send } from 'lucide-react-native';
import { usePause } from '../hooks/usePause';
import { usePauseTheme } from '../theme/pauseTheme';

type Props = {
  compact?: boolean;
};

export function WebVoiceFallbackBar({ compact = false }: Props) {
  const {
    settings,
    webSpeechAvailable,
    webVoiceFallbackOpen,
    setWebVoiceFallbackOpen,
    submitTypedVoiceCommand,
    liveSession,
  } = usePause();
  const { colors, radius, font } = usePauseTheme();
  const [draft, setDraft] = useState('');
  const isHi = settings.language === 'hi';

  if (Platform.OS !== 'web') return null;

  if (webSpeechAvailable && !webVoiceFallbackOpen) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setWebVoiceFallbackOpen(true)}
        style={styles.toggleLink}
      >
        <Text style={[styles.toggleLinkText, { color: colors.muted }, font('body', settings.language)]}>
          {isHi ? 'माइक नहीं है? कमांड टाइप करें' : 'No mic? Type voice command instead'}
        </Text>
      </Pressable>
    );
  }

  const handleSend = () => {
    const clean = draft.trim();
    if (!clean) return;
    setDraft('');
    void submitTypedVoiceCommand(clean);
  };

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: radius.card,
          padding: compact ? 12 : 14,
        },
      ]}
    >
      <Text style={[styles.caption, { color: colors.muted }, font('medium', settings.language)]}>
        {webSpeechAvailable
          ? isHi
            ? 'कमांड टाइप करें (उदा. "Pause, suno" या "kaat do")'
            : 'Type voice command (e.g. "Pause, suno" or "kaat do")'
          : isHi
            ? 'ब्राउज़र वॉइस सपोर्ट उपलब्ध नहीं है — नीचे कमांड लिखें:'
            : 'Browser voice input unavailable — type a command below:'}
      </Text>
      <View style={styles.row}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleSend}
          placeholder={
            liveSession
              ? isHi
                ? 'उदा. kaat do या ye asli hai'
                : 'e.g. kaat do or ye asli hai'
              : isHi
                ? 'उदा. Pause, suno'
                : 'e.g. Pause, suno'
          }
          placeholderTextColor={colors.muted}
          style={[
            styles.input,
            {
              backgroundColor: colors.bg,
              color: colors.ink,
              borderColor: colors.hairline,
              borderRadius: radius.input,
            },
            font('body', settings.language, draft),
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send command"
          onPress={handleSend}
          style={[styles.sendBtn, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
        >
          <Send size={16} strokeWidth={1.75} color={colors.onInk} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggleLink: {
    alignSelf: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  toggleLinkText: {
    fontSize: 13,
    lineHeight: 18,
    textDecorationLine: 'underline',
  },
  wrap: {
    borderWidth: 1,
    gap: 8,
    width: '100%',
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
