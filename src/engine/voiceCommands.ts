import Fuse from 'fuse.js';
import { WAKE_WORD } from '../constants/app';
import type { VoiceCommandIntent } from '../types/pause';

type CommandEntry = {
  intent: VoiceCommandIntent;
  phrase: string;
  label: string;
};

const COMMAND_CORPUS: CommandEntry[] = [
  { intent: 'setup_family_alert', phrase: 'mere bete ko alert bhejna', label: 'bete ko alert bhejna' },
  { intent: 'setup_family_alert', phrase: 'beta ko alert bhejo', label: 'alert bhejna' },
  { intent: 'setup_family_alert', phrase: 'family alert setup', label: 'family alert' },
  { intent: 'setup_family_alert', phrase: 'send alert to my son', label: 'family alert' },

  { intent: 'suno', phrase: 'suno', label: 'suno' },
  { intent: 'suno', phrase: 'listen', label: 'listen' },
  { intent: 'suno', phrase: 'sunna shuru karo', label: 'suno' },

  { intent: 'kaat_do', phrase: 'kaat do', label: 'kaat do' },
  { intent: 'kaat_do', phrase: 'kaat du', label: 'kaat do' },
  { intent: 'kaat_do', phrase: 'phone kaat do', label: 'kaat do' },
  { intent: 'kaat_do', phrase: 'cut', label: 'cut' },
  { intent: 'kaat_do', phrase: 'hang up', label: 'hang up' },

  { intent: 'report_karo', phrase: 'report karo', label: 'report karo' },
  { intent: 'report_karo', phrase: '1930 par report karo', label: 'report karo' },
  { intent: 'report_karo', phrase: 'report', label: 'report' },

  { intent: 'asli_tha', phrase: 'asli tha', label: 'asli tha' },
  { intent: 'asli_tha', phrase: 'kya ye call asli tha', label: 'kya ye call asli tha' },
  { intent: 'asli_tha', phrase: 'was it real', label: 'was it real' },

  { intent: 'ye_asli_hai', phrase: 'ye asli hai', label: 'ye asli hai' },
  { intent: 'ye_asli_hai', phrase: 'call asli hai', label: 'ye asli hai' },
  { intent: 'ye_asli_hai', phrase: 'this is real', label: 'this is real' },
  { intent: 'ye_asli_hai', phrase: 'false alarm', label: 'false alarm' },

  { intent: 'ruk_jao', phrase: 'ruk jao', label: 'ruk jao' },
  { intent: 'ruk_jao', phrase: 'ruko', label: 'ruk jao' },
  { intent: 'ruk_jao', phrase: 'wait', label: 'ruk jao' },

  { intent: 'band_karo', phrase: 'band karo', label: 'band karo' },
  { intent: 'band_karo', phrase: 'stop', label: 'stop' },

  { intent: 'sms_check', phrase: 'ye sms padh ke batao', label: 'SMS padh ke batao' },
  { intent: 'sms_check', phrase: 'sms padho', label: 'SMS padho' },
  { intent: 'sms_check', phrase: 'check sms', label: 'check SMS' },

  { intent: 'confirm_yes', phrase: 'haan', label: 'haan' },
  { intent: 'confirm_yes', phrase: 'hanji', label: 'haan' },
  { intent: 'confirm_yes', phrase: 'ha', label: 'haan' },
  { intent: 'confirm_yes', phrase: 'yes', label: 'yes' },
  { intent: 'confirm_yes', phrase: 'sahi hai', label: 'sahi hai' },

  { intent: 'confirm_no', phrase: 'na', label: 'na' },
  { intent: 'confirm_no', phrase: 'nahi', label: 'nahi' },
  { intent: 'confirm_no', phrase: 'no', label: 'no' },
  { intent: 'confirm_no', phrase: 'mat kaato', label: 'nahi' },
];

const fuse = new Fuse(COMMAND_CORPUS, {
  keys: ['phrase'],
  includeScore: true,
  threshold: 0.55,
  ignoreLocation: true,
});

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const wakePrefixPattern = new RegExp(
  `^[\\s,"'“‘]*(?:${WAKE_WORD.VARIANTS.map(escapeRegExp).join('|')})(?:[\\s,.:;!?-]+|$)(.*)$`,
  'i'
);

export type WakeParseResult = {
  startsWithWakeWord: boolean;
  remainder: string;
};

/**
 * Only recognizes the wake word when spoken at the START of a phrase,
 * ignoring incidental mentions mid-sentence by the caller.
 */
export function parseWakeWordStart(rawText: string): WakeParseResult {
  const normalized = rawText.trim();
  if (!normalized) {
    return { startsWithWakeWord: false, remainder: '' };
  }

  const match = normalized.match(wakePrefixPattern);
  if (!match) {
    return { startsWithWakeWord: false, remainder: normalized };
  }

  return {
    startsWithWakeWord: true,
    remainder: (match[1] ?? '').trim(),
  };
}

export type FuzzyCommandMatch = {
  intent: VoiceCommandIntent;
  label: string;
  confidence: number;
  needsConfirmation: boolean;
};

export function matchVoiceCommand(
  utterance: string,
  asrConfidence = 0.85
): FuzzyCommandMatch | null {
  const clean = utterance
    .toLowerCase()
    .replace(/[.,!?।]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;

  // Exact direct hit first for common short confirmations and commands.
  const exact = COMMAND_CORPUS.find((item) => item.phrase === clean);
  if (exact) {
    const combinedConfidence = asrConfidence >= 0 && asrConfidence <= 1 ? asrConfidence : 0.9;
    return {
      intent: exact.intent,
      label: exact.label,
      confidence: combinedConfidence,
      needsConfirmation: combinedConfidence < 0.7,
    };
  }

  const hits = fuse.search(clean);
  const top = hits[0];
  if (!top || typeof top.score !== 'number') return null;

  const fuzzyConfidence = Math.max(0, Math.min(1, 1 - top.score));
  const asrFactor = asrConfidence >= 0 && asrConfidence <= 1 ? asrConfidence : 0.85;
  const confidence = Math.min(fuzzyConfidence, asrFactor);

  if (confidence < 0.35) return null;

  return {
    intent: top.item.intent,
    label: top.item.label,
    confidence,
    needsConfirmation: confidence < 0.7,
  };
}
