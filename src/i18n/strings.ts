import type { AppLanguage, ListeningState, ScamType } from '../types/pause';

export const NEUTRAL_LABELS = {
  familyMember: {
    hi: 'aapke parivaar ke sadasya',
    en: 'your family member',
  },
  familyContact: {
    hi: 'Parivaar ka sadasya',
    en: 'Family contact',
  },
  trustedCaller: {
    hi: 'सेव किया गया नंबर',
    en: 'Saved caller',
  },
  trustedContact: {
    hi: 'परिवार का संपर्क',
    en: 'Family contact',
  },
} as const;

export const SCAM_TYPE_LABELS: Record<ScamType, { hi: string; en: string }> = {
  fake_bank_kyc: { hi: 'नकली बैंक KYC धोखाधड़ी', en: 'Fake Bank KYC Scam' },
  electricity_cutoff: { hi: 'बिजली कनेक्शन कटने का डर', en: 'Electricity Cutoff Scam' },
  digital_arrest: { hi: 'नकली पुलिस / डिजिटल अरेस्ट', en: 'Fake Police / Digital Arrest' },
  courier_customs: { hi: 'नकली कूरियर / कस्टम पार्सल', en: 'Fake Courier / Customs Scam' },
  family_emergency: { hi: 'परिवार की झूठी मुसीबत', en: 'Fake Family Emergency' },
  investment: { hi: 'नकली निवेश / पैसा दोगुना', en: 'Investment Fraud' },
  none: { hi: 'कोई धोखाधड़ी नहीं (सामान्य कॉल)', en: 'No Fraud Detected (Normal Call)' },
};

export const SCAM_HOW_IT_WORKS: Record<ScamType, { en: string; hi: string }> = {
  fake_bank_kyc: {
    en: 'Scammers pretend to be bank staff and warn that your account or PAN/KYC will be blocked today, then pressure you to share an OTP, UPI PIN, or install a screen-sharing app like AnyDesk.',
    hi: 'ठग बैंक अधिकारी बनकर खाता या KYC बंद होने का डर दिखाते हैं और तुरंत OTP, UPI PIN या AnyDesk जैसा स्क्रीन-शेयर ऐप मांगते हैं। असली बैंक कभी फ़ोन पर OTP या PIN नहीं पूछते।',
  },
  electricity_cutoff: {
    en: 'Scammers send fake power-disconnection threats claiming an unpaid bill and ask you to call an unknown number, pay immediately, or install remote-support apps.',
    hi: 'ठग आज रात बिजली कटने का डर दिखाकर किसी अनजान नंबर पर बात करने, तुरंत पैसे भेजने या रिमोट ऐप डाउनलोड करने का दबाव डालते हैं।',
  },
  digital_arrest: {
    en: 'Scammers impersonate CBI, Police, or Cyber Cell officers claiming your Aadhaar or a parcel is tied to a crime, isolate you from family ("don\'t tell anyone"), and demand money or screen access.',
    hi: 'ठग नकली पुलिस, CBI या साइबर अधिकारी बनकर पार्सल या आधार से जुड़ा केस बताते हैं, परिवार को न बताने का दबाव डालते हैं और पैसे या स्क्रीन शेयर मांगते हैं। पुलिस फ़ोन पर डिजिटल अरेस्ट नहीं करती।',
  },
  courier_customs: {
    en: 'Scammers pose as FedEx, DHL, or Customs officials claiming a package in your name contains illegal items and transfer you to fake "police" to extort verification deposits.',
    hi: 'ठग कूरियर या कस्टम अधिकारी बनकर आपके नाम के पार्सल में अवैध सामान होने का डर दिखाते हैं और जांच के नाम पर पैसे या बैंक जानकारी मांगते हैं।',
  },
  family_emergency: {
    en: 'Scammers impersonate a relative or hospital/police official claiming an urgent accident or arrest and demand immediate UPI transfers before you can verify with your family.',
    hi: 'ठग रिश्तेदार, अस्पताल या पुलिस बनकर झूठी दुर्घटना या मुसीबत की बात करते हैं और जांच करने से पहले तुरंत पैसे भेजने को कहते हैं।',
  },
  investment: {
    en: 'Scammers promise guaranteed high returns or doubled money through fake trading apps or WhatsApp groups, letting you see fake profits before blocking withdrawals.',
    hi: 'ठग शेयर, क्रिप्टो या ट्रेडिंग में पैसा दोगुना करने का लालच देते हैं और नकली मुनाफ़ा दिखाकर बड़ी रकम ठग लेते हैं।',
  },
  none: {
    en: 'No social-engineering pressure, OTP/PIN requests, remote-access demands, or impersonation threats were detected in this call.',
    hi: 'इस कॉल में OTP, UPI PIN, रिमोट ऐप, या गिरफ्तारी की धमकी जैसे कोई धोखाधड़ी के संकेत नहीं मिले।',
  },
};

