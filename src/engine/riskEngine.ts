import Fuse from 'fuse.js';
import type { LlmAnalysisResult, RuleMatch, ScamType, TranscriptEntry } from '../types/pause';
import { normalizeForMatching } from './language';

type RuleDefinition = {
  id: string;
  label: string;
  labelHi: string;
  points: number;
  patterns: RegExp[];
  customMatcher?: (text: string) => string | null;
  impliedScamType?: ScamType;
};

const DIGIT_WORD_SET = new Set([
  'zero', 'oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'shunya', 'sifar', 'ek', 'do', 'teen', 'chaar', 'char', 'paanch', 'panch',
  'chhah', 'chhe', 'che', 'saat', 'sat', 'aath', 'ath', 'nau',
  'शून्य', 'सिफर', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'पाँच', 'छह', 'छे', 'सात', 'आठ', 'नौ',
]);

export function findSpokenDigitsSequence(text: string): string | null {
  const numericRuns = text.match(/[\d०-९](?:[\s-]*[\d०-९])*/gu) ?? [];
  for (const run of numericRuns) {
    const digitLen = run.replace(/[^\d०-९]/gu, '').length;
    if (digitLen >= 4 && digitLen <= 8) {
      return run.trim();
    }
  }

  const tokens = text
    .toLowerCase()
    .split(/[\s,.;:!?।'"-]+/)
    .filter(Boolean);
  let currentRun: string[] = [];
  for (const tok of tokens) {
    // A single spoken digit may arrive as a numeral ("four paanch 6 seven").
    if (DIGIT_WORD_SET.has(tok) || /^[0-9]$/u.test(tok)) {
      currentRun.push(tok);
      if (currentRun.length >= 4 && currentRun.length <= 8) {
        return currentRun.join(' ');
      }
    } else {
      currentRun = [];
    }
  }

  return null;
}

export function hasSpokenDigitsSequence(text: string): boolean {
  return findSpokenDigitsSequence(text) !== null;
}

const ONE_SIDED_OTP_OR_PIN_RE =
  /(\botp\b|\bupi\s*pin\b|\batm\s*pin\b|\bmpin\b|\bcvv\b|\bpin\b|code\s*aaya\s*hai|message\s*mein\s*number|ओटीपी|यूपीआई\s*पिन|एटीएम\s*पिन|पिन|सीवीवी|कोड\s*आया\s*है|मैसेज\s*में\s*नंबर)/iu;

/**
 * Triggers immediately in one-sided mode when the user reads out 4–8 digits
 * in the same turn or right after an OTP / PIN mention.
 */
export function shouldTriggerOneSidedDigitAlert(entries: TranscriptEntry[]): boolean {
  let sawOtpOrPin = false;
  for (const entry of entries) {
    if (entry.markedSafe) continue;
    // Match the normalized form so Devanagari / Romanized Hindi / English all count.
    const text = normalizeForMatching(entry.text);
    const otpPinMatch = text.match(ONE_SIDED_OTP_OR_PIN_RE);
    const digitRun = findSpokenDigitsSequence(text);

    if (otpPinMatch) {
      sawOtpOrPin = true;
      // Same-utterance check: digits appear after the OTP/PIN phrase
      const afterOtpText = text.slice((otpPinMatch.index ?? 0) + otpPinMatch[0].length);
      if (hasSpokenDigitsSequence(afterOtpText) || digitRun) {
        return true;
      }
    } else if (sawOtpOrPin && digitRun) {
      return true;
    }
  }
  return false;
}

export const SCAM_RULES: RuleDefinition[] = [
  {
    id: 'otp',
    label: 'Asked for OTP',
    labelHi: 'OTP मांगा गया',
    points: 30,
    impliedScamType: 'fake_bank_kyc',
    patterns: [/\botp\b/i, /ओटीपी/u, /one[\s-]?time[\s-]?password/i, /6[\s-]?digit[\s-]?code/i],
  },
  {
    id: 'upi_pin',
    label: 'Asked for UPI PIN / banking PIN',
    labelHi: 'UPI PIN / पासवर्ड मांगा गया',
    points: 40,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\bupi\s*pin\b/i,
      /\bmpin\b/i,
      /\batm\s*pin\b/i,
      /\bcvv\b/i,
      /यूपीआई\s*पिन/u,
      /पिन\s*(नंबर|बता|डाल)/u,
    ],
  },
  {
    id: 'screen_share',
    label: 'Asked to install AnyDesk / TeamViewer / screen share',
    labelHi: 'AnyDesk / स्क्रीन शेयर ऐप का दबाव',
    points: 40,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\banydesk\b/i,
      /\bteamviewer\b/i,
      /\bquicksupport\b/i,
      /\brustdesk\b/i,
      /screen[\s-]?shar(e|ing)/i,
      /एनीडेस्क/u,
      /टीमव्यूअर/u,
      /स्क्रीन\s*शेयर/u,
    ],
  },
  {
    id: 'arrest_cbi_police',
    label: 'Threatened arrest / CBI / police case',
    labelHi: 'गिरफ्तारी / CBI / पुलिस केस की धमकी',
    points: 25,
    impliedScamType: 'digital_arrest',
    patterns: [
      /\barrest\b/i,
      /\bcbi\b/i,
      /police\s*case/i,
      /digital\s*arrest/i,
      /cyber\s*cell/i,
      /crime\s*branch/i,
      /अरेस्ट/u,
      /गिरफ्तार/u,
      /सीबीआई/u,
      /पुलिस\s*केस/u,
      /साइबर\s*सेल/u,
      /\bpolice\b/i,
      /\bgiraftaar\b/i,
    ],
  },
  {
    id: 'urgency',
    label: 'Created extreme urgency ("abhi turant" / "within 10 minutes")',
    labelHi: '"अभी तुरंत" / 10 मिनट में बंद होने का डर',
    points: 15,
    patterns: [
      /abhi\s*turant/i,
      /\bturant\b/i,
      /within\s*10\s*min(ute)?s?/i,
      /abhi\s*ke\s*abhi/i,
      /तुरंत/u,
      /अभी\s*के\s*अभी/u,
      /10\s*मिनट/u,
      /\burgent\b/i,
    ],
  },
  {
    id: 'secrecy',
    label: 'Told you "don\'t tell anyone" / "kisi ko mat batana"',
    labelHi: '"किसी को मत बताना" कहकर चुप रहने का दबाव',
    points: 30,
    patterns: [
      /don'?t\s*tell\s*anyone/i,
      /do\s*not\s*tell\s*anyone/i,
      /kisi\s*ko\s*mat\s*batana/i,
      /kisi\s*ko\s*bataana\s*mat/i,
      /ghar\s*walon?\s*ko\s*mat/i,
      /किसी\s*को\s*मत\s*बताना/u,
      /\bdo\s+not\s+tell\s+anyone\b/i,
    ],
  },
  {
    id: 'kyc_account_threat',
    label: 'Claimed KYC expired or account suspended',
    labelHi: 'KYC एक्सपायर या खाता बंद होने का डर',
    points: 40,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\bkyc\b.*\b(expir|suspend|block|pend|band|deactivat|clos)/i,
      /केवाईसी.*(?:बंद|एक्सपायर|समाप्त|रुका)/u,
      /\b(account|khata|card|sim)\b.*\b(suspend|block|deactivat|band|clos)/i,
      /\bkyc\b.*\b(expire|suspend|block|pend)/i,
    ],
  },
];

