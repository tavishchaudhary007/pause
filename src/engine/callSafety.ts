/**
 * Call-time safety helpers (pure, React Native free; used by the app, the headless
 * overlay task and the Node tests).
 *
 * - In-call voice command gate: caller audio must never switch protection off.
 * - Self-echo guard: Pause must not hear and react to its own voice or earcons.
 * - Risk ratchet + AI smoothing: the call score only rises until an explicit mark-safe.
 */

export type InCallIntent = 'kaat_do' | 'ye_asli_hai';

/** Exact phrases accepted from call audio. Nothing else changes state during a call. */
const IN_CALL_PHRASES: { intent: InCallIntent; phrase: string }[] = [
  { intent: 'kaat_do', phrase: 'kaat do' },
  { intent: 'kaat_do', phrase: 'phone kaat do' },
  { intent: 'kaat_do', phrase: 'काट दो' },
  { intent: 'kaat_do', phrase: 'फोन काट दो' },
  { intent: 'kaat_do', phrase: 'फ़ोन काट दो' },
  { intent: 'ye_asli_hai', phrase: 'ye asli hai' },
  { intent: 'ye_asli_hai', phrase: 'yeh asli hai' },
  { intent: 'ye_asli_hai', phrase: 'ये असली है' },
  { intent: 'ye_asli_hai', phrase: 'यह असली है' },
];

const CONFIRM_PHRASES = ['haan', 'han', 'haan ji', 'hanji', 'ha', 'हाँ', 'हां', 'हा', 'हाँ जी', 'हां जी', 'yes'];

export const IN_CALL_MIN_CONFIDENCE = 0.8;
export const IN_CALL_COMMAND_COOLDOWN_MS = 5000;
export const IN_CALL_CONFIRM_WINDOW_MS = 6000;

function cleanCommandText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?।"'“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(pause|पॉज़|पॉज)\s+/, '');
}

/** Levenshtein distance, used only for the "nearly exact" check below. */
function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

export type InCallGateResult =
  | { action: 'ignore'; reason: string }
  | { action: 'confirm'; intent: InCallIntent }
  | { action: 'execute'; intent: InCallIntent };

/**
 * Decides what a call-audio utterance may do. Stateful: holds the pending
 * confirmation and the cooldown. Wake-word toggles (suno / ruk jao / band karo)
 * always return ignore during a call.
 */
export function createInCallCommandGate(now: () => number = () => Date.now()) {
  let lastCommandAt = -Infinity;
  let pending: { intent: InCallIntent; at: number } | null = null;

  return {
    handle(input: { text: string; isFinal: boolean; confidence: number }): InCallGateResult {
      if (!input.isFinal) return { action: 'ignore', reason: 'interim' };
      if (!(input.confidence >= IN_CALL_MIN_CONFIDENCE)) {
        return { action: 'ignore', reason: 'low_confidence' };
      }
      const t = now();
      const clean = cleanCommandText(input.text);
      if (!clean) return { action: 'ignore', reason: 'empty' };

      if (pending && t - pending.at <= IN_CALL_CONFIRM_WINDOW_MS) {
        if (CONFIRM_PHRASES.includes(clean)) {
          const intent = pending.intent;
          pending = null;
          lastCommandAt = t;
          return { action: 'execute', intent };
        }
      } else {
        pending = null;
      }

      if (t - lastCommandAt < IN_CALL_COMMAND_COOLDOWN_MS) {
        return { action: 'ignore', reason: 'cooldown' };
      }

      // Whole utterance must be the phrase (exact, or one edit away for >= 8 chars).
      const hit = IN_CALL_PHRASES.find(
        (p) => clean === p.phrase || (p.phrase.length >= 8 && editDistance(clean, p.phrase) <= 1)
      );
      if (!hit) return { action: 'ignore', reason: 'not_allowed_in_call' };
      pending = { intent: hit.intent, at: t };
      lastCommandAt = t;
      return { action: 'confirm', intent: hit.intent };
    },
    /** A button tap confirms the pending command. */
    confirmByTap(): InCallIntent | null {
      if (!pending || now() - pending.at > IN_CALL_CONFIRM_WINDOW_MS) return null;
      const intent = pending.intent;
      pending = null;
      return intent;
    },
    pendingIntent(): InCallIntent | null {
      return pending && now() - pending.at <= IN_CALL_CONFIRM_WINDOW_MS ? pending.intent : null;
    },
  };
}

