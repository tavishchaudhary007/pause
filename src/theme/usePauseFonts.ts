import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { setPauseFontsReady } from './pauseTheme';

/**
 * Loads bundled @expo-google-fonts typefaces cleanly on startup when ExpoFontLoader
 * is compiled into the binary (or on web); falls back silently on older Dev Client APKs.
 */
export function usePauseFonts(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const loadAll = async () => {
      try {
        if (Platform.OS !== 'web') {
          const nativeFontLoader = requireOptionalNativeModule('ExpoFontLoader');
          if (!nativeFontLoader) {
            setPauseFontsReady(false);
            if (active) setReady(true);
            return;
          }
        }

        // Lazy-require so older Dev Client binaries without ExpoFontLoader do not crash at import.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Font = require('expo-font') as typeof import('expo-font');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const instrumentSerif = require('@expo-google-fonts/instrument-serif');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const geist = require('@expo-google-fonts/geist');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const dmSans = require('@expo-google-fonts/dm-sans');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mukta = require('@expo-google-fonts/mukta');

        await Font.loadAsync({
          InstrumentSerif_400Regular: instrumentSerif.InstrumentSerif_400Regular,
          InstrumentSerif_400Regular_Italic: instrumentSerif.InstrumentSerif_400Regular_Italic,
          Geist_400Regular: geist.Geist_400Regular,
          Geist_500Medium: geist.Geist_500Medium,
          Geist_600SemiBold: geist.Geist_600SemiBold,
          Geist_700Bold: geist.Geist_700Bold,
          DMSans_400Regular: dmSans.DMSans_400Regular,
          DMSans_500Medium: dmSans.DMSans_500Medium,
          Mukta_400Regular: mukta.Mukta_400Regular,
          Mukta_500Medium: mukta.Mukta_500Medium,
          Mukta_600SemiBold: mukta.Mukta_600SemiBold,
          Mukta_700Bold: mukta.Mukta_700Bold,
        });
        setPauseFontsReady(true);
      } catch {
        setPauseFontsReady(false);
      } finally {
        if (active) setReady(true);
      }
    };

    void loadAll();
    return () => {
      active = false;
    };
  }, []);

  return ready;
}
