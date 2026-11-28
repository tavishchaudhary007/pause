import Fuse from 'fuse.js';
import { WAKE_WORD } from '../constants/app';
import type { ContactRelation, VoiceCommandIntent } from '../types/pause';

type RelationSpec = {
  relation: ContactRelation;
  hiWords: string[];
  hiPrompt: string;
  enWords: string[];
  enPrompt: string;
};

export const VOICE_RELATION_SPECS: RelationSpec[] = [
  {
    relation: 'Son',
    hiWords: ['beta', 'bete'],
    hiPrompt: 'bete',
    enWords: ['son'],
    enPrompt: 'son',
  },
  {
    relation: 'Daughter',
    hiWords: ['beti'],
    hiPrompt: 'beti',
    enWords: ['daughter'],
    enPrompt: 'daughter',
  },
  {
    relation: 'Spouse',
    hiWords: ['pati', 'patni'],
    hiPrompt: 'pati',
    enWords: ['spouse', 'husband', 'wife'],
    enPrompt: 'spouse',
  },
  {
    relation: 'Brother',
    hiWords: ['bhai'],
    hiPrompt: 'bhai',
    enWords: ['brother'],
    enPrompt: 'brother',
  },
  {
    relation: 'Sister',
    hiWords: ['behen', 'bahan'],
    hiPrompt: 'behen',
    enWords: ['sister'],
    enPrompt: 'sister',
  },
  {
    relation: 'Grandchild',
    hiWords: ['pota', 'poti'],
    hiPrompt: 'pota',
    enWords: ['grandchild', 'grandson', 'granddaughter'],
    enPrompt: 'grandchild',
  },
  {
    relation: 'Friend',
    hiWords: ['dost'],
    hiPrompt: 'dost',
    enWords: ['friend'],
    enPrompt: 'friend',
  },
  {
    relation: 'Neighbour',
    hiWords: ['padosi'],
    hiPrompt: 'padosi',
    enWords: ['neighbour', 'neighbor'],
    enPrompt: 'neighbour',
  },
];

const HI_WORD_TO_SPEC = new Map<string, { spec: RelationSpec; exactWord: string }>();
const EN_WORD_TO_SPEC = new Map<string, { spec: RelationSpec; exactWord: string }>();

for (const spec of VOICE_RELATION_SPECS) {
  for (const w of spec.hiWords) {
    HI_WORD_TO_SPEC.set(w, { spec, exactWord: w });
  }
  for (const w of spec.enWords) {
    EN_WORD_TO_SPEC.set(w, { spec, exactWord: w });
  }
}

type CommandEntry = {
  intent: VoiceCommandIntent;
  phrase: string;
  label: string;
  relation?: ContactRelation;
  relationPromptHi?: string;
  relationPromptEn?: string;
};

const RELATION_COMMANDS: CommandEntry[] = VOICE_RELATION_SPECS.flatMap((spec) => [
  ...spec.hiWords.flatMap((hw) => [
    {
      intent: 'setup_family_alert' as const,
      phrase: `mere ${hw} ko alert bhejna`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `meri ${hw} ko alert bhejna`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `${hw} ko alert bhejo`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `mere ${hw} ka number jodo`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `meri ${hw} ka number jodo`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `mere ${hw}`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `meri ${hw}`,
      label: `${hw} ko alert bhejna`,
      relation: spec.relation,
      relationPromptHi: hw,
      relationPromptEn: spec.enPrompt,
    },
  ]),
  ...spec.enWords.flatMap((ew) => [
    {
      intent: 'setup_family_alert' as const,
      phrase: `send alert to my ${ew}`,
      label: `send alert to ${ew}`,
      relation: spec.relation,
      relationPromptHi: spec.hiPrompt,
      relationPromptEn: ew,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `alert my ${ew}`,
      label: `alert ${ew}`,
      relation: spec.relation,
      relationPromptHi: spec.hiPrompt,
      relationPromptEn: ew,
    },
    {
      intent: 'setup_family_alert' as const,
      phrase: `add my ${ew}`,
      label: `add ${ew}`,
      relation: spec.relation,
      relationPromptHi: spec.hiPrompt,
      relationPromptEn: ew,
    },
  ]),
]);

