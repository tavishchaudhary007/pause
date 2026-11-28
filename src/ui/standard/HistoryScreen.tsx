import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { FadeRiseView } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';

export function HistoryScreen() {
  const { settings, recentHistory24h, selectSummary, navigate } = usePause();
  const { colors, spacing, radius, font } = usePauseTheme();
  const isHi = settings.language === 'hi';

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingHorizontal: spacing.screen }]}
    >
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
            {isHi ? 'पिछले 24 घंटे' : 'Last 24 hours'}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'कॉल ट्रांसक्रिप्ट 24 घंटे बाद स्वतः हट जाते हैं।'
              : 'Checked calls · Transcripts delete automatically after 24 hours.'}
          </Text>
        </View>
      </FadeRiseView>

      {recentHistory24h.length === 0 ? (
        <FadeRiseView delayMs={60}>
          <View style={[styles.emptyBlock, { borderTopColor: colors.hairline }]}>
            <Text style={[styles.emptyTitle, { color: colors.ink }, font('serif', settings.language)]}>
              {isHi ? 'पिछले 24 घंटे में कोई कॉल नहीं।' : 'No checked calls yet.'}
            </Text>
            <Text style={[styles.emptyBody, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'होम से "इस कॉल को सुनें" या डेमो कॉल चलाकर देखें।'
                : 'Start from Home using Listen to this call or Try a demo call.'}
            </Text>
            <Pressable
              style={[
                styles.ctaPill,
                { backgroundColor: colors.ink, borderRadius: radius.pill },
              ]}
              onPress={() => {
                triggerLightHaptic();
                navigate('home');
              }}
            >
              <Text style={[styles.ctaText, { color: colors.onInk }, font('semibold', settings.language)]}>
                {isHi ? 'होम पर जाएं' : 'Go to Home'}
              </Text>
            </Pressable>
          </View>
        </FadeRiseView>
      ) : (
        <FadeRiseView delayMs={60}>
          <View style={[styles.listWrap, { borderTopColor: colors.hairline }]}>
            {recentHistory24h.map((item) => {
              const risk = getRiskVisual(item.riskScore, colors);
              const timeLabel = new Date(item.startedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              const displayNumber =
                item.callerNumber && item.callerNumber !== 'Unknown'
                  ? item.callerNumber
                  : item.callerLabel;
              const scamLabel = SCAM_TYPE_LABELS[item.scamType][settings.language];

              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => {
                    triggerLightHaptic();
                    selectSummary(item);
                    navigate('after_call');
                  }}
                  style={[styles.row, { borderBottomColor: colors.hairline }]}
                >
                  <View style={styles.leftCol}>
                    <Text
                      style={[styles.numberText, { color: colors.ink }, font('medium', settings.language, displayNumber)]}
                      numberOfLines={1}
                    >
                      {displayNumber}
                    </Text>
                    <Text
                      style={[styles.scamText, { color: colors.muted }, font('body', settings.language, scamLabel)]}
                      numberOfLines={1}
                    >
                      {scamLabel}
                    </Text>
                  </View>

                  <View style={styles.rightCol}>
                    <Text style={[styles.timeText, { color: colors.muted }, font('digits', 'en')]}>
                      {timeLabel}
                    </Text>
                    <View style={[styles.riskDot, { backgroundColor: risk.color }]} />
                    <ChevronRight size={17} strokeWidth={1.5} color={colors.muted} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </FadeRiseView>
      )}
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
  headerBlock: {
    alignItems: 'flex-start',
    gap: 6,
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
  },
  emptyBlock: {
    borderTopWidth: 1,
    paddingTop: 28,
    alignItems: 'flex-start',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 26,
    lineHeight: 32,
  },
  emptyBody: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  ctaPill: {
    paddingHorizontal: 22,
    paddingVertical: 13,
    marginTop: 6,
  },
  ctaText: {
    fontSize: 15,
    lineHeight: 20,
  },
  listWrap: {
    borderTopWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    borderBottomWidth: 1,
    gap: 12,
  },
  leftCol: {
    flex: 1,
    gap: 3,
  },
  numberText: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  scamText: {
    fontSize: 14,
    lineHeight: 20,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeText: {
    fontSize: 13,
    lineHeight: 18,
  },
  riskDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
