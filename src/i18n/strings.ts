import type { AppLanguage, ScamType } from '../types/pause';

export const SCAM_TYPE_LABELS: Record<ScamType, { hi: string; en: string }> = {
  fake_bank_kyc: { hi: 'नकली बैंक KYC धोखाधड़ी', en: 'Fake Bank KYC Scam' },
  electricity_cutoff: { hi: 'बिजली कनेक्शन कटने का डर', en: 'Electricity Cutoff Scam' },
  digital_arrest: { hi: 'नकली पुलिस / डिजिटल अरेस्ट', en: 'Fake Police / Digital Arrest' },
  courier_customs: { hi: 'नकली कूरियर / कस्टम पार्सल', en: 'Fake Courier / Customs Scam' },
  family_emergency: { hi: 'परिवार की झूठी मुसीबत', en: 'Fake Family Emergency' },
  investment: { hi: 'नकली निवेश / पैसा दोगुना', en: 'Investment Fraud' },
  none: { hi: 'कोई धोखाधड़ी नहीं (सामान्य कॉल)', en: 'No Fraud Detected (Normal Call)' },
};

export const VOICE_PROMPTS = {
  hi: {
    askLanguage: 'Aap kis bhasha mein baat karna chahenge? Hindi ya English?',
    askFamilyName: 'Kiska number? Naam boliye.',
    confirmContact: (name: string, masked: string) => `${name}, ${masked}. Sahi hai?`,
    pairingCodeSpoken: (spacedDigits: string) =>
      `Family phone jodne ke liye 6 ankon ka code hai: ${spacedDigits}.`,
    startListening: 'Main sun raha hoon. Phone speaker par rakhiye.',
    callDetectedOffer: 'Naya call aaya hai. Kya main sunu? Pause suno boliye.',
    riskYellow: 'Dhyan dijiye. Koi OTP ya paisa mat dijiye.',
    riskRed:
      'Ye fraud lag raha hai. Bank aur police kabhi OTP ya paise phone par nahi maangte. Phone kaat dijiye.',
    askHangUp: 'Kaat du?',
    pressRedButton: 'Laal button dabaiye, phone kaat dijiye.',
    fakeCallEnded: 'Call kaat diya gaya hai. Aap surakshit hain.',
    familyAlertMessage: (risk: number) =>
      `Papa ek sandigdh call par the. Risk ${risk}. Unhe call kariye.`,
    reportConfirm: (maskedNumber: string) => `1930 par report karu? Number ${maskedNumber}.`,
    noiseWarning: 'Bahut shor hai. Phone thoda paas rakhiye.',
    twoMissesPrompt: 'Kaatna hai ya sunte rahu? Haan ya na boliye.',
    fuzzyConfirm: (commandLabel: string) => `Aapne kaha '${commandLabel}'? Haan ya na.`,
    weakInternet: 'Internet kamzor hai, main basic check kar raha hoon.',
    micBlocked:
      'Main is phone par call nahi sun pa raha. Doosre phone par Pause chalaiye aur speaker ke paas rakhiye.',
    falseAlarmAck: 'Theek hai, maine is baat ko surakshit maan liya hai.',
    stoppedListening: 'Theek hai, main sunna band kar raha hoon.',
    pausedListening: 'Pause ruk gaya hai. Dobara shuru karne ke liye Pause suno boliye.',
    smsSafe: (risk: number) =>
      `Ye SMS surakshit lag raha hai. Risk score ${risk}. Phir bhi anjaan link par click na karein.`,
    smsRisky: (risk: number, reason: string) =>
      `Savdhaan! Ye SMS khatarnak ho sakta hai. Risk score ${risk}. ${reason}`,
    permMic:
      'Call aur aapki awaaz sunne ke liye microphone ki anumati chahiye. Agli screen par Allow dabaiye.',
    permPhone:
      'Call shuru aur khatam hone ka pata lagane ke liye phone status ki anumati chahiye. Hum koi call record nahi karte.',
    permNotif:
      'Screen band hone par bhi suraksha chalu rakhne aur family alert dikhane ke liye notification ki anumati chahiye.',
  },
  en: {
    askLanguage: 'Which language would you prefer? Hindi or English?',
    askFamilyName: 'Whose number should I save? Please say the name.',
    confirmContact: (name: string, masked: string) => `${name}, ${masked}. Is that right?`,
    pairingCodeSpoken: (spacedDigits: string) =>
      `To link your family phone, the 6 digit code is: ${spacedDigits}.`,
    startListening: 'I am listening. Please put the phone on speaker.',
    callDetectedOffer: 'A phone call started. Say Pause listen if you want me to guard this call.',
    riskYellow: 'Please be careful. Do not share any OTP or send money.',
    riskRed:
      'This looks like fraud. Banks and police never ask for an OTP or money on the phone. Please hang up.',
    askHangUp: 'Should I hang up?',
    pressRedButton: 'Press the red button to hang up the call.',
    fakeCallEnded: 'The simulated call has ended. You are safe.',
    familyAlertMessage: (risk: number) =>
      `Papa was on a suspicious call. Risk ${risk}. Please call them now.`,
    reportConfirm: (maskedNumber: string) => `Report to 1930? Number ${maskedNumber}.`,
    noiseWarning: 'There is too much noise. Please hold the phone a little closer.',
    twoMissesPrompt: 'Should I hang up or keep listening? Please say yes or no.',
    fuzzyConfirm: (commandLabel: string) => `Did you say '${commandLabel}'? Yes or no.`,
    weakInternet: 'Internet is weak, I am running basic safety checks.',
    micBlocked:
      'I cannot hear the call on this phone. Please run Pause on a second phone and place it near the speaker.',
    falseAlarmAck: 'Okay, I lowered the warning and marked that phrase safe for this call.',
    stoppedListening: 'Okay, I have stopped listening.',
    pausedListening: 'Pause is paused. Say Pause listen to resume.',
    smsSafe: (risk: number) =>
      `This SMS looks safe. Risk score ${risk}. Still, do not tap unknown links.`,
    smsRisky: (risk: number, reason: string) =>
      `Warning! This SMS looks suspicious. Risk score ${risk}. ${reason}`,
    permMic:
      'Pause needs microphone permission to listen to speakerphone calls and your voice commands.',
    permPhone:
      'Pause needs phone state permission only to know when a call starts and ends. No audio is ever stored.',
    permNotif:
      'Pause needs notification permission to keep protecting you when the screen is off and to show family alerts.',
  },
} as const;

