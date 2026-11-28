import * as Haptics from 'expo-haptics';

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
 * Distinct strong haptic pulse reserved strictly for red-tier danger states (risk >= 70).
 */
export function triggerDangerHaptic(): void {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // Non-fatal on devices/simulators without a haptic motor.
  }
}
