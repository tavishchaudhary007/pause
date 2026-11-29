function tryWebVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore when blocked by browser autoplay/gesture policies.
  }
}

export function triggerLightHaptic(): void {
  tryWebVibrate(15);
}

export function triggerDoubleLightHaptic(): void {
  tryWebVibrate([12, 70, 12]);
}

export function triggerDangerHaptic(): void {
  tryWebVibrate([120, 60, 180]);
}

export function vibratePattern(pattern: number[]): void {
  tryWebVibrate(pattern);
}