// ---------------------------------------------------------------------------
// Self-echo guard
// ---------------------------------------------------------------------------

export const SELF_ECHO_TAIL_MS = 700;
export const SELF_ECHO_MEMORY_MS = 10_000;
/** Late recognizer results of Pause's own short lines arrive within this window. */
export const SHORT_ECHO_WINDOW_MS = 2000;

function wordsOf(text: string): string[] {
  return cleanCommandText(text).split(' ').filter(Boolean);
}

/** Share of the transcript's words that also appear in the spoken line. */
function overlapRatio(heard: string, spoken: string): number {
  const h = wordsOf(heard);
  if (h.length === 0) return 0;
  const s = new Set(wordsOf(spoken));
  return h.filter((w) => s.has(w)).length / h.length;
}

export function createSelfEchoGuard(now: () => number = () => Date.now()) {
  let speakingDepth = 0;
  let quietAt = -Infinity;
  const spoken: { text: string; at: number }[] = [];

  return {
    /** Call when TTS or an earcon starts. `text` is empty for earcons. */
    startSpeaking(text = '') {
      speakingDepth += 1;
      if (text.trim()) spoken.push({ text, at: now() });
    },
    /** Call when TTS or an earcon finishes (also on error). */
    stopSpeaking() {
      speakingDepth = Math.max(0, speakingDepth - 1);
      if (speakingDepth === 0) quietAt = now();
    },
    isMuted(): boolean {
      return speakingDepth > 0 || now() - quietAt < SELF_ECHO_TAIL_MS;
    },
    /** True when a transcript must be dropped: Pause is talking or it repeats Pause. */
    shouldIgnore(text: string): boolean {
      if (speakingDepth > 0 || now() - quietAt < SELF_ECHO_TAIL_MS) return true;
      const t = now();
      while (spoken.length > 0 && t - spoken[0].at > SELF_ECHO_MEMORY_MS) spoken.shift();
      // A short command ("Pause suno") is often inside Pause's own prompt ("...Pause suno
      // boliye"). Only treat it as an echo right after Pause stopped talking; later it is
      // the user answering the prompt.
      if (wordsOf(text).length <= 2 && t - quietAt > SHORT_ECHO_WINDOW_MS) return false;
      return spoken.some((s) => overlapRatio(text, s.text) >= 0.6);
    },
  };
}

/** One guard for the whole JS runtime (speech service, earcons and recognizers share it). */
export const selfEchoGuard = createSelfEchoGuard();

// ---------------------------------------------------------------------------
// Steady score
// ---------------------------------------------------------------------------

/**
 * AI risk may only raise the local score. A single AI result more than 30 points
 * above the local score is ignored unless a local rule also matched.
 */
export function smoothAiRisk(params: {
  aiRisk: number | null;
  localScore: number;
  localRuleMatched: boolean;
}): number | null {
  if (params.aiRisk === null || !Number.isFinite(params.aiRisk)) return null;
  if (params.aiRisk <= params.localScore) return null;
  if (params.aiRisk - params.localScore > 30 && !params.localRuleMatched) return null;
  return params.aiRisk;
}

/** Displayed score only goes up within a call; markSafe is the only way down. */
export function createRiskRatchet() {
  let shown = 0;
  return {
    apply(computed: number): number {
      shown = Math.max(shown, computed);
      return shown;
    },
    /** After an explicit "Ye asli hai" / Mark safe, accept the lower score once. */
    resetTo(computed: number): number {
      shown = computed;
      return shown;
    },
    value: () => shown,
  };
}

/**
 * Interim (partial) results may only add a rule once it shows up in two
 * consecutive interims. Final results add rules directly.
 */
export function createInterimRuleConfirmer() {
  let previous = new Set<string>();
  return {
    confirm(interimRuleIds: string[]): string[] {
      const confirmed = interimRuleIds.filter((id) => previous.has(id));
      previous = new Set(interimRuleIds);
      return confirmed;
    },
    reset() {
      previous = new Set();
    },
  };
}
