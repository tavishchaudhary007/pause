import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Phone } from 'lucide-react-native';
import { IdentitySetupCard } from '../../components/IdentitySetupCard';
import { FadeRiseView } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS, t } from '../../i18n/strings';
import { hasExplicitDisplayName } from '../../storage/profileModel';
import { openWhatsAppFamilyFallback } from '../../services/familyAlerts';
import { triggerLightHaptic } from '../../services/haptics';
import { navigateWebPath } from '../../services/webRoute';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

export function FamilyModeScreen() {
  const {
    settings,
    updateSettings,
    profile,
    getDisplayName,
    familyAlerts,
    firebaseReady,
    linkFamilyPairingCode,
    refreshFamilyAlerts,
    focusedFamilyAlertId,
    simulateTestFamilyAlert,
    sendFallbackWhatsApp,
    sendFallbackSms,
  } = usePause();

  // Family dashboard updates by itself (push also refreshes it on arrival).
  React.useEffect(() => {
    const id = setInterval(() => {
      void refreshFamilyAlerts();
    }, 10_000);
    return () => clearInterval(id);
  }, [refreshFamilyAlerts]);

  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();
  const isHi = settings.language === 'hi';
  const displayName = getDisplayName(settings.language);
  const [codeInput, setCodeInput] = useState(settings.pairedFamilyCode || '');
  const [protectedPhone, setProtectedPhone] = useState(settings.familyContactPhone || '');
  const [status, setStatus] = useState('');

  const handleCallContact = async () => {
    triggerLightHaptic();
    const target = (protectedPhone || settings.familyContactPhone).replace(/[^\d+]/g, '');
    if (!target) {
      setStatus(t('enterMemberPhone', { lang: settings.language, name: displayName }));
      return;
    }
    await Linking.openURL(`tel:${target}`);
  };

  const handleLink = async () => {
    triggerLightHaptic();
    const ok = await linkFamilyPairingCode(codeInput);
    setStatus(
      ok
        ? isHi
          ? 'फैमिली डिवाइस जुड़ गया है।'
          : 'Family device linked.'
        : isHi
          ? 'कृपया 6-अंकों का सही कोड दर्ज करें।'
          : 'Enter a valid 6-digit code.'
    );
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        { paddingHorizontal: spacing.screen, paddingBottom: 36 + insets.bottom },
      ]}
    >
      <FadeRiseView>
        <View style={styles.headerBlock}>
          <Text style={[styles.title, { color: colors.ink }, font('serif', settings.language)]}>
            {isHi ? 'परिवार सुरक्षा' : 'Family alerts'}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }, font('body', settings.language)]}>
            {isHi
              ? 'केवल रिस्क स्कोर और स्कैम प्रकार साझा होता है — बातचीत कभी नहीं।'
              : 'Shares risk score, scam type, and time only — never transcripts.'}
          </Text>
        </View>
      </FadeRiseView>

      <FadeRiseView delayMs={40}>
        <Pressable
          style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => void handleCallContact()}
        >
          <Phone size={18} strokeWidth={1.5} color={colors.onInk} />
          <Text style={[styles.primaryPillText, { color: colors.onInk }, font('semibold', settings.language)]}>
            {t('callMemberButton', { lang: settings.language, name: displayName })}
          </Text>
        </Pressable>
      </FadeRiseView>

      {!hasExplicitDisplayName(profile) && <IdentitySetupCard compact />}

      {/* Pairing Code */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardLabel, { color: colors.muted }, font('medium', settings.language)]}>
          {isHi ? '6-अंकों का पेयरिंग कोड' : '6-digit pairing code'}
        </Text>
        <Text style={[styles.codeText, { color: colors.ink }, font('digits', 'en')]}>
          {settings.pairingCode}
        </Text>
        <Text style={[styles.helperText, { color: colors.muted }, font('body', 'en')]}>
          FCM Push: {firebaseReady ? 'Active' : 'Worker feed + SMS/WhatsApp fallback'}
        </Text>
      </View>

      {/* Link Family Phone */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'परिवार का फ़ोन जोड़ें' : 'Link family phone'}
        </Text>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
            font('digits', 'en'),
          ]}
          value={codeInput}
          onChangeText={setCodeInput}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="6-digit code"
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
            font('digits', 'en'),
          ]}
          value={protectedPhone}
          onChangeText={(val) => {
            setProtectedPhone(val);
            updateSettings({ familyContactPhone: val });
          }}
          keyboardType="phone-pad"
          placeholder={isHi ? 'फ़ोन नंबर' : 'Phone number'}
          placeholderTextColor={colors.muted}
        />
        <View style={styles.row}>
          <Pressable
            style={[styles.primaryBtnSm, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => void handleLink()}
          >
            <Text style={[styles.btnText, { color: colors.onInk }, font('semibold', settings.language)]}>
              {isHi ? 'लिंक करें' : 'Link code'}
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.outlineBtnSm,
              { borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              void refreshFamilyAlerts();
            }}
          >
            <Text style={[styles.btnText, { color: colors.ink }, font('medium', settings.language)]}>
              Refresh
            </Text>
          </Pressable>
        </View>
        {status ? (
          <Text style={[styles.statusText, { color: colors.ink }, font('body', settings.language)]}>
            {status}
          </Text>
        ) : null}
      </View>

      {/* Received Alerts */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'प्राप्त अलर्ट' : 'Received alerts'}
          </Text>
          <Pressable
            style={[styles.pillSm, { borderColor: colors.hairline, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              simulateTestFamilyAlert();
            }}
          >
            <Text style={[styles.pillSmText, { color: colors.ink }, font('medium', settings.language)]}>
              + Test alert
            </Text>
          </Pressable>
        </View>

        {familyAlerts.length === 0 ? (
          <Text style={[styles.helperText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi ? 'अभी कोई अलर्ट नहीं है।' : 'No alerts received yet.'}
          </Text>
        ) : (
          familyAlerts.map((item, idx) => {
            const risk = getRiskVisual(item.riskScore, colors);
            return (
              <View
                key={item.id}
                style={[
                  styles.alertRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                  item.id === focusedFamilyAlertId && { borderWidth: 2, borderColor: risk.color, borderRadius: 12 },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.tierRow}>
                    <View style={[styles.dot, { backgroundColor: risk.color }]} />
                    <Text style={[styles.alertScore, { color: colors.ink }, font('digits', 'en')]}>
                      {item.riskScore}/100
                    </Text>
                  </View>
                  <Text style={[styles.alertTime, { color: colors.muted }, font('digits', 'en')]}>
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.alertType,
                    { color: colors.ink },
                    font('medium', settings.language, SCAM_TYPE_LABELS[item.scamType][settings.language]),
                  ]}
                >
                  {SCAM_TYPE_LABELS[item.scamType][settings.language]}
                </Text>
                <Text style={[styles.alertBody, { color: colors.muted }, font('body', settings.language, item.message)]}>
                  {item.message}
                </Text>
                <Pressable
                  style={[styles.outlineBtnSm, { borderColor: colors.hairline, borderRadius: radius.pill, marginTop: 6 }]}
                  onPress={() => {
                    triggerLightHaptic();
                    void openWhatsAppFamilyFallback(settings.familyContactPhone, item.message);
                  }}
                >
                  <Text style={[styles.btnText, { color: colors.ink }, font('medium', 'en')]}>
                    Send on WhatsApp
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </View>

      <View style={styles.row}>
        <Pressable
          style={[
            styles.outlineBtnSm,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            void sendFallbackWhatsApp();
          }}
        >
          <Text style={[styles.btnText, { color: colors.ink }, font('medium', settings.language)]}>
            Send on WhatsApp
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.outlineBtnSm,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            void sendFallbackSms();
          }}
        >
          <Text style={[styles.btnText, { color: colors.ink }, font('medium', settings.language)]}>
            SMS alert
          </Text>
        </Pressable>
      </View>

      {Platform.OS === 'web' && (
        <Pressable
          style={[styles.outlineBtnSm, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            navigateWebPath(`/family?code=${settings.pairingCode}`);
          }}
        >
          <Text style={[styles.btnText, { color: colors.ink }, font('medium', 'en')]}>
            Open /family Web Push view
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingTop: 20,
    paddingBottom: 40,
    gap: 18,
  },
  headerBlock: { gap: 6 },
  title: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
  },
  primaryPillText: { fontSize: 16, lineHeight: 22 },
  card: {
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  cardLabel: {
    fontSize: 13,
    lineHeight: 18,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  cardTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  codeText: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: 6,
  },
  helperText: {
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  row: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  primaryBtnSm: { flex: 1, paddingVertical: 13, alignItems: 'center' },
  outlineBtnSm: { flex: 1, borderWidth: 1, paddingVertical: 13, alignItems: 'center' },
  btnText: { fontSize: 15, lineHeight: 20 },
  statusText: { fontSize: 14, lineHeight: 20 },
  pillSm: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  pillSmText: { fontSize: 13, lineHeight: 18 },
  alertRow: {
    paddingVertical: 12,
    gap: 4,
  },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  alertScore: { fontSize: 15, lineHeight: 20 },
  alertTime: { fontSize: 12, lineHeight: 16 },
  alertType: { fontSize: 15, lineHeight: 21 },
  alertBody: { fontSize: 14, lineHeight: 20 },
});
