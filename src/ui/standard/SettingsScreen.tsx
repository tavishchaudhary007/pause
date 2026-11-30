import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronRight, Lock, UserPlus } from 'lucide-react-native';
import { CalmSwitch } from '../../components/CalmSwitch';
import { IdentitySetupCard } from '../../components/IdentitySetupCard';
import { FadeRiseView } from '../../components/Motion';
import { CONTACT_RELATIONS, formatRelationLabel } from '../../constants/profileOptions';
import { usePause } from '../../hooks/usePause';
import { NEUTRAL_LABELS, t } from '../../i18n/strings';
import { registerPairingCodeOnWorker } from '../../services/cloudApi';
import { triggerLightHaptic } from '../../services/haptics';
import { hasExplicitDisplayName } from '../../storage/profileModel';
import { usePauseTheme } from '../../theme/pauseTheme';
import type { ContactRelation } from '../../types/pause';
import { OfflineModelsRow } from '../shared/OfflineModelsRow';
import { PinLockModal } from '../shared/PinLockModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { OverlayExplainModal } from './components/OverlayExplainModal';

export function SettingsScreen() {
  const {
    settings,
    profile,
    updateSettings,
    switchUiMode,
    lockSimpleModeWithPin,
    contacts,
    pickContactForFamily,
    addSafeNumber,
    removeSafeNumber,
    unblockNumber,
    deleteAllDataNow,
    overlayPermissionGranted,
    requestOverlayPermission,
    accessibilityEnabled,
    setAccessibilitySetupOpen,
    callScreeningRoleAvailable,
    callScreeningRoleHeld,
    requestCallScreeningPermission,
    navigate,
    firebaseReady,
    getDisplayName,
    saveFamilyContact,
  } = usePause();

  const { colors, spacing, radius, font } = usePauseTheme();
  const isHi = settings.language === 'hi';

  const [contactName, setContactName] = useState(settings.familyContactName);
  const [contactRelation, setContactRelation] = useState<ContactRelation>(
    settings.familyContactRelation ?? contacts[0]?.relation ?? 'Other'
  );
  const [contactPhone, setContactPhone] = useState(settings.familyContactPhone);
  const [safeLabel, setSafeLabel] = useState('');
  const [safePhone, setSafePhone] = useState('');
  const [workerDraft, setWorkerDraft] = useState(settings.workerUrl);
  const [statusBanner, setStatusBanner] = useState('');

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [overlayExplainOpen, setOverlayExplainOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const handlePickContact = async () => {
    triggerLightHaptic();
    const picked = await pickContactForFamily();
    if (picked) {
      setContactName(picked.name);
      setContactRelation(picked.relation ?? 'Other');
      setContactPhone(picked.phone);
      setStatusBanner(isHi ? `संपर्क चुना गया: ${picked.name}` : `Selected contact: ${picked.name}`);
    } else {
      setStatusBanner(
        isHi
          ? 'फ़ोन संपर्क पिकर उपलब्ध नहीं है — नीचे नाम और नंबर दर्ज करें।'
          : 'System contact picker unavailable — choose a saved contact or enter below.'
      );
    }
  };

  const handleToggleFloatingBubble = (next: boolean) => {
    if (!next) {
      updateSettings({ floatingBubbleEnabled: false });
      return;
    }
    if (overlayPermissionGranted) {
      updateSettings({ floatingBubbleEnabled: true });
    } else {
      setOverlayExplainOpen(true);
    }
  };

  const handleSaveEngineSettings = () => {
    triggerLightHaptic();
    const trimmedName = contactName.trim();
    const trimmedPhone = contactPhone.trim();

    updateSettings({
      workerUrl: workerDraft.trim(),
      workerUrlCustomized: true,
      familyContactRelation: contactRelation,
      ...(!trimmedName && !trimmedPhone
        ? { familyContactName: '', familyContactPhone: '' }
        : {}),
    });

    if (trimmedPhone && !trimmedName) {
      setStatusBanner(t('blankContactPrompt', { lang: settings.language }));
      return;
    }

    if (trimmedName) {
      saveFamilyContact({
        name: trimmedName,
        relation: contactRelation,
        phone: trimmedPhone,
      });
    }

    if (workerDraft.trim()) {
      if (!hasExplicitDisplayName(profile)) {
        setStatusBanner(t('askAddressAs', { lang: settings.language }));
        return;
      }
      void registerPairingCodeOnWorker(
        workerDraft.trim(),
        settings.pairingCode,
        getDisplayName(settings.language)
      );
    }

    setStatusBanner(isHi ? 'सेटिंग्स सहेजी गईं।' : 'Settings saved.');
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[styles.content, { paddingHorizontal: spacing.screen }]}
    >
      <FadeRiseView>
        <Text style={[styles.pageTitle, { color: colors.ink }, font('serif', settings.language)]}>
          {isHi ? 'सेटिंग्स' : 'Settings'}
        </Text>
      </FadeRiseView>

      {statusBanner ? (
        <View style={[styles.infoBanner, { borderColor: colors.hairline, borderLeftColor: colors.ink }]}>
          <Text style={[styles.infoBannerText, { color: colors.ink }, font('body', settings.language)]}>
            {statusBanner}
          </Text>
        </View>
      ) : null}

      {/* App Mode & Parent Lock */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'ऐप मोड' : 'App mode'}
        </Text>
        <Text style={[styles.helperText, { color: colors.muted }, font('body', settings.language)]}>
          {isHi
            ? 'दोनों मोड एक ही स्कैम पहचान इंजन और गोपनीयता नियम साझा करते हैं।'
            : 'Both modes share the same scam detection engine and 24-hour privacy guarantees.'}
        </Text>

        <View style={styles.row}>
          <Pressable
            style={[
              styles.segPill,
              { backgroundColor: colors.ink, borderRadius: radius.pill },
            ]}
          >
            <Text style={[styles.segText, { color: colors.onInk }, font('semibold', settings.language)]}>
              {isHi ? 'स्टैंडर्ड' : 'Standard'}
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segPill,
              { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.bg, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              switchUiMode('simple');
            }}
          >
            <Text style={[styles.segText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'सिम्पल मोड' : 'Simple mode'}
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.outlinePill,
            { borderColor: colors.hairline, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            setPinModalOpen(true);
          }}
        >
          <Lock size={15} strokeWidth={1.5} color={colors.ink} />
          <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi
              ? 'माता-पिता के लिए Simple मोड PIN से लॉक करें'
              : 'Set Simple mode for a parent with 4-digit PIN'}
          </Text>
        </Pressable>
      </View>

      {/* Language */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'भाषा' : 'Language'}
        </Text>
        <View style={styles.row}>
          <Pressable
            style={[
              styles.segPill,
              settings.language === 'en'
                ? { backgroundColor: colors.ink, borderRadius: radius.pill }
                : { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.bg, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ language: 'en', languageAskedOnce: true });
            }}
          >
            <Text
              style={[
                styles.segText,
                { color: settings.language === 'en' ? colors.onInk : colors.ink },
                font('medium', 'en'),
              ]}
            >
              English
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segPill,
              settings.language === 'hi'
                ? { backgroundColor: colors.ink, borderRadius: radius.pill }
                : { borderColor: colors.hairline, borderWidth: 1, backgroundColor: colors.bg, borderRadius: radius.pill },
            ]}
            onPress={() => {
              triggerLightHaptic();
              updateSettings({ language: 'hi', languageAskedOnce: true });
            }}
          >
            <Text
              style={[
                styles.segText,
                { color: settings.language === 'hi' ? colors.onInk : colors.ink },
                font('medium', 'hi', 'हिंदी'),
              ]}
            >
              हिंदी (Hindi)
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Call Protection & Alerts */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'कॉल सुरक्षा और अलर्ट' : 'Protection & alerts'}
        </Text>

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'अनजान कॉल पर ऑटो-सुनें' : 'Auto-listen on unknown calls'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi ? 'कॉल उठते ही निगरानी शुरू करें' : 'Starts monitoring automatically when answered'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.autoListenUnknownCalls}
            onValueChange={(v) => updateSettings({ autoListenUnknownCalls: v })}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'वॉइस चेतावनी' : 'Voice warnings'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'स्टैंडर्ड मोड में डिफ़ॉल्ट बंद; टेक्स्ट अलर्ट चालू रहते हैं'
                : 'Off by default in Standard mode; screen alerts stay on'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.voiceWarningsEnabled}
            onValueChange={(v) => updateSettings({ voiceWarningsEnabled: v })}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'वाइब्रेशन' : 'Vibration'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi ? 'संदिग्ध कॉल पर वाइब्रेट करें' : 'Gentle pulse on alerts, strong pattern on danger'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.vibrationEnabled}
            onValueChange={(v) => updateSettings({ vibrationEnabled: v })}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? '8 सेकंड मौन पर फैमिली अलर्ट' : 'Silence auto family alert'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'जोखिम 85+ पर 8 सेकंड प्रतिक्रिया न मिलने पर अलर्ट भेजता है'
                : 'Off by default; notifies family if silent after 8s at risk 85+'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.silenceAutoAlertEnabled}
            onValueChange={(v) => updateSettings({ silenceAutoAlertEnabled: v })}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'डायलर के ऊपर फ्लोटिंग रिस्क बबल' : 'Floating risk bubble over dialer'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {overlayPermissionGranted
                ? isHi
                  ? 'अनुमति मिली हुई है'
                  : 'Permission granted (optional)'
                : isHi
                  ? 'वैकल्पिक — बिना इसके भी पूरा ऐप काम करता है'
                  : 'Optional — Pause works fully without it'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.floatingBubbleEnabled && overlayPermissionGranted}
            onValueChange={handleToggleFloatingBubble}
          />
        </View>

        {Platform.OS === 'android' && (
          <>
            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchCol}>
                <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
                  {isHi ? 'कॉल पर Pause कार्ड दिखाएं' : 'Show Pause card on calls'}
                </Text>
                <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
                  {overlayPermissionGranted
                    ? isHi
                      ? 'कॉल के दौरान स्क्रीन पर छोटा कार्ड दिखेगा'
                      : 'Shows a small draggable card over the call screen'
                    : isHi
                      ? 'इसके लिए "अन्य ऐप्स के ऊपर दिखाएं" अनुमति चाहिए'
                      : 'Needs "Display over other apps" permission'}
                </Text>
              </View>
              <CalmSwitch
                value={settings.showCallOverlay}
                onValueChange={(v) => {
                  updateSettings({ showCallOverlay: v });
                  if (v && !overlayPermissionGranted) {
                    requestOverlayPermission();
                  }
                }}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchCol}>
                <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
                  {isHi ? 'केवल अनजान नंबरों के लिए' : 'Only for unknown numbers'}
                </Text>
                <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
                  {isHi
                    ? 'जाने-पहचाने संपर्कों और सेफ नंबरों पर कार्ड नहीं दिखेगा'
                    : 'Known contacts and safe numbers stay quiet'}
                </Text>
              </View>
              <CalmSwitch
                value={settings.overlayOnlyUnknown}
                onValueChange={(v) => updateSettings({ overlayOnlyUnknown: v })}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchCol}>
                <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
                  {isHi ? 'खतरे पर कार्ड अपने आप खोलें' : 'Auto-expand on danger'}
                </Text>
                <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
                  {isHi
                    ? 'जोखिम 70+ होते ही कार्ड बड़ा और लाल हो जाएगा'
                    : 'Card opens in red with a strong warning at risk 70+'}
                </Text>
              </View>
              <CalmSwitch
                value={settings.overlayAutoExpandDanger}
                onValueChange={(v) => updateSettings({ overlayAutoExpandDanger: v })}
              />
            </View>
          </>
        )}

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'कॉल ऑडियो Accessibility' : 'Call audio Accessibility service'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {accessibilityEnabled
                ? isHi
                  ? 'चालू है — Android 10+ कॉल सुनने के लिए सक्रिय'
                  : 'On — Android shares speakerphone audio during calls'
                : isHi
                  ? 'बंद है — Installed apps > Pause > On चुनें'
                  : 'Off — tap below to open guided Accessibility setup'}
            </Text>
          </View>
          <Text
            style={[
              styles.removeText,
              { color: accessibilityEnabled ? colors.safe : colors.careful },
              font('semibold', settings.language),
            ]}
          >
            {accessibilityEnabled ? 'ON' : 'OFF'}
          </Text>
        </View>
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.hairline, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            setAccessibilitySetupOpen(true);
          }}
        >
          <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'Accessibility सेटअप खोलें' : 'Set up call audio Accessibility'}
          </Text>
        </Pressable>

        {callScreeningRoleAvailable && (
          <>
            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
            <View style={styles.switchRow}>
              <View style={styles.switchCol}>
                <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
                  {isHi ? 'अनजान नंबर स्क्रीनिंग' : 'Unknown caller alerts (Call screening)'}
                </Text>
                <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
                  {callScreeningRoleHeld
                    ? isHi
                      ? 'सक्रिय — अनजान नंबर पर घंटी के समय बोलकर सतर्क करता है'
                      : 'Active — alerts & speaks when a non-contact calls'
                    : isHi
                      ? 'अनजान नंबर पर बोलेगा: "Anjaan number. Speaker par daal ke Pause chalu kijiye."'
                      : 'Needs Caller ID role — warns before you put the phone to your ear'}
                </Text>
              </View>
              <Text
                style={[
                  styles.removeText,
                  { color: callScreeningRoleHeld ? colors.safe : colors.muted },
                  font('semibold', settings.language),
                ]}
              >
                {callScreeningRoleHeld ? 'ON' : 'OFF'}
              </Text>
            </View>
            {!callScreeningRoleHeld && (
              <Pressable
                style={[styles.outlinePill, { borderColor: colors.hairline, borderRadius: radius.pill }]}
                onPress={() => {
                  triggerLightHaptic();
                  void requestCallScreeningPermission();
                }}
              >
                <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
                  {isHi ? 'अनजान कॉल अलर्ट चालू करें' : 'Enable unknown caller screening'}
                </Text>
              </Pressable>
            )}
          </>
        )}
      </View>

      {/* Family Alerts */}
      <IdentitySetupCard />

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'फैमिली अलर्ट' : 'Family alerts'}
        </Text>

        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'उच्च जोखिम पर परिवार को अलर्ट भेजें' : 'Enable family alerts'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? 'केवल रिस्क स्कोर और प्रकार भेजा जाता है — ट्रांसक्रिप्ट कभी नहीं'
                : 'Shares risk score & scam type only — never transcripts'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.familyAlertsOptIn}
            onValueChange={(v) => updateSettings({ familyAlertsOptIn: v })}
          />
        </View>

        <Pressable
          style={[
            styles.outlinePill,
            { borderColor: colors.hairline, borderRadius: radius.pill },
          ]}
          onPress={() => void handlePickContact()}
        >
          <UserPlus size={16} strokeWidth={1.5} color={colors.ink} />
          <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'संपर्क चुनें' : 'Pick family contact'}
          </Text>
        </Pressable>

        {contacts.length > 0 && (
          <View style={styles.chipWrap}>
            {contacts.slice(0, 4).map((c) => {
              const selected = settings.familyContactPhone === c.phone;
              const relLabel = formatRelationLabel(c.relation ?? 'Other', settings.language);
              return (
                <Pressable
                  key={c.id}
                  style={[
                    styles.contactChip,
                    {
                      backgroundColor: selected ? colors.ink : colors.bg,
                      borderColor: colors.hairline,
                      borderRadius: radius.pill,
                    },
                  ]}
                  onPress={() => {
                    triggerLightHaptic();
                    setContactName(c.name);
                    setContactRelation(c.relation ?? 'Other');
                    setContactPhone(c.phone);
                    updateSettings({
                      familyContactName: c.name,
                      familyContactRelation: c.relation ?? 'Other',
                      familyContactPhone: c.phone,
                      familyAlertsOptIn: true,
                    });
                  }}
                >
                  <Text
                    style={[
                      styles.contactChipText,
                      { color: selected ? colors.onInk : colors.ink },
                      font('body', settings.language, c.name),
                    ]}
                  >
                    {c.name} ({relLabel}) · {c.phone}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.chipWrap}>
          {CONTACT_RELATIONS.map((rel) => {
            const active = contactRelation === rel.value;
            return (
              <Pressable
                key={rel.value}
                accessibilityRole="button"
                style={[
                  styles.contactChip,
                  {
                    backgroundColor: active ? colors.ink : colors.bg,
                    borderColor: active ? colors.ink : colors.hairline,
                    borderRadius: radius.pill,
                  },
                ]}
                onPress={() => {
                  triggerLightHaptic();
                  setContactRelation(rel.value);
                }}
              >
                <Text
                  style={[
                    styles.contactChipText,
                    { color: active ? colors.onInk : colors.ink },
                    font('body', settings.language),
                  ]}
                >
                  {isHi ? rel.hi : rel.en}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
            font('body', settings.language),
          ]}
          value={contactName}
          onChangeText={setContactName}
          placeholder={isHi ? 'परिवार के संपर्क का नाम' : 'Family contact name'}
          placeholderTextColor={colors.muted}
        />
        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
            font('digits', 'en'),
          ]}
          value={contactPhone}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          placeholder={isHi ? 'परिवार का फ़ोन नंबर' : 'Family phone number'}
          placeholderTextColor={colors.muted}
        />

        <View style={styles.rowBetween}>
          <Text style={[styles.helperText, { color: colors.muted }, font('digits', 'en')]}>
            Code {settings.pairingCode} · FCM {firebaseReady ? 'ready' : 'fallback'}
          </Text>
          <Pressable
            style={styles.linkBtn}
            onPress={() => {
              triggerLightHaptic();
              navigate('family_mode');
            }}
          >
            <Text style={[styles.linkText, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'डैशबोर्ड' : 'Open dashboard'}
            </Text>
            <ChevronRight size={15} strokeWidth={1.5} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      {/* Safe Numbers List */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'सुरक्षित नंबर सूची' : 'Safe numbers'}
        </Text>
        <Text style={[styles.helperText, { color: colors.muted }, font('body', settings.language)]}>
          {isHi
            ? 'इन सेव किए गए नंबरों के लिए झूठी चेतावनियां कम रखी जाती हैं।'
            : 'Safe callers saved from calls or added manually.'}
        </Text>

        <View style={styles.row}>
          <TextInput
            style={[
              styles.input,
              styles.flex1,
              { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
              font('body', settings.language),
            ]}
            value={safeLabel}
            onChangeText={setSafeLabel}
            placeholder={isHi ? 'नाम' : 'Name'}
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[
              styles.input,
              styles.flex1,
              { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
              font('digits', 'en'),
            ]}
            value={safePhone}
            onChangeText={setSafePhone}
            keyboardType="phone-pad"
            placeholder={isHi ? 'नंबर' : 'Phone'}
            placeholderTextColor={colors.muted}
          />
        </View>
        <Pressable
          style={[styles.outlinePill, { borderColor: colors.hairline, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            if (!safePhone.trim()) return;
            addSafeNumber(safeLabel || NEUTRAL_LABELS.familyContact[settings.language], safePhone);
            setSafeLabel('');
            setSafePhone('');
          }}
        >
          <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'सुरक्षित नंबर जोड़ें' : 'Add safe number'}
          </Text>
        </Pressable>

        {settings.safeNumbers.length === 0 ? (
          <Text style={[styles.helperText, { color: colors.muted }, font('body', settings.language)]}>
            {isHi ? 'अभी कोई सुरक्षित नंबर नहीं जोड़ा गया है।' : 'No safe numbers saved yet.'}
          </Text>
        ) : (
          settings.safeNumbers.map((entry) => (
            <View key={entry.id} style={[styles.listRow, { borderColor: colors.hairline }]}>
              <View style={styles.switchCol}>
                <Text style={[styles.listLabel, { color: colors.ink }, font('medium', settings.language, entry.label)]}>
                  {entry.label}
                </Text>
                <Text style={[styles.listSub, { color: colors.muted }, font('digits', 'en')]}>
                  {entry.phone}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerLightHaptic();
                  removeSafeNumber(entry.id);
                }}
              >
                <Text style={[styles.removeText, { color: colors.danger }, font('medium', settings.language)]}>
                  {isHi ? 'हटाएं' : 'Remove'}
                </Text>
              </Pressable>
            </View>
          ))
        )}

        {settings.blockedNumbers.length > 0 && (
          <>
            <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
            <Text style={[styles.switchTitle, { color: colors.ink }, font('medium', settings.language)]}>
              {isHi ? 'ब्लॉक किए गए नंबर' : 'Blocked numbers'}
            </Text>
            {settings.blockedNumbers.map((num) => (
              <View key={num} style={[styles.listRow, { borderColor: colors.hairline }]}>
                <Text style={[styles.listLabel, { color: colors.ink }, font('digits', 'en')]}>{num}</Text>
                <Pressable
                  onPress={() => {
                    triggerLightHaptic();
                    unblockNumber(num);
                  }}
                >
                  <Text style={[styles.removeText, { color: colors.ink }, font('medium', settings.language)]}>
                    {isHi ? 'अनब्लॉक' : 'Unblock'}
                  </Text>
                </Pressable>
              </View>
            ))}
          </>
        )}
      </View>

      {/* Data and Privacy */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'डेटा और गोपनीयता' : 'Data & privacy'}
        </Text>
        <Text style={[styles.helperText, { color: colors.muted }, font('body', settings.language)]}>
          {isHi
            ? 'कोई कॉल ऑडियो सेव नहीं होता। ट्रांसक्रिप्ट 24 घंटे में स्वतः हट जाते हैं।'
            : 'Zero audio is ever saved. Call transcripts auto-delete after 24 hours.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          style={[
            styles.outlinePill,
            { borderColor: colors.danger, borderRadius: radius.pill },
          ]}
          onPress={() => {
            triggerLightHaptic();
            setDeleteDialogOpen(true);
          }}
        >
          <Text style={[styles.outlineBtnText, { color: colors.danger }, font('medium', settings.language)]}>
            {isHi ? 'अभी सारा डेटा मिटाएं' : 'Delete all now'}
          </Text>
        </Pressable>
      </View>

      {/* Detection Engine & Diagnostics */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.cardTitle, { color: colors.ink }, font('medium', settings.language)]}>
          {isHi ? 'पहचान इंजन और जांच' : 'Detection engine & diagnostics'}
        </Text>
        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.bg, color: colors.ink, borderColor: colors.hairline, borderRadius: radius.input },
            font('body', 'en'),
          ]}
          value={workerDraft}
          onChangeText={setWorkerDraft}
          autoCapitalize="none"
          placeholder="Worker API URL (optional)"
          placeholderTextColor={colors.muted}
        />
        <View style={styles.switchRow}>
          <Text style={[styles.switchTitle, { color: colors.ink }, font('body', 'en')]}>
            Prefer on-device offline STT
          </Text>
          <CalmSwitch
            value={settings.preferOnDeviceStt}
            onValueChange={(v) => updateSettings({ preferOnDeviceStt: v })}
          />
        </View>
        <OfflineModelsRow isHi={isHi} />
        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
        <View style={styles.switchRow}>
          <View style={styles.switchCol}>
            <Text style={[styles.switchTitle, { color: colors.ink }, font('body', settings.language)]}>
              {isHi ? 'बेहतर उच्चारण पहचान (Sarvam)' : 'Better accent recognition (Sarvam)'}
            </Text>
            <Text style={[styles.switchSub, { color: colors.muted }, font('body', settings.language)]}>
              {isHi
                ? '5 सेकंड के 16 kHz मोनो क्लिप Worker /stt से भेजता है और तुरंत हटा देता है।'
                : 'Sends 5s 16 kHz mono chunks via Worker /stt, then deletes immediately; falls back on-device.'}
            </Text>
          </View>
          <CalmSwitch
            value={settings.useSarvamStt}
            onValueChange={(v) => updateSettings({ useSarvamStt: v })}
          />
        </View>

        <Pressable
          style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
          onPress={handleSaveEngineSettings}
        >
          <Text style={[styles.primaryPillText, { color: colors.onInk }, font('semibold', settings.language)]}>
            {isHi ? 'सेटिंग्स सहेजें' : 'Save settings'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.outlinePill, { borderColor: colors.hairline, borderRadius: radius.pill }]}
          onPress={() => {
            triggerLightHaptic();
            navigate('mic_test');
          }}
        >
          <Text style={[styles.outlineBtnText, { color: colors.ink }, font('medium', settings.language)]}>
            {isHi ? 'स्पीकरफोन कॉल-माइक टेस्ट' : 'Speakerphone call-mic test'}
          </Text>
        </Pressable>
      </View>

      <PinLockModal
        visible={pinModalOpen}
        mode="setup"
        language={settings.language}
        onCancel={() => setPinModalOpen(false)}
        onSubmit={(pin) => {
          const ok = lockSimpleModeWithPin(pin);
          if (ok) {
            setPinModalOpen(false);
          }
          return ok;
        }}
      />

      <OverlayExplainModal
        visible={overlayExplainOpen}
        language={settings.language}
        onCancel={() => setOverlayExplainOpen(false)}
        onContinue={() => {
          setOverlayExplainOpen(false);
          updateSettings({ floatingBubbleEnabled: true });
          requestOverlayPermission();
        }}
      />

      <ConfirmDialog
        visible={deleteDialogOpen}
        language={settings.language}
        title={isHi ? 'सारा इतिहास और डेटा मिटाएं?' : 'Delete all local data?'}
        message={
          isHi
            ? 'यह सभी कॉल इतिहास, 24 घंटे के ट्रांसक्रिप्ट और फैमिली अलर्ट तुरंत हटा देगा।'
            : 'Immediately removes stored call history, 24-hour transcripts, and alert logs.'
        }
        confirmLabel={isHi ? 'डेटा मिटाएं' : 'Delete all'}
        cancelLabel={isHi ? 'रद्द करें' : 'Cancel'}
        destructive
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => {
          deleteAllDataNow();
          setDeleteDialogOpen(false);
          setStatusBanner(isHi ? 'सभी डेटा हटा दिया गया।' : 'All local history & transcripts deleted.');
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
    gap: 18,
  },
  pageTitle: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  infoBanner: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  infoBannerText: {
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  cardTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  helperText: {
    fontSize: 14,
    lineHeight: 20,
  },
  row: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  flex1: { flex: 1 },
  segPill: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  segText: {
    fontSize: 15,
    lineHeight: 20,
  },
  outlinePill: {
    flexDirection: 'row',
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  outlineBtnText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchCol: { flex: 1, gap: 2 },
  switchTitle: {
    fontSize: 16,
    lineHeight: 22.4,
  },
  switchSub: {
    fontSize: 13,
    lineHeight: 18.2,
  },
  divider: { height: 1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  contactChip: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  contactChipText: { fontSize: 13, lineHeight: 18 },
  input: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkText: { fontSize: 14, lineHeight: 20 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  listLabel: { fontSize: 15, lineHeight: 21 },
  listSub: { fontSize: 13, lineHeight: 18 },
  removeText: { fontSize: 14, lineHeight: 20 },
  primaryPill: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryPillText: {
    fontSize: 15,
    lineHeight: 20,
  },
});