export function getPrompts(lang: AppLanguage) {
  return VOICE_PROMPTS[lang];
}

export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 5) return phone || 'unknown';
  const last10 = digits.slice(-10);
  return `${last10.slice(0, 2)}XXX-${last10.slice(-3)}`;
}

export function buildTwoSentenceExplanation(
  lang: AppLanguage,
  riskScore: number,
  scamType: ScamType,
  reasons: string[]
): string {
  const typeLabel = SCAM_TYPE_LABELS[scamType][lang];
  const topReason = reasons[0];
  if (lang === 'hi') {
    if (riskScore >= 40) {
      return `${typeLabel} ka khatra mila, risk score ${riskScore} hai. ${
        topReason || 'Caller ne OTP, PIN ya dar dikhakar jaldi karne ko kaha.'
      }`;
    }
    return `Ye call samanya lag rahi thi, risk score sirf ${riskScore} hai. Koi OTP, PIN ya paise ki maang nahi mili.`;
  }

  if (riskScore >= 40) {
    return `This call showed signs of ${typeLabel} with risk score ${riskScore}. ${
      topReason || 'The caller asked for sensitive details or created urgency.'
    }`;
  }
  return `This call looked normal with a low risk score of ${riskScore}. No request for OTP, UPI PIN, or remote screen sharing was found.`;
}
