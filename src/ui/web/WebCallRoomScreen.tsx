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
import { ArrowLeft, Copy, PhoneCall, PhoneOff, Radio, Send } from 'lucide-react-native';
import { AiOfflineBanner } from '../../components/AiOfflineBanner';
import { FlaggedTranscriptText } from '../../components/FlaggedTranscriptText';
import { ListeningOrb } from '../../components/ListeningOrb';
import {
  AnimatedDangerSurface,
  BreathingDot,
  FadeRiseView,
  RiskMeterBar,
} from '../../components/Motion';
import { usePause } from '../../hooks/usePause';
import { useWebDetectionSession } from '../../hooks/useWebDetectionSession';
import { SCAM_TYPE_LABELS, getListeningHint } from '../../i18n/strings';
import { triggerLightHaptic } from '../../services/haptics';
import { navigateWebPath } from '../../services/webRoute';
import { getRiskVisual, usePauseTheme } from '../../theme/pauseTheme';
import { useSystemInsets } from '../../theme/useSystemInsets';

const ICE_SERVERS = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function WebCallRoomScreen() {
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

  const [role, setRole] = useState<'host' | 'caller'>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('role') === 'caller' ? 'caller' : 'host';
    }
    return 'host';
  });

  const [roomCode, setRoomCode] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const r = new URLSearchParams(window.location.search).get('room');
      if (r && /^\d{6}$/.test(r)) return r;
    }
    return '';
  });

  const [joinCodeInput, setJoinCodeInput] = useState<string>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const r = new URLSearchParams(window.location.search).get('room');
      if (r && /^\d{6}$/.test(r)) return r;
    }
    return '';
  });

  const [callStatus, setCallStatus] = useState<string>('Ready');
  const [connected, setConnected] = useState(false);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  // Call detection never follows the UI language: mixed by default, starting hi-IN.
  const [speechLocale, setSpeechLocale] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [typedDraft, setTypedDraft] = useState('');
  const [copiedNote, setCopiedNote] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const roomCodeRef = useRef<string>('');
  roomCodeRef.current = roomCode;

  const cleanupPeer = useCallback(() => {
    try {
      pcRef.current?.close();
    } catch {}
    pcRef.current = null;
    try {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    localStreamRef.current = null;
    try {
      wsRef.current?.close();
    } catch {}
    wsRef.current = null;
    setRemoteStream(null);
    setConnected(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupPeer();
    };
  }, [cleanupPeer]);

  useEffect(() => {
    if (Platform.OS === 'web' && audioElRef.current && remoteStream) {
      audioElRef.current.srcObject = remoteStream;
      void audioElRef.current.play().catch(() => {});
    }
  }, [remoteStream]);

  const handleKaatDoRef = useRef<() => void>(() => {});

  const {
    entries,
    interimTranscript,
    riskScore,
    scamType,
    reasons,
    lastWarningText,
    sttMode,
    listeningState: webListeningState,
    listeningLevel: webListeningLevel,
    submitTypedPhrase,
  } = useWebDetectionSession({
    active: role === 'host' && connected,
    stream: remoteStream,
    sttConfigured,
    workerUrl: settings.workerUrl,
    language: settings.language,
    speechLocale,
    onAiKeyNotSet: triggerAiKeyNotSetBanner,
    onKaatDoVoiceCommand: () => handleKaatDoRef.current(),
  });

  useEffect(() => {
    publishWebListening({
      state: role === 'host' ? webListeningState : 'idle',
      level: role === 'host' ? webListeningLevel : 0,
    });
  }, [publishWebListening, role, webListeningLevel, webListeningState]);

  useEffect(() => {
    return () => publishWebListening({ state: 'idle', level: 0 });
  }, [publishWebListening]);

  const buildPeerConnection = useCallback((ws: WebSocket, code: string) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'ice', roomCode: code, candidate: ev.candidate }));
      }
    };

    pc.ontrack = (ev) => {
      const incoming = ev.streams?.[0];
      if (incoming) {
        setRemoteStream(incoming);
      } else {
        const ms = new MediaStream([ev.track]);
        setRemoteStream(ms);
      }
      setConnected(true);
      startedAtRef.current = Date.now();
      setCallStatus('Call connected — Pause monitoring audio');
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setConnected(true);
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        setConnected(false);
      }
    };

    return pc;
  }, []);

  const connectWebSocket = useCallback((): Promise<WebSocket> => {
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/call`);
      wsRef.current = ws;
      ws.onopen = () => resolve(ws);
      ws.onerror = () => reject(new Error('WebSocket signaling failed'));
    });
  }, []);

  const handleCreateRoom = async () => {
    triggerLightHaptic();
    cleanupPeer();
    setRole('host');
    setCallStatus('Opening WebRTC signaling room...');

    try {
      const ws = await connectWebSocket();
      ws.send(JSON.stringify({ type: 'create' }));

      ws.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'created') {
          setRoomCode(msg.roomCode);
          setCallStatus(`Room ${msg.roomCode} ready. Waiting for caller...`);
          const pc = buildPeerConnection(ws, msg.roomCode);
          // Optional local mic if protected user wants two-way voice
          try {
            const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
            localStreamRef.current = mic;
            mic.getTracks().forEach((t) => pc.addTrack(t, mic));
          } catch {
            // Host can still receive caller's audio stream even without host mic
          }
        } else if (msg.type === 'peer_joined') {
          setCallStatus('Caller joined — connecting audio...');
        } else if (msg.type === 'offer' && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const answer = await pcRef.current.createAnswer();
          await pcRef.current.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: 'answer', roomCode: msg.roomCode, sdp: answer }));
        } else if (msg.type === 'ice' && msg.candidate && pcRef.current) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {}
        } else if (msg.type === 'hangup' || msg.type === 'peer_left') {
          setCallStatus('Caller ended the call.');
          cleanupPeer();
        }
      };
    } catch {
      setCallStatus('Could not reach /ws/call WebSocket server.');
    }
  };

  const handleJoinAsCaller = async () => {
    triggerLightHaptic();
    const clean = joinCodeInput.trim();
    if (!/^\d{6}$/.test(clean)) {
      setCallStatus('Enter a valid 6-digit room code.');
      return;
    }

    cleanupPeer();
    setRole('caller');
    setRoomCode(clean);
    setCallStatus('Joining room and capturing caller mic...');

    try {
      const ws = await connectWebSocket();
      ws.send(JSON.stringify({ type: 'join', roomCode: clean }));

      ws.onmessage = async (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'error') {
          setCallStatus(msg.message || 'Room not found.');
          return;
        }
        if (msg.type === 'joined') {
          const pc = buildPeerConnection(ws, clean);
          try {
            const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
            localStreamRef.current = mic;
            mic.getTracks().forEach((t) => pc.addTrack(t, mic));
          } catch {
            pc.addTransceiver('audio', { direction: 'sendrecv' });
          }
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: 'offer', roomCode: clean, sdp: offer }));
          setConnected(true);
          setCallStatus(`Calling room ${clean}...`);
        } else if (msg.type === 'answer' && pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          setCallStatus(`Connected in room ${clean} as Caller.`);
        } else if (msg.type === 'ice' && msg.candidate && pcRef.current) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {}
        } else if (msg.type === 'hangup' || msg.type === 'peer_left') {
          setCallStatus('Call ended by Pause (hung up).');
          cleanupPeer();
        }
      };
    } catch {
      setCallStatus('Failed to join /call room.');
    }
  };

  const handleHangupAndAlert = useCallback(async () => {
    if (wsRef.current && wsRef.current.readyState === 1 && roomCodeRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'hangup', roomCode: roomCodeRef.current }));
    }
    cleanupPeer();
    setCallStatus('Call hung up.');

    if (role === 'host') {
      await finalizeExternalSession({
        entries,
        riskScore,
        scamType,
        reasons,
        startedAt: startedAtRef.current,
        callerLabel: `WebRTC Room ${roomCodeRef.current || 'Call'}`,
        callerNumber: 'WebRTC',
        triggerFamilyAlert: true,
      });
    }
  }, [cleanupPeer, entries, finalizeExternalSession, reasons, riskScore, role, scamType]);

  handleKaatDoRef.current = () => {
    void handleHangupAndAlert();
  };

  const copyCallerLink = async () => {
    if (!roomCode || typeof window === 'undefined') return;
    const link = `${window.location.origin}/call?room=${roomCode}&role=caller`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedNote('Caller invite link copied!');
    } catch {
      setCopiedNote(link);
    }
  };

  const isRed = riskScore >= 70;
  const risk = getRiskVisual(riskScore, colors);

  return (
    <AnimatedDangerSurface dangerActive={isRed} normalBg={colors.bg} dangerBg={colors.dangerBg}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(24, insets.top + 8),
            paddingBottom: 36 + insets.bottom,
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
              cleanupPeer();
              if (Platform.OS === 'web' && window.location.pathname.startsWith('/call')) {
                navigateWebPath('/');
              } else if (!goBack()) {
                navigate('home');
              }
            }}
          >
            <ArrowLeft size={20} strokeWidth={1.5} color={colors.ink} />
            <Text style={[styles.backText, { color: colors.ink }, font('medium', 'en')]}>
              Back
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.smallPill,
              { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.pill },
            ]}
            onPress={() => setSpeechLocale((p) => (p === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
          >
            <Text style={[styles.smallPillText, { color: colors.ink }, font('semibold', 'en')]}>
              {speechLocale}
            </Text>
          </Pressable>
        </View>

        <FadeRiseView>
          <View style={styles.header}>
            <View style={styles.rowBetween}>
              <View style={styles.rowCenter}>
                <BreathingDot
                  active={connected}
                  color={colors.safe}
                  mutedColor={colors.muted}
                  size={8}
                />
                <Text style={[styles.eyebrow, { color: colors.muted }, font('medium', 'en')]}>
                  /call · WEBRTC ROOM ({sttMode})
                </Text>
                {role === 'host' && listeningState !== 'idle' && (
                  <ListeningOrb
                    state={listeningState}
                    level={listeningLevel}
                    language={settings.language}
                    size="badge"
                  />
                )}
              </View>
            </View>
            <Text style={[styles.title, { color: colors.ink }, font('serif', 'en')]}>
              WebRTC call room
            </Text>
            <Text style={[styles.sub, { color: colors.muted }, font('body', 'en')]}>
              Connect two browsers peer-to-peer over public STUN (`stun.l.google.com:19302`) and test Pause on live incoming caller audio.
            </Text>
          </View>
        </FadeRiseView>

        <AiOfflineBanner />

        {Platform.OS === 'web' && React.createElement('audio', { ref: audioElRef, autoPlay: true, playsInline: true })}

        {/* Role & Room setup */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card },
          ]}
        >
          <View style={styles.row}>
            <Pressable
              style={[
                styles.segBtn,
                {
                  backgroundColor: role === 'host' ? colors.ink : colors.bg,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => setRole('host')}
            >
              <Text style={{ color: role === 'host' ? colors.onInk : colors.ink, fontSize: 13 }}>
                Protected User
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.segBtn,
                {
                  backgroundColor: role === 'caller' ? colors.ink : colors.bg,
                  borderColor: colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
              onPress={() => setRole('caller')}
            >
              <Text style={{ color: role === 'caller' ? colors.onInk : colors.ink, fontSize: 13 }}>
                Join as Caller
              </Text>
            </Pressable>
          </View>

          {role === 'host' ? (
            <View style={styles.roomControls}>
              <Pressable
                style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
                onPress={() => void handleCreateRoom()}
              >
                <Radio size={17} strokeWidth={1.6} color={colors.onInk} />
                <Text style={[styles.primaryText, { color: colors.onInk }, font('semibold', 'en')]}>
                  Create room
                </Text>
              </Pressable>

              {roomCode ? (
                <View style={styles.codeBox}>
                  <Text style={[styles.codeBig, { color: colors.ink }, font('digits', 'en')]}>
                    {roomCode}
                  </Text>
                  <Pressable
                    style={[styles.copyBtn, { borderColor: colors.hairline, borderRadius: radius.pill }]}
                    onPress={() => void copyCallerLink()}
                  >
                    <Copy size={14} color={colors.ink} />
                    <Text style={{ color: colors.ink, fontSize: 13 }}>Copy caller link</Text>
                  </Pressable>
                  {copiedNote ? (
                    <Text style={{ color: colors.muted, fontSize: 12 }}>{copiedNote}</Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.roomControls}>
              <TextInput
                value={joinCodeInput}
                onChangeText={setJoinCodeInput}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="6-digit room code"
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
                style={[styles.primaryPill, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
                onPress={() => void handleJoinAsCaller()}
              >
                <PhoneCall size={17} strokeWidth={1.6} color={colors.onInk} />
                <Text style={[styles.primaryText, { color: colors.onInk }, font('semibold', 'en')]}>
                  Join as caller
                </Text>
              </Pressable>
            </View>
          )}

          <Text style={{ color: colors.muted, fontSize: 13 }}>{callStatus}</Text>
        </View>

        {/* Host Detection HUD */}
        {role === 'host' && (
          <>
            {listeningState === 'cantHear' ? (
              <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
                {getListeningHint('cantHear', 'en')}
              </Text>
            ) : null}

            <View style={[styles.meterCard, { borderColor: colors.hairline }]}>
              <View style={styles.scoreRow}>
                <Text style={[styles.scoreNum, { color: colors.ink }, font('digits', 'en')]}>
                  {riskScore}
                </Text>
                <Text style={[styles.scoreWord, { color: risk.color }, font('semibold', 'en')]}>
                  {risk.labelEn}
                </Text>
              </View>
              <RiskMeterBar score={riskScore} color={risk.color} trackColor={colors.hairline} height={8} />
              {scamType !== 'none' && (
                <Text style={{ color: colors.ink, fontSize: 14 }}>
                  {SCAM_TYPE_LABELS[scamType].en}
                </Text>
              )}
              {lastWarningText ? (
                <Text style={{ color: colors.danger, fontSize: 14 }}>{lastWarningText}</Text>
              ) : null}
            </View>

            <View style={styles.typeRow}>
              <TextInput
                value={typedDraft}
                onChangeText={setTypedDraft}
                onSubmitEditing={() => {
                  if (!typedDraft.trim()) return;
                  submitTypedPhrase(typedDraft.trim());
                  setTypedDraft('');
                }}
                placeholder="Type heard phrase if testing without audio..."
                placeholderTextColor={colors.muted}
                style={[
                  styles.typeInput,
                  {
                    backgroundColor: colors.surface,
                    color: colors.ink,
                    borderColor: colors.hairline,
                    borderRadius: radius.input,
                  },
                ]}
              />
              <Pressable
                onPress={() => {
                  if (!typedDraft.trim()) return;
                  submitTypedPhrase(typedDraft.trim());
                  setTypedDraft('');
                }}
                style={[styles.sendBtn, { backgroundColor: colors.ink, borderRadius: radius.pill }]}
              >
                <Send size={16} color={colors.onInk} />
              </Pressable>
            </View>

            {entries.map((item) => (
              <View
                key={item.id}
                style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: radius.card }]}
              >
                <FlaggedTranscriptText text={item.text} underlineColor={risk.color} style={{ color: colors.ink, fontSize: 14 }} />
              </View>
            ))}

            {interimTranscript ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>{interimTranscript}...</Text>
            ) : null}
          </>
        )}

        {(connected || roomCode) && (
          <Pressable
            style={[styles.hangupBtn, { backgroundColor: colors.danger, borderRadius: radius.pill }]}
            onPress={() => void handleHangupAndAlert()}
          >
            <PhoneOff size={18} color={colors.onDanger} />
            <Text style={[styles.hangupText, { color: colors.onDanger }, font('semibold', 'en')]}>
              Kaat do (Hang up WebRTC & Alert Family)
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </AnimatedDangerSurface>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { gap: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backText: { fontSize: 15 },
  smallPill: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  smallPillText: { fontSize: 12 },
  header: { gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { fontSize: 11, letterSpacing: 0.4 },
  title: { fontSize: 32, lineHeight: 38, letterSpacing: -0.4 },
  sub: { fontSize: 13, lineHeight: 19 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, borderWidth: 1, paddingVertical: 10, alignItems: 'center' },
  roomControls: { gap: 10 },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
  },
  primaryText: { fontSize: 15 },
  codeBox: { alignItems: 'center', gap: 8, paddingTop: 4 },
  codeBig: { fontSize: 32, lineHeight: 38, letterSpacing: 5 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  codeInput: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, fontSize: 22, textAlign: 'center', letterSpacing: 4 },
  meterCard: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  scoreNum: { fontSize: 32, lineHeight: 36 },
  scoreWord: { fontSize: 17 },
  typeRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  typeInput: { flex: 1, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  sendBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderWidth: 1, padding: 12 },
  hangupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  hangupText: { fontSize: 15 },
});
