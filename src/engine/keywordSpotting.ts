/**
 * Grammar-mode keyword spotting as a safety net for noisy speakerphone audio.
 *
 * Free-form recognition on a cellular downlink always mishears something. A second
 * Vosk recognizer per language, restricted to the scam vocabulary the rule engine
 * needs, recovers those words with a confidence we can threshold, and its hits are
 * unioned into the normal rule matching (point values are unchanged).
 */

export type KeywordHit = {
  term: string;
  confidence: number;
  lang?: string;
};

/**
 * Only grammar hits at or above this confidence reach the rule engine. 0.45 matches the
 * Kotlin grammar floor, so an endpointed hit carrying a real `conf` must clear it while
 * low-confidence partials cannot invent a scam word on their own.
 */
export const KEYWORD_CONFIDENCE_THRESHOLD = 0.45;

const SPOKEN_DIGITS_EN = [
  'zero', 'oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
];

const SPOKEN_DIGITS_HI = [
  'shunya', 'sifar', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau',
];

/** Latin-script scam vocabulary (also the grammar for the en-in model). */
export const SCAM_KEYWORDS_LATIN = [
  'otp', 'o t p', 'oh t p', 'one time password', 'verification code', 'six digit code',
  'kyc', 'k y c', 'update your kyc', 'kyc expired', 'kyc update',
  'upi pin', 'pin', 'atm pin', 'mpin', 'cvv', 'password',
  'screen share', 'screen sharing', 'anydesk', 'any desk', 'teamviewer', 'quick support',
  'rustdesk', 'remote access', 'app download',
  'police', 'cbi', 'crime branch', 'cyber cell', 'digital arrest', 'arrest', 'giraftar',
  'warrant', 'court notice', 'aadhaar',
  'account block', 'account blocked', 'band ho jayega', 'block ho jayega', 'suspend',
  'expire', 'expired', 'deactivate',
  'urgent', 'jaldi', 'turant', 'abhi turant', 'ten minutes', 'immediately',
  'kisi ko mat batana', 'kisi ko nahi batana', 'do not tell anyone', 'dont tell anyone',
  'paise bhejo', 'transfer', 'qr scan', 'scan this qr',
  'sir please', 'maine kuch nahi kiya',
  'state police', 'income tax', 'trai',
  ...SPOKEN_DIGITS_EN,
  ...SPOKEN_DIGITS_HI,
];

/** Devanagari vocabulary for the Hindi model. Devanagari digits included. */
export const SCAM_KEYWORDS_DEVANAGARI = [
  'ओटीपी', 'ओ टी पी', 'वन टाइम पासवर्ड', 'वेरिफिकेशन कोड',
  'केवाईसी', 'केवाईसी एक्सपायर', 'केवाईसी अपडेट',
  'यूपीआई पिन', 'पिन', 'एटीएम पिन', 'सीवीवी', 'पासवर्ड',
  'स्क्रीन शेयर', 'एनीडेस्क', 'टीमव्यूअर', 'ऐप डाउनलोड', 'रिमोट एक्सेस',
  'पुलिस', 'सीबीआई', 'साइबर सेल', 'डिजिटल अरेस्ट', 'गिरफ्तार', 'गिरफ्तारी', 'वारंट',
  'खाता बंद', 'बंद हो जाएगा', 'ब्लॉक हो जाएगा', 'निलंबित',
  'एक्सपायर', 'समाप्त', 'बंद',
  'तुरंत', 'जल्दी', 'दस मिनट',
  'किसी को मत बताना', 'किसी को नहीं बताना',
  'पैसे भेजो', 'ट्रांसफर', 'क्यूआर स्कैन',
  'सर प्लीज', 'मैंने कुछ नहीं किया',
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ',
  '०', '१', '२', '३', '४', '५', '६', '७', '८', '९',
];

export function keywordsForLanguage(lang: string): string[] {
  return lang.startsWith('hi') ? SCAM_KEYWORDS_DEVANAGARI : SCAM_KEYWORDS_LATIN;
}

/**
 * JSON grammar accepted by `new Recognizer(model, rate, grammar)`. `[unk]` keeps
 * silence and non-keyword speech from being forced onto a keyword.
 */
export function buildVoskGrammar(lang: string): string {
  const words = Array.from(new Set(keywordsForLanguage(lang).map((w) => w.trim()).filter(Boolean)));
  return JSON.stringify([...words, '[unk]']);
}

export function filterKeywordHits(
  hits: KeywordHit[] | undefined,
  threshold = KEYWORD_CONFIDENCE_THRESHOLD
): KeywordHit[] {
  if (!hits || hits.length === 0) return [];
  const seen = new Set<string>();
  const out: KeywordHit[] = [];
  for (const hit of hits) {
    const term = (hit?.term ?? '').trim();
    const confidence = Number(hit?.confidence);
    if (!term || !Number.isFinite(confidence)) continue;
    if (confidence < threshold) continue;
    const key = `${term.toLowerCase()}|${hit.lang ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ term, confidence, lang: hit.lang });
  }
  return out;
}

/** Joined keyword text, fed through the normal rule matcher alongside the transcript. */
export function keywordText(hits: KeywordHit[]): string {
  return hits
    .map((h) => h.term)
    .join(' ')
    .trim();
}

/** Compact one-line form for the PauseOverlay log. */
export function describeKeywordHits(hits: KeywordHit[]): string {
  if (hits.length === 0) return 'none';
  return hits.map((h) => `${h.term}@${h.confidence.toFixed(2)}${h.lang ? `/${h.lang}` : ''}`).join(', ');
}
