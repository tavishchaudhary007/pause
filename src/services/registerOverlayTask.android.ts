import { AppRegistry } from 'react-native';

AppRegistry.registerHeadlessTask('PauseOverlayCall', () => require('./overlayCallTask').runOverlayCall);
