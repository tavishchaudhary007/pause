import { useEffect, useState } from 'react';
import { Dimensions, Platform, StatusBar } from 'react-native';

export type SystemInsets = {
  top: number;
  bottom: number;
};

const ANDROID_EDGE_NAV_BAR_DP = 56;

function measureSystemInsets(): SystemInsets {
  if (Platform.OS === 'web') {
    return { top: 12, bottom: 12 };
  }
  if (Platform.OS === 'ios') {
    return { top: 48, bottom: 24 };
  }
  if (Platform.OS !== 'android') {
    return { top: 24, bottom: 16 };
  }

  const screenH = Dimensions.get('screen').height;
  const windowH = Dimensions.get('window').height;
  const statusH = Math.max(StatusBar.currentHeight ?? 28, 24);
  const systemChromeDiff = screenH - windowH;

  // When Android draws edge-to-edge under the transparent navigation bar, window.height
  // includes the nav bar region (screenH - windowH is small / <= statusBar + slop).
  const isEdgeToEdgeBottom = systemChromeDiff <= statusH + 24;

  return {
    top: statusH,
    bottom: isEdgeToEdgeBottom ? ANDROID_EDGE_NAV_BAR_DP : 0,
  };
}

/**
 * Computes safe top and bottom system bar clearance without requiring a native
 * rebuild if react-native-safe-area-context is not yet linked.
 */
export function useSystemInsets(): SystemInsets {
  const [insets, setInsets] = useState<SystemInsets>(() => measureSystemInsets());

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', () => {
      setInsets(measureSystemInsets());
    });
    return () => {
      sub.remove();
    };
  }, []);

  return insets;
}
