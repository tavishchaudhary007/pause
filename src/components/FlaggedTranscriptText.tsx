import React, { useMemo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

const FLAGGED_TOKEN_PATTERN =
  /(\botp\b|\bupi\s*pin\b|\batm\s*pin\b|\bmpin\b|\bpin\b|\bcvv\b|\banydesk\b|\bteamviewer\b|\bquicksupport\b|\brustdesk\b|\bdigital\s*arrest\b|\barrest\b|\bcbi\b|\bpolice(?:\s*case)?\b|\bkyc\b|screen[\s-]?shar(?:e|ing)|app\s*download\s*kar\s*rah(?:a|i|e)\s*hoon|code\s*aaya\s*hai|message\s*mein\s*number|paise\s*bhej|\btransfer\b|payment\s*kar\s*det(?:a|i|e)\s*hoon|qr\s*scan|account\s*band|sir\s*please|maine\s*kuch\s*nahi\s*kiya|kisi\s*ko\s*nahi\s*bataung(?:a|i)|abhi\s*turant|\bturant\b|kisi\s*ko\s*mat\s*batana|don'?t\s*tell\s*anyone|ओटीपी|यूपीआई\s*पिन|एटीएम\s*पिन|पिन|सीवीवी|एनीडेस्क|टीमव्यूअर|अरेस्ट|गिरफ्तार|सीबीआई|पुलिस(?:\s*केस)?|केवाईसी|खाता\s*बंद|पैसे\s*भेज|ट्रांसफर|क्यूआर\s*स्कैन|कोड\s*आया\s*है|तुरंत|किसी\s*को\s*मत\s*बताना|किसी\s*को\s*नहीं\s*बताऊं|सर\s*प्लीज|मैंने\s*कुछ\s*नहीं\s*किया)/giu;

type Props = {
  text: string;
  underlineColor: string;
  markedSafe?: boolean;
  style?: StyleProp<TextStyle>;
};

/**
 * Renders caller transcript text and underlines sensitive scam trigger phrases
 * softly in the active risk color rather than bold alarmist text.
 */
export function FlaggedTranscriptText({
  text,
  underlineColor,
  markedSafe = false,
  style,
}: Props) {
  const parts = useMemo(() => {
    if (markedSafe || !text) {
      return [{ text, flagged: false }];
    }
    const result: Array<{ text: string; flagged: boolean }> = [];
    let lastIndex = 0;
    const regex = new RegExp(FLAGGED_TOKEN_PATTERN.source, 'giu');
    let match: RegExpExecArray | null = regex.exec(text);
    while (match) {
      if (match.index > lastIndex) {
        result.push({ text: text.slice(lastIndex, match.index), flagged: false });
      }
      result.push({ text: match[0], flagged: true });
      lastIndex = match.index + match[0].length;
      if (match[0].length === 0) break;
      match = regex.exec(text);
    }
    if (lastIndex < text.length) {
      result.push({ text: text.slice(lastIndex), flagged: false });
    }
    return result.length > 0 ? result : [{ text, flagged: false }];
  }, [markedSafe, text]);

  return (
    <Text style={style}>
      {parts.map((part, idx) =>
        part.flagged ? (
          <Text
            key={`${idx}_${part.text}`}
            style={{
              textDecorationLine: 'underline',
              textDecorationColor: underlineColor,
            }}
          >
            {part.text}
          </Text>
        ) : (
          <React.Fragment key={`${idx}_${part.text.slice(0, 6)}`}>{part.text}</React.Fragment>
        )
      )}
    </Text>
  );
}
