import type { AppLanguage, ContactRelation } from '../types/pause';

export type AddressAsPreset = {
  value: string;
  labelEn: string;
  labelHi: string;
  isNameOnly?: boolean;
};

/**
 * UI preset chips shown during optional setup ("What does your family call you?").
 * Kept strictly in configuration so detection, alerts, and messaging contain zero hardcoded names.
 */
export const ADDRESS_AS_PRESETS: AddressAsPreset[] = [
  { value: 'Papa', labelEn: 'Papa', labelHi: 'पापा' },
  { value: 'Mummy', labelEn: 'Mummy', labelHi: 'मम्मी' },
  { value: 'Dadaji', labelEn: 'Dadaji', labelHi: 'दादाजी' },
  { value: 'Dadiji', labelEn: 'Dadiji', labelHi: 'दादीजी' },
  { value: 'Nanaji', labelEn: 'Nanaji', labelHi: 'नानाजी' },
  { value: 'Naniji', labelEn: 'Naniji', labelHi: 'नानीजी' },
  { value: '', labelEn: 'Name only', labelHi: 'केवल नाम', isNameOnly: true },
];

export const CONTACT_RELATIONS: Array<{
  value: ContactRelation;
  en: string;
  hi: string;
}> = [
  { value: 'Son', en: 'Son', hi: 'बेटा' },
  { value: 'Daughter', en: 'Daughter', hi: 'बेटी' },
  { value: 'Spouse', en: 'Spouse', hi: 'जीवनसाथी' },
  { value: 'Brother', en: 'Brother', hi: 'भाई' },
  { value: 'Sister', en: 'Sister', hi: 'बहन' },
  { value: 'Grandchild', en: 'Grandchild', hi: 'पोता / पोती' },
  { value: 'Friend', en: 'Friend', hi: 'दोस्त' },
  { value: 'Neighbour', en: 'Neighbour', hi: 'पड़ोसी' },
  { value: 'Other', en: 'Other', hi: 'अन्य' },
];

export function formatRelationLabel(relation: ContactRelation, lang: AppLanguage): string {
  const hit = CONTACT_RELATIONS.find((r) => r.value === relation);
  return hit ? hit[lang] : relation;
}
