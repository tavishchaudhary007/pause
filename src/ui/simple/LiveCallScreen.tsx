import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { FlaggedTranscriptText } from '../../components/FlaggedTranscriptText';
import { InCallCommandConfirm } from '../shared/InCallCommandConfirm';
import { ListeningOrb } from '../../components/ListeningOrb';
import {
  AnimatedDangerSurface,
  BreathingDot,
  FadeRiseView,
  QuietThinkingLine,
  RiskMeterBar,
} from '../../components/Motion';
import { RedHangupArrow } from '../../components/RedHangupArrow';
import { WebVoiceFallbackBar } from '../../components/WebVoiceFallbackBar';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS, getListeningHint } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function LiveCallScreen() {
  const {
    settings,
    liveSession,
    entries,
    interimTranscript,
    riskScore,
    scamType,
    reasons,
    lastWarningText,
    riskFrozen,
    micBlockedDuringCall,
    listeningState,
    listeningLevel,
    navigate,
    sttFallbackBanner,
    isOneSidedMode,
    accessibilityEnabled,
    setAccessibilitySetupOpen,
    showHangupArrow,
    waitingForRealCallEnd,
    endActiveCall,
    markFalseAlarm,
    sendFallbackWhatsApp,
    sendFallbackSms,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const isRed = riskScore >= 70;
  const risk = getRiskVisual(riskScore, colors);

  const heroTitle = isRed
    ? isHi
      ? 'यह धोखाधड़ी लग रही है।'
      : 'This looks like a scam.'
    : riskScore >= 40
      ? isHi
        ? 'सावधान रहें।'
        : 'Be careful.'
      : isHi
        ? 'अभी सुरक्षित है।'
        : 'Safe so far.';

  return (
    <AnimatedDangerSurface
      dangerActive={isRed}
      normalBg={colors.bg}
      dangerBg={colors.dangerBg}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(48, insets.top + 14),
            paddingBottom: 36 + insets.bottom,
            paddingHorizontal: spacing.screen,
          },
        ]}
      >
        {/* Top caller tag */}
        <View style={styles.headerBlock}>
          <View style={styles.captionRow}>
            <BreathingDot
              active={Boolean(liveSession)}
              color={colors.safe}
              mutedColor={colors.muted}
              size={10}
            />
            {listeningState !== 'idle' && (
              <ListeningOrb
                state={listeningState}
                level={listeningLevel}
                language={settings.language}
                size="badge"
              />
            )}
            <Text style={[styles.caption, { color: colors.ink }, font('medium', settings.language)]}>
              {liveSession?.mode === 'simulate'
                ? isHi
                  ? 'डेमो कॉल'
                  : 'Demo call'
                : isHi
                  ? 'कॉल सुन रहा है'
                  : 'Listening to call'}
            </Text>
          </View>
          <Text style={[styles.callerName, { color: colors.ink }, font('medium', settings.language)]}>
            {liveSession?.callerLabel ?? 'Call'}
          </Text>
          {isOneSidedMode && (
            <View
              style={[
                styles.oneSidedTag,
                {
                  backgroundColor: colors.carefulSoft,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  styles.oneSidedTagText,
                  { color: colors.carefulText },
                  font('semibold', settings.language),
                ]}
              >
                {isHi
                  ? 'अभी केवल आपकी आवाज़ सुनाई दे रही है। पूरी सुरक्षा के लिए स्पीकर ऑन करें।'
                  : 'Hearing only you. Turn on speaker for full protection.'}
              </Text>
            </View>
          )}
        </View>

        {/* Huge 44px Serif Status Headline */}
        <FadeRiseView>
          <View style={styles.heroBlock}>
            <Text style={[styles.displayHeadline, { color: colors.ink }, font('serif', settings.language, heroTitle)]}>
              {heroTitle}
            </Text>
            {isRed && (
              <Text style={[styles.heroSub, { color: colors.ink }, font('body', settings.language)]}>
                {isHi
                  ? 'बैंक और पुलिस कभी फ़ोन पर OTP या पैसे नहीं मांगते।'
                  : 'Banks and police never ask for OTP or money on a call.'}
              </Text>
            )}
          </View>
        </FadeRiseView>

        {/* Risk Meter & Tabular Digits */}
        <View style={[styles.meterBlock, { borderColor: colors.hairline }]}>
          <View style={styles.scoreRow}>
            <Text style={[styles.scoreNum, { color: colors.ink }, font('digits', 'en')]}>
              {riskScore}
            </Text>
            <Text style={[styles.scoreWord, { color: risk.color }, font('semibold', settings.language)]}>
              {isHi ? risk.labelHi : risk.labelEn}
            </Text>
            {riskFrozen && (
              <Text style={[styles.frozenTag, { color: colors.ink }, font('medium', settings.language)]}>
                · {isHi ? 'शोर (स्थिर)' : 'Frozen'}
              </Text>
            )}
          </View>
          <RiskMeterBar score={riskScore} color={risk.color} trackColor={colors.hairline} height={10} />
          {scamType !== 'none' && (
            <Text
              style={[
                styles.scamTypeLabel,
                { color: colors.ink },
                font('medium', settings.language, SCAM_TYPE_LABELS[scamType][settings.language]),
              ]}
            >
              {SCAM_TYPE_LABELS[scamType][settings.language]}
            </Text>
          )}
        </View>

        <AiOfflineBanner />

        <InCallCommandConfirm />
        {sttFallbackBanner ? (
          <View style={[styles.noticeRow, { borderColor: colors.ink, borderLeftColor: colors.careful }]}>
            <Text style={[styles.noticeText, { color: colors.ink }, font('body', settings.language)]}>
              {sttFallbackBanner}
            </Text>
          </View>
        ) : null}

        {Platform.OS === 'android' && liveSession?.mode === 'real' && !accessibilityEnabled && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerLightHaptic();
              setAccessibilitySetupOpen(true);
            }}
            style={[styles.noticeRow, { backgroundColor: colors.surface, borderColor: colors.ink, borderLeftColor: colors.careful }]}
          >
            <Text style={[styles.noticeText, { color: colors.ink }, font('semibold', settings.language)]}>
              {isHi
                ? 'कॉल सुनने के लिए Accessibility चालू करें ›'
                : 'Tap to enable Call Accessibility ›'}
            </Text>
          </Pressable>
        )}

        {(micBlockedDuringCall || listeningState === 'cantHear') && (
          <View style={[styles.noticeRow, { borderColor: colors.ink, borderLeftColor: colors.danger }]}>
            <Text style={[styles.noticeText, { color: colors.ink }, font('body', settings.language)]}>
              {micBlockedDuringCall
                ? isHi
                  ? 'यह फ़ोन कॉल में माइक रोक रहा है। दूसरे फ़ोन पर Pause पास रखें।'
                  : 'This phone blocks mic during calls. Place a second phone running Pause near the speaker.'
                : getListeningHint('cantHear', settings.language)}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerLightHaptic();
                navigate('mic_test');
              }}
              style={[styles.micTestLink, { borderColor: colors.ink, borderRadius: radius.pill }]}
            >
              <Text
                style={[
                  styles.micTestLinkText,
                  { color: colors.ink },
                  font('semibold', settings.language),
                ]}
              >
                {isHi ? 'माइक जांचें' : 'Run mic test'}
              </Text>
            </Pressable>
          </View>
        )}

        {lastWarningText ? (
          <View
            style={[
              styles.pauseNote,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderLeftColor: risk.color,
              },
            ]}
          >
            <Text
              style={[
                styles.pauseNoteBody,
                { color: colors.ink },
                font('medium', settings.language, lastWarningText),
              ]}
            >
              {lastWarningText}
            </Text>
          </View>
        ) : null}

        {showHangupArrow && (
          <RedHangupArrow
            title={isHi ? 'कॉल काट दीजिए' : 'Hang up the call'}
            subtitle={
              isHi
                ? 'फ़ोन काटें। कॉल कटते ही परिवार को अलर्ट चला जाएगा।'
                : 'End the call now. Your family alert sends once the call ends.'
            }
          />
        )}

        {waitingForRealCallEnd && (
          <Pressable
            style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              void endActiveCall(false);
            }}
          >
            <Text style={[styles.bigBtnText, { color: colors.onInk }, font('semibold', settings.language)]}>
              {isHi ? 'कॉल कट गया — रिपोर्ट देखें' : 'Call ended — View summary'}
            </Text>
          </Pressable>
        )}

        {/* Stacked High-Contrast Pill Buttons */}
        <View style={styles.stackedActions}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.primaryPill,
              { backgroundColor: colors.danger, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              void endActiveCall(true);
            }}
          >
            <Text style={[styles.bigBtnText, { color: colors.onDanger }, font('semibold', settings.language)]}>
              {isHi ? 'कॉल काटें (Kaat Do)' : 'Hang up'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.outlinePill,
              { borderColor: colors.ink, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              markFalseAlarm();
            }}
          >
            <Text style={[styles.bigBtnText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'यह असली है (Safe)' : "It's safe"}
            </Text>
          </Pressable>
        </View>

        <WebVoiceFallbackBar compact />

        {reasons.length > 0 && (
          <View style={[styles.sectionHairline, { borderTopColor: colors.hairline }]}>
            <Text style={[styles.sectionEyebrow, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'खतरे के कारण' : 'Warning reasons'}
            </Text>
            {reasons.map((r, idx) => (
              <Text key={`${idx}_${r}`} style={[styles.reasonLine, { color: colors.ink }, font('body', settings.language, r)]}>
                {r}
              </Text>
            ))}
          </View>
        )}

        {/* Live Transcript */}
        <View style={[styles.sectionHairline, { borderTopColor: colors.hairline }]}>
          <View style={styles.transcriptHeader}>
            <Text style={[styles.sectionEyebrow, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'बातचीत (Transcript)' : 'Live caller speech'}
            </Text>
            {Boolean(liveSession) && <QuietThinkingLine color={colors.ink} size={6} />}
          </View>

          {interimTranscript ? (
            <View
              style={[
                styles.callerBubble,
                { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
              ]}
            >
              <Text style={[styles.bubbleText, { color: colors.muted }, font('body', settings.language, interimTranscript)]}>
                {interimTranscript}...
              </Text>
            </View>
          ) : null}

          {entries.length === 0 && !interimTranscript ? (
            <Text style={[styles.bubbleText, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'आवाज़ सुन रहा है...' : 'Waiting for caller speech...'}
            </Text>
          ) : (
            entries
              .slice()
              .reverse()
              .map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.callerBubble,
                    { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
                  ]}
                >
                  <FlaggedTranscriptText
                    text={item.text}
                    underlineColor={risk.color}
                    markedSafe={item.markedSafe}
                    style={[
                      styles.bubbleText,
                      { color: item.markedSafe ? colors.muted : colors.ink },
                      font('body', settings.language, item.text),
                    ]}
                  />
                </View>
              ))
          )}
        </View>

        {isRed && (
          <View style={styles.fallbackRow}>
            <Pressable
              style={[styles.fallbackPill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
              onPress={() => {
                triggerLightHaptic();
                void sendFallbackWhatsApp();
              }}
            >
              <Text style={[styles.fallbackText, { color: colors.ink }, font('medium', 'en')]}>WhatsApp Alert</Text>
            </Pressable>
            <Pressable
              style={[styles.fallbackPill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
              onPress={() => {
                triggerLightHaptic();
                void sendFallbackSms();
              }}
            >
              <Text style={[styles.fallbackText, { color: colors.ink }, font('medium', 'en')]}>SMS Alert</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </AnimatedDangerSurface>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 54,
    paddingBottom: 48,
    gap: 24,
  },
  headerBlock: { gap: 4 },
  captionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  caption: { fontSize: 18, lineHeight: 24 },
  callerName: { fontSize: 24, lineHeight: 32 },
  oneSidedTag: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  oneSidedTagText: {
    fontSize: 16,
    lineHeight: 22,
  },
  heroBlock: { gap: 8 },
  displayHeadline: {
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -0.5,
  },
  heroSub: {
    fontSize: 22,
    lineHeight: 30,
  },
  meterBlock: {
    borderTopWidth: 1,
    paddingTop: 18,
    gap: 12,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
    flexWrap: 'wrap',
  },
  scoreNum: { fontSize: 40, lineHeight: 44 },
  scoreWord: { fontSize: 24, lineHeight: 30 },
  frozenTag: { fontSize: 18, lineHeight: 24 },
  scamTypeLabel: { fontSize: 22, lineHeight: 30 },
  noticeRow: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    padding: 14,
  },
  noticeText: { fontSize: 20, lineHeight: 28 },
  micTestLink: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 10,
  },
  micTestLinkText: { fontSize: 18, lineHeight: 24 },
  pauseNote: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: 16,
    padding: 18,
  },
  pauseNoteBody: { fontSize: 24, lineHeight: 33.6 },
  stackedActions: { gap: 12 },
  primaryPill: {
    paddingVertical: 20,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  outlinePill: {
    borderWidth: 2,
    paddingVertical: 18,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  bigBtnText: { fontSize: 26, lineHeight: 34, textAlign: 'center' },
  sectionHairline: {
    borderTopWidth: 1,
    paddingTop: 22,
    gap: 12,
  },
  sectionEyebrow: { fontSize: 18, lineHeight: 24 },
  reasonLine: { fontSize: 22, lineHeight: 30 },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  callerBubble: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    borderWidth: 1,
    padding: 18,
  },
  bubbleText: { fontSize: 22, lineHeight: 31 },
  fallbackRow: { flexDirection: 'row', gap: 12 },
  fallbackPill: {
    flex: 1,
    borderWidth: 1.5,
    paddingVertical: 16,
    alignItems: 'center',
  },
  fallbackText: { fontSize: 20, lineHeight: 26 },
});
