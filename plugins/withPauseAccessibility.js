const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withStringsXml,
} = require('@expo/config-plugins');

const ACCESSIBILITY_DESCRIPTION =
  'Pause listens to speakerphone calls to warn you about scams. No audio is stored.';

const ACCESSIBILITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault"
    android:canRetrieveWindowContent="false"
    android:description="@string/pause_accessibility_description"
    android:notificationTimeout="100" />
`;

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
 * Configures AndroidManifest.xml and XML resources for PauseAccessibilityService
 * and PauseCallScreeningService without breaking static config plugin validation.
 */
function withPauseAccessibility(config) {
  let nextConfig = AndroidConfig.Permissions.withPermissions(config, REQUIRED_PERMISSIONS);

  nextConfig = withStringsXml(nextConfig, (mod) => {
    mod.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: { name: 'pause_accessibility_description', translatable: 'false' },
          _: ACCESSIBILITY_DESCRIPTION,
        },
      ],
      mod.modResults
    );
    return mod;
  });

  nextConfig = withDangerousMod(nextConfig, [
    'android',
    async (mod) => {
      const xmlDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, 'accessibility_service_config.xml'), ACCESSIBILITY_XML, 'utf8');
      return mod;
    },
  ]);

  nextConfig = withAndroidManifest(nextConfig, (mod) => {
    const mainApp = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);

    upsertService(mainApp, {
      $: {
        'android:name': 'com.pause.guardian.audio.PauseAccessibilityService',
        'android:label': '@string/app_name',
        'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: [
            {
              $: { 'android:name': 'android.accessibilityservice.AccessibilityService' },
            },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/accessibility_service_config',
          },
        },
      ],
    });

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