export const MODE_SELECTION_SPEECH_HI =
  'Pause mein aapka swagat hai. Aap kaunsa mode chunte hain? Pehla card hai Simple: bade akshar, Pause bolkar madad karta hai. Doosra card hai Standard: normal app, screen par alert. Apna card dabaiye.';

export const ALERT_TEMPLATES = {
  familyAlertMessage: {
    hi: '{name} ke phone par ek sandigdh call aayi. Risk {risk}. Turant unhe call kijiye.',
    en: '{name} just had a suspicious call. Risk {risk}. Please call them now.',
  },
  oneSidedAlert: {
    hi: '{name} ek call par OTP ya PIN bol rahe ho sakte hain. Turant call kijiye.',
    en: '{name} may be sharing an OTP or PIN on a call. Call them now.',
  },
  yellowBody: {
    hi: 'सावधान: यह कॉलर धोखेबाज़ हो सकता है। कोई OTP या PIN साझा न करें।',
    en: "Careful: this caller may be a scammer. Don't share OTP or PIN.",
  },
  redBody: {
    hi: 'संभावित धोखाधड़ी: {scamType}। बैंक और पुलिस कभी कॉल पर OTP या पैसे नहीं मांगते। कॉल काट दें।',
    en: 'Likely scam: {scamType}. Banks and police never ask for OTP or money on calls. Hang up.',
  },
  confirmContact: {
    hi: '{name}, {masked}. Sahi hai?',
    en: '{name}, {masked}. Is that right?',
  },
  pairingCodeSpoken: {
    hi: 'Family phone jodne ke liye 6 ankon ka code hai: {digits}.',
    en: 'To link your family phone, the 6 digit code is: {digits}.',
  },
  reportConfirm: {
    hi: '1930 par report karu? Number {masked}.',
    en: 'Report to 1930? Number {masked}.',
  },
  fuzzyConfirm: {
    hi: "Aapne kaha '{label}'? Haan ya na.",
    en: "Did you say '{label}'? Yes or no.",
  },
  smsSafe: {
    hi: 'Ye SMS surakshit lag raha hai. Risk score {risk}. Phir bhi anjaan link par click na karein.',
    en: 'This SMS looks safe. Risk score {risk}. Still, do not tap unknown links.',
  },
  smsRisky: {
    hi: 'Savdhaan! Ye SMS khatarnak ho sakta hai. Risk score {risk}. {reason}',
    en: 'Warning! This SMS looks suspicious. Risk score {risk}. {reason}',
  },
  callMemberButton: {
    hi: '{name} ko call karein',
    en: 'Call {name}',
  },
  enterMemberPhone: {
    hi: 'Neeche {name} ka phone number daaliye.',
    en: "Please enter {name}'s phone number below.",
  },
  askAddressAs: {
    hi: 'Aapke parivaar wale aapko kya bulate hain?',
    en: 'What does your family call you?',
  },
  askFamilyNameForRelation: {
    hi: 'Aapke {relation} ka naam boliye.',
    en: "What's your {relation}'s name?",
  },
  askFamilyNameGeneric: {
    hi: 'Kisko alert bhejun? Naam boliye.',
    en: 'Who should I alert? Please say their name.',
  },
  askNumberForName: {
    hi: '{name} ka 10 ankon ka phone number boliye ya screen par likhiye.',
    en: "Please say or type {name}'s 10 digit phone number.",
  },
  blankContactPrompt: {
    hi: 'Parivaar ka sadasya — kripya unka naam boliye.',
    en: 'Family contact — please say or type their name.',
  },
  familyConfirmNotice: {
    hi: '{name} को केवल रिस्क स्कोर और स्कैम प्रकार भेजा जाएगा — ट्रांसक्रिप्ट कभी साझा नहीं होता।',
    en: 'Shares only risk score and scam type with {name}. Call transcripts are never sent.',
  },
  shareWarning: {
    hi: 'Pause चेतावनी ({time}): {name} को संदिग्ध कॉल ({scamType}, Risk {risk}/100) की सूचना। कृपया तुरंत बात करें।',
    en: 'Pause Safety Warning ({time}): {name} had a suspicious call ({scamType}, Risk {risk}/100). Please check in before sharing OTP or money.',
  },
} as const;

