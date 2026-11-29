import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from './src/services/shareIntent';
import { WEB_ROUTE_EVENT, getCurrentWebPath } from './src/services/webRoute';
import { PauseProvider, usePause } from './src/context/PauseContext';
import { usePauseFonts } from './src/theme/usePauseFonts';
import { ModeSelectionScreen } from './src/ui/shared/ModeSelectionScreen';
import { SimpleRouter } from './src/ui/simple/SimpleRouter';
import { StandardRouter } from './src/ui/standard/StandardRouter';
import { WebCallRoomScreen } from './src/ui/web/WebCallRoomScreen';
import { WebFamilyPortal } from './src/ui/web/WebFamilyPortal';

function PauseRoot() {
  const { settings } = usePause();
  const colorScheme = useColorScheme();
  const { width, height } = useWindowDimensions();
  const [webPath, setWebPath] = useState<string>(() => getCurrentWebPath());
  usePauseFonts();

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'pause-hide-scrollbars';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      * { scrollbar-width: none; -ms-overflow-style: none; }
      *::-webkit-scrollbar { display: none; width: 0; height: 0; }
    `;
    document.head.appendChild(style);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const syncPath = () => setWebPath(getCurrentWebPath());
    window.addEventListener('popstate', syncPath);
    window.addEventListener(WEB_ROUTE_EVENT, syncPath);
    return () => {
      window.removeEventListener('popstate', syncPath);
      window.removeEventListener(WEB_ROUTE_EVENT, syncPath);
    };
  }, []);

  const statusStyle = colorScheme === 'dark' ? 'light' : 'dark';
  const isDesktopWebFrame = Platform.OS === 'web' && width >= 520;
  const webBackdropColor = colorScheme === 'dark' ? '#111110' : '#EAE7E0';

  const isDirectFamily = Platform.OS === 'web' && webPath.startsWith('/family');
  const isDirectCall = Platform.OS === 'web' && webPath.startsWith('/call');

  const content = isDirectFamily ? (
    <WebFamilyPortal />
  ) : isDirectCall ? (
    <WebCallRoomScreen />
  ) : !settings.modeSelectedOnce ? (
    <ModeSelectionScreen />
  ) : settings.uiMode === 'standard' ? (
    <StandardRouter />
  ) : (
    <SimpleRouter />
  );

  if (Platform.OS === 'web') {
    return (
      <View
        style={[
          styles.webShell,
          { backgroundColor: webBackdropColor },
          isDesktopWebFrame ? styles.webShellDesktop : null,
        ]}
      >
        <StatusBar style={statusStyle} />
        <View
          style={[
            styles.webPhoneFrame,
            isDesktopWebFrame
              ? [
                  styles.webPhoneFrameDesktop,
                  { height: Math.max(620, Math.min(height - 32, 880)) },
                ]
              : styles.webPhoneFrameMobile,
          ]}
        >
          {content}
        </View>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={statusStyle} />
      {content}
    </>
  );
}

export default function App() {
  return (
    <ShareIntentProvider>
      <PauseProvider>
        <PauseRoot />
      </PauseProvider>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  webShell: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  webShellDesktop: {
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 430,
    overflow: 'hidden',
  },
  webPhoneFrameDesktop: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(18, 18, 17, 0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.14,
    shadowRadius: 32,
  },
  webPhoneFrameMobile: {
    flex: 1,
  },
});