export const SCAM_RULES_ONE_SIDED: RuleDefinition[] = [
  {
    id: 'user_digits_readout',
    label: 'Read out 4–8 digit code or number aloud',
    labelHi: 'कॉल पर 4–8 अंकों का नंबर बोलकर बताया गया',
    points: 50,
    impliedScamType: 'fake_bank_kyc',
    patterns: [],
    customMatcher: findSpokenDigitsSequence,
  },
  {
    id: 'user_otp_mention',
    label: 'Mentioned OTP / verification code message',
    labelHi: 'OTP या कोड मैसेज का ज़िक्र किया गया',
    points: 40,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\botp\b/i,
      /ओटीपी/u,
      /code\s*aaya\s*hai/i,
      /कोड\s*आया\s*है/u,
      /message\s*mein\s*number/i,
      /मैसेज\s*में\s*नंबर/u,
      /one[\s-]?time[\s-]?password/i,
    ],
  },
  {
    id: 'user_pin',
    label: 'Spoke about PIN / UPI PIN / ATM PIN / CVV',
    labelHi: 'PIN / UPI PIN / ATM PIN या CVV का ज़िक्र',
    points: 50,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\bupi\s*pin\b/i,
      /\batm\s*pin\b/i,
      /\bmpin\b/i,
      /\bcvv\b/i,
      /\bpin\b/i,
      /यूपीआई\s*पिन/u,
      /एटीएम\s*पिन/u,
      /पिन/u,
      /सीवीवी/u,
    ],
  },
  {
    id: 'user_screen_share',
    label: 'Mentioned AnyDesk / TeamViewer / screen share app',
    labelHi: 'AnyDesk / स्क्रीन शेयर या ऐप डाउनलोड का ज़िक्र',
    points: 50,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /\banydesk\b/i,
      /\bteamviewer\b/i,
      /\bquicksupport\b/i,
      /\brustdesk\b/i,
      /screen[\s-]?shar(e|ing)/i,
      /app\s*download\s*kar\s*rah(?:a|i|e)\s*hoon/i,
      /ऐप\s*डाउनलोड\s*कर\s*रह/u,
      /एनीडेस्क/u,
      /टीमव्यूअर/u,
      /स्क्रीन\s*शेयर/u,
    ],
  },
  {
    id: 'user_payment',
    label: 'Mentioned sending money / transfer / QR scan',
    labelHi: 'पैसे भेजने, ट्रांसफर या QR स्कैन करने की बात',
    points: 35,
    impliedScamType: 'fake_bank_kyc',
    patterns: [
      /paise\s*bhej/i,
      /पैसे\s*भेज/u,
      /\btransfer\b/i,
      /ट्रांसफर/u,
      /payment\s*kar\s*det(?:a|i|e)\s*hoon/i,
      /पेमेंट\s*कर\s*देत/u,
      /qr\s*scan/i,
      /क्यूआर\s*स्कैन/u,
    ],
  },
  {
    id: 'user_scam_echo',
    label: 'Repeated KYC / account block / arrest / police / CBI claim',
    labelHi: 'KYC, खाता बंद, गिरफ्तारी, पुलिस या CBI की बात दोहराई',
    points: 25,
    patterns: [
      /\bkyc\b/i,
      /केवाईसी/u,
      /account\s*band/i,
      /खाता\s*बंद/u,
      /\barrest\b/i,
      /गिरफ्तार/u,
      /अरेस्ट/u,
      /\bpolice\b/i,
      /पुलिस/u,
      /\bcbi\b/i,
      /सीबीआई/u,
      /\bblock\b/i,
    ],
  },
  {
    id: 'user_fear_pleading',
    label: 'Expressed fear, pleading, or secrecy ("sir please" / "kisi ko nahi")',
    labelHi: 'डर या दबाव ("सर प्लीज", "मैंने कुछ नहीं किया", "किसी को नहीं बताऊंगा")',
    points: 30,
    patterns: [
      /sir\s*please/i,
      /सर\s*प्लीज/u,
      /maine\s*kuch\s*nahi\s*kiya/i,
      /मैंने\s*कुछ\s*नहीं\s*किया/u,
      /kisi\s*ko\s*nahi\s*bataung(?:a|i)/i,
      /किसी\s*को\s*नहीं\s*बताऊं/u,
    ],
  },
];