export type AlertTemplateKey = keyof typeof ALERT_TEMPLATES;

export type TemplateVars = {
  lang?: AppLanguage;
  name?: string;
  risk?: number | string;
  scamType?: string;
  time?: string;
  masked?: string;
  reason?: string;
  relation?: string;
  digits?: string;
  label?: string;
};

export function t(key: AlertTemplateKey, vars: TemplateVars = {}): string {
  const lang: AppLanguage = vars.lang ?? 'en';
  const rawTemplate = ALERT_TEMPLATES[key][lang];
  const fallbackName = NEUTRAL_LABELS.familyMember[lang];
  const replacements: Record<string, string> = {
    name: (vars.name && vars.name.trim()) || fallbackName,
    risk: vars.risk !== undefined ? String(vars.risk) : '0',
    scamType: vars.scamType ?? SCAM_TYPE_LABELS.none[lang],
    time:
      vars.time ??
      new Date().toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    masked: vars.masked ?? 'unknown',
    reason: vars.reason ?? '',
    relation: vars.relation ?? NEUTRAL_LABELS.familyContact[lang],
    digits: vars.digits ?? '',
    label: vars.label ?? '',
  };

  return rawTemplate.replace(/\{(\w+)\}/g, (_match, token: string) =>
    token in replacements ? replacements[token] : ''
  );
}

export const STANDARD_ALERTS = {
  yellowTitle: {
    en: 'Pause Caution',
    hi: 'Pause सावधानी',
  },
  yellowBody: {
    en: t('yellowBody', { lang: 'en' }),
    hi: t('yellowBody', { lang: 'hi' }),
  },
  redTitle: {
    en: 'Pause Scam Warning',
    hi: 'Pause धोखाधड़ी चेतावनी',
  },
  redBody: (lang: AppLanguage, scamType: ScamType): string =>
    t('redBody', {
      lang,
      scamType: SCAM_TYPE_LABELS[scamType][lang],
    }),
} as const;

export function buildOneLineSmsVerdict(
  lang: AppLanguage,
  riskScore: number,
  scamType: ScamType,
  reasons: string[]
): string {
  const typeLabel = SCAM_TYPE_LABELS[scamType][lang];
  if (lang === 'hi') {
    if (riskScore >= 70) {
      return `उच्च खतरा (${riskScore}/100): संभावित ${typeLabel} — लिंक न खोलें और OTP साझा न करें।`;
    }
    if (riskScore >= 40) {
      return `सावधान (${riskScore}/100): संदिग्ध संकेत (${reasons[0] ?? typeLabel}) — सत्यापन के बिना जवाब न दें।`;
    }
    return `सुरक्षित दिख रहा है (${riskScore}/100): कोई धोखाधड़ी संकेत नहीं मिला, फिर भी अनजान लिंक से बचें।`;
  }

  if (riskScore >= 70) {
    return `High risk (${riskScore}/100): Likely ${typeLabel} — do not tap links or share OTP/PIN.`;
  }
  if (riskScore >= 40) {
    return `Caution (${riskScore}/100): Suspicious pattern (${reasons[0] ?? typeLabel}) — verify independently.`;
  }
  return `Looks safe (${riskScore}/100): No scam signals found, though avoid unverified links.`;
}

