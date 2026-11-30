const fs = require('fs');
const path = require('path');

/**
 * Dynamic Expo config that activates @react-native-firebase plugins
 * automatically when google-services.json is placed in the project root.
 */
module.exports = ({ config }) => {
  // EAS builds: google-services.json is git-ignored, so pass it as an EAS file env var
  // named GOOGLE_SERVICES_JSON (Expo push on Android needs Firebase).
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON || path.join(__dirname, 'google-services.json');
  const hasGoogleServices = fs.existsSync(googleServicesFile);
  const basePlugins = (config.plugins || []).filter((entry) => {
    const name = Array.isArray(entry) ? entry[0] : entry;
    return (
      name !== 'expo-share-intent' &&
      name !== 'expo-audio' &&
      name !== '@react-native-firebase/app' &&
      name !== '@react-native-firebase/messaging'
    );
  });

  const plugins = [
    ...basePlugins,
    [
      'expo-audio',
      {
        microphonePermission: 'Pause needs microphone access for voice commands and calls.',
      },
    ],
    [
      'expo-share-intent',
      {
        androidIntentFilters: ['text/*'],
        disableIOS: true,
      },
    ],
  ];

  if (hasGoogleServices) {
    plugins.push('@react-native-firebase/app', '@react-native-firebase/messaging');
  }

  return {
    ...config,
    name: config.name || 'Pause',
    slug: config.slug || 'pause',
    android: {
      ...config.android,
      ...(hasGoogleServices ? { googleServicesFile } : {}),
    },
    plugins,
  };
};