/**
 * Phonetic safety net for common mishears on a noisy cellular downlink ("any disk",
 * "k y c", "team viewer"). Matching stays strict: a token must be a near-exact
 * phonetic neighbour of a distinctive scam word, and rule point values are unchanged.
 */
const PHONETIC_TERMS: Array<{ ruleId: string; term: string }> = [
  { ruleId: 'kyc_account_threat', term: 'kyc' },
  { ruleId: 'upi_pin', term: 'upipin' },
  { ruleId: 'upi_pin', term: 'atmpin' },
  { ruleId: 'upi_pin', term: 'mpin' },
  { ruleId: 'screen_share', term: 'anydesk' },
  { ruleId: 'screen_share', term: 'teamviewer' },
  { ruleId: 'screen_share', term: 'rustdesk' },
  { ruleId: 'screen_share', term: 'quicksupport' },
  { ruleId: 'arrest_cbi_police', term: 'digitalarrest' },
  { ruleId: 'arrest_cbi_police', term: 'cybercell' },
  { ruleId: 'arrest_cbi_police', term: 'crimebranch' },
  { ruleId: 'arrest_cbi_police', term: 'giraftaar' },
];

const PHONETIC_MAX_SCORE = 0.22;

const phoneticFuse = new Fuse(PHONETIC_TERMS, {
  keys: ['term'],
  includeScore: true,
  threshold: 0.22,
  ignoreLocation: true,
  minMatchCharLength: 4,
  shouldSort: true,
});

