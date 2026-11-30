import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePause } from '../../hooks/usePause';
import { usePauseTheme } from '../../theme/pauseTheme';

/**
 * Real calls only: the "Experimental on real calls" label, plus the confirmation
 * for a call-audio "Kaat do" / "Ye asli hai" (tap, or say "haan").
 */
export function InCallCommandConfirm() {
  const { liveSession, settings, inCallPendingCommand, confirmInCallCommand, cancelInCallCommand } =
    usePause();
  const { colors, radius, font } = usePauseTheme();
  if (Platform.OS !== 'android' || liveSession?.mode !== 'real') return null;
  const isHi = settings.language === 'hi';
  const lang = isHi ? 'hi' : 'en';
  const label =
    inCallPendingCommand === 'kaat_do'
      ? isHi
        ? 'कॉल काटें?'
        : 'Hang up this call?'
      : isHi
        ? 'इस कॉल को असली मानें?'
        : 'Mark this call as real?';

  return (
    <View style={styles.wrap}>
      <Text style={[styles.badge, { color: colors.muted, borderColor: colors.hairline }, font('body', lang)]}>
        {isHi ? 'असली कॉल पर: प्रयोगात्मक' : 'Experimental on real calls'}
      </Text>
      {inCallPendingCommand ? (
        <View style={[styles.card, { borderColor: colors.ink, borderRadius: radius.input, backgroundColor: colors.bg }]}>
          <Text style={[styles.title, { color: colors.ink }, font('body', lang)]}>
            {label} {isHi ? '(टैप करें या "हाँ" बोलें)' : '(tap, or say "haan")'}
          </Text>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void confirmInCallCommand()}
              style={[styles.btn, { borderColor: colors.ink, borderRadius: radius.input }]}
            >
              <Text style={[{ color: colors.ink }, font('body', lang)]}>{isHi ? 'हाँ' : 'Yes'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={cancelInCallCommand}
              style={[styles.btn, { borderColor: colors.hairline, borderRadius: radius.input }]}
            >
              <Text style={[{ color: colors.ink }, font('body', lang)]}>{isHi ? 'नहीं' : 'No'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginVertical: 6 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, fontSize: 13 },
  card: { borderWidth: 1, padding: 12, gap: 10 },
  title: { fontSize: 17 },
  row: { flexDirection: 'row', gap: 12 },
  btn: { borderWidth: 1, paddingHorizontal: 18, paddingVertical: 10 },
});
