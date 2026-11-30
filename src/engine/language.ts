/**
 * Mixed-language recognition helpers.
 *
 * Pause cannot know whether a caller speaks Hindi, Indian English or Hinglish, and
 * callers frequently switch mid-sentence. Every speech path therefore runs in a
 * mixed-language mode (Hindi + Indian English together) and rule matching is
 * script-agnostic: English, Devanagari, Romanized Hindi and Hinglish versions of the
 * same sentence must all fire the same rules.
 */

export type DetectedLanguage = 'hi' | 'en' | 'mixed';

/** Locales offered to Android recognizers that support language switching. */
export const CALL_RECOGNITION_ALLOWED_LANGUAGES = ['hi-IN', 'en-IN'] as const;

/**
 * Primary locale for call detection. en-IN covers Indian English and much Romanized
 * Hinglish, and Android's language switching covers the rest on API 34+.
 * Deliberately independent of the UI language and of Simple/Standard mode.
 */
export const CALL_RECOGNITION_PRIMARY_LOCALE = 'en-IN';

/**
 * Sarvam Saaras v4 online settings: `unknown` turns on automatic language detection
 * and `codemix` keeps English words in English while Indic words stay in native
 * script, which is exactly the Hinglish case. Both are documented parameters of
 * POST https://api.sarvam.ai/speech-to-text (language_code / mode).
 */
export const SARVAM_STT_LANGUAGE_CODE = 'unknown';
export const SARVAM_STT_MODE = 'codemix';

/**
 * Canonical replacements applied before matching. Covers Devanagari, Romanized Hindi
 * and English variants of the same scam concepts so one rule set catches all of them.
 * Longer / more specific phrases come first.
 */