function phoneticCandidates(text: string): string[] {
  const tokens = text.split(/\s+/).filter((t) => t.length >= 4);
  const bigrams: string[] = [];
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i + 1 < words.length; i += 1) {
    const joined = `${words[i]}${words[i + 1]}`;
    if (joined.length >= 5) bigrams.push(joined);
  }
  return [...tokens, ...bigrams];
}

/** Rules whose distinctive keyword was misheard into a near neighbour. */
export function matchPhoneticRuleIds(text: string): Array<{ ruleId: string; term: string }> {
  const normalized = normalizeForMatching(text);
  if (!normalized) return [];
  const hits = new Map<string, string>();
  for (const candidate of phoneticCandidates(normalized)) {
    const best = phoneticFuse.search(candidate)[0];
    if (!best || typeof best.score !== 'number') continue;
    if (best.score > PHONETIC_MAX_SCORE) continue;
    // Short tokens only map onto short terms, so "any" cannot become "anydesk".
    if (candidate.length < 5 && best.item.term.length > candidate.length + 1) continue;
    if (!hits.has(best.item.ruleId)) hits.set(best.item.ruleId, candidate);
  }
  return Array.from(hits, ([ruleId, term]) => ({ ruleId, term }));
}

/**
 * Every text we match is tested both as spoken and after script normalization, so an
 * English, Devanagari, Romanized Hindi or Hinglish sentence hits the same rule.
 */
function matchTextCandidates(text: string): string[] {
  const normalized = normalizeForMatching(text);
  return normalized && normalized !== text.toLowerCase() ? [text, normalized] : [text];
}

export function matchRulesInText(
  text: string,
  ignoredRuleIds: Set<string> = new Set(),
  oneSided = false
): RuleMatch[] {
  return matchRulesInTexts([text], ignoredRuleIds, oneSided);
}

/**
 * Unions rule matches across several recognition texts. The dual Vosk models return
 * two transcripts of the same audio; a scam phrase caught by either model counts.
 */
