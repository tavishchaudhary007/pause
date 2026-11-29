import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

/**
 * Light tactile confirmation on routine button taps and navigation controls.
 */
export function triggerLightHaptic(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Non-fatal on devices/simulators without a haptic motor.
  }
}

/**
 * Two quick light taps used to confirm that listening has stopped.
 */
export function triggerDoubleLightHaptic(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTimeout(() => {
      try {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {}
    }, Platform.OS === 'web' ? 90 : 110);
  } catch {
    // Non-fatal on devices/simulators without a haptic motor.
  }
}

/**
 * Distinct strong haptic pulse reserved strictly for red-tier danger states (risk >= 70).
 */
export function triggerDangerHaptic(): void {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // Non-fatal on devices/simulators without a haptic motor.
  }
}

/**
 * Plays a multi-step vibration cadence (e.g. long-short-long cheek warning during earpiece calls).
 */
export function vibratePattern(pattern: number[]): void {
  try {
    Vibration.vibrate(pattern);
  } catch {
    // Ignore on platforms without a vibrator.
  }
}
