import type { LlmAnalysisResult, RuleMatch, ScamType, TranscriptEntry } from '../types/pause';

type RuleDefinition = {
  id: string;
  label: string;
  labelHi: string;
  points: number;
  patterns: RegExp[];
  impliedScamType?: ScamType;
};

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
    ],
  },
];

export function matchRulesInText(text: string, ignoredRuleIds: Set<string> = new Set()): RuleMatch[] {
  const matches: RuleMatch[] = [];
  for (const rule of SCAM_RULES) {
    if (ignoredRuleIds.has(rule.id)) continue;
    for (const pattern of rule.patterns) {
      const m = text.match(pattern);
      if (m) {
        matches.push({
          id: rule.id,
          label: rule.label,
          points: rule.points,
          matchedTerm: m[0],
        });
        break;
      }
    }
  }
  return matches;
}

export function inferScamTypeFromText(text: string, matchedRuleIds: string[]): ScamType {
  const lower = text.toLowerCase();
  if (matchedRuleIds.length === 0) return 'none';

  if (matchedRuleIds.includes('arrest_cbi_police') || /warrant|aadhaar|narcotics|trai/.test(lower)) {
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
}): {
  ruleScore: number;
  finalRisk: number;
  matchedRuleIds: string[];
  reasons: string[];
  scamType: ScamType;
} {
  const activeEntries = params.entries.filter((e) => !e.markedSafe);
  const uniqueRules = new Map<string, RuleMatch>();

  for (const entry of activeEntries) {
    const matches = matchRulesInText(entry.text, params.ignoredRuleIds);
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

  const llmRisk = params.llmResult ? Math.max(0, Math.min(100, params.llmResult.risk)) : 0;
  const combinedRaw = Math.max(ruleScore, llmRisk);
  const adjustedRisk = Math.max(0, Math.min(100, combinedRaw - params.falseAlarmPenalty));

  // When noisy, freeze the risk meter instead of guessing higher or lower.
  const finalRisk = params.frozen ? params.previousRisk : adjustedRisk;

  const combinedText = activeEntries.map((e) => e.text).join(' ');
  const llmScamType =
    params.llmResult && params.llmResult.scam_type !== 'none' ? params.llmResult.scam_type : null;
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
  };
}

export function evaluateSmsLocally(smsText: string): {
  ruleScore: number;
  scamType: ScamType;
  reasons: string[];
} {
  const matches = matchRulesInText(smsText);
  const suspiciousUrl = /(bit\.ly|tinyurl|apk|kyc-?update|verify-?account|http:\/\/)/i.test(smsText);
  let ruleScore = matches.reduce((sum, m) => sum + m.points, 0);
  const reasons = matches.map((m) => m.label);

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