export function matchRulesInTexts(
  texts: string[],
  ignoredRuleIds: Set<string> = new Set(),
  oneSided = false
): RuleMatch[] {
  const rules = oneSided ? SCAM_RULES_ONE_SIDED : SCAM_RULES;
  const candidates = texts.flatMap((t) => (t ? matchTextCandidates(t) : []));
  const matches: RuleMatch[] = [];
  for (const rule of rules) {
    if (ignoredRuleIds.has(rule.id)) continue;
    if (rule.customMatcher) {
      const hit = candidates.map((c) => rule.customMatcher?.(c)).find((h) => Boolean(h));
      if (hit) {
        matches.push({
          id: rule.id,
          label: rule.label,
          points: rule.points,
          matchedTerm: hit,
        });
        continue;
      }
    }
    let matched: RegExpMatchArray | null = null;
    for (const candidate of candidates) {
      for (const pattern of rule.patterns) {
        matched = candidate.match(pattern);
        if (matched) break;
      }
      if (matched) break;
    }
    if (matched) {
      matches.push({
        id: rule.id,
        label: rule.label,
        points: rule.points,
        matchedTerm: matched[0],
      });
    }
  }

  // Fuzzy phonetic pass: only for rules nothing matched yet, using the same points.
  const matchedIds = new Set(matches.map((m) => m.id));
  const phoneticHits = new Map<string, string>();
  for (const candidate of candidates) {
    for (const hit of matchPhoneticRuleIds(candidate)) {
      if (!phoneticHits.has(hit.ruleId)) phoneticHits.set(hit.ruleId, hit.term);
    }
  }
  for (const [ruleId, term] of phoneticHits) {
    if (matchedIds.has(ruleId) || ignoredRuleIds.has(ruleId)) continue;
    const rule = rules.find((r) => r.id === ruleId);
    if (!rule) continue;
    matches.push({ id: rule.id, label: rule.label, points: rule.points, matchedTerm: term });
    matchedIds.add(ruleId);
  }

  return matches;
}

export function inferScamTypeFromText(text: string, matchedRuleIds: string[]): ScamType {
  const lower = `${text} ${normalizeForMatching(text)}`.toLowerCase();
  if (matchedRuleIds.length === 0) return 'none';

  if (
    matchedRuleIds.includes('arrest_cbi_police') ||
    /arrest|police|cbi|warrant|aadhaar|narcotics|trai|गिरफ्तार|पुलिस|सीबीआई/.test(lower)
  ) {
    return 'digital_arrest';
  }
  if (/electricity|bijli|meter|power\s*cut|बिजली/.test(lower)) {
    return 'electricity_cutoff';
  }
  if (/customs|fedex|dhl|parcel\s*seized|कस्टम/.test(lower)) {
    return 'courier_customs';
  }
  if (/hospital|accident|bail|emergency|अस्पताल/.test(lower)) {
    return 'family_emergency';
  }
  if (/trading|stock|double|profit|crypto|investment/.test(lower)) {
    return 'investment';
  }
  return 'fake_bank_kyc';
}

