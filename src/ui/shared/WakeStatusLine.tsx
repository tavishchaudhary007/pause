import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePause } from '../../hooks/usePause';
import { usePauseTheme } from '../../theme/pauseTheme';

/**
 * Home mic feedback: the 8-second "Didn't catch that" hint, and in dev builds only a
 * "Mic level / Heard" line so a flat (closed) mic is visible at a glance.
 */
export function WakeStatusLine() {
  const { settings, isListeningMic, wakeDebug, wakeNoSpeechHint, liveSession } = usePause();
  const { colors, font } = usePauseTheme();
  if (liveSession) return null;
  const isHi = settings.language === 'hi';
  const lang = isHi ? 'hi' : 'en';
  const bars = Math.round(wakeDebug.level * 5);
  const meter = '▮'.repeat(bars) + '▯'.repeat(5 - bars);

  return (
    <View style={styles.wrap}>
      {wakeNoSpeechHint ? (
        <Text style={[styles.hint, { color: colors.ink }, font('body', lang)]}>
          {isHi ? 'सुनाई नहीं दिया। शुरू करने के लिए माइक दबाएं।' : "Didn't catch that. Tap the mic to start."}
        </Text>
      ) : null}
      {__DEV__ && isListeningMic ? (
        <Text style={[styles.dev, { color: colors.muted }]} numberOfLines={2}>
          {`Mic level: ${meter}  Heard: ${wakeDebug.heard || '—'}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, alignItems: 'center', marginTop: 6 },
  hint: { fontSize: 17, textAlign: 'center' },
  dev: { fontSize: 12, fontFamily: 'monospace', textAlign: 'center' },
});
