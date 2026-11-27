import { PermissionsAndroid, Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { getPrompts } from '../i18n/strings';
import { speakCalmly } from './speechService';
import type { AppLanguage } from '../types/pause';

export type PermissionStatusSummary = {
  mic: boolean;
  phoneState: boolean;
  notifications: boolean;
};

export async function checkAllPermissions(): Promise<PermissionStatusSummary> {
  const micPerm = await ExpoSpeechRecognitionModule.getPermissionsAsync();
  if (Platform.OS !== 'android') {
    return { mic: micPerm.granted, phoneState: true, notifications: true };
  }

  const phoneState = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE
  );
  const notifications =
    Platform.Version >= 33
      ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
      : true;

  return {
    mic: micPerm.granted,
    phoneState,
    notifications,
  };
}

/**
 * Explains each Android permission aloud in simple Hindi (or saved language) BEFORE requesting it.
 */
export async function requestAllPermissionsWithVoice(
  language: AppLanguage
): Promise<PermissionStatusSummary> {
  const prompts = getPrompts(language);
  const current = await checkAllPermissions();

  let micGranted = current.mic;
  if (!micGranted) {
    await speakCalmly(prompts.permMic, language);
    const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    micGranted = res.granted;
  }

  let phoneGranted = current.phoneState;
  if (Platform.OS === 'android' && !phoneGranted) {
    await speakCalmly(prompts.permPhone, language);
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    phoneGranted = res === PermissionsAndroid.RESULTS.GRANTED;
  }

  let notifGranted = current.notifications;
  if (Platform.OS === 'android' && Platform.Version >= 33 && !notifGranted) {
    await speakCalmly(prompts.permNotif, language);
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
    notifGranted = res === PermissionsAndroid.RESULTS.GRANTED;
  }

  return {
    mic: micGranted,
    phoneState: phoneGranted,
    notifications: notifGranted,
  };
}