export function computeRiskEvaluation(params: {
  entries: TranscriptEntry[];
  ignoredRuleIds: Set<string>;
  llmResult: LlmAnalysisResult | null;
  falseAlarmPenalty: number;
  frozen: boolean;
  previousRisk: number;
  oneSided?: boolean;
}): {
  ruleScore: number;
  finalRisk: number;
  matchedRuleIds: string[];
  reasons: string[];
  scamType: ScamType;
  digitsOrPinSpoken: boolean;
} {
  const oneSided = Boolean(params.oneSided);
  const activeEntries = params.entries.filter((e) => !e.markedSafe);
  const uniqueRules = new Map<string, RuleMatch>();

  for (const entry of activeEntries) {
    // entry.altText carries the second model's transcript; union both models' rules.
    const matches = matchRulesInTexts(
      entry.altText ? [entry.text, entry.altText] : [entry.text],
      params.ignoredRuleIds,
      oneSided
    );
    for (const m of matches) {
      if (!uniqueRules.has(m.id)) {
        uniqueRules.set(m.id, m);
      }
    }
  }

  let ruleScore = 0;
  for (const match of uniqueRules.values()) {
    ruleScore += match.points;
  }
  ruleScore = Math.min(100, ruleScore);

  const matchedRuleIds = Array.from(uniqueRules.keys());
  const ruleReasons = Array.from(uniqueRules.values()).map((m) => m.label);

  const combinedText = activeEntries.map((e) => (e.altText ? `${e.text} ${e.altText}` : e.text)).join(' ');
  const wordCount = combinedText.trim().split(/\s+/).filter(Boolean).length;
  const isIsolatedLowContext =
    !oneSided &&
    ruleScore <= 35 &&
    wordCount >= 1 &&
    wordCount <= 3 &&
    !uniqueRules.has('upi_pin') &&
    !uniqueRules.has('screen_share') &&
    !uniqueRules.has('kyc_account_threat');

  const llmRisk = params.llmResult ? Math.max(0, Math.min(100, params.llmResult.risk)) : 0;
  const effectiveLlmRisk = isIsolatedLowContext ? Math.min(llmRisk, 35) : llmRisk;
  const combinedRaw = Math.max(ruleScore, effectiveLlmRisk);
  let adjustedRisk = Math.max(0, Math.min(100, combinedRaw - params.falseAlarmPenalty));

  const digitsOrPinSpoken =
    uniqueRules.has('user_digits_readout') ||
    uniqueRules.has('user_pin') ||
    activeEntries.some(
      (e) => hasSpokenDigitsSequence(e.text) || (e.altText ? hasSpokenDigitsSequence(e.altText) : false)
    );

  // In one-sided (earpiece/headset) mode, cap score at 85 unless digits or a PIN were spoken.
  if (oneSided && !digitsOrPinSpoken) {
    adjustedRisk = Math.min(85, adjustedRisk);
  }

  // When noisy, freeze the risk meter instead of guessing higher or lower.
  const finalRisk = params.frozen ? params.previousRisk : adjustedRisk;

  const llmScamType =
    !isIsolatedLowContext && params.llmResult && params.llmResult.scam_type !== 'none'
      ? params.llmResult.scam_type
      : null;
  const inferredType =
    finalRisk >= 40 ? llmScamType ?? inferScamTypeFromText(combinedText, matchedRuleIds) : 'none';

  const mergedReasons = Array.from(
    new Set([...(ruleReasons ?? []), ...(params.llmResult?.reasons ?? [])])
  ).slice(0, 4);

  return {
    ruleScore,
    finalRisk,
    matchedRuleIds,
    reasons: mergedReasons,
    scamType: inferredType,
    digitsOrPinSpoken,
  };
}

export function evaluateSmsLocally(smsText: string): {
  ruleScore: number;
  scamType: ScamType;
  reasons: string[];
} {
  const matches = matchRulesInText(smsText);
  const suspiciousUrl = /(bit\.ly|tinyurl|apk|kyc-?update|verify-?account|http:\/\/)/i.test(smsText);
  const normalizedSms = normalizeForMatching(smsText);
  const kycOrAccountThreat =
    /(\bkyc\b.*\b(suspend|block|expir|deactivat|update|pend|clos)|\b(account|card|sim|power|electricity)\b.*\b(suspend|block|deactivat|disconnect|clos))/i.test(
      `${smsText} ${normalizedSms}`
    );
  const solicitOtp =
    /\b(send|forward|share|bhej)\s+(your\s+|me\s+|the\s+)?\botp\b/i.test(smsText) &&
    !/\b(do\s+not|don'?t|never)\s+share\b/i.test(smsText);

  let ruleScore = matches.reduce((sum, m) => sum + m.points, 0);
  const reasons = matches.map((m) => m.label);

  if (kycOrAccountThreat) {
    ruleScore += 45;
    reasons.push('Threatened KYC suspension or account / service block');
  }
  if (solicitOtp) {
    ruleScore += 20;
    reasons.push('Asked you to send or forward an OTP');
  }
  if (suspiciousUrl) {
    ruleScore += 25;
    reasons.push('Contains suspicious unverified link or APK download');
  }

  ruleScore = Math.min(100, ruleScore);
  const scamType =
    ruleScore >= 40 ? inferScamTypeFromText(smsText, matches.map((m) => m.id)) : 'none';

  return {
    ruleScore,
    scamType,
    reasons,
  };
}
