import type { AppLanguage } from '../types/pause';

export type PermissionStatusSummary = {
  mic: boolean;
  phoneState: boolean;
  notifications: boolean;
  contacts: boolean;
};

async function checkBrowserMicPermission(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      return status.state !== 'denied';
    }
  } catch {
    // Safari / Firefox may reject microphone query cleanly.
  }
  return true;
}

export async function checkAllPermissions(): Promise<PermissionStatusSummary> {
  const mic = await checkBrowserMicPermission();
  return {
    mic,
    phoneState: true,
    notifications: true,
    contacts: true,
  };
}

export async function requestAllPermissions(
  _language: AppLanguage,
  _speakExplanations: boolean
): Promise<PermissionStatusSummary> {
  const mic = await checkBrowserMicPermission();
  return {
    mic,
    phoneState: true,
    notifications: true,
    contacts: true,
  };
}

export async function requestContactsPermissionOnly(): Promise<boolean> {
  return true;
}

export async function requestAllPermissionsWithVoice(
  language: AppLanguage
): Promise<PermissionStatusSummary> {
  return requestAllPermissions(language, false);
}
