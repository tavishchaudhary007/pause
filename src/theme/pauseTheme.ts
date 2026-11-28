import { useSyncExternalStore } from 'react';
import { useColorScheme, type TextStyle } from 'react-native';
import type { AppLanguage } from '../types/pause';

export type PausePalette = {
  isDark: boolean;
  bg: string;
  surface: string;
  ink: string;
  onInk: string;
  muted: string;
  hairline: string;
  safe: string;
  safeSoft: string;
  safeText: string;
  careful: string;
  carefulSoft: string;
  carefulText: string;
  danger: string;
  dangerBg: string;
  dangerSoft: string;
  dangerText: string;
  onDanger: string;
};

export const LIGHT_PALETTE: PausePalette = {
  isDark: false,
  bg: '#F7F5F0',
  surface: '#FFFFFF',
  ink: '#1A1A18',
  onInk: '#F7F5F0',
  muted: '#6E6B64',
  hairline: '#E7E3DA',
  safe: '#1F5C45',
  safeSoft: '#ECF4F0',
  safeText: '#164533',
  careful: '#B7791F',
  carefulSoft: '#FBF3E4',
  carefulText: '#7D5111',
  danger: '#B42318',
  dangerBg: '#FBEDEB',
  dangerSoft: '#F8DFDC',
  dangerText: '#891910',
  onDanger: '#F7F5F0',
};

export const DARK_PALETTE: PausePalette = {
  isDark: true,
  bg: '#121211',
  surface: '#1C1C1A',
  ink: '#F2EFE8',
  onInk: '#121211',
  muted: '#9A968D',
  hairline: '#2A2926',
  safe: '#4AA880',
  safeSoft: '#162720',
  safeText: '#9BD6BA',
  careful: '#E0A13B',
  carefulSoft: '#282013',
  carefulText: '#F0CA82',
  danger: '#E2584D',
  dangerBg: '#271413',
  dangerSoft: '#351B19',
  dangerText: '#F5ACA6',
  onDanger: '#F7F5F0',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  screen: 24,
  lg: 24,
  xl: 32,
  xxl: 40,
  section: 32,
} as const;

export const RADIUS = {
  input: 14,
  card: 20,
  pill: 999,
} as const;

export const SUBTLE_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.04,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 1,
} as const;

export const TYPE_SCALE = {
  standard: {
    display: { fontSize: 34, lineHeight: 42, letterSpacing: -0.5 },
    title: { fontSize: 22, lineHeight: 31 },
    body: { fontSize: 16, lineHeight: 22.4 },
    caption: { fontSize: 13, lineHeight: 18.2 },
  },
  simple: {
    display: { fontSize: 44, lineHeight: 54, letterSpacing: -0.5 },
    body: { fontSize: 24, lineHeight: 33.6 },
    button: { fontSize: 26, lineHeight: 34 },
    caption: { fontSize: 18, lineHeight: 25 },
  },
} as const;

export const FONT_NAMES = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  uiRegular: 'Geist_400Regular',
  uiMedium: 'Geist_500Medium',
  uiSemiBold: 'Geist_600SemiBold',
  uiBold: 'Geist_700Bold',
  uiFallbackRegular: 'DMSans_400Regular',
  uiFallbackMedium: 'DMSans_500Medium',
  hiRegular: 'Mukta_400Regular',
  hiMedium: 'Mukta_500Medium',
  hiSemiBold: 'Mukta_600SemiBold',
  hiBold: 'Mukta_700Bold',
} as const;

let fontsReadyFlag = false;
const listeners = new Set<() => void>();

export function setPauseFontsReady(ready: boolean): void {
  if (fontsReadyFlag === ready) return;
  fontsReadyFlag = ready;
  listeners.forEach((fn) => fn());
}

export function subscribePauseFontsReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function arePauseFontsReady(): boolean {
  return fontsReadyFlag;
}

