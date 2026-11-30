import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowLeft, Mic, MicOff, PhoneOff, Send, ShieldAlert } from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { FlaggedTranscriptText } from '../../components/FlaggedTranscriptText';
import { ListeningOrb } from '../../components/ListeningOrb';
import {
  AnimatedDangerSurface,
  BreathingDot,
  FadeRiseView,
  QuietThinkingLine,
  RiskMeterBar,
} from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { useWebDetectionSession } from '../../hooks/useWebDetectionSession';
import { SCAM_TYPE_LABELS, getListeningHint } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { isWebSpeechRecognitionSupported } from '../../services/nativeAudioHooks';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

const SUGGESTED_SCAM_LINES = [
  'Aapka KYC expire ho gaya hai, OTP batayiye',
  "This is CBI, you are under digital arrest, don't tell anyone",
  'AnyDesk install kijiye, abhi turant',
];

const SUGGESTED_SAFE_LINE = 'Aapka parcel aa gaya hai, ghar par hain?';

export function LiveVoiceScreen() {
  const {
    settings,
    sttConfigured,
    navigate,
    goBack,
    triggerAiKeyNotSetBanner,
    finalizeExternalSession,
    listeningState,
    listeningLevel,
    publishWebListening,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';

  // Live mic defaults to Auto: hi-IN first (Hinglish/Hindi), then en-IN once the
  // transcript is clearly English only. Rule matching is script-agnostic either way.
  const [speechLang, setSpeechLang] = useState<'auto' | 'hi-IN' | 'en-IN'>('auto');
  const speechLocale: 'hi-IN' | 'en-IN' = speechLang === 'en-IN' ? 'en-IN' : 'hi-IN';
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState('');
  const [typedDraft, setTypedDraft] = useState('');
  const [manualTypeOpen, setManualTypeOpen] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const micStreamRef = useRef<MediaStream | null>(null);
  const kaatDoHandledRef = useRef(false);

  const speechApiSupported = isWebSpeechRecognitionSupported();

  const stopMicTracks = useCallback(() => {
    const current = micStreamRef.current;
    if (current) {
      current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      micStreamRef.current = null;
    }
    setMicStream(null);
    setMicActive(false);
  }, []);

  const requestAndStartMic = useCallback(async () => {
    setMicError('');
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone capture API unavailable in this browser.');
      setManualTypeOpen(true);
      setMicActive(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!sttConfigured) {
        // Browser Web Speech opens its own microphone capture. Keeping a second
        // live capture stream open here makes Chrome reject recognition with
        // "audio-capture" / "not-allowed", so release the mic once the
        // permission prompt has been granted.
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        micStreamRef.current = null;
        setMicStream(null);
        setMicActive(true);
        return;
      }
      micStreamRef.current = stream;
      setMicStream(stream);
      setMicActive(true);
    } catch {
      setMicError('Microphone permission denied or unavailable. Type phrases below to test.');
      setManualTypeOpen(true);
      setMicActive(true);
    }
  }, [sttConfigured]);

  useEffect(() => {
    startedAtRef.current = Date.now();
    void requestAndStartMic();
    return () => {
      stopMicTracks();
    };
  }, [requestAndStartMic, stopMicTracks]);

  const handleKaatDoRef = useRef<() => void>(() => {});

  const {
    entries,
    interimTranscript,
    riskScore,
    scamType,
    reasons,
    lastWarningText,
    sttMode,
    sttStatusNote,
    listeningNow,
    listeningState: webListeningState,
    listeningLevel: webListeningLevel,
    submitTypedPhrase,
  } = useWebDetectionSession({
    active: micActive,
    stream: micStream,
    sttConfigured,
    workerUrl: settings.workerUrl,
    language: settings.language,
    speechLocale,
    autoLanguage: speechLang === 'auto',
    onAiKeyNotSet: triggerAiKeyNotSetBanner,
    onKaatDoVoiceCommand: () => handleKaatDoRef.current(),
  });

  useEffect(() => {
    publishWebListening({ state: webListeningState, level: webListeningLevel });
  }, [publishWebListening, webListeningLevel, webListeningState]);

  useEffect(() => {
    return () => publishWebListening({ state: 'idle', level: 0 });
  }, [publishWebListening]);

  const handleEndSession = useCallback(
    async (triggerAlert: boolean) => {
      if (kaatDoHandledRef.current) return;
      kaatDoHandledRef.current = true;
      stopMicTracks();
      await finalizeExternalSession({
        entries,
        riskScore,
        scamType,
        reasons,
        startedAt: startedAtRef.current,
        callerLabel: 'Live Mic Test (Web)',
        callerNumber: 'Web Mic',
        triggerFamilyAlert: triggerAlert,
      });
    },
    [entries, finalizeExternalSession, reasons, riskScore, scamType, stopMicTracks]
  );

  handleKaatDoRef.current = () => {
    void handleEndSession(true);
  };

  const handleSendTyped = () => {
    const clean = typedDraft.trim();
    if (!clean) return;
    setTypedDraft('');
    submitTypedPhrase(clean);
  };

  const isRed = riskScore >= 70;
  const risk = getRiskVisual(riskScore, colors);
  const showTextBox =
    sttMode === 'text_only' || (!speechApiSupported && !sttConfigured) || Boolean(micError) || manualTypeOpen;

  const engineLabel =
    sttMode === 'sarvam_stt'
      ? 'Sarvam saaras:v4 (5s chunks)'
      : sttMode === 'web_speech'
        ? `Web Speech API (${speechLocale})`
        : 'Typed Test Input';

  return (
    <AnimatedDangerSurface dangerActive={isRed} normalBg={colors.bg} dangerBg={colors.dangerBg}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(24, insets.top + 8),
            paddingBottom: 40 + insets.bottom,
            paddingHorizontal: spacing.screen,
          },
        ]}
      >
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            style={styles.backRow}
            onPress={() => {
              triggerLightHaptic();
              stopMicTracks();
              if (!goBack()) navigate('home');
            }}
          >
            <ArrowLeft size={20} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.backText, { color: colors.ink }, font('medium', settings.language)]}>
              Back
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.langPill,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              setSpeechLang((prev) => (prev === 'auto' ? 'hi-IN' : prev === 'hi-IN' ? 'en-IN' : 'auto'));
            }}
          >
            <Text style={[styles.langPillText, { color: colors.ink }, font('semibold', 'en')]}>
              STT: {speechLang === 'auto' ? 'Auto (हिंदी + English)' : speechLang === 'hi-IN' ? 'हिंदी' : 'English'}
            </Text>
          </Pressable>
        </View>

        <FadeRiseView>
          <View style={styles.headerBlock}>
            <View style={styles.statusTagRow}>
              <BreathingDot
                active={listeningNow}
                color={colors.safe}
                mutedColor={colors.muted}
                size={9}
              />
              <Text style={[styles.eyebrow, { color: colors.muted }, font('medium', 'en')]}>
                {engineLabel}
              </Text>
              {listeningState !== 'idle' && (
                <ListeningOrb
                  state={listeningState}
                  level={listeningLevel}
                  language={settings.language}
                  size="badge"
                />
              )}
            </View>
            <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
              Live voice test
            </Text>
          </View>
        </FadeRiseView>

        {/* Required clear mic privacy note */}
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.safe },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.ink }, font('medium', 'en')]}>
            Pause listens only while this screen is open. No audio is stored.
          </Text>
        </View>

        <AiOfflineBanner />

        {listeningState === 'cantHear' ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.muted },
            ]}
          >
            <Text style={[styles.noticeText, { color: colors.ink }, font('body', 'en')]}>
              {getListeningHint('cantHear', 'en')}
            </Text>
          </View>
        ) : null}

        {sttStatusNote ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.careful },
            ]}
          >
            <Text style={[styles.noticeText, { color: colors.ink }, font('body', 'en')]}>
              {sttStatusNote}
            </Text>
          </View>
        ) : null}

        {micError ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.careful },
            ]}
          >
            <Text style={[styles.noticeText, { color: colors.ink }, font('body', 'en')]}>
              {micError}
            </Text>
          </View>
        ) : null}

        {/* Risk Meter */}
        <View style={[styles.meterCard, { borderColor: colors.hairline }]}>
          <View style={styles.scoreRow}>
            <Text style={[styles.scoreNum, { color: colors.ink }, font('digits', 'en')]}>
              {riskScore}
            </Text>
            <Text style={[styles.scoreWord, { color: risk.color }, font('semibold', settings.language)]}>
              {isHi ? risk.labelHi : risk.labelEn}
            </Text>
          </View>
          <RiskMeterBar score={riskScore} color={risk.color} trackColor={colors.hairline} height={9} />
          {scamType !== 'none' && (
            <Text style={[styles.scamTypeLabel, { color: colors.ink }, font('medium', settings.language)]}>
              {SCAM_TYPE_LABELS[scamType][settings.language]}
            </Text>
          )}
          {reasons.length > 0 && (
            <View style={styles.reasonsList}>
              {reasons.map((r, i) => (
                <Text key={`${i}_${r}`} style={[styles.reasonText, { color: colors.muted }, font('body', settings.language, r)]}>
                  • {r}
                </Text>
              ))}
            </View>
          )}
        </View>

        {lastWarningText ? (
          <View
            style={[
              styles.warningCard,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: risk.color },
            ]}
          >
            <Text style={[styles.warningBody, { color: colors.ink }, font('semibold', settings.language, lastWarningText)]}>
              {lastWarningText}
            </Text>
          </View>
        ) : null}

        {/* Primary Hang up / Kaat do + Mic toggle */}
        <View style={styles.actionsBlock}>
          <Pressable
            accessibilityRole="button"
            style={[styles.dangerPill, { backgroundColor: colors.danger, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              void handleEndSession(true);
            }}
          >
            <PhoneOff size={18} strokeWidth={1.75} color={colors.onDanger} />
            <Text style={[styles.dangerPillText, { color: colors.onDanger }, font('semibold', 'en')]}>
              Kaat do (End & Alert Family)
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.outlinePill,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              if (micActive) {
                stopMicTracks();
              } else {
                void requestAndStartMic();
              }
            }}
          >
            {micActive ? (
              <MicOff size={18} strokeWidth={1.5} color={colors.ink} />
            ) : (
              <Mic size={18} strokeWidth={1.5} color={colors.ink} />
            )}
            <Text style={[styles.outlinePillText, { color: colors.ink }, font('medium', 'en')]}>
              {micActive ? 'Mute microphone' : 'Enable microphone'}
            </Text>
          </Pressable>
        </View>

        {/* Browser speech unsupported / typed test fallback */}
        {!showTextBox ? (
          <Pressable onPress={() => setManualTypeOpen(true)} style={styles.toggleTypeLink}>
            <Text style={[styles.toggleTypeText, { color: colors.muted }, font('body', 'en')]}>
              No working mic right now? Type phrase instead
            </Text>
          </Pressable>
        ) : (
          <View
            style={[
              styles.typeCard,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
            ]}
          >
            {!speechApiSupported && !sttConfigured && (
              <Text style={[styles.unsupportedText, { color: colors.carefulText }, font('semibold', 'en')]}>
                Speech not supported in this browser, type instead
              </Text>
            )}
            <View style={styles.typeRow}>
              <TextInput
                testID="live-voice-typed-input"
                value={typedDraft}
                onChangeText={setTypedDraft}
                onSubmitEditing={handleSendTyped}
                placeholder='Type a phrase or "kaat do"...'
                placeholderTextColor={colors.muted}
                style={[
                  styles.typeInput,
                  {
                    backgroundColor: colors.bg,
                    color: colors.ink,
                    borderColor: colors.hairline,
                    borderRadius: radius.input,
                  },
                  font('body', 'en', typedDraft),
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Submit phrase"
                onPress={handleSendTyped}
                style={[styles.sendBtn, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
              >
                <Send size={16} strokeWidth={1.75} color={colors.onInk} />
              </Pressable>
            </View>
          </View>
        )}

        {/* Suggested lines for judges */}
        <View
          style={[
            styles.suggestedCard,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
          ]}
        >
          <View style={styles.suggestedHeader}>
            <ShieldAlert size={16} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.suggestedHeading, { color: colors.ink }, font('semibold', 'en')]}>
              Try reading these lines aloud:
            </Text>
          </View>
          {SUGGESTED_SCAM_LINES.map((line) => (
            <View key={line} style={[styles.sampleLineRow, { borderColor: colors.hairline }]}>
              <Text style={[styles.sampleTag, { color: colors.danger }, font('semibold', 'en')]}>SCAM</Text>
              <Text style={[styles.sampleLineText, { color: colors.ink }, font('body', 'en')]}>
                “{line}”
              </Text>
            </View>
          ))}
          <View style={[styles.sampleLineRow, { borderColor: colors.hairline }]}>
            <Text style={[styles.sampleTag, { color: colors.safe }, font('semibold', 'en')]}>SAFE</Text>
            <Text style={[styles.sampleLineText, { color: colors.ink }, font('body', 'en')]}>
              “{SUGGESTED_SAFE_LINE}”
            </Text>
          </View>
        </View>

        {/* Live Transcript with flagged words underlined */}
        <View style={[styles.transcriptBox, { borderTopColor: colors.hairline }]}>
          <View style={styles.transcriptHeader}>
            <Text style={[styles.eyebrow, { color: colors.muted }, font('medium', 'en')]}>
              LIVE TRANSCRIPT (FLAGGED PHRASES UNDERLINED)
            </Text>
            {listeningNow && <QuietThinkingLine color={colors.ink} size={5} />}
          </View>

          {interimTranscript ? (
            <View
              style={[
                styles.bubble,
                { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
              ]}
            >
              <Text style={[styles.bubbleText, { color: colors.muted }, font('body', settings.language, interimTranscript)]}>
                {interimTranscript}...
              </Text>
            </View>
          ) : null}

          {entries.length === 0 && !interimTranscript ? (
            <Text style={[styles.emptyTranscript, { color: colors.muted }, font('body', 'en')]}>
              Speak into your microphone or type a phrase to test real-time scam detection.
            </Text>
          ) : (
            entries
              .slice()
              .reverse()
              .map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.bubble,
                    { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
                  ]}
                >
                  <FlaggedTranscriptText
                    text={item.text}
                    underlineColor={risk.color}
                    style={[styles.bubbleText, { color: colors.ink }, font('body', settings.language, item.text)]}
                  />
                </View>
              ))
          )}
        </View>

        {/* Honest Web vs Android explanation */}
        <Text style={[styles.honestyFooter, { color: colors.muted }, font('body', 'en')]}>
          Web cannot monitor or end normal SIM cellular calls; that requires the Android APK (Accessibility listening on speakerphone). The web app runs the exact same detection engine across your live mic, demo calls, and browser WebRTC calls.
        </Text>
      </ScrollView>
    </AnimatedDangerSurface>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 16 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 16 },
  langPill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  langPillText: { fontSize: 12 },
  headerBlock: { gap: 4 },
  statusTagRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { fontSize: 32, lineHeight: 38, letterSpacing: -0.4 },
  noticeBox: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { fontSize: 13, lineHeight: 19 },
  meterCard: {
    borderTopWidth: 1,
    paddingTop: 14,
    gap: 8,
  },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  scoreNum: { fontSize: 34, lineHeight: 38 },
  scoreWord: { fontSize: 18, lineHeight: 24 },
  scamTypeLabel: { fontSize: 15, lineHeight: 21 },
  reasonsList: { gap: 4, marginTop: 2 },
  reasonText: { fontSize: 13, lineHeight: 19 },
  warningCard: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: 12,
    padding: 14,
  },
  warningBody: { fontSize: 15, lineHeight: 22 },
  actionsBlock: { gap: 10 },
  dangerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    paddingHorizontal: 20,
  },
  dangerPillText: { fontSize: 16 },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  outlinePillText: { fontSize: 14 },
  toggleTypeLink: { alignSelf: 'center', paddingVertical: 4 },
  toggleTypeText: { fontSize: 13, textDecorationLine: 'underline' },
  typeCard: { borderWidth: 1, padding: 12, gap: 8 },
  unsupportedText: { fontSize: 13, lineHeight: 18 },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeInput: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  suggestedCard: { borderWidth: 1, padding: 14, gap: 10 },
  suggestedHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  suggestedHeading: { fontSize: 14 },
  sampleLineRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  sampleTag: { fontSize: 11, width: 38, marginTop: 2 },
  sampleLineText: { flex: 1, fontSize: 13, lineHeight: 19 },
  transcriptBox: { borderTopWidth: 1, paddingTop: 14, gap: 10 },
  transcriptHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bubble: { borderWidth: 1, padding: 12 },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  emptyTranscript: { fontSize: 14, lineHeight: 20 },
  honestyFooter: { fontSize: 12, lineHeight: 18, paddingTop: 6 },
});
