import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { computeRiskEvaluation, matchRulesInText } from '../engine/riskEngine';
import { looksEnglishOnly } from '../engine/language';
import {
  LISTENING_LEVEL_TICK_MS,
  createListeningSnapshot,
  reduceListening,
  type ListeningEvent,
  type ListeningSnapshot,
} from '../engine/listeningStateMachine';
import { matchVoiceCommand, parseWakeWordStart } from '../engine/voiceCommands';
import { STANDARD_ALERTS, getPrompts } from '../i18n/strings';
import { analyzeWithWorkerWithStatus, transcribeBlobWithServerStt } from '../services/cloudApi';
import { triggerDangerHaptic, triggerLightHaptic } from '../services/haptics';
import { isWebSpeechRecognitionSupported } from '../services/nativeAudioHooks';
import { startListeningLevel } from '../services/listeningLevel';
import { speakCalmly } from '../services/speechService';
import type { AppLanguage, LlmAnalysisResult, ScamType, TranscriptEntry } from '../types/pause';

export type WebSttEngineMode = 'sarvam_stt' | 'web_speech' | 'text_only';

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: {
    resultIndex?: number;
    results?: ArrayLike<{
      isFinal?: boolean;
      0?: { transcript?: string; confidence?: number };
    }>;
  }) => void) | null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechCtor(): (new () => BrowserSpeechRecognition) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

type Params = {
  active: boolean;
  stream: MediaStream | null;
  sttConfigured: boolean;
  workerUrl: string;
  language: AppLanguage;
  speechLocale: 'hi-IN' | 'en-IN';
  /** Auto mode starts on hi-IN and restarts on en-IN once the speech looks English-only. */
  autoLanguage?: boolean;
  onAiKeyNotSet: () => void;
  onKaatDoVoiceCommand: () => void;
};

