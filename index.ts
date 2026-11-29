import './src/services/registerOverlayTask';
import { registerRootComponent } from 'expo';
import App from './App';
import { registerFirebaseBackgroundHandler } from './src/services/firebaseBackground';

registerFirebaseBackgroundHandler();
registerRootComponent(App);
