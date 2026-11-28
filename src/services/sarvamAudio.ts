import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio';
import { SARVAM_CHUNK_CONFIG } from '../engine/modeHelpers';

/**
 * 16 kHz mono recording preset for ~5-second transient Sarvam STT chunks.
 */
export const SARVAM_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: SARVAM_CHUNK_CONFIG.sampleRateHz,
  numberOfChannels: SARVAM_CHUNK_CONFIG.channels,
  bitRate: 32000,
  directory: 'cache',
  android: {
    extension: '.m4a',
    sampleRate: SARVAM_CHUNK_CONFIG.sampleRateHz,
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
    audioSource: 'voice_recognition',
  },
  ios: {
    extension: '.m4a',
    sampleRate: SARVAM_CHUNK_CONFIG.sampleRateHz,
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};
