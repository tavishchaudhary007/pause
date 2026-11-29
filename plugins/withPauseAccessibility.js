const {
  AndroidConfig,
  withAndroidManifest,
} = require('@expo/config-plugins');

const REQUIRED_PERMISSIONS = [
  'android.permission.RECORD_AUDIO',
  'android.permission.READ_PHONE_STATE',
  'android.permission.READ_CONTACTS',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
];

function upsertService(application, serviceEntry) {
  if (!Array.isArray(application.service)) {
    application.service = [];
  }
  const targetName = serviceEntry.$['android:name'];
  const existingIndex = application.service.findIndex(
    (s) => s && s.$ && s.$['android:name'] === targetName
  );
  if (existingIndex >= 0) {
    application.service[existingIndex] = serviceEntry;
  } else {
    application.service.push(serviceEntry);
  }
}

/**
 * Adds the permissions and the CallScreeningService entry used by Pause.
 *
 * The accessibility service itself is declared in
 * modules/pause-audio/android/src/main/AndroidManifest.xml so it always merges
 * into the app from the local Expo module, even if prebuild is not re-run.
 */
function withPauseAccessibility(config) {
  let nextConfig = AndroidConfig.Permissions.withPermissions(config, REQUIRED_PERMISSIONS);

  nextConfig = withAndroidManifest(nextConfig, (mod) => {
    const mainApp = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);

    upsertService(mainApp, {
      $: {
        'android:name': 'com.pause.guardian.audio.PauseCallScreeningService',
        'android:label': '@string/app_name',
        'android:permission': 'android.permission.BIND_SCREENING_SERVICE',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            {
              $: { 'android:name': 'android.telecom.CallScreeningService' },
            },
          ],
        },
      ],
    });

    return mod;
  });

  return nextConfig;
}

module.exports = withPauseAccessibility;