export function useWebDetectionSession(params: Params) {
  const {
    active,
    stream,
    sttConfigured,
    workerUrl,
    language,
    speechLocale,
    autoLanguage = false,
    onAiKeyNotSet,
    onKaatDoVoiceCommand,
  } = params;

  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [riskScore, setRiskScore] = useState(0);
  const [scamType, setScamType] = useState<ScamType>('none');
  const [reasons, setReasons] = useState<string[]>([]);
  const [lastWarningText, setLastWarningText] = useState('');
  const [sttMode, setSttMode] = useState<WebSttEngineMode>(() => {
    if (sttConfigured) return 'sarvam_stt';
    return isWebSpeechRecognitionSupported() ? 'web_speech' : 'text_only';
  });
  const [sttStatusNote, setSttStatusNote] = useState('');
  const [listeningNow, setListeningNow] = useState(false);
  const [listeningSnapshot, setListeningSnapshot] = useState<ListeningSnapshot>(() =>
    createListeningSnapshot()
  );
  const listeningSnapshotRef = useRef(listeningSnapshot);
  listeningSnapshotRef.current = listeningSnapshot;

  const dispatchListening = useCallback((event: ListeningEvent) => {
    const previous = listeningSnapshotRef.current;
    const next = reduceListening(previous, event);
    if (next === previous) return;
    listeningSnapshotRef.current = next;
    setListeningSnapshot(next);
  }, []);

  const entriesRef = useRef<TranscriptEntry[]>([]);
  const llmResultRef = useRef<LlmAnalysisResult | null>(null);
  const riskScoreRef = useRef(0);
  const lastWarnTierRef = useRef<'none' | 'yellow' | 'red'>('none');
  const firstAiCheckDoneRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const langRef = useRef(language);
  langRef.current = language;
  const workerUrlRef = useRef(workerUrl);
  workerUrlRef.current = workerUrl;
  const onAiKeyNotSetRef = useRef(onAiKeyNotSet);
  onAiKeyNotSetRef.current = onAiKeyNotSet;
  const onKaatDoRef = useRef(onKaatDoVoiceCommand);
  onKaatDoRef.current = onKaatDoVoiceCommand;

  // Live level from the same MediaStream used for recognition / the WebRTC call.
  useEffect(() => {
    const hasCaptureSource = Boolean(stream) || isWebSpeechRecognitionSupported();
    if (!active || !hasCaptureSource) {
      dispatchListening({ type: 'stop', now: Date.now() });
      return;
    }

    dispatchListening({ type: 'start', now: Date.now() });
    dispatchListening({ type: 'mic_open', now: Date.now() });

    const monitor = stream
      ? startListeningLevel({
          stream,
          onLevel: (level) => {
            dispatchListening({ type: 'level', level, now: Date.now() });
          },
        })
      : { stop: () => {} };

    const ticker = setInterval(() => {
      dispatchListening({ type: 'tick', now: Date.now() });
    }, LISTENING_LEVEL_TICK_MS);

    return () => {
      clearInterval(ticker);
      monitor.stop();
      dispatchListening({ type: 'stop', now: Date.now() });
    };
  }, [active, dispatchListening, stream]);

  const evaluateEntries = useCallback((nextEntries: TranscriptEntry[]) => {
    const evalResult = computeRiskEvaluation({
      entries: nextEntries,
      ignoredRuleIds: new Set(),
      llmResult: llmResultRef.current,
      falseAlarmPenalty: 0,
      frozen: false,
      previousRisk: riskScoreRef.current,
    });

    riskScoreRef.current = evalResult.finalRisk;
    setRiskScore(evalResult.finalRisk);
    setScamType(evalResult.scamType);
    setReasons(evalResult.reasons);

    const lang = langRef.current;
    const prompts = getPrompts(lang);

    if (evalResult.finalRisk >= 70 && lastWarnTierRef.current !== 'red') {
      lastWarnTierRef.current = 'red';
      const warningText = `${prompts.riskRed} ${STANDARD_ALERTS.redBody(lang, evalResult.scamType)}`;
      setLastWarningText(warningText);
      triggerDangerHaptic();
      void speakCalmly(prompts.riskRed, lang);
    } else if (
      evalResult.finalRisk >= 40 &&
      evalResult.finalRisk < 70 &&
      lastWarnTierRef.current === 'none'
    ) {
      lastWarnTierRef.current = 'yellow';
      setLastWarningText(STANDARD_ALERTS.yellowBody[lang]);
      triggerLightHaptic();
      void speakCalmly(prompts.riskYellow, lang);
    }
  }, []);

  const runRemoteAnalysisNow = useCallback(
    async (transcriptText: string) => {
      if (!transcriptText.trim()) return;
      const detailed = await analyzeWithWorkerWithStatus({
        workerUrl: workerUrlRef.current,
        transcript: transcriptText,
        source: 'call',
        userLanguage: langRef.current,
      });
      if (detailed.keyNotSet) {
        onAiKeyNotSetRef.current();
      } else if (detailed.result) {
        llmResultRef.current = detailed.result;
        evaluateEntries(entriesRef.current);
      }
    },
    [evaluateEntries]
  );

  const processPhrase = useCallback(
    (rawText: string, isFinal: boolean, confidence = 0.9) => {
      const text = rawText.trim();
      if (!text) return;

      const wake = parseWakeWordStart(text);
      const commandCandidate = wake.startsWithWakeWord ? wake.remainder : text;
      const cmdMatch = matchVoiceCommand(commandCandidate, confidence);
      if (isFinal && cmdMatch?.intent === 'kaat_do') {
        onKaatDoRef.current();
        return;
      }

      if (!isFinal) {
        setInterimTranscript(text);
        const previewEntry: TranscriptEntry = {
          id: 'interim',
          timestamp: Date.now(),
          text,
          confidence,
          isFinal: false,
          matchedRuleIds: matchRulesInText(text).map((m) => m.id),
          markedSafe: false,
        };
        evaluateEntries([...entriesRef.current, previewEntry]);
        return;
      }

      setInterimTranscript('');
      dispatchListening({ type: 'final_text', now: Date.now() });
      setTimeout(() => {
        dispatchListening({ type: 'processing_done', now: Date.now() });
      }, 900);
      const matches = matchRulesInText(text);
      const entry: TranscriptEntry = {
        id: `lv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        text,
        confidence,
        isFinal: true,
        matchedRuleIds: matches.map((m) => m.id),
        markedSafe: false,
      };
      const next = [...entriesRef.current, entry];
      entriesRef.current = next;
      setEntries(next);
      evaluateEntries(next);

      if (!firstAiCheckDoneRef.current) {
        firstAiCheckDoneRef.current = true;
        void runRemoteAnalysisNow(next.map((e) => e.text).join(' '));
      }
    },
    [dispatchListening, evaluateEntries, runRemoteAnalysisNow]
  );

  const resetSessionState = useCallback(() => {
    entriesRef.current = [];
    llmResultRef.current = null;
    riskScoreRef.current = 0;
    lastWarnTierRef.current = 'none';
    firstAiCheckDoneRef.current = false;
    setEntries([]);
    setInterimTranscript('');
    setRiskScore(0);
    setScamType('none');
    setReasons([]);
    setLastWarningText('');
  }, []);

  // Periodic 10-second LLM cross-check (matches real call pipeline).
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const recent = entriesRef.current
        .filter((e) => now - e.timestamp <= 30_000)
        .map((e) => e.text)
        .join(' ');
      if (recent.trim()) {
        void runRemoteAnalysisNow(recent);
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [active, runRemoteAnalysisNow]);

  // Order: (1) Sarvam MediaRecorder 5s chunks if SARVAM_API_KEY set -> (2) Web Speech API -> (3) Text input.
  useEffect(() => {
    if (!active || Platform.OS !== 'web') {
      setListeningNow(false);
      return;
    }

    let cancelled = false;
    let recognition: BrowserSpeechRecognition | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let activeRecorder: MediaRecorder | null = null;
    let chunkTimer: ReturnType<typeof setTimeout> | null = null;
    // Web Speech has no language auto-detect: start on hi-IN, then restart on en-IN
    // when the transcript is clearly English only.
    let activeLocale: 'hi-IN' | 'en-IN' = autoLanguage ? 'hi-IN' : speechLocale;

    const startWebSpeech = () => {
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        setSttMode('text_only');
        setListeningNow(false);
        return;
      }

      setSttMode('web_speech');
      setSttStatusNote('');

      const launchRecognizer = () => {
        if (cancelled || !activeRef.current) return;
        try {
          const rec = new Ctor();
          rec.lang = activeLocale;
          rec.continuous = true;
          rec.interimResults = true;
          rec.maxAlternatives = 1;

          rec.onstart = () => {
            if (!cancelled) setListeningNow(true);
          };

          rec.onresult = (ev) => {
            if (cancelled || !ev.results) return;
            const idx = typeof ev.resultIndex === 'number' ? ev.resultIndex : ev.results.length - 1;
            const res = ev.results[idx] ?? ev.results[ev.results.length - 1];
            const alt = res?.[0];
            if (!alt?.transcript) return;
            if (
              autoLanguage &&
              activeLocale === 'hi-IN' &&
              Boolean(res.isFinal) &&
              looksEnglishOnly(alt.transcript)
            ) {
              activeLocale = 'en-IN';
              setSttStatusNote('English detected — switched recognition to en-IN.');
              try {
                recognition?.stop();
              } catch {}
              return;
            }
            processPhrase(
              alt.transcript,
              Boolean(res.isFinal),
              typeof alt.confidence === 'number' ? alt.confidence : 0.88
            );
          };

          rec.onerror = (ev) => {
            const errCode = ev?.error || '';
            if (
              errCode === 'not-allowed' ||
              errCode === 'service-not-allowed' ||
              errCode === 'audio-capture'
            ) {
              setListeningNow(false);
              setSttMode('text_only');
              dispatchListening({
                type: 'error',
                message: errCode === 'audio-capture' ? 'Microphone is busy.' : 'Microphone unavailable.',
                now: Date.now(),
              });
              setSttStatusNote(
                errCode === 'audio-capture'
                  ? 'Another app or tab is using the microphone — close it, then reload to retry.'
                  : `Microphone speech recognition unavailable (${errCode || 'unknown'}) — type phrases below.`
              );
            }
          };

          rec.onend = () => {
            if (cancelled || !activeRef.current) {
              setListeningNow(false);
              return;
            }
            restartTimer = setTimeout(() => {
              launchRecognizer();
            }, 300);
          };

          recognition = rec;
          rec.start();
        } catch {
          setSttMode('text_only');
          setListeningNow(false);
        }
      };

      launchRecognizer();
    };

    const startSarvamLoop = () => {
      if (!stream || typeof MediaRecorder === 'undefined') {
        startWebSpeech();
        return;
      }

      setSttMode('sarvam_stt');
      setSttStatusNote('Sarvam saaras:v4 active (5s temporary chunks, zero audio saved).');
      setListeningNow(true);
      let consecutiveFailures = 0;

      const recordNextChunk = () => {
        if (cancelled || !activeRef.current) return;
        try {
          const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
          const rec = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);
          activeRecorder = rec;
          const parts: BlobPart[] = [];

          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              parts.push(ev.data);
            }
          };

          rec.onstop = async () => {
            activeRecorder = null;
            if (cancelled) return;

            if (parts.length > 0) {
              const blob = new Blob(parts, { type: mimeType || 'audio/webm' });
              const sttRes = await transcribeBlobWithServerStt({
                blob,
                filename: 'live-chunk.webm',
                workerUrl: workerUrlRef.current,
              });
              if (cancelled) return;

              if (sttRes.ok) {
                consecutiveFailures = 0;
                if (sttRes.transcript) {
                  processPhrase(sttRes.transcript, true, 0.92);
                }
              } else if (sttRes.keyNotSet) {
                setSttStatusNote('Sarvam key not set on server; switched to browser speech.');
                startWebSpeech();
                return;
              } else {
                consecutiveFailures += 1;
                if (consecutiveFailures >= 2) {
                  setSttStatusNote('Sarvam /api/stt unavailable; switched to browser speech.');
                  startWebSpeech();
                  return;
                }
              }
            }

            if (!cancelled && activeRef.current) {
              recordNextChunk();
            }
          };

          rec.start();
          chunkTimer = setTimeout(() => {
            if (rec.state === 'recording') {
              try {
                rec.stop();
              } catch {}
            }
          }, 5000);
        } catch {
          startWebSpeech();
        }
      };

      recordNextChunk();
    };

    if (sttConfigured && stream) {
      startSarvamLoop();
    } else if (isWebSpeechRecognitionSupported()) {
      // Show a one-time note so the user understands why Sarvam isn't active.
      if (!sttConfigured) {
        setSttStatusNote(
          'Sarvam STT key not set on this server — using browser speech recognition (lower accuracy). Set SARVAM_API_KEY on the server for Sarvam saaras:v4.'
        );
      }
      startWebSpeech();
    } else {
      setSttMode('text_only');
      setListeningNow(false);
    }

    return () => {
      cancelled = true;
      setListeningNow(false);
      if (restartTimer) clearTimeout(restartTimer);
      if (chunkTimer) clearTimeout(chunkTimer);
      try {
        if (activeRecorder && activeRecorder.state === 'recording') {
          activeRecorder.stop();
        }
      } catch {}
      try {
        recognition?.abort();
      } catch {}
    };
  }, [active, autoLanguage, dispatchListening, processPhrase, speechLocale, stream, sttConfigured]);

  const submitTypedPhrase = useCallback(
    (text: string) => {
      processPhrase(text, true, 0.98);
    },
    [processPhrase]
  );

  return {
    entries,
    interimTranscript,
    riskScore,
    scamType,
    reasons,
    lastWarningText,
    sttMode,
    sttStatusNote,
    listeningNow,
    listeningState: listeningSnapshot.state,
    listeningLevel: listeningSnapshot.level,
    submitTypedPhrase,
    resetSessionState,
  };
}
