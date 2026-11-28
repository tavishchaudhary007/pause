export { setAudioModeAsync, useAudioRecorder, type AudioRecorder } from 'expo-audio';
export {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
  type ExpoSpeechRecognitionErrorCode,
} from 'expo-speech-recognition';

export function isWebSpeechRecognitionSupported(): boolean {
  return false;
}
