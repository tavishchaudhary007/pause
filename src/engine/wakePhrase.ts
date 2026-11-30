/**
 * "Pause suno" / "Pause listen" wake matcher for the home screen (outside calls only).
 *
 * Pure and React Native free so the Node tests can use it. During a real call the
 * in-call gate in callSafety.ts decides instead: call audio never starts or stops
 * protection.
 */

/** Ways a recognizer writes "Pause". */
const PAUSE_WORDS = [
  'pause', 'paus', 'pauz', 'pauj', 'paws', 'pose', 'pos', 'poz', 'pouse', 'pawz',
  'पॉज़', 'पॉज', 'पोज़', 'पोज', 'पाउज़', 'पाउज', 'पॉस',
];

/** Ways a recognizer writes "suno" / "listen". */
const LISTEN_WORDS = [
  'suno', 'sunno', 'sunoo', 'suna', 'sunao', 'sun', 'listen', 'lisen', 'lissen',
  'सुनो', 'सुन', 'सुनिए', 'सुनिये', 'लिसन',
];

export type WakeMatch = {
  matched: boolean;
  /** 'exact' = known spelling of both words; 'near' = fuzzy "Pause" + a listen word. */
  kind: 'exact' | 'near' | 'none';
  normalized: string;
};

export function normalizeWakeText(text: string): string {
  return (text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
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

// NFC on both sides: "ज़" can arrive precomposed or as ज + nukta.
const PAUSE_SET = new Set(PAUSE_WORDS.map((w) => w.normalize('NFC')));
const LISTEN_SET = new Set(LISTEN_WORDS.map((w) => w.normalize('NFC')));
const isPauseWord = (w: string) => PAUSE_SET.has(w);
const isListenWord = (w: string) => LISTEN_SET.has(w);
const nearPause = (w: string) =>
  /^p[a-z]+$/.test(w) && w.length >= 3 && w.length <= 6 && editDistance(w, 'pause') <= 2;

/**
 * Matches a home-screen wake phrase. Accepted:
 * - "pause suno", "pause listen" and their spellings (any case or punctuation);
 * - "pause" or "listen" said on their own;
 * - a near spelling of "pause" ONLY when a listen word follows it.
 */
export function matchWakePhrase(text: string): WakeMatch {
  const normalized = normalizeWakeText(text);
  const none: WakeMatch = { matched: false, kind: 'none', normalized };
  if (!normalized) return none;
  const words = normalized.split(' ');

  if (words.length === 1) {
    const only = words[0];
    return only === 'pause' || only === 'listen' || only === 'पॉज़'.normalize('NFC') || only === 'पॉज'
      ? { matched: true, kind: 'exact', normalized }
      : none;
  }

  // The phrase must start the utterance: the wake word, then (optionally "ji") a listen word.
  const first = words[0];
  const second = words[1] === 'ji' && words.length > 2 ? words[2] : words[1];
  if (!isListenWord(second)) return none;
  if (isPauseWord(first)) return { matched: true, kind: 'exact', normalized };
  if (nearPause(first)) return { matched: true, kind: 'near', normalized };
  return none;
}

/** Fallback hint after this long with no speech on the home mic. */
export const WAKE_NO_SPEECH_MS = 8000;
