import { useEffect, useRef } from 'react';

export type ExpoSpeechRecognitionErrorCode =
  | 'not-allowed'
  | 'service-not-allowed'
  | 'audio-capture'
  | 'busy'
  | 'no-speech'
  | 'network'
  | 'aborted'
  | 'unknown';

export type SpeechRecognitionStartOptions = {
  lang?: string;
  interimResults?: boolean;
  continuous?: boolean;
  maxAlternatives?: number;
  requiresOnDeviceRecognition?: boolean;
  contextualStrings?: string[];
  volumeChangeEventOptions?: {
    enabled?: boolean;
    intervalMillis?: number;
  };
  androidIntentOptions?: Record<string, unknown>;
};

export type SpeechRecognitionEvents = {
  start: undefined;
  audiostart: undefined;
  audioend: undefined;
  end: undefined;
  volumechange: { value: number };
  result: {
    isFinal: boolean;
    results: Array<{ transcript: string; confidence?: number }>;
  };
  error: {
    error: ExpoSpeechRecognitionErrorCode | string;
    message: string;
    code?: number;
  };
};

type EventName = keyof SpeechRecognitionEvents;
type Listener<K extends EventName> = (event: SpeechRecognitionEvents[K]) => void;

const listenerMap: { [K in EventName]: Set<Listener<K>> } = {
  start: new Set(),
  audiostart: new Set(),
  audioend: new Set(),
  end: new Set(),
  volumechange: new Set(),
  result: new Set(),
  error: new Set(),
};

function emit<K extends EventName>(eventName: K, payload: SpeechRecognitionEvents[K]): void {
  const listeners = listenerMap[eventName];
  listeners.forEach((cb) => {
    try {
      cb(payload);
    } catch {
      // Isolate individual hook errors.
    }
  });
}

type WebSpeechRecognitionAlternative = {
  transcript?: string;
  confidence?: number;
};

type WebSpeechRecognitionResult = {
  isFinal?: boolean;
  0?: WebSpeechRecognitionAlternative;
};

type WebSpeechRecognitionResultEvent = {
  resultIndex?: number;
  results?: ArrayLike<WebSpeechRecognitionResult>;
};

type WebSpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onaudioend: (() => void) | null;
  onresult: ((ev: WebSpeechRecognitionResultEvent) => void) | null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type WebSpeechRecognitionCtor = new () => WebSpeechRecognitionInstance;

function getWebSpeechRecognitionCtor(): WebSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: WebSpeechRecognitionCtor;
    webkitSpeechRecognition?: WebSpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isWebSpeechRecognitionSupported(): boolean {
  return getWebSpeechRecognitionCtor() != null;
}

let activeRecognition: WebSpeechRecognitionInstance | null = null;
let lastSupportedState = true;

export const ExpoSpeechRecognitionModule = {
  isRecognitionAvailable(): boolean {
    return getWebSpeechRecognitionCtor() != null;
  },
  supportsOnDeviceRecognition(): boolean {
    return false;
  },
  getDefaultRecognitionService(): { packageName: string } {
    return {
      packageName: getWebSpeechRecognitionCtor() ? 'web.speech.recognition' : '',
    };
  },
  getSpeechRecognitionServices(): string[] {
    return getWebSpeechRecognitionCtor() ? ['web.speech.recognition'] : [];
  },
  async getSupportedLocales(_opts?: Record<string, unknown>): Promise<{
    installedLocales: string[];
    locales: string[];
  }> {
    return {
      installedLocales: ['hi-IN', 'en-IN'],
      locales: ['hi-IN', 'en-IN'],
    };
  },
  async getPermissionsAsync(): Promise<{ granted: boolean; canAskAgain: boolean }> {
    try {
      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        const res = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        return {
          granted: res.state !== 'denied',
          canAskAgain: res.state !== 'denied',
        };
      }
    } catch {
      // Ignore unsupported permission queries.
    }
    return { granted: lastSupportedState, canAskAgain: true };
  },
  async requestPermissionsAsync(): Promise<{ granted: boolean; canAskAgain: boolean }> {
    const ctor = getWebSpeechRecognitionCtor();
    if (!ctor) {
      lastSupportedState = false;
      return { granted: false, canAskAgain: false };
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        lastSupportedState = true;
        return { granted: true, canAskAgain: true };
      }
    } catch {
      return { granted: false, canAskAgain: false };
    }
    return { granted: true, canAskAgain: true };
  },
  start(options: SpeechRecognitionStartOptions): void {
    const Ctor = getWebSpeechRecognitionCtor();
    if (!Ctor) {
      emit('error', {
        error: 'service-not-allowed',
        message: 'Browser Web Speech API SpeechRecognition is not available.',
      });
      return;
    }

    try {
      activeRecognition?.abort();
    } catch {}

    try {
      const rec = new Ctor();
      rec.lang = options.lang || 'hi-IN';
      rec.continuous = Boolean(options.continuous);
      rec.interimResults = Boolean(options.interimResults);
      rec.maxAlternatives = options.maxAlternatives ?? 1;

      rec.onstart = () => {
        emit('start', undefined);
      };
      rec.onaudiostart = () => {
        emit('audiostart', undefined);
      };
      rec.onaudioend = () => {
        emit('audioend', undefined);
      };
      rec.onresult = (event) => {
        const resultsList = event.results;
        if (!resultsList || resultsList.length === 0) return;
        const idx = typeof event.resultIndex === 'number' ? event.resultIndex : resultsList.length - 1;
        const result = resultsList[idx] ?? resultsList[resultsList.length - 1];
        const alt = result?.[0];
        if (!alt?.transcript) return;
        emit('result', {
          isFinal: Boolean(result.isFinal),
          results: [
            {
              transcript: alt.transcript,
              confidence: typeof alt.confidence === 'number' ? alt.confidence : 0.88,
            },
          ],
        });
      };
      rec.onerror = (ev) => {
        emit('error', {
          error: ev?.error || 'unknown',
          message: ev?.message || ev?.error || 'Web Speech error',
        });
      };
      rec.onend = () => {
        if (activeRecognition === rec) {
          activeRecognition = null;
        }
        emit('end', undefined);
      };

      activeRecognition = rec;
      rec.start();
    } catch (err) {
      emit('error', {
        error: 'service-not-allowed',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  },
  stop(): void {
    try {
      activeRecognition?.stop();
    } catch {}
  },
  abort(): void {
    try {
      activeRecognition?.abort();
    } catch {}
    activeRecognition = null;
  },
};

export function useSpeechRecognitionEvent<K extends EventName>(
  eventName: K,
  listener: Listener<K>
): void {
  const ref = useRef(listener);
  ref.current = listener;

  useEffect(() => {
    const wrapper: Listener<K> = (payload) => {
      ref.current(payload);
    };
    const set = listenerMap[eventName];
    set.add(wrapper);
    return () => {
      set.delete(wrapper);
    };
  }, [eventName]);
}

export type AudioRecorder = {
  isRecording: boolean;
  uri: string | null;
  prepareToRecordAsync: (_opts?: unknown) => Promise<void>;
  record: (_opts?: unknown) => void;
  stop: () => Promise<void>;
};

export function useAudioRecorder(_options: unknown): AudioRecorder {
  const recorderRef = useRef<AudioRecorder>({
    isRecording: false,
    uri: null,
    prepareToRecordAsync: async () => {},
    record: () => {},
    stop: async () => {},
  });
  return recorderRef.current;
}

export async function setAudioModeAsync(_options: unknown): Promise<void> {}
