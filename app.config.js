const fs = require('fs');
const path = require('path');

/**
 * Dynamic Expo config that activates @react-native-firebase plugins
 * automatically when google-services.json is placed in the project root.
 */
module.exports = ({ config }) => {
  const hasGoogleServices = fs.existsSync(path.join(__dirname, 'google-services.json'));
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
      ...(hasGoogleServices ? { googleServicesFile: './google-services.json' } : {}),
    },
    plugins,
  };
};
