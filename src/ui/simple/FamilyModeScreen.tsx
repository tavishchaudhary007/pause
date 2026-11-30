import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Phone, Volume2 } from 'lucide-react-native';
import { IdentitySetupCard } from '../../components/IdentitySetupCard';
import { ListeningOrb } from '../../components/ListeningOrb';
import { FadeRiseView } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { getPrompts, SCAM_TYPE_LABELS, t } from '../../i18n/strings';
import { hasExplicitDisplayName } from '../../storage/profileModel';
import { openWhatsAppFamilyFallback } from '../../services/familyAlerts';
import { triggerLightHaptic } from '../../services/haptics';
import { speakCalmly } from '../../services/speechService';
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
    navigate,
    goBack,
    listeningState,
    listeningLevel,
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
  const [linkStatus, setLinkStatus] = useState('');

  useEffect(() => {
    const spoken = isHi
      ? `Family mode khula hai. ${familyAlerts.length} alert mile hain.`
      : `Family mode is open. ${familyAlerts.length} alerts received.`;
    void speakCalmly(spoken, settings.language, { interrupt: false });
  }, [familyAlerts.length, isHi, settings.language]);

  const handleCallProtectedPerson = async () => {
    triggerLightHaptic();
    const target = (protectedPhone || settings.familyContactPhone).replace(/[^\d+]/g, '');
    if (!target) {
      const msg = t('enterMemberPhone', { lang: settings.language, name: displayName });
      setLinkStatus(msg);
      await speakCalmly(msg, settings.language);
      return;
    }
    await Linking.openURL(`tel:${target}`);
  };

  const handleSpeakPairingCode = async () => {
    triggerLightHaptic();
    const spaced = settings.pairingCode.split('').join(' ');
    await speakCalmly(getPrompts(settings.language).pairingCodeSpoken(spaced), settings.language);
  };

  const handleLink = async () => {
    triggerLightHaptic();
    const ok = await linkFamilyPairingCode(codeInput);
    const msg = ok
      ? isHi
        ? 'Family phone jud gaya hai!'
        : 'Family phone linked successfully!'
      : isHi
        ? '6 ankon ka sahi code daalein.'
        : 'Please enter a valid 6-digit code.';
    setLinkStatus(msg);
    await speakCalmly(msg, settings.language);
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(48, insets.top + 14),
          paddingBottom: 36 + insets.bottom,
          paddingHorizontal: spacing.screen,
        },
      ]}
    >
      <Pressable
        style={styles.backRow}
        onPress={() => {
          triggerLightHaptic();
          if (!goBack()) navigate('home');
        }}
      >
        <ArrowLeft size={24} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.backText, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'होम' : 'Home'}
        </Text>
      </Pressable>

      <FadeRiseView>
        <Text style={[styles.displayTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'परिवार सुरक्षा' : 'Family Help'}
        </Text>
      </FadeRiseView>

      {listeningState !== 'idle' && (
        <View style={styles.listeningRow}>
          <ListeningOrb
            state={listeningState}
            level={listeningLevel}
            language={settings.language}
            size="compact"
          />
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
        onPress={() => void handleCallProtectedPerson()}
      >
        <Phone size={24} strokeWidth={1.5} color={colors.onInk} />
        <Text style={[styles.bigBtnText, { color: colors.onInk }, font('semibold', settings.language)]}>
          {t('callMemberButton', { lang: settings.language, name: displayName })}
        </Text>
      </Pressable>

      {!hasExplicitDisplayName(profile) && <IdentitySetupCard compact />}

      {/* Pairing Code */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? '6-अंकों का कोड' : '6-digit pairing code'}
        </Text>
        <Text style={[styles.codeBig, { color: colors.ink }, font('digits', 'en')]}>
          {settings.pairingCode}
        </Text>
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => void handleSpeakPairingCode()}
        >
          <Volume2 size={22} strokeWidth={1.5} color={colors.ink} />
          <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'कोड बोलकर सुनें' : 'Speak pairing code'}
          </Text>
        </Pressable>
      </View>

      {/* Link Family Phone */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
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
            style={[styles.smallFillPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => void handleLink()}
          >
            <Text style={[styles.smallBtnText, { color: colors.onInk }, font('semibold', settings.language)]}>
              {isHi ? 'लिंक करें' : 'Link code'}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.smallOutlinePill, { borderColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              void refreshFamilyAlerts();
            }}
          >
            <Text style={[styles.smallBtnText, { color: colors.ink }, font('medium', 'en')]}>Refresh</Text>
          </Pressable>
        </View>
        {linkStatus ? (
          <Text style={[styles.statusText, { color: colors.ink }, font('medium', settings.language)]}>
            {linkStatus}
          </Text>
        ) : null}
        <Text style={[styles.helperText, { color: colors.muted }, font('body', 'en')]}>
          FCM Push: {firebaseReady ? 'Active' : 'Worker Feed + SMS/WhatsApp Fallback'}
        </Text>
      </View>

      {/* Received Alerts */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardHeading, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'मिले हुए अलर्ट' : 'Received alerts'}
          </Text>
          <Pressable
            style={[styles.tagPill, { borderColor: colors.ink, borderRadius: radius.pill }]}
            onPress={() => {
              triggerLightHaptic();
              simulateTestFamilyAlert();
            }}
          >
            <Text style={[styles.tagText, { color: colors.ink }, font('medium', 'en')]}>+ Test Alert</Text>
          </Pressable>
        </View>

        {familyAlerts.length === 0 ? (
          <Text style={[styles.helperText, { color: colors.ink }, font('body', settings.language)]}>
            {isHi ? 'अभी कोई संदिग्ध अलर्ट नहीं आया है।' : 'No suspicious call alerts received yet.'}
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
                  <Text style={[styles.helperText, { color: colors.muted }, font('digits', 'en')]}>
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </Text>
                </View>
                <Text style={[styles.alertType, { color: colors.ink }, font('semibold', settings.language)]}>
                  {SCAM_TYPE_LABELS[item.scamType][settings.language]}
                </Text>
                <Text style={[styles.alertBody, { color: colors.ink }, font('body', settings.language, item.message)]}>
                  {item.message}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.smallOutlinePill, { borderColor: colors.ink, borderRadius: radius.pill, marginTop: 6 }]}
                  onPress={() => {
                    triggerLightHaptic();
                    void openWhatsAppFamilyFallback(settings.familyContactPhone, item.message);
                  }}
                >
                  <Text style={[styles.smallBtnText, { color: colors.ink }, font('medium', 'en')]}>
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
          style={[styles.smallOutlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            void sendFallbackWhatsApp();
          }}
        >
          <Text style={[styles.smallBtnText, { color: colors.ink }, font('medium', 'en')]}>Send on WhatsApp</Text>
        </Pressable>
        <Pressable
          style={[styles.smallOutlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            void sendFallbackSms();
          }}
        >
          <Text style={[styles.smallBtnText, { color: colors.ink }, font('medium', 'en')]}>SMS Alert</Text>
        </Pressable>
      </View>

      {Platform.OS === 'web' && (
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.ink, backgroundColor: colors.surface, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            navigateWebPath(`/family?code=${settings.pairingCode}`);
          }}
        >
          <Text style={[styles.medBtnText, { color: colors.ink }, font('medium', 'en')]}>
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
    paddingTop: 52,
    paddingBottom: 44,
    gap: 22,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 20, lineHeight: 26 },
  displayTitle: {
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -0.5,
  },
  listeningRow: { alignItems: 'flex-start', paddingVertical: 4 },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 20,
    paddingHorizontal: 24,
  },
  bigBtnText: { fontSize: 26, lineHeight: 34 },
  card: {
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  cardHeading: { fontSize: 22, lineHeight: 30 },
  codeBig: { fontSize: 40, lineHeight: 48, letterSpacing: 6 },
  outlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.5,
    paddingVertical: 15,
    paddingHorizontal: 18,
  },
  medBtnText: { fontSize: 20, lineHeight: 28 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 20,
  },
  row: { flexDirection: 'row', gap: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  smallFillPill: { flex: 1, paddingVertical: 15, alignItems: 'center' },
  smallOutlinePill: { flex: 1, borderWidth: 1.5, paddingVertical: 15, alignItems: 'center' },
  smallBtnText: { fontSize: 18, lineHeight: 24 },
  statusText: { fontSize: 20, lineHeight: 28 },
  helperText: { fontSize: 16, lineHeight: 22.4 },
  tagPill: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6 },
  tagText: { fontSize: 15, lineHeight: 20 },
  alertRow: { paddingVertical: 12, gap: 6 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  alertScore: { fontSize: 22, lineHeight: 28 },
  alertType: { fontSize: 20, lineHeight: 28 },
  alertBody: { fontSize: 20, lineHeight: 28 },
});