export type FontRole = 'wordmark' | 'serif' | 'serifItalic' | 'body' | 'medium' | 'semibold' | 'bold' | 'digits';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function getPauseFontStyle(
  role: FontRole,
  language: AppLanguage,
  options?: { loaded?: boolean; sampleText?: string }
): TextStyle {
  const loaded = options?.loaded ?? fontsReadyFlag;
  const isHindiText = options?.sampleText
    ? DEVANAGARI_RE.test(options.sampleText)
    : language === 'hi';

  if (role === 'digits') {
    return {
      fontFamily: loaded ? FONT_NAMES.uiSemiBold : undefined,
      fontVariant: ['tabular-nums'],
    };
  }

  if (role === 'wordmark') {
    return {
      fontFamily: loaded ? FONT_NAMES.serif : 'serif',
    };
  }

  if (!loaded) {
    if (role === 'serif' || role === 'serifItalic') {
      return isHindiText ? { fontWeight: '600' } : { fontFamily: 'serif' };
    }
    return {};
  }

  if (isHindiText) {
    switch (role) {
      case 'serif':
      case 'serifItalic':
      case 'bold':
        return { fontFamily: FONT_NAMES.hiBold };
      case 'semibold':
        return { fontFamily: FONT_NAMES.hiSemiBold };
      case 'medium':
        return { fontFamily: FONT_NAMES.hiMedium };
      case 'body':
      default:
        return { fontFamily: FONT_NAMES.hiRegular };
    }
  }

  switch (role) {
    case 'serif':
      return { fontFamily: FONT_NAMES.serif };
    case 'serifItalic':
      return { fontFamily: FONT_NAMES.serifItalic };
    case 'bold':
      return { fontFamily: FONT_NAMES.uiBold };
    case 'semibold':
      return { fontFamily: FONT_NAMES.uiSemiBold };
    case 'medium':
      return { fontFamily: FONT_NAMES.uiMedium };
    case 'body':
    default:
      return { fontFamily: FONT_NAMES.uiRegular };
  }
}

export type RiskVisual = {
  tier: 'safe' | 'careful' | 'danger';
  color: string;
  softBg: string;
  text: string;
  labelEn: string;
  labelHi: string;
};

export function getRiskVisual(score: number, colors: PausePalette): RiskVisual {
  if (score >= 70) {
    return {
      tier: 'danger',
      color: colors.danger,
      softBg: colors.dangerSoft,
      text: colors.dangerText,
      labelEn: 'Likely scam',
      labelHi: 'संभावित धोखाधड़ी',
    };
  }
  if (score >= 40) {
    return {
      tier: 'careful',
      color: colors.careful,
      softBg: colors.carefulSoft,
      text: colors.carefulText,
      labelEn: 'Careful',
      labelHi: 'सावधान',
    };
  }
  return {
    tier: 'safe',
    color: colors.safe,
    softBg: colors.safeSoft,
    text: colors.safeText,
    labelEn: 'Safe',
    labelHi: 'सुरक्षित',
  };
}

export type PauseTheme = {
  isDark: boolean;
  colors: PausePalette;
  spacing: typeof SPACING;
  radius: typeof RADIUS;
  type: typeof TYPE_SCALE;
  shadow: typeof SUBTLE_SHADOW;
  fontsLoaded: boolean;
  font: (role: FontRole, language: AppLanguage, sampleText?: string) => TextStyle;
};

export function usePauseTheme(): PauseTheme {
  const scheme = useColorScheme();
  const fontsLoaded = useSyncExternalStore(
    subscribePauseFontsReady,
    arePauseFontsReady,
    () => false
  );
  const colors = scheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  return {
    isDark: colors.isDark,
    colors,
    spacing: SPACING,
    radius: RADIUS,
    type: TYPE_SCALE,
    shadow: SUBTLE_SHADOW,
    fontsLoaded,
    font: (role, language, sampleText) =>
      getPauseFontStyle(role, language, { loaded: fontsLoaded, sampleText }),
  };
}