export const VOICE_PROMPTS = {
  hi: {
    askLanguage: 'Aap kis bhasha mein baat karna chahenge? Hindi ya English?',
    askAddressAs: t('askAddressAs', { lang: 'hi' }),
    askFamilyName: t('askFamilyNameGeneric', { lang: 'hi' }),
    confirmContact: (name: string, masked: string) =>
      t('confirmContact', { lang: 'hi', name, masked }),
    pairingCodeSpoken: (spacedDigits: string) =>
      t('pairingCodeSpoken', { lang: 'hi', digits: spacedDigits }),
    startListening: 'Main sun raha hoon. Phone speaker par rakhiye.',
    callDetectedOffer: 'Naya call aaya hai. Kya main sunu? Pause suno boliye.',
    riskYellow: 'Dhyan dijiye. Koi OTP ya paisa mat dijiye.',
    riskRed:
      'Ye fraud lag raha hai. Bank aur police kabhi OTP ya paise phone par nahi maangte. Phone kaat dijiye.',
    askHangUp: 'Kaat du?',
    pressRedButton: 'Laal button dabaiye, phone kaat dijiye.',
    fakeCallEnded: 'Call kaat diya gaya hai. Aap surakshit hain.',
    familyAlertMessage: (risk: number, name?: string) =>
      t('familyAlertMessage', { lang: 'hi', risk, name }),
    oneSidedAlert: (name?: string) => t('oneSidedAlert', { lang: 'hi', name }),
    reportConfirm: (maskedNumber: string) =>
      t('reportConfirm', { lang: 'hi', masked: maskedNumber }),
    noiseWarning: 'Bahut shor hai. Phone thoda paas rakhiye.',
    twoMissesPrompt: 'Kaatna hai ya sunte rahu? Haan ya na boliye.',
    fuzzyConfirm: (commandLabel: string) =>
      t('fuzzyConfirm', { lang: 'hi', label: commandLabel }),
    weakInternet: 'Internet kamzor hai, main basic check kar raha hoon.',
    micBlocked:
      'Main is phone par call nahi sun pa raha. Doosre phone par Pause chalaiye aur speaker ke paas rakhiye.',
    falseAlarmAck: 'Theek hai, maine is baat ko surakshit maan liya hai.',
    stoppedListening: 'Theek hai, main sunna band kar raha hoon.',
    pausedListening: 'Pause ruk gaya hai. Dobara shuru karne ke liye Pause suno boliye.',
    smsSafe: (risk: number) => t('smsSafe', { lang: 'hi', risk }),
    smsRisky: (risk: number, reason: string) => t('smsRisky', { lang: 'hi', risk, reason }),
    permMic:
      'Call aur aapki awaaz sunne ke liye microphone ki anumati chahiye. Agli screen par Allow dabaiye.',
    permPhone:
      'Call shuru aur khatam hone ka pata lagane ke liye phone status ki anumati chahiye. Hum koi call record nahi karte.',
    permNotif:
      'Screen band hone par bhi suraksha chalu rakhne aur family alert dikhane ke liye notification ki anumati chahiye.',
    permAccessibility:
      'Call ke dauraan sunne ke liye Pause ko Accessibility chahiye. Agli screen par Installed apps mein jakar Pause ko On kijiye. Koi audio save nahi hota.',
    unknownCallerNotice: 'Anjaan number. Speaker par daal ke Pause chalu kijiye.',
  },
  en: {
    askLanguage: 'Which language would you prefer? Hindi or English?',
    askAddressAs: t('askAddressAs', { lang: 'en' }),
    askFamilyName: t('askFamilyNameGeneric', { lang: 'en' }),
    confirmContact: (name: string, masked: string) =>
      t('confirmContact', { lang: 'en', name, masked }),
    pairingCodeSpoken: (spacedDigits: string) =>
      t('pairingCodeSpoken', { lang: 'en', digits: spacedDigits }),
    startListening: 'I am listening. Please put the phone on speaker.',
    callDetectedOffer: 'A phone call started. Say Pause listen if you want me to guard this call.',
    riskYellow: 'Please be careful. Do not share any OTP or send money.',
    riskRed:
      'This looks like fraud. Banks and police never ask for an OTP or money on the phone. Please hang up.',
    askHangUp: 'Should I hang up?',
    pressRedButton: 'Press the red button to hang up the call.',
    fakeCallEnded: 'The simulated call has ended. You are safe.',
    familyAlertMessage: (risk: number, name?: string) =>
      t('familyAlertMessage', { lang: 'en', risk, name }),
    oneSidedAlert: (name?: string) => t('oneSidedAlert', { lang: 'en', name }),
    reportConfirm: (maskedNumber: string) =>
      t('reportConfirm', { lang: 'en', masked: maskedNumber }),
    noiseWarning: 'There is too much noise. Please hold the phone a little closer.',
    twoMissesPrompt: 'Should I hang up or keep listening? Please say yes or no.',
    fuzzyConfirm: (commandLabel: string) =>
      t('fuzzyConfirm', { lang: 'en', label: commandLabel }),
    weakInternet: 'Internet is weak, I am running basic safety checks.',
    micBlocked:
      'I cannot hear the call on this phone. Please run Pause on a second phone and place it near the speaker.',
    falseAlarmAck: 'Okay, I lowered the warning and marked that phrase safe for this call.',
    stoppedListening: 'Okay, I have stopped listening.',
    pausedListening: 'Pause is paused. Say Pause listen to resume.',
    smsSafe: (risk: number) => t('smsSafe', { lang: 'en', risk }),
    smsRisky: (risk: number, reason: string) => t('smsRisky', { lang: 'en', risk, reason }),
    permMic:
      'Pause needs microphone permission to listen to speakerphone calls and your voice commands.',
    permPhone:
      'Pause needs phone state permission only to know when a call starts and ends. No audio is ever stored.',
    permNotif:
      'Pause needs notification permission to keep protecting you when the screen is off and to show family alerts.',
    permAccessibility:
      'Pause needs Accessibility so Android shares speakerphone call audio during calls. Turn on Installed apps, then Pause. No audio is saved.',
    unknownCallerNotice: 'Anjaan number. Speaker par daal ke Pause chalu kijiye.',
  },
} as const;

