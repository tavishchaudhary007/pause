import {
  DARK_PALETTE,
  LIGHT_PALETTE,
  getRiskVisual,
  usePauseTheme,
  type PausePalette,
} from '../../theme/pauseTheme';

export type StandardTheme = PausePalette;
export const LIGHT_THEME = LIGHT_PALETTE;
export const DARK_THEME = DARK_PALETTE;

export function useStandardTheme(): PausePalette {
  return usePauseTheme().colors;
}

export function getRiskColor(
  score: number,
  theme: PausePalette
): { bar: string; bg: string; text: string } {
  const v = getRiskVisual(score, theme);
  return { bar: v.color, bg: v.softBg, text: v.text };
}
