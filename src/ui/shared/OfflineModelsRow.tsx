import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ensureVoskModelsReady, type VoskModelsStatus } from '../../../modules/pause-audio';
import { usePauseTheme } from '../../theme/pauseTheme';

/**
 * Android only: shows whether the offline Vosk models are installed, offers a
 * download, and labels real-call transcription as experimental.
 */
export function OfflineModelsRow({ isHi }: { isHi: boolean }) {
  const { colors, radius, font } = usePauseTheme();
  const [status, setStatus] = useState<VoskModelsStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    setBusy(true);
    try {
      // Also starts the download when the APK has no bundled models.
      setStatus(await ensureVoskModelsReady());
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'android') void check();
  }, [check]);

  if (Platform.OS !== 'android') return null;

  const lang = isHi ? 'hi' : 'en';
  const line = (ok: boolean | undefined, hi: string, en: string) =>
    `${ok ? '✓' : '✗'} ${isHi ? hi : en}`;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.badge, { color: colors.ink, borderColor: colors.hairline }, font('body', lang)]}>
        {isHi ? 'असली कॉल पर: प्रयोगात्मक' : 'Experimental on real calls'}
      </Text>
      <Text style={[styles.status, { color: colors.muted }, font('body', lang)]}>
        {busy
          ? isHi
            ? 'ऑफ़लाइन मॉडल जाँच/डाउनलोड हो रहे हैं…'
            : 'Checking / downloading offline models…'
          : `${line(status?.hiReady, 'ऑफ़लाइन हिंदी मॉडल', 'Offline Hindi model')}   ${line(
              status?.enInReady,
              'ऑफ़लाइन English मॉडल',
              'Offline English model'
            )}`}
      </Text>
      {!busy && status && !(status.hiReady && status.enInReady) ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void check()}
          style={[styles.button, { borderColor: colors.ink, borderRadius: radius.input }]}
        >
          <Text style={[{ color: colors.ink }, font('body', lang)]}>
            {isHi ? 'ऑफ़लाइन मॉडल डाउनलोड करें' : 'Download offline models'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, paddingVertical: 6 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, fontSize: 13 },
  status: { fontSize: 14 },
  button: { alignSelf: 'flex-start', borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
});