export function getPrompts(lang: AppLanguage) {
  return VOICE_PROMPTS[lang];
}

/**
 * Visible listening labels. Hindi stays gender-neutral (respectful plural),
 * and these are always shown with the orb so motion is never the only cue.
 */
export const LISTENING_LABELS: Record<ListeningState, { hi: string; en: string }> = {
  idle: { hi: 'रुका हुआ', en: 'Paused' },
  starting: { hi: 'माइक खुल रहा है…', en: 'Starting mic…' },
  listening: { hi: 'सुन रहे हैं…', en: 'Listening…' },
  hearing: { hi: 'आवाज़ आ रही है', en: 'Hearing you' },
  processing: { hi: 'समझ रहे हैं…', en: 'Processing…' },
  cantHear: { hi: 'आवाज़ नहीं आ रही', en: "Can't hear you" },
  error: { hi: 'माइक नहीं चल रहा', en: "Mic isn't working" },
};

export const LISTENING_HINTS = {
  cantHear: {
    hi: 'फ़ोन थोड़ा पास लाइए और स्पीकर ऑन रखें।',
    en: 'Move the phone a little closer, and keep it on speaker.',
  },
  error: {
    hi: 'माइक की अनुमति जांचें और फिर कोशिश करें।',
    en: 'Check microphone permission, then try again.',
  },
  retry: {
    hi: 'फिर कोशिश करें',
    en: 'Try again',
  },
} as const;

/** Short spoken cue played after the start tone in Simple mode. */
export const LISTENING_START_SPEECH: Record<AppLanguage, string> = {
  hi: 'Main sun raha hoon. Boliye.',
  en: "I'm listening.",
};

/** Spoken once when Pause cannot hear anything in Simple mode outside a call. */
export const LISTENING_CANT_HEAR_SPEECH: Record<AppLanguage, string> = {
  hi: 'Aawaz nahi aa rahi. Phone thoda paas laiye.',
  en: "I can't hear you. Move the phone a little closer.",
};

export function getListeningLabel(state: ListeningState, lang: AppLanguage): string {
  return LISTENING_LABELS[state][lang];
}

export function getListeningHint(state: ListeningState, lang: AppLanguage): string | null {
  if (state === 'cantHear') return LISTENING_HINTS.cantHear[lang];
  if (state === 'error') return LISTENING_HINTS.error[lang];
  return null;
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