const COMMAND_CORPUS: CommandEntry[] = [
  ...RELATION_COMMANDS,
  { intent: 'setup_family_alert', phrase: 'family alert setup', label: 'family alert' },
  { intent: 'setup_family_alert', phrase: 'setup family alert', label: 'family alert' },
  { intent: 'setup_family_alert', phrase: 'parivaar ko alert', label: 'parivaar ko alert' },
  { intent: 'setup_family_alert', phrase: 'parivar ko alert', label: 'parivaar ko alert' },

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
  relation?: ContactRelation;
  relationPromptHi?: string;
  relationPromptEn?: string;
};

function detectSpokenRelation(clean: string): {
  relation: ContactRelation;
  relationPromptHi: string;
  relationPromptEn: string;
} | null {
  const tokens = clean.split(' ');
  for (const tok of tokens) {
    const hiHit = HI_WORD_TO_SPEC.get(tok);
    if (hiHit) {
      return {
        relation: hiHit.spec.relation,
        relationPromptHi: hiHit.exactWord,
        relationPromptEn: hiHit.spec.enPrompt,
      };
    }
    const enHit = EN_WORD_TO_SPEC.get(tok);
    if (enHit) {
      return {
        relation: enHit.spec.relation,
        relationPromptHi: enHit.spec.hiPrompt,
        relationPromptEn: enHit.exactWord,
      };
    }
  }
  return null;
}

export function extractCleanContactName(spokenText: string): string {
  return spokenText
    .replace(
      /\b(naam|name|hai|is|my|mera|mere|meri|beta|bete|beti|son|daughter|pati|patni|husband|wife|spouse|bhai|brother|behen|bahan|sister|pota|poti|grandchild|grandson|granddaughter|dost|friend|padosi|neighbour|neighbor)\b/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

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

  const exact = COMMAND_CORPUS.find((item) => item.phrase === clean);
  if (exact) {
    const combinedConfidence = asrConfidence >= 0 && asrConfidence <= 1 ? asrConfidence : 0.9;
    return {
      intent: exact.intent,
      label: exact.label,
      confidence: combinedConfidence,
      needsConfirmation: combinedConfidence < 0.7,
      relation: exact.relation,
      relationPromptHi: exact.relationPromptHi,
      relationPromptEn: exact.relationPromptEn,
    };
  }

  const hits = fuse.search(clean);
  const top = hits[0];
  const detectedRel = detectSpokenRelation(clean);
  const hasAlertActionVerb = /\b(alert|bhej\w*|number|jod\w*|add|setup|set|link|save)\b/.test(clean);

  if (detectedRel && hasAlertActionVerb) {
    const asrFactor = asrConfidence >= 0 && asrConfidence <= 1 ? asrConfidence : 0.85;
    return {
      intent: 'setup_family_alert',
      label: `${detectedRel.relationPromptHi} ko alert`,
      confidence: asrFactor,
      needsConfirmation: asrFactor < 0.7,
      relation: detectedRel.relation,
      relationPromptHi: detectedRel.relationPromptHi,
      relationPromptEn: detectedRel.relationPromptEn,
    };
  }

  if (!top || typeof top.score !== 'number') return null;

  const fuzzyConfidence = Math.max(0, Math.min(1, 1 - top.score));
  const asrFactor = asrConfidence >= 0 && asrConfidence <= 1 ? asrConfidence : 0.85;
  const confidence = Math.min(fuzzyConfidence, asrFactor);

  if (confidence < 0.35) return null;

  const topDetectedRel = top.item.intent === 'setup_family_alert' ? detectedRel : null;

  return {
    intent: top.item.intent,
    label: top.item.label,
    confidence,
    needsConfirmation: confidence < 0.7,
    relation: topDetectedRel?.relation ?? top.item.relation,
    relationPromptHi: topDetectedRel?.relationPromptHi ?? top.item.relationPromptHi,
    relationPromptEn: topDetectedRel?.relationPromptEn ?? top.item.relationPromptEn,
  };
}
