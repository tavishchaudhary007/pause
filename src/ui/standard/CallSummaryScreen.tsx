import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlaggedTranscriptText } from '../../components/FlaggedTranscriptText';
import { FadeRiseView, RiskMeterBar } from '../../components/Motion';
import { isPhoneBlocked, isPhoneInSafeNumbers } from '../../engine/modeHelpers';
import { usePause } from '../../hooks/usePause';
import { SCAM_HOW_IT_WORKS, SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { loadTranscriptForCall } from '../../storage/mmkvStorage';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';
import { ConfirmDialog } from './components/ConfirmDialog';

export function CallSummaryScreen() {
  const {
    settings,
    activeSummary,
    navigate,
    triggerReportFlow,
    blockNumber,
    unblockNumber,
    addSafeNumber,
    sendManualFamilyAlert,
    shareWarningWithFamily,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const transcriptRecord = useMemo(() => {
    if (!activeSummary || activeSummary.transcriptDeleted) return null;
    return loadTranscriptForCall(activeSummary.id);
  }, [activeSummary]);

  if (!activeSummary) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.bg, paddingHorizontal: spacing.screen }]}>
        <Text style={[styles.emptyTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'कोई कॉल सारांश उपलब्ध नहीं है।' : 'No call summary selected.'}
        </Text>
        <Pressable
          style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            navigate('history');
          }}
        >
          <Text style={[styles.primaryPillText, { color: colors.onInk }, font('semibold', settings.language)]}>
            {isHi ? 'इतिहास देखें' : 'View history'}
          </Text>
        </Pressable>
      </View>
    );
  }

  const risk = getRiskVisual(activeSummary.riskScore, colors);
  const headline = SCAM_TYPE_LABELS[activeSummary.scamType][settings.language];
  const blocked = isPhoneBlocked(activeSummary.callerNumber, settings.blockedNumbers);
  const safeSaved = isPhoneInSafeNumbers(activeSummary.callerNumber, settings.safeNumbers);
  const canSaveOrBlockNumber =
    Boolean(activeSummary.callerNumber) && activeSummary.callerNumber !== 'Unknown';
  const listedReasons = activeSummary.reasons.slice(0, 3);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.screen, paddingBottom: 36 + insets.bottom },
      ]}
    >
      {/* Note Header */}
      <FadeRiseView>
        <View style={styles.noteHeader}>
          <Text style={[styles.callerMeta, { color: colors.muted }, font('body', settings.language)]}>
            {activeSummary.callerNumber !== 'Unknown'
              ? activeSummary.callerNumber
              : activeSummary.callerLabel}{' '}
            · {new Date(activeSummary.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>

          <Text style={[styles.headline, { color: colors.ink }, font('serif', settings.language, headline)]}>
            {headline}
          </Text>

          <View style={styles.scoreRow}>
            <Text style={[styles.scoreVal, { color: colors.ink }, font('digits', 'en')]}>
              {activeSummary.riskScore}/100
            </Text>
            <View style={styles.tierRow}>
              <View style={[styles.dot, { backgroundColor: risk.color }]} />
              <Text style={[styles.tierLabel, { color: risk.color }, font('medium', settings.language)]}>
                {isHi ? risk.labelHi : risk.labelEn}
              </Text>
            </View>
          </View>

          <RiskMeterBar
            score={activeSummary.riskScore}
            color={risk.color}
            trackColor={colors.hairline}
            height={7}
          />
        </View>
      </FadeRiseView>

      {/* Reasons list with 1px hairlines */}
      <FadeRiseView delayMs={50}>
        <View style={[styles.section, { borderTopColor: colors.hairline }]}>
          <Text style={[styles.sectionLabel, { color: colors.muted }, font('medium', settings.language)]}>
            {isHi ? 'मुख्य कारण' : 'Why Pause flagged this'}
          </Text>
          {listedReasons.length === 0 ? (
            <Text style={[styles.bodyText, { color: colors.muted }, font('body', settings.language)]}>
              {isHi ? 'कोई संदिग्ध संकेत नहीं मिला।' : 'No suspicious signals detected.'}
            </Text>
          ) : (
            <View>
              {listedReasons.map((r, i) => (
                <View
                  key={`${i}_${r}`}
                  style={[
                    styles.reasonRow,
                    i > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                  ]}
                >
                  <Text style={[styles.reasonText, { color: colors.ink }, font('body', settings.language, r)]}>
                    {r}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </FadeRiseView>

      {/* How This Scam Works */}
      <FadeRiseView delayMs={100}>
        <View style={[styles.section, { borderTopColor: colors.hairline }]}>
          <Text style={[styles.sectionLabel, { color: colors.muted }, font('medium', settings.language)]}>
            {isHi ? 'यह धोखाधड़ी कैसे काम करती है' : 'How this works'}
          </Text>
          <Text
            style={[
              styles.bodyText,
              { color: colors.ink },
              font('body', settings.language, SCAM_HOW_IT_WORKS[activeSummary.scamType][settings.language]),
            ]}
          >
            {SCAM_HOW_IT_WORKS[activeSummary.scamType][settings.language]}
          </Text>
        </View>
      </FadeRiseView>

      {/* Actions */}
      <FadeRiseView delayMs={140}>
        <View style={[styles.section, { borderTopColor: colors.hairline }]}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.primaryPill,
              {
                backgroundColor: activeSummary.riskScore >= 70 ? colors.danger : colors.ink,
                borderRadius: radius.pill,
              },
            ]}
            onPress={() => {
              triggerLightHaptic();
              setReportDialogOpen(true);
            }}
          >
            <Text
              style={[
                styles.primaryPillText,
                { color: activeSummary.riskScore >= 70 ? colors.onDanger : colors.onInk },
                font('semibold', settings.language),
              ]}
            >
              {activeSummary.reportedTo1930
                ? isHi
                  ? '1930 पर रिपोर्ट की गई (दोबारा खोलें)'
                  : 'Reported to 1930'
                : isHi
                  ? '1930 पर रिपोर्ट करें'
                  : 'Report to 1930'}
            </Text>
          </Pressable>

          <View style={styles.secondaryPair}>
            <Pressable
              accessibilityRole="button"
              style={[
                styles.outlinePill,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surface,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => {
                triggerLightHaptic();
                if (!canSaveOrBlockNumber) {
                  setStatusMessage(
                    isHi ? 'कॉलर नंबर उपलब्ध नहीं है।' : 'Caller number is unavailable.'
                  );
                  return;
                }
                if (blocked) {
                  unblockNumber(activeSummary.callerNumber);
                  setStatusMessage(isHi ? 'नंबर अनब्लॉक किया गया।' : 'Number unblocked.');
                } else {
                  blockNumber(activeSummary.callerNumber);
                  setStatusMessage(
                    isHi
                      ? `${activeSummary.callerNumber} ब्लॉक सूची में जोड़ा गया।`
                      : `${activeSummary.callerNumber} added to Pause block list.`
                  );
                }
              }}
            >
              <Text style={[styles.outlinePillText, { color: colors.ink }, font('medium', settings.language)]}>
                {blocked ? (isHi ? 'अनब्लॉक' : 'Blocked') : isHi ? 'ब्लॉक करें' : 'Block'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={[
                styles.outlinePill,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surface,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => {
                triggerLightHaptic();
                setShareDialogOpen(true);
              }}
            >
              <Text style={[styles.outlinePillText, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'परिवार को बताएं' : 'Tell family'}
              </Text>
            </Pressable>
          </View>

          {activeSummary.riskScore < 70 && canSaveOrBlockNumber && !safeSaved && (
            <Pressable
              style={[
                styles.outlinePill,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surface,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => {
                triggerLightHaptic();
                addSafeNumber(activeSummary.callerLabel, activeSummary.callerNumber);
                setStatusMessage(isHi ? 'Safe Numbers में जोड़ा गया।' : 'Added to safe numbers.');
              }}
            >
              <Text style={[styles.outlinePillText, { color: colors.ink }, font('medium', settings.language)]}>
                {isHi ? 'Safe Numbers में जोड़ें' : 'Add to safe numbers'}
              </Text>
            </Pressable>
          )}

          {statusMessage ? (
            <Text style={[styles.statusNote, { color: colors.muted }, font('body', settings.language)]}>
              {statusMessage}
            </Text>
          ) : null}
        </View>
      </FadeRiseView>

      {/* Transcript note (auto-deletes after 24h) */}
      <View style={[styles.section, { borderTopColor: colors.hairline }]}>
        <Text style={[styles.sectionLabel, { color: colors.muted }, font('medium', settings.language)]}>
          {isHi ? 'ट्रांसक्रिप्ट (24 घंटे में स्वतः नष्ट)' : 'Transcript · Auto-deletes in 24h'}
        </Text>
        {!transcriptRecord ? (
          <Text style={[styles.bodyText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'गोपनीयता नियम: ट्रांसक्रिप्ट हटा दिया गया। कोई ऑडियो सेव नहीं हुआ।'
              : 'Transcript auto-deleted or unavailable. Zero audio saved.'}
          </Text>
        ) : (
          <View style={styles.bubblesCol}>
            {transcriptRecord.entries.map((entry) => (
              <View
                key={entry.id}
                style={[
                  styles.bubble,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.hairline,
                    borderRadius: radius.card,
                  },
                ]}
              >
                <FlaggedTranscriptText
                  text={entry.text}
                  underlineColor={risk.color}
                  markedSafe={entry.markedSafe}
                  style={[styles.bubbleText, { color: colors.ink }, font('body', settings.language, entry.text)]}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      <ConfirmDialog
        visible={reportDialogOpen}
        language={settings.language}
        title={isHi ? '1930 पर रिपोर्ट करें?' : 'Report to 1930?'}
        message={
          isHi
            ? `कॉलर ${activeSummary.callerNumber} के विवरण के साथ 1930 रिपोर्ट स्क्रीन खोलें?`
            : `Prepare a prefilled report for ${activeSummary.callerNumber} and open 1930 options?`
        }
        confirmLabel={isHi ? 'रिपोर्ट खोलें' : 'Continue'}
        cancelLabel={isHi ? 'रद्द करें' : 'Cancel'}
        destructive
        onCancel={() => setReportDialogOpen(false)}
        onConfirm={() => {
          setReportDialogOpen(false);
          void triggerReportFlow(true);
        }}
      />

      <ConfirmDialog
        visible={shareDialogOpen}
        language={settings.language}
        title={isHi ? 'परिवार को चेतावनी साझा करें?' : 'Share warning with family?'}
        message={
          isHi
            ? 'केवल रिस्क स्कोर, स्कैम प्रकार और सुरक्षा सलाह साझा की जाएगी — बातचीत का ट्रांसक्रिप्ट नहीं।'
            : 'Shares only risk score, scam type, and safety guidance — never your transcript.'
        }
        confirmLabel={isHi ? 'साझा करें' : 'Share warning'}
        cancelLabel={isHi ? 'रद्द करें' : 'Cancel'}
        onCancel={() => setShareDialogOpen(false)}
        onConfirm={() => {
          setShareDialogOpen(false);
          if (settings.familyAlertsOptIn) {
            void sendManualFamilyAlert();
          }
          void shareWarningWithFamily(activeSummary);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 20,
    paddingBottom: 40,
    gap: 24,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 16,
  },
  emptyTitle: { fontSize: 26, lineHeight: 32 },
  noteHeader: {
    alignItems: 'flex-start',
    gap: 10,
  },
  callerMeta: {
    fontSize: 13,
    lineHeight: 18.2,
  },
  headline: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  scoreVal: {
    fontSize: 22,
    lineHeight: 28,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tierLabel: {
    fontSize: 15,
    lineHeight: 20,
  },
  section: {
    borderTopWidth: 1,
    paddingTop: 20,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 13,
    lineHeight: 18.2,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  reasonRow: {
    paddingVertical: 12,
  },
  reasonText: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  bodyText: {
    fontSize: 16,
    lineHeight: 23,
  },
  primaryPill: {
    paddingVertical: 15,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  primaryPillText: {
    fontSize: 16,
    lineHeight: 22,
  },
  secondaryPair: {
    flexDirection: 'row',
    gap: 10,
  },
  outlinePill: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  outlinePillText: {
    fontSize: 15,
    lineHeight: 20,
  },
  statusNote: {
    fontSize: 14,
    lineHeight: 20,
  },
  bubblesCol: {
    gap: 10,
  },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
  },
});
