/**
 * Central application identity and wake-word configuration for Pause.
 * Keep the app name and wake-word variants here as the single source of truth.
 */
const envWorkerUrl =
  typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_WORKER_URL : undefined;

export const APP_CONFIG = {
  APP_NAME: 'Pause',
  APP_TAGLINE: 'A calm voice before you pay.',
  APP_PACKAGE: 'com.pause.guardian',
  APP_SCHEME: 'pause',
  CYBERCRIME_HELPLINE_NUMBER: '1930',
  CYBERCRIME_PORTAL_URL: 'https://cybercrime.gov.in',
  // Gemini and Sarvam keys live on the Cloudflare Worker (web and app). If it is
  // unreachable, analysis falls back to local rules and web STT to browser speech.
  DEFAULT_WORKER_URL: (envWorkerUrl ?? 'https://pause-guardian-worker.tavishchoudhary344.workers.dev').trim(),
  TRANSCRIPT_RETENTION_MS: 24 * 60 * 60 * 1000,
} as const;

export const WAKE_WORD = {
  PRIMARY: 'Pause',
  VARIANTS: ['pause', 'paus', 'pauz', 'pose', 'पॉज़', 'पॉज'],
} as const;
