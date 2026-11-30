import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { InCallCommandConfirm } from '../shared/InCallCommandConfirm';
import { FlaggedTranscriptText } from '../../components/FlaggedTranscriptText';
import { ListeningOrb } from '../../components/ListeningOrb';
import {
  BreathingDot,
  FadeRiseView,
  QuietThinkingLine,
  RiskMeterBar,
} from '../../components/Motion';
import { WebVoiceFallbackBar } from '../../components/WebVoiceFallbackBar';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS, NEUTRAL_LABELS, getListeningHint, t } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';
import { ConfirmDialog } from './components/ConfirmDialog';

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
    lowConfidenceWarning,
    sttFallbackBanner,
    isOneSidedMode,
    accessibilityEnabled,
    setAccessibilitySetupOpen,
    isOnline,
    waitingForRealCallEnd,
    safeNumberOffer,
    dismissSafeNumberOffer,
    addSafeNumber,
    pendingNotificationIntent,
    clearPendingNotificationIntent,
    endActiveCall,
    markFalseAlarm,
    triggerReportFlow,
    sendManualFamilyAlert,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const riskVisual = getRiskVisual(riskScore, colors);
  const isDanger = riskScore >= 70;

  const [hangupGuideOpen, setHangupGuideOpen] = useState(false);
  const [reportConfirmOpen, setReportConfirmOpen] = useState(false);
  const [familyConfirmOpen, setFamilyConfirmOpen] = useState(false);
  const [familyFeedback, setFamilyFeedback] = useState('');
  const [safeNameInput, setSafeNameInput] = useState('');
  const [safePhoneInput, setSafePhoneInput] = useState('');

  useEffect(() => {
    if (safeNumberOffer) {
      setSafeNameInput(safeNumberOffer.label);
      setSafePhoneInput(
        safeNumberOffer.phone && safeNumberOffer.phone !== 'Unknown'
          ? safeNumberOffer.phone
          : ''
      );
    }
  }, [safeNumberOffer]);

  useEffect(() => {
    if (pendingNotificationIntent === 'hangup_guide') {
      setHangupGuideOpen(true);
      clearPendingNotificationIntent();
    } else if (pendingNotificationIntent === 'report') {
      setReportConfirmOpen(true);
      clearPendingNotificationIntent();
    }
  }, [pendingNotificationIntent, clearPendingNotificationIntent]);

  const handleHangupPress = () => {
    triggerLightHaptic();
    if (liveSession?.mode === 'real') {
      void endActiveCall(true);
    }
    setHangupGuideOpen(true);
  };

  const riskWord = isHi ? riskVisual.labelHi : riskVisual.labelEn;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.screen, paddingBottom: 36 + insets.bottom },
      ]}
    >
      {/* Subtle non-spoken status banners */}
      {!isOnline && (
        <View style={[styles.bannerNote, { borderColor: colors.hairline, borderLeftColor: colors.careful }]}>
          <Text style={[styles.bannerText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi ? 'ऑफ़लाइन: केवल लोकल नियम जांच सक्रिय है' : 'Offline: local rule checks active.'}
          </Text>
        </View>
      )}
      <AiOfflineBanner />
      {riskFrozen && (
        <View style={[styles.bannerNote, { borderColor: colors.hairline, borderLeftColor: colors.careful }]}>
          <Text style={[styles.bannerText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'अधिक शोर: स्कोर स्थिर रखा गया है — फ़ोन पास रखें'
              : 'Noisy audio: risk meter frozen — hold phone closer.'}
          </Text>
        </View>
      )}
      {lowConfidenceWarning && !riskFrozen && (
        <View style={[styles.bannerNote, { borderColor: colors.hairline, borderLeftColor: colors.muted }]}>
          <Text style={[styles.bannerText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'आवाज़ कम स्पष्ट है — स्पीकरफ़ोन स्पष्ट रखें'
              : 'Low speech confidence — keep speakerphone clear.'}
          </Text>
        </View>
      )}
      <InCallCommandConfirm />
      {sttFallbackBanner ? (
        <View style={[styles.bannerNote, { borderColor: colors.hairline, borderLeftColor: colors.careful }]}>
          <Text style={[styles.bannerText, { color: colors.muted }, font('body', settings.language)]}>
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
          style={[styles.bannerNote, { backgroundColor: colors.surface, borderColor: colors.hairline, borderLeftColor: colors.careful }]}
        >
          <Text style={[styles.bannerText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'Android 10+ में कॉल सुनने के लिए Accessibility चालू करें (टैप करें)।'
              : 'Tap to turn on Accessibility so Pause hears real call audio on Android 10+.'}
          </Text>
        </Pressable>
      )}
      {(micBlockedDuringCall || listeningState === 'cantHear') && (
        <View style={[styles.bannerNote, { borderColor: colors.hairline, borderLeftColor: colors.danger }]}>
          <Text style={[styles.bannerText, { color: colors.ink }, font('body', settings.language)]}>
            {micBlockedDuringCall
              ? isHi
                ? 'यह फ़ोन कॉल के दौरान माइक ब्लॉक करता है — दूसरे फ़ोन पर Pause उपयोग करें।'
                : 'This handset blocks mic access during calls. Use Pause on a second phone near the speaker.'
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
              style={[styles.micTestLinkText, { color: colors.ink }, font('semibold', settings.language)]}
            >
              {isHi ? 'माइक जांचें' : 'Run mic test'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Caller caption */}
      <FadeRiseView>
        <View style={styles.callerHeader}>
          <View style={styles.captionRow}>
            <BreathingDot
              active={Boolean(liveSession)}
              color={colors.safe}
              mutedColor={colors.muted}
              size={8}
            />
            {listeningState !== 'idle' && (
              <ListeningOrb
                state={listeningState}
                level={listeningLevel}
                language={settings.language}
                size="badge"
              />
            )}
            <Text style={[styles.modeCaption, { color: colors.muted }, font('medium', settings.language)]}>
              {liveSession?.mode === 'simulate'
                ? isHi
                  ? 'डेमो कॉल'
                  : 'Demo call'
                : isHi
                  ? 'लाइव कॉल सुरक्षा'
                  : 'Listening on speaker'}
            </Text>
          </View>
          <Text style={[styles.callerTitle, { color: colors.ink }, font('medium', settings.language)]}>
            {liveSession?.callerLabel ?? 'Active Call'}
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
                  font('medium', settings.language),
                ]}
              >
                {isHi
                  ? 'अभी केवल आपकी आवाज़ सुनाई दे रही है। पूरी सुरक्षा के लिए स्पीकर ऑन करें।'
                  : 'Hearing only you. Turn on speaker for full protection.'}
              </Text>
            </View>
          )}
        </View>
      </FadeRiseView>

      {/* Danger Hero at risk 70+: calm, firm editorial state */}
      {isDanger ? (
        <FadeRiseView>
          <View style={styles.dangerHero}>
            <Text
              style={[
                styles.dangerHeadline,
                { color: colors.ink },
                font('serif', settings.language, isHi ? 'यह धोखाधड़ी लग रही है।' : 'This looks like a scam.'),
              ]}
            >
              {isHi ? 'यह धोखाधड़ी लग रही है।' : 'This looks like a scam.'}
            </Text>
            <Text style={[styles.dangerSub, { color: colors.ink }, font('body', settings.language)]}>
              {isHi
                ? 'बैंक और पुलिस कभी कॉल पर OTP, PIN या पैसे नहीं मांगते।'
                : 'Banks and police never ask for OTP, PIN, or money over a phone call.'}
            </Text>

            <View style={styles.stackedDangerActions}>
              <Pressable
                accessibilityRole="button"
                onPress={handleHangupPress}
                style={[
                  styles.dangerFillPill,
                  { backgroundColor: colors.danger, borderRadius: radius.pill },
                ]}
              >
                <Text
                  style={[
                    styles.pillLabelLg,
                    { color: colors.onDanger },
                    font('semibold', settings.language),
                  ]}
                >
                  {isHi ? 'कॉल काटें (Hang up)' : 'Hang up'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerLightHaptic();
                  markFalseAlarm();
                }}
                style={[
                  styles.outlinePill,
                  {
                    borderColor: colors.ink,
                    borderRadius: radius.pill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillLabelLg,
                    { color: colors.ink },
                    font('medium', settings.language),
                  ]}
                >
                  {isHi ? 'यह सुरक्षित है' : "It's safe"}
                </Text>
              </Pressable>
            </View>
          </View>
        </FadeRiseView>
      ) : null}

      {/* Slim Horizontal Risk Meter + Tabular Digits */}
      <FadeRiseView delayMs={40}>
        <View style={[styles.meterSection, { borderColor: colors.hairline }]}>
          <View style={styles.meterScoreRow}>
            <View style={styles.scorePair}>
              <Text style={[styles.scoreNum, { color: colors.ink }, font('digits', 'en')]}>
                {riskScore}
              </Text>
              <Text style={[styles.scoreWord, { color: riskVisual.color }, font('medium', settings.language, riskWord)]}>
                {riskWord}
              </Text>
            </View>

            {scamType !== 'none' ? (
              <Text
                style={[
                  styles.scamTypeCaption,
                  { color: colors.muted },
                  font('medium', settings.language, SCAM_TYPE_LABELS[scamType][settings.language]),
                ]}
              >
                {SCAM_TYPE_LABELS[scamType][settings.language]}
              </Text>
            ) : null}
          </View>

          <RiskMeterBar
            score={riskScore}
            color={riskVisual.color}
            trackColor={colors.hairline}
            height={7}
          />

          {reasons.length > 0 && (
            <View style={styles.reasonPillsWrap}>
              {reasons.map((r, idx) => (
                <View
                  key={`${idx}_${r}`}
                  style={[
                    styles.reasonPill,
                    { borderColor: colors.hairline, borderRadius: radius.pill },
                  ]}
                >
                  <Text style={[styles.reasonPillText, { color: colors.muted }, font('body', settings.language, r)]}>
                    {r}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </FadeRiseView>

      <WebVoiceFallbackBar compact />

      {/* Calm Pause Warning Note (full width with thin colored left border) */}
      {lastWarningText ? (
        <View
          style={[
            styles.pauseWarningNote,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderLeftColor: riskVisual.color,
            },
          ]}
        >
          <Text style={[styles.pauseNoteLabel, { color: riskVisual.color }, font('medium', settings.language)]}>
            Pause
          </Text>
          <Text
            style={[
              styles.pauseNoteBody,
              { color: colors.ink },
              font('body', settings.language, lastWarningText),
            ]}
          >
            {lastWarningText}
          </Text>
        </View>
      ) : null}

      {/* "Add to safe numbers" Offer */}
      {safeNumberOffer && (
        <View
          style={[
            styles.offerCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: radius.card,
              padding: spacing.lg,
            },
          ]}
        >
          <Text style={[styles.offerTitle, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'जोखिम 30 कम किया गया। इस कॉलर को सुरक्षित सूची में जोड़ें?'
              : 'Risk lowered by 30. Add this caller to safe numbers?'}
          </Text>
          <TextInput
            style={[
              styles.offerInput,
              {
                backgroundColor: colors.bg,
                color: colors.ink,
                borderColor: colors.hairline,
                borderRadius: radius.input,
              },
              font('body', settings.language),
            ]}
            value={safeNameInput}
            onChangeText={setSafeNameInput}
            placeholder={isHi ? 'नाम' : 'Caller label'}
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[
              styles.offerInput,
              {
                backgroundColor: colors.bg,
                color: colors.ink,
                borderColor: colors.hairline,
                borderRadius: radius.input,
              },
              font('digits', 'en'),
            ]}
            value={safePhoneInput}
            onChangeText={setSafePhoneInput}
            keyboardType="phone-pad"
            placeholder={isHi ? 'फ़ोन नंबर' : 'Phone number'}
            placeholderTextColor={colors.muted}
          />
          <View style={styles.offerBtnRow}>
            <Pressable
              style={[
                styles.smallPill,
                { borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                dismissSafeNumberOffer();
              }}
            >
              <Text style={[styles.smallPillText, { color: colors.muted }, font('medium', settings.language)]}>
                {isHi ? 'नहीं' : 'Not now'}
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.smallPill,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                if (safePhoneInput.trim()) {
                  addSafeNumber(safeNameInput, safePhoneInput);
                } else {
                  dismissSafeNumberOffer();
                }
              }}
            >
              <Text style={[styles.smallPillText, { color: colors.onInk }, font('semibold', settings.language)]}>
                {isHi ? 'जोड़ें' : 'Add to safe numbers'}
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Action Buttons (normal/caution tier shows Hang up guide / It's safe / Report; danger tier adds quiet Report link) */}
      {!isDanger ? (
        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.actionPill,
              { backgroundColor: colors.ink, borderRadius: radius.pill },
            ]}
            onPress={handleHangupPress}
          >
            <Text style={[styles.actionPillText, { color: colors.onInk }, font('semibold', settings.language)]}>
              {isHi ? 'कॉल गाइड' : 'Hang up guide'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.actionPill,
              { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              markFalseAlarm();
            }}
          >
            <Text style={[styles.actionPillText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'सुरक्षित है' : "It's safe"}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.actionPill,
              { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              setReportConfirmOpen(true);
            }}
          >
            <Text style={[styles.actionPillText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'रिपोर्ट' : 'Report'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.quietSubActions}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              setReportConfirmOpen(true);
            }}
          >
            <Text style={[styles.quietTextBtn, { color: colors.danger }, font('medium', settings.language)]}>
              {isHi ? '1930 पर रिपोर्ट करें' : 'Report to 1930'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              setFamilyConfirmOpen(true);
            }}
          >
            <Text style={[styles.quietTextBtn, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'परिवार को बताएं' : 'Tell family'}
            </Text>
          </Pressable>
        </View>
      )}

      {waitingForRealCallEnd && (
        <Pressable
          style={[
            styles.finishPill,
            { backgroundColor: colors.ink, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            void endActiveCall(false);
          }}
        >
          <Text style={[styles.finishText, { color: colors.onInk }, font('semibold', settings.language)]}>
            {isHi ? 'कॉल समाप्त हुआ — सारांश देखें' : 'Call ended — View summary'}
          </Text>
        </Pressable>
      )}

      {!isDanger && (
        <View style={styles.quietSubActions}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              setFamilyConfirmOpen(true);
            }}
          >
            <Text style={[styles.quietTextBtn, { color: colors.muted }, font('medium', settings.language)]}>
              {isHi ? 'परिवार को अलर्ट भेजें' : 'Send family alert'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              void endActiveCall(false);
            }}
          >
            <Text style={[styles.quietTextBtn, { color: colors.muted }, font('medium', settings.language)]}>
              {isHi ? 'सुनना बंद करें' : 'Stop listening'}
            </Text>
          </Pressable>
        </View>
      )}

      {familyFeedback ? (
        <Text style={[styles.feedbackText, { color: colors.safe }, font('medium', settings.language)]}>
          {familyFeedback}
        </Text>
      ) : null}

      {/* Chat-style Live Transcript */}
      <View style={[styles.transcriptSection, { borderTopColor: colors.hairline }]}>
        <View style={styles.transcriptHeader}>
          <Text style={[styles.transcriptHeading, { color: colors.muted }, font('medium', settings.language)]}>
            {isHi ? 'लाइव बातचीत' : 'Live transcript'}
          </Text>
          {Boolean(liveSession) && <QuietThinkingLine color={colors.muted} size={5} />}
        </View>

        {interimTranscript ? (
          <View
            style={[
              styles.callerBubble,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: radius.card,
              },
            ]}
          >
            <Text style={[styles.interimText, { color: colors.muted }, font('body', settings.language, interimTranscript)]}>
              {interimTranscript}...
            </Text>
          </View>
        ) : null}

        {entries.length === 0 && !interimTranscript ? (
          <Text style={[styles.emptyTranscript, { color: colors.muted }, font('body', settings.language)]}>
            {isHi ? 'कॉलर की आवाज़ की प्रतीक्षा है...' : 'Waiting for caller audio...'}
          </Text>
        ) : (
          entries
            .slice()
            .reverse()
            .map((entry) => (
              <View
                key={entry.id}
                style={[
                  styles.callerBubble,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.hairline,
                    borderRadius: radius.card,
                  },
                ]}
              >
                <FlaggedTranscriptText
                  text={entry.text}
                  underlineColor={
                    entry.matchedRuleIds.length > 0 && !entry.markedSafe
                      ? riskScore >= 70
                        ? colors.danger
                        : colors.careful
                      : colors.careful
                  }
                  markedSafe={entry.markedSafe}
                  style={[
                    styles.bubbleText,
                    { color: entry.markedSafe ? colors.muted : colors.ink },
                    font('body', settings.language, entry.text),
                  ]}
                />
              </View>
            ))
        )}
      </View>

      {/* Hang up guide modal */}
      <Modal
        visible={hangupGuideOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHangupGuideOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.guideSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: radius.card,
                padding: spacing.lg,
              },
            ]}
          >
            <View style={styles.guideHeader}>
              <Text style={[styles.guideTitle, { color: colors.ink }, font('serif', settings.language)]}>
                {isHi ? 'कॉल सुरक्षित रूप से कैसे काटें' : 'How to hang up safely'}
              </Text>
              <Pressable onPress={() => setHangupGuideOpen(false)} hitSlop={10}>
                <X size={20} strokeWidth={1.5} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.guideStep, { color: colors.ink }, font('body', settings.language)]}>
              {isHi
                ? '1. अपने फ़ोन डायलर स्क्रीन पर जाएं और End Call दबाएं।'
                : '1. Switch to your Phone screen and tap End Call.'}
            </Text>
            <Text style={[styles.guideStep, { color: colors.ink }, font('body', settings.language)]}>
              {isHi
                ? '2. कॉलर द्वारा भेजे गए किसी भी लिंक, OTP या स्क्रीन-शेयर ऐप को न खोलें।'
                : '2. Never share OTP, UPI PIN, or install remote apps like AnyDesk.'}
            </Text>
            <Text style={[styles.guideStep, { color: colors.ink }, font('body', settings.language)]}>
              {isHi
                ? '3. संदेह होने पर अपने बैंक या परिवार को सीधे आधिकारिक नंबर पर कॉल करें।'
                : '3. Call your bank or family member back directly on a number you know.'}
            </Text>
            <View style={styles.guideActions}>
              <Pressable
                style={[
                  styles.smallPill,
                  { borderColor: colors.hairline, borderWidth: 1, borderRadius: radius.pill },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setHangupGuideOpen(false);
                }}
              >
                <Text style={[styles.smallPillText, { color: colors.ink }, font('medium', settings.language)]}>
                  {isHi ? 'बंद करें' : 'Dismiss'}
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.smallPill,
                  { backgroundColor: colors.danger, borderRadius: radius.pill },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setHangupGuideOpen(false);
                  void endActiveCall(liveSession?.mode === 'simulate');
                }}
              >
                <Text style={[styles.smallPillText, { color: colors.onDanger }, font('semibold', settings.language)]}>
                  {liveSession?.mode === 'simulate'
                    ? isHi
                      ? 'डेमो कॉल समाप्त करें'
                      : 'End demo call'
                    : isHi
                      ? 'मैंने कॉल काट दिया'
                      : 'I hung up'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={reportConfirmOpen}
        language={settings.language}
        title={isHi ? '1930 पर रिपोर्ट करें?' : 'Report call to 1930?'}
        message={
          isHi
            ? 'यह कॉल समाप्त कर देगा और 1930 साइबर क्राइम रिपोर्ट पेज खोलेगा।'
            : 'Wraps up listening and prepares a prefilled report for helpline 1930.'
        }
        confirmLabel={isHi ? 'रिपोर्ट करें' : 'Report'}
        cancelLabel={isHi ? 'रद्द करें' : 'Cancel'}
        destructive
        onCancel={() => setReportConfirmOpen(false)}
        onConfirm={() => {
          setReportConfirmOpen(false);
          void triggerReportFlow(true);
        }}
      />

      <ConfirmDialog
        visible={familyConfirmOpen}
        language={settings.language}
        title={isHi ? 'परिवार को अलर्ट भेजें?' : 'Send family alert?'}
        message={t('familyConfirmNotice', {
          lang: settings.language,
          name:
            settings.familyContactName.trim() ||
            NEUTRAL_LABELS.familyContact[settings.language],
        })}
        confirmLabel={isHi ? 'अलर्ट भेजें' : 'Send alert'}
        cancelLabel={isHi ? 'रद्द करें' : 'Cancel'}
        onCancel={() => setFamilyConfirmOpen(false)}
        onConfirm={() => {
          setFamilyConfirmOpen(false);
          void sendManualFamilyAlert().then((res) => {
            setFamilyFeedback(
              res.status === 'sent'
                ? isHi
                  ? 'परिवार को अलर्ट भेज दिया गया।'
                  : 'Family alert sent.'
                : res.status === 'disabled'
                  ? isHi
                    ? 'कोई परिवार सदस्य नहीं जोड़ा। Settings › Family में जाएं।'
                    : 'No family member added yet — go to Settings › Family to add one.'
                  : isHi
                    ? 'अलर्ट कतार में जोड़ा गया।'
                    : 'Family alert queued locally.'
            );
          });
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 12,
    paddingBottom: 40,
    gap: 20,
  },
  micTestLink: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 8,
  },
  micTestLinkText: { fontSize: 13, lineHeight: 18 },
  bannerNote: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: {
    fontSize: 13,
    lineHeight: 19,
  },
  callerHeader: {
    gap: 4,
    alignItems: 'flex-start',
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeCaption: {
    fontSize: 13,
    lineHeight: 18,
  },
  callerTitle: {
    fontSize: 20,
    lineHeight: 28,
  },
  oneSidedTag: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  oneSidedTagText: {
    fontSize: 13,
    lineHeight: 18,
  },
  dangerHero: {
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 6,
  },
  dangerHeadline: {
    fontSize: 36,
    lineHeight: 42,
    letterSpacing: -0.5,
  },
  dangerSub: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  stackedDangerActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  dangerFillPill: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  outlinePill: {
    borderWidth: 1.5,
    paddingVertical: 15,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  pillLabelLg: {
    fontSize: 16,
    lineHeight: 22,
  },
  meterSection: {
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 12,
  },
  meterScoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  scorePair: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  scoreNum: {
    fontSize: 32,
    lineHeight: 36,
  },
  scoreWord: {
    fontSize: 16,
    lineHeight: 22,
  },
  scamTypeCaption: {
    fontSize: 14,
    lineHeight: 20,
  },
  reasonPillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  reasonPill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  reasonPillText: {
    fontSize: 13,
    lineHeight: 18,
  },
  pauseWarningNote: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  pauseNoteLabel: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  pauseNoteBody: {
    fontSize: 15,
    lineHeight: 21,
  },
  offerCard: {
    borderWidth: 1,
    gap: 12,
  },
  offerTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  offerInput: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  offerBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  smallPill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  smallPillText: {
    fontSize: 14,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionPill: {
    flex: 1,
    paddingVertical: 13,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPillText: {
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  quietSubActions: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'center',
  },
  quietTextBtn: {
    fontSize: 14,
    lineHeight: 20,
    textDecorationLine: 'underline',
  },
  finishPill: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  finishText: {
    fontSize: 15,
    lineHeight: 21,
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 20,
  },
  transcriptSection: {
    borderTopWidth: 1,
    paddingTop: 20,
    gap: 12,
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  transcriptHeading: {
    fontSize: 13,
    lineHeight: 18.2,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  callerBubble: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  interimText: {
    fontSize: 15,
    lineHeight: 21,
  },
  emptyTranscript: {
    fontSize: 15,
    lineHeight: 21,
  },
  bubbleText: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18,18,17,0.52)',
    justifyContent: 'center',
    padding: 24,
  },
  guideSheet: {
    borderWidth: 1,
    gap: 12,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  guideTitle: {
    fontSize: 24,
    lineHeight: 30,
    flex: 1,
  },
  guideStep: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  guideActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
});
