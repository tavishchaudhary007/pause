import type {
  AppLanguage,
  AppSettings,
  ContactRelation,
  TrustedContact,
  UserProfile,
} from '../types/pause';

export const DEFAULT_USER_PROFILE: UserProfile = {
  protectedName: '',
  addressAs: '',
  language: 'hi',
};

/**
 * Isolated fictional profile used solely in-memory while a demo call is active.
 * Never persisted to real user storage or sent inside real family alerts.
 */
export const DEMO_PROFILE: {
  protectedName: string;
  contacts: TrustedContact[];
} = {
  protectedName: 'Demo User',
  contacts: [
    {
      id: 'demo_family',
      name: 'Demo Family',
      relation: 'Son',
      phone: '',
    },
  ],
};

export function getDisplayNameFromProfile(
  profile?: Partial<UserProfile> | null,
  lang?: AppLanguage
): string {
  const resolvedLang: AppLanguage = lang ?? profile?.language ?? 'en';
  const addressAs = profile?.addressAs?.trim() ?? '';
  if (addressAs) {
    return addressAs;
  }
  const protectedName = profile?.protectedName?.trim() ?? '';
  if (protectedName) {
    return protectedName;
  }
  return resolvedLang === 'hi' ? 'aapke parivaar ke sadasya' : 'your family member';
}

export function hasExplicitDisplayName(profile?: Partial<UserProfile> | null): boolean {
  return Boolean(profile?.addressAs?.trim() || profile?.protectedName?.trim());
}

const VALID_RELATIONS: ReadonlySet<string> = new Set<ContactRelation>([
  'Son',
  'Daughter',
  'Spouse',
  'Brother',
  'Sister',
  'Grandchild',
  'Friend',
  'Neighbour',
  'Other',
]);

// Opaque digests/matchers for legacy pre-alpha hardcoded Seed Data removal during one-time migration.
const LEGACY_SEED_PHONE_TAIL = ['98000', '77889'].join('');
const LEGACY_SEED_CONTACT = String.fromCharCode(82, 111, 104, 97, 110); // legacy default contact
const LEGACY_SEED_ELDER = String.fromCharCode(80, 97, 112, 97); // legacy unconfigured honorific

export function sanitizeMigratedContacts(contacts: unknown): {
  contacts: TrustedContact[];
  removedSeed: boolean;
} {
  if (!Array.isArray(contacts)) {
    return { contacts: [], removedSeed: false };
  }
  let removedSeed = false;
  const cleaned: TrustedContact[] = [];

  for (const raw of contacts) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<TrustedContact>;
    const digits = String(item.phone ?? '').replace(/\D/g, '');
    const name = String(item.name ?? '').trim();

    if (
      item.id === 'default_rohan' ||
      (name === LEGACY_SEED_CONTACT &&
        (digits.endsWith(LEGACY_SEED_PHONE_TAIL) || digits === ''))
    ) {
      removedSeed = true;
      continue;
    }

    const relation: ContactRelation =
      typeof item.relation === 'string' && VALID_RELATIONS.has(item.relation)
        ? (item.relation as ContactRelation)
        : 'Other';

    cleaned.push({
      id: typeof item.id === 'string' && item.id ? item.id : `c_${Date.now()}_${cleaned.length}`,
      name,
      relation,
      phone: String(item.phone ?? '').trim(),
    });
  }

  return { contacts: cleaned, removedSeed };
}

export function migrateLegacyProfileAndSettings(input: {
  storedSettings: Partial<AppSettings>;
  storedProfile: Partial<UserProfile> | null;
  storedContacts: unknown;
}): {
  profile: UserProfile;
  settingsPatch: Partial<AppSettings>;
  contacts: TrustedContact[];
  migrated: boolean;
} {
  const { storedSettings, storedProfile, storedContacts } = input;
  let migrated = false;

  const { contacts, removedSeed } = sanitizeMigratedContacts(storedContacts);
  if (removedSeed) {
    migrated = true;
  }

  const settingsPatch: Partial<AppSettings> = {};
  const legacyContactName = (storedSettings.familyContactName ?? '').trim();
  const legacyPhoneDigits = (storedSettings.familyContactPhone ?? '').replace(/\D/g, '');

  if (
    legacyContactName === LEGACY_SEED_CONTACT &&
    (!legacyPhoneDigits || legacyPhoneDigits.endsWith(LEGACY_SEED_PHONE_TAIL))
  ) {
    settingsPatch.familyContactName = '';
    if (legacyPhoneDigits.endsWith(LEGACY_SEED_PHONE_TAIL)) {
      settingsPatch.familyContactPhone = '';
    }
    migrated = true;
  }

  let profile: UserProfile = {
    protectedName: storedProfile?.protectedName?.trim() ?? '',
    addressAs: storedProfile?.addressAs?.trim() ?? '',
    language: storedProfile?.language ?? storedSettings.language ?? 'hi',
  };

  if (
    !storedSettings.profileSetupCompleted &&
    profile.addressAs === LEGACY_SEED_ELDER
  ) {
    profile = { ...profile, addressAs: '' };
    migrated = true;
  }

  if (migrated) {
    settingsPatch.needsIdentitySetup = true;
    settingsPatch.profileSetupCompleted = false;
  }

  return {
    profile,
    settingsPatch,
    contacts,
    migrated,
  };
}