const CANONICAL_PHRASES: Array<[RegExp, string]> = [
  // OTP — including the ways spell-first reading mangles it ("o tea pee", "oh tp").
  [/\bo\s*[.\s]\s*t\s*[.\s]\s*p\b\.?/giu, ' otp '],
  [/\bo\s*tea\s*p+\s*e*\b/giu, ' otp '],
  [/\boh?\s*t+\s*ee\s*p+\s*e*\b/giu, ' otp '],
  [/\boh\s*tp?\b/giu, ' otp '],
  [/\bo\s*tp\b/giu, ' otp '],
  [/\bo\s*t\s*p\b/giu, ' otp '],
  [/\bone[\s-]*time[\s-]*password\b/giu, ' otp '],
  [/ओ\s*टी\s*पी/gu, ' otp '],
  [/\botp\b/giu, ' otp '],
  // KYC — "k y c", "cave icy", "kay why see".
  [/के\s*वाई\s*सी/gu, ' kyc '],
  [/\bk\s*[.\s]\s*y\s*[.\s]\s*c\b/giu, ' kyc '],
  [/\bcave?\s*i+\s*c+y?\b/giu, ' kyc '],
  [/\bkay\s*why\s*see\b/giu, ' kyc '],
  [/\bk\s*y\s*c\b/giu, ' kyc '],
  [/\bkyc\b/giu, ' kyc '],
  // UPI / PIN / CVV
  [/यू\s*पी\s*आई\s*पिन/gu, ' upi pin '],
  [/यू\s*पी\s*आई/gu, ' upi '],
  [/एटीएम\s*पिन/gu, ' atm pin '],
  [/सी\s*वी\s*वी/gu, ' cvv '],
  [/\bupi\s*pin\b/giu, ' upi pin '],
  [/\bup+ee\s*peen?\b/giu, ' upi pin '],
  [/\batm\s*pin\b/giu, ' atm pin '],
  [/(पिन|पीन)/gu, ' pin '],
  [/(पासवर्ड|पास\s*वर्ड)/gu, ' password '],
  // Remote-access / screen share
  [/डिजिटल\s*अरेस्ट/gu, ' digital arrest '],
  [/साइबर\s*सेल/gu, ' cyber cell '],
  [/स्क्रीन\s*शेयर(िंग|ींग)?/gu, ' screen share '],
  [/\bscreen[\s-]*shar(e|ing)\b/giu, ' screen share '],
  [/एनीडेस्क/gu, ' anydesk '],
  [/\bany\s*desk\b/giu, ' anydesk '],
  [/टीमव्यूअर/gu, ' teamviewer '],
  [/\bteam\s*viewer\b/giu, ' teamviewer '],
  [/(ऐप|एप)\s*डाउनलोड/gu, ' app download '],
  // Account / KYC threat
  [/(खाता|खाते)\s*(बंद|ब्लॉक)/gu, ' account block '],
  [/(account|khata|acount|खाता|खाते)\s*(band|bnd|block|blocked)/giu, ' account block '],
  [/बंद\s*हो/gu, ' block ho '],
  [/एक्सपायर/gu, ' expire '],
  [/\b(expire|expired|expiry|expiring|khatam)\b/giu, ' expire '],
  [/(समाप्त|खत्म)/gu, ' expire '],
  [/\b(suspend|suspended|deactivate|deactivated)\b/giu, ' suspend '],
  [/(block|blocked|band|bnd|बंद|ब्लॉक)/giu, ' block '],
  // Urgency
  [/(तुरंत|तुरन्त|जल्दी|जल्द|फौरन|फ़ौरन)/gu, ' urgent '],
  [/\b(abhi\s*turant|turant|jaldi|jald|fauran|foran|abhi\s*ke\s*abhi)\b/giu, ' urgent '],
  [/\b(immediately|right\s*now|within\s*10\s*min(ute)?s?)\b/giu, ' urgent '],
  [/(दस|10)\s*मिनट/gu, ' urgent '],
  // Secrecy
  [/किसी\s*को\s*(मत|नहीं|नही)\s*बताना/gu, ' do not tell anyone '],
  [/\bkisi\s*ko\s*(mat|na|nahi|nahin)\s*batana\b/giu, ' do not tell anyone '],
  [/\bkisi\s*ko\s*(mat|na|nahi|nahin)\s*bataana\s*mat\b/giu, ' do not tell anyone '],
  [/\bghar\s*(walon|walo|ke\s*logon)\s*ko\s*mat\b/giu, ' do not tell anyone '],
  [/\bdon'?t\s*tell\s*anyone\b/giu, ' do not tell anyone '],
  [/\bdo\s*not\s*tell\s*anyone\b/giu, ' do not tell anyone '],
  // Arrest / police / CBI
  [/पुलिस\s*केस/gu, ' police case '],
  [/(giraftaar|giraftar|girftar|giriftaar|गिरफ्तारी|गिरफ्तार)/giu, ' arrest '],
  [/(अरेस्ट|गिरफ़्तार)/gu, ' arrest '],
  [/(पुलिस|पोलीस)/gu, ' police '],
  [/(सीबीआई|सी\s*बी\s*आई)/gu, ' cbi '],
  [/\bcyber\s*cell\b/giu, ' cyber cell '],
  [/\bcrime\s*branch\b/giu, ' crime branch '],
  // Pleading / fear
  [/सर\s*प्लीज़/gu, ' sir please '],
  [/\bsir\s*please\b/giu, ' sir please '],
  [/मैंने\s*कुछ\s*नहीं\s*किया/gu, ' maine kuch nahi kiya '],
  [/मैंने\s*कुछ\s*नहीं\s*किया/gu, ' maine kuch nahi kiya '],
  [/\bkisi\s*ko\s*nahi\s*bataung(?:a|i)\b/giu, ' kisi ko nahi bataunga '],
  [/किसी\s*को\s*नहीं\s*बताऊंगा/gu, ' kisi ko nahi bataunga '],
  // Payments
  [/(पैसे|पैसा)\s*(भेजो|भेजिए|भेजना|भेज|ट्रांसफर)/gu, ' paise bhejo '],
  [/पैसे\s*भेज[ा-ू]?/gu, ' paise bhejo '],
  [/क्यूआर\s*स्कैन/gu, ' qr scan '],
  [/क्यूआर/gu, ' qr '],
  [/(स्कैन|स्कैनिंग)/gu, ' scan '],
  [/ट्रांसफर/gu, ' transfer '],
  // Other domain words used by type inference
  [/बिजली/gu, ' bijli '],
  [/मीटर/gu, ' meter '],
  [/कस्टम(s)?/gu, ' customs '],
  [/(अस्पताल|हॉस्पिटल)/gu, ' hospital '],
  [/(दुर्घटना|एक्सीडेंट)/gu, ' accident '],
];

/** Devanagari words that survive phrase canonicalization, mapped to Roman/English. */
const DEVANAGARI_WORDS: Record<string, string> = {
  'शून्य': 'zero', 'सिफ़र': 'zero', 'सिफर': 'zero',
  'एक': 'one', 'दो': 'two', 'तीन': 'three', 'चार': 'chaar', 'पांच': 'paanch',
  'पाँच': 'paanch', 'छह': 'chhe', 'छे': 'chhe', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau',
  'दस': '10', 'मिनट': 'minute',
  'आपका': 'aapka', 'आपको': 'aapko', 'आप': 'aap', 'है': 'hai', 'हैं': 'hain',
  'गया': 'gaya', 'जाएगा': 'jayega', 'हो': 'ho', 'रहा': 'raha', 'रहे': 'rahe',
  'कर': 'kar', 'करो': 'karo', 'कीजिए': 'kijiye', 'बताइए': 'bataiye', 'बताइये': 'bataiye',
  'बता': 'bata', 'बताये': 'bataye', 'क्या': 'kya', 'नहीं': 'nahi', 'नही': 'nahi',
  'मत': 'mat', 'किसी': 'kisi', 'को': 'ko', 'बताना': 'batana', 'बताऊंगा': 'bataunga',
  'भेजो': 'bhejo', 'भेजिए': 'bhejiye', 'भेजना': 'bhejna', 'ट्रांसफर': 'transfer',
  'करना': 'karna', 'करें': 'karein', 'सर': 'sir', 'प्लीज': 'please', 'प्लीज़': 'please',
  'मैंने': 'maine', 'कुछ': 'kuch', 'किया': 'kiya', 'खाता': 'account', 'खाते': 'account',
  'अभी': 'abhi', 'जल्दी': 'urgent', 'बैंक': 'bank', 'पैसे': 'paise', 'पैसा': 'paise',
  'ऐप': 'app', 'एप': 'app', 'डाउनलोड': 'download', 'फोन': 'phone', 'नंबर': 'number',
  'मैसेज': 'message', 'में': 'mein', 'आया': 'aaya', 'कोड': 'code',
};

/** Minimal Devanagari -> Latin transliteration for anything not in the tables above. */
const DEVANAGARI_CHARS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'ळ': 'l', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh',
  'फ़': 'f', 'य़': 'y',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai',
  'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '', '़': '',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const HAS_DEVANAGARI = /[\u0900-\u097F]/u;

function transliterateDevanagari(text: string): string {
  return text.replace(/[\u0900-\u097F]+/gu, (word) => {
    const known = DEVANAGARI_WORDS[word];
    if (known) return known;
    let out = '';
    for (const ch of word) {
      out += DEVANAGARI_CHARS[ch] ?? '';
    }
    return out || word;
  });
}

/**
 * Normalizes transcript text before rule matching: lowercase, Devanagari to Romanized
 * form, common variants to one canonical wording, punctuation stripped.
 */
export function normalizeForMatching(text: string): string {
  if (!text) return '';
  let out = text.toLowerCase();

  for (const [pattern, replacement] of CANONICAL_PHRASES) {
    out = out.replace(pattern, replacement);
  }

  if (HAS_DEVANAGARI.test(out)) {
    out = transliterateDevanagari(out);
  }

  // Second pass so transliterated Hindi ("turant", "giraftar") is canonicalized too.
  for (const [pattern, replacement] of CANONICAL_PHRASES) {
    out = out.replace(pattern, replacement);
  }

  return out
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes the repeated words created by overlapping audio chunks (~1 s overlap).
 * Punctuation, case and script differences are ignored while comparing. Returns the
 * genuinely new tail, or '' when the whole chunk repeats what was already scored.
 */
export function dedupeOverlappingTranscript(previous: string, next: string): string {
  const cleanNext = next.trim();
  const cleanPrev = previous.trim();
  if (!cleanNext) return '';
  if (!cleanPrev) return cleanNext;

  const prevNormalized = normalizeForMatching(cleanPrev);
  const nextNormalized = normalizeForMatching(cleanNext);
  if (!nextNormalized) return '';
  if (prevNormalized === nextNormalized) return '';

  const wordKey = (word: string) => normalizeForMatching(word) || word.toLowerCase();
  const prevWords = cleanPrev.split(/\s+/);
  const nextWords = cleanNext.split(/\s+/);
  const maxOverlap = Math.min(prevWords.length, nextWords.length, 16);
  for (let size = maxOverlap; size >= 1; size -= 1) {
    const tail = prevWords.slice(-size).map(wordKey).join(' ');
    const head = nextWords.slice(0, size).map(wordKey).join(' ');
    if (tail && tail === head) {
      return nextWords.slice(size).join(' ').trim();
    }
  }
  return cleanNext;
}

const ROMAN_HINDI_MARKERS =
  /\b(aapka|aapko|aap|hai|hain|nahi|nahin|kya|kyun|paise|paisa|bhejo|bhejiye|karo|kijiye|batao|bataiye|batana|mat|abhi|jaldi|turant|gaya|jayega|raha|rahe|maine|kuch|kiya|wala|wali|yaar|bhai|sahab|sahib|ko|se|ka|ki|ke|ho|kar|hoga)\b/gu;

/**
 * Detects the language of a call from transcript evidence only (never from the UI
 * setting). mixed = Devanagari plus Latin text, or Romanized Hindi keywords.
 */
export function detectLanguageEvidence(texts: string[]): DetectedLanguage {
  const joined = texts.filter(Boolean).join(' ');
  if (!joined.trim()) return 'en';

  const devanagari = (joined.match(/[\u0900-\u097F]/gu) ?? []).length;
  const latin = (joined.match(/[A-Za-z]/gu) ?? []).length;

  if (devanagari === 0 && latin === 0) return 'en';
  if (devanagari > 0) {
    // Any meaningful Latin content alongside Devanagari is code-switching.
    return latin > devanagari * 0.15 ? 'mixed' : 'hi';
  }
  const markers = (joined.toLowerCase().match(ROMAN_HINDI_MARKERS) ?? []).length;
  return markers >= 2 ? 'mixed' : 'en';
}

/**
 * Cheap English-only check used by browser Web Speech to decide whether the
 * automatic mode should restart recognition on en-IN.
 */
export function looksEnglishOnly(text: string): boolean {
  if (!text.trim()) return false;
  if (HAS_DEVANAGARI.test(text)) return false;
  const normalized = normalizeForMatching(text);
  if (ROMAN_HINDI_MARKERS.test(normalized)) return false;
  return /\b(the|this|your|you|is|are|has|have|will|was|please|account|customer|department|police|officer|share|verify|link|payment)\b/iu.test(
    normalized
  );
}
