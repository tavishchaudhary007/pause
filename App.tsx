import React from 'react';
import { useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ShareIntentProvider } from 'expo-share-intent';
import { PauseProvider, usePause } from './src/context/PauseContext';
import { usePauseFonts } from './src/theme/usePauseFonts';
import { ModeSelectionScreen } from './src/ui/shared/ModeSelectionScreen';
import { SimpleRouter } from './src/ui/simple/SimpleRouter';
import { StandardRouter } from './src/ui/standard/StandardRouter';

function PauseRoot() {
  const { settings } = usePause();
  const colorScheme = useColorScheme();
  usePauseFonts();

  const statusStyle = colorScheme === 'dark' ? 'light' : 'dark';

  return (
    <>
      <StatusBar style={statusStyle} />
      {!settings.modeSelectedOnce ? (
        <ModeSelectionScreen />
      ) : settings.uiMode === 'standard' ? (
        <StandardRouter />
      ) : (
        <SimpleRouter />
      )}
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
