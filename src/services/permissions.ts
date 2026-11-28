import { PermissionsAndroid, Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { getPrompts } from '../i18n/strings';
import { speakCalmly } from './speechService';
import type { AppLanguage } from '../types/pause';

export type PermissionStatusSummary = {
  mic: boolean;
  phoneState: boolean;
  notifications: boolean;
  contacts: boolean;
};

export async function checkAllPermissions(): Promise<PermissionStatusSummary> {
  const micPerm = await ExpoSpeechRecognitionModule.getPermissionsAsync();
  if (Platform.OS !== 'android') {
    return { mic: micPerm.granted, phoneState: true, notifications: true, contacts: true };
  }

  const phoneState = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE
  );
  const contacts = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_CONTACTS
  );
  const notifications =
    Platform.Version >= 33
      ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
      : true;

  return {
    mic: micPerm.granted,
    phoneState,
    notifications,
    contacts,
  };
}

/**
 * Requests mic, phone state, contacts, and notification permissions.
 * When speakExplanations is true (Simple mode), explains each permission aloud first.
 */
export async function requestAllPermissions(
  language: AppLanguage,
  speakExplanations: boolean
): Promise<PermissionStatusSummary> {
  const prompts = getPrompts(language);
  const current = await checkAllPermissions();

  let micGranted = current.mic;
  if (!micGranted) {
    if (speakExplanations) {
      await speakCalmly(prompts.permMic, language);
    }
    const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    micGranted = res.granted;
  }

  let phoneGranted = current.phoneState;
  if (Platform.OS === 'android' && !phoneGranted) {
    if (speakExplanations) {
      await speakCalmly(prompts.permPhone, language);
    }
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE);
    phoneGranted = res === PermissionsAndroid.RESULTS.GRANTED;
  }

  let notifGranted = current.notifications;
  if (Platform.OS === 'android' && Platform.Version >= 33 && !notifGranted) {
    if (speakExplanations) {
      await speakCalmly(prompts.permNotif, language);
    }
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
    notifGranted = res === PermissionsAndroid.RESULTS.GRANTED;
  }

  let contactsGranted = current.contacts;
  if (Platform.OS === 'android' && !contactsGranted) {
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
    contactsGranted = res === PermissionsAndroid.RESULTS.GRANTED;
  }

  return {
    mic: micGranted,
    phoneState: phoneGranted,
    notifications: notifGranted,
    contacts: contactsGranted,
  };
}

export async function requestContactsPermissionOnly(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
  if (already) return true;
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

/**
 * Explains each Android permission aloud in simple Hindi (or saved language) BEFORE requesting it.
 */
export async function requestAllPermissionsWithVoice(
  language: AppLanguage
): Promise<PermissionStatusSummary> {
  return requestAllPermissions(language, true);
}
