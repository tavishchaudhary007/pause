export const SARVAM_RECORDING_OPTIONS = {
  extension: '.webm',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
} as const;
