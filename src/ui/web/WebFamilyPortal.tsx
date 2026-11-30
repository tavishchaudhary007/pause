import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, BellRing, MessageCircle } from 'lucide-react-native';
import { FadeRiseView } from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { SCAM_TYPE_LABELS } from '../../i18n/strings';
import {
  fetchFamilyAlertsFromWorker,
  fetchWebFamilyAlerts,
  fetchWebServerConfig,
  subscribeWebFamilyAlerts,
} from '../../services/cloudApi';
import { openWhatsAppFamilyFallback } from '../../services/familyAlerts';
import { triggerLightHaptic } from '../../services/haptics';
import { navigateWebPath } from '../../services/webRoute';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';
import type { FamilyAlertItem } from '../../types/pause';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function WebFamilyPortal() {
  const { settings, vapidPublicKey } = usePause();
  const { colors, spacing, radius, font } = usePauseTheme();
  const insets = useSystemInsets();

  const [codeInput, setCodeInput] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const urlCode = new URLSearchParams(window.location.search).get('code');
      if (urlCode && /^\d{6}$/.test(urlCode)) return urlCode;
    }
    return settings.pairingCode || '123456';
  });
  const [subscribedCode, setSubscribedCode] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Enter the 6-digit pairing code shown on the user phone and tap "Get alerts".'
  );
  const [alerts, setAlerts] = useState<FamilyAlertItem[]>([]);
  const [isSubscribing, setIsSubscribing] = useState(false);

  const loadExistingAlerts = useCallback(async (targetCode: string) => {
    if (!/^\d{6}$/.test(targetCode)) return;
    const fetched = await fetchWebFamilyAlerts(targetCode);
    if (fetched.length > 0) {
      setAlerts(fetched);
    }
  }, []);

  // Seen alert ids: a new one shows a browser notification (when allowed and no Web Push
  // subscription already shows it from the service worker).
  const seenIdsRef = React.useRef<Set<string> | null>(null);
  const hasPushSubRef = React.useRef(false);
  const sseOpenRef = React.useRef(false);

  const addAlerts = useCallback((items: FamilyAlertItem[], notify: boolean) => {
    if (items.length === 0) return;
    // One alert can arrive from this server and from the Worker with different ids;
    // the same timestamp + risk means the same alert.
    const seen = seenIdsRef.current ?? new Set<string>();
    const keyOf = (x: FamilyAlertItem) => `${x.timestamp}:${x.riskScore}`;
    const fresh = items.filter((x) => !seen.has(x.id) && !seen.has(keyOf(x)));
    fresh.forEach((x) => {
      seen.add(x.id);
      seen.add(keyOf(x));
    });
    seenIdsRef.current = seen;
    if (fresh.length === 0) return;
    setAlerts((prev) =>
      [...fresh, ...prev.filter((p) => !fresh.some((f) => f.id === p.id))].sort(
        (a, b) => b.timestamp - a.timestamp
      )
    );
    if (
      notify &&
      !hasPushSubRef.current &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      for (const item of fresh) {
        try {
          new Notification('Pause safety alert', {
            body: `${item.message} (risk ${item.riskScore}/100)`,
            tag: item.id,
          });
        } catch {}
      }
    }
  }, []);

  // Live updates: SSE from this server, plus polling every 10 s as a fallback when the
  // stream drops, and for alerts that went through the Cloudflare Worker (phone app).
  useEffect(() => {
    if (Platform.OS !== 'web' || !/^\d{6}$/.test(subscribedCode)) return;
    let cancelled = false;
    const poll = async () => {
      const lists: FamilyAlertItem[][] = [];
      if (!sseOpenRef.current) lists.push(await fetchWebFamilyAlerts(subscribedCode));
      if (settings.workerUrl.trim()) {
        lists.push(await fetchFamilyAlertsFromWorker(settings.workerUrl, subscribedCode));
      }
      if (!cancelled) addAlerts(lists.flat(), seenIdsRef.current !== null);
    };
    void poll();
    const id = setInterval(() => void poll(), 10_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [subscribedCode, settings.workerUrl, addAlerts]);

  // Keep live SSE alert stream open while this tab is subscribed.
  useEffect(() => {
    if (Platform.OS !== 'web' || !/^\d{6}$/.test(subscribedCode) || typeof EventSource === 'undefined') {
      return;
    }

    const es = new EventSource(`/api/family/stream?code=${encodeURIComponent(subscribedCode)}`);
    es.onopen = () => {
      sseOpenRef.current = true;
    };
    es.onerror = () => {
      // EventSource reconnects by itself; polling covers the gap.
      sseOpenRef.current = false;
    };
    es.addEventListener('alert', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          id: string;
          code: string;
          riskScore: number;
          scamType: FamilyAlertItem['scamType'];
          timestamp: number;
          message: string;
        };
        const nextItem: FamilyAlertItem = {
          id: parsed.id,
          pairingCode: parsed.code,
          riskScore: parsed.riskScore,
          scamType: parsed.scamType,
          timestamp: parsed.timestamp,
          message: parsed.message,
          deliveredVia: 'web_push',
        };
        addAlerts([nextItem], true);
      } catch {
        // Ignore malformed frame
      }
    });

    return () => {
      sseOpenRef.current = false;
      es.close();
    };
  }, [subscribedCode, addAlerts]);

  const handleGetAlerts = async () => {
    triggerLightHaptic();
    const cleanCode = codeInput.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setStatusMessage('Please enter a valid 6-digit pairing code.');
      return;
    }

    setIsSubscribing(true);
    let pushSubscriptionJson: PushSubscriptionJSON | null = null;
    let webPushStatus = 'Live alerts subscribed';

    try {
      let publicKey = vapidPublicKey;
      if (!publicKey) {
        const cfg = await fetchWebServerConfig();
        publicKey = cfg?.vapidPublicKey || '';
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.register('/sw.js');
          await navigator.serviceWorker.ready;

          if (publicKey && typeof window !== 'undefined' && 'PushManager' in window) {
            const perm =
              typeof Notification !== 'undefined' && Notification.permission === 'default'
                ? await Notification.requestPermission()
                : typeof Notification !== 'undefined'
                  ? Notification.permission
                  : 'denied';

            if (perm === 'granted') {
              const existing = await reg.pushManager.getSubscription();
              const sub =
                existing ||
                (await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
                }));
              pushSubscriptionJson = sub.toJSON();
              hasPushSubRef.current = true;
              webPushStatus = 'Web Push + live stream subscribed';
            } else {
              webPushStatus = 'Service worker registered (allow notifications for background push)';
            }
          }
        } catch {
          webPushStatus = 'Subscribed cleanly (live stream active on this tab)';
        }
      }

      const res = await subscribeWebFamilyAlerts({
        code: cleanCode,
        subscription: pushSubscriptionJson,
      });

      if (res.ok) {
        setSubscribedCode(cleanCode);
        if (res.alerts && res.alerts.length > 0) {
          setAlerts(res.alerts);
        } else {
          await loadExistingAlerts(cleanCode);
        }
        setStatusMessage(`${webPushStatus} for code ${cleanCode}.`);
      } else {
        setStatusMessage('Could not subscribe to /api/family/subscribe. Check server connection.');
      }
    } finally {
      setIsSubscribing(false);
    }
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: colors.bg }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(24, insets.top + 8),
          paddingBottom: 36 + insets.bottom,
          paddingHorizontal: spacing.screen,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        style={styles.backRow}
        onPress={() => {
          triggerLightHaptic();
          navigateWebPath('/');
        }}
      >
        <ArrowLeft size={20} strokeWidth={1.5} color={colors.ink} />
        <Text style={[styles.backText, { color: colors.ink }, font('medium', 'en')]}>
          Pause App
        </Text>
      </Pressable>

      <FadeRiseView>
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: colors.muted }, font('medium', 'en')]}>
            /family · WEB PUSH GUARDIAN
          </Text>
          <Text style={[styles.title, { color: colors.ink }, font('serif', 'en')]}>
            Family alerts
          </Text>
          <Text style={[styles.sub, { color: colors.muted }, font('body', 'en')]}>
            Receives high-risk scam warnings only — risk score, scam type, and time. Never transcripts or audio.
          </Text>
        </View>
      </FadeRiseView>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.label, { color: colors.ink }, font('medium', 'en')]}>
          6-digit pairing code
        </Text>
        <TextInput
          testID="family-code-input"
          value={codeInput}
          onChangeText={setCodeInput}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
          placeholderTextColor={colors.muted}
          style={[
            styles.codeInput,
            {
              backgroundColor: colors.bg,
              color: colors.ink,
              borderColor: colors.hairline,
              borderRadius: radius.input,
            },
            font('digits', 'en'),
          ]}
        />

        <Pressable
          accessibilityRole="button"
          testID="get-alerts-button"
          disabled={isSubscribing}
          style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
          onPress={() => void handleGetAlerts()}
        >
          <BellRing size={18} strokeWidth={1.6} color={colors.onInk} />
          <Text style={[styles.primaryText, { color: colors.onInk }, font('semibold', 'en')]}>
            {isSubscribing ? 'Subscribing...' : 'Get alerts'}
          </Text>
        </Pressable>

        <Text style={[styles.statusNote, { color: colors.muted }, font('body', 'en')]}>
          {statusMessage}
        </Text>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
        ]}
      >
        <Text style={[styles.sectionHeading, { color: colors.ink }, font('semibold', 'en')]}>
          Incoming alerts ({alerts.length})
        </Text>

        {alerts.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }, font('body', 'en')]}>
            No alerts received yet for this pairing code.
          </Text>
        ) : (
          alerts.map((item, idx) => {
            const risk = getRiskVisual(item.riskScore, colors);
            return (
              <View
                key={item.id}
                style={[
                  styles.alertItem,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.scoreTag}>
                    <View style={[styles.dot, { backgroundColor: risk.color }]} />
                    <Text style={[styles.scoreVal, { color: colors.ink }, font('digits', 'en')]}>
                      Risk {item.riskScore}/100
                    </Text>
                  </View>
                  <Text style={[styles.timeText, { color: colors.muted }, font('digits', 'en')]}>
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </Text>
                </View>

                <Text style={[styles.scamTitle, { color: colors.ink }, font('semibold', 'en')]}>
                  {SCAM_TYPE_LABELS[item.scamType]?.en ?? 'Suspicious Call'}
                </Text>

                <Text style={[styles.alertMsg, { color: colors.ink }, font('body', 'en')]}>
                  {item.message}
                </Text>

                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.whatsappPill,
                    { borderColor: colors.ink, backgroundColor: colors.bg, borderRadius: radius.pill },
                  ]}
                  onPress={() => {
                    triggerLightHaptic();
                    void openWhatsAppFamilyFallback(settings.familyContactPhone, item.message);
                  }}
                >
                  <MessageCircle size={16} strokeWidth={1.6} color={colors.ink} />
                  <Text style={[styles.whatsappText, { color: colors.ink }, font('medium', 'en')]}>
                    Send on WhatsApp
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 18 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 15 },
  header: { gap: 6 },
  eyebrow: { fontSize: 11, letterSpacing: 0.5 },
  title: { fontSize: 34, lineHeight: 40, letterSpacing: -0.5 },
  sub: { fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  label: { fontSize: 14 },
  codeInput: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 28,
    letterSpacing: 6,
    textAlign: 'center',
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  primaryText: { fontSize: 16 },
  statusNote: { fontSize: 13, lineHeight: 19 },
  sectionHeading: { fontSize: 16 },
  emptyText: { fontSize: 14, lineHeight: 20 },
  alertItem: { paddingTop: 12, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scoreTag: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  scoreVal: { fontSize: 15 },
  timeText: { fontSize: 12 },
  scamTitle: { fontSize: 15 },
  alertMsg: { fontSize: 14, lineHeight: 20 },
  whatsappPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 10,
    marginTop: 4,
  },
  whatsappText: { fontSize: 14 },
});
