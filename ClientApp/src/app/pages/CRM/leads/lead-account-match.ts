import { userDisplayName } from '../shared/user-display.util';

/** What an account was matched to a lead on. */
export type AccountMatchReason = 'Name' | 'Website' | 'Phone';

/** An account the Convert dialog can link a lead to, with what tells it apart from a namesake. */
export interface ConvertAccountChoice {
  id: string;
  name: string;
  /** The account's business key (its CR / registration number where the tenant records one there). */
  code?: string;
  owner: string;
  phone: string;
  website: string;
  city: string;
  country: string;
  type: string;
  /** The billing address on one line (street, city, state, zip, country), or "". */
  billingAddress?: string;
  /** Set on a match (matchingAccountsFor): what it matched the lead on. */
  matchedOn?: AccountMatchReason[];
}

/** An account's billing address on one line: its filled parts, comma separated; "" when it has none. */
export function billingAddressLine(dto: any): string {
  return [dto?.billingStreet || dto?.address, dto?.billingCity, dto?.billingState, dto?.billingZip, dto?.billingCountry]
    .map(v => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .join(', ');
}

/** Said when the server could not be searched for the records a lead may duplicate: a warning, never a block. */
export const DUPLICATE_CHECK_WARNING = {
  severity: 'warn', summary: 'Duplicate check could not run',
  detail: 'The server could not be searched for matching records, so this may be a duplicate. You can still go ahead.',
  life: 8000,
};

/**
 * An account as the server sends it, as a Convert choice. Its owner by name: ownerName holds the
 * owner's user id, which is what the match card used to show.
 */
export function accountChoiceFromDto(dto: any): ConvertAccountChoice {
  return {
    id: dto?.id || '', name: dto?.name || dto?.description || '', code: dto?.code || '',
    owner: userDisplayName(dto?.ownerName) || '', phone: dto?.phone || '', website: dto?.url || '',
    city: dto?.billingCity || '', country: dto?.billingCountry || '', type: '',
    billingAddress: billingAddressLine(dto),
  };
}

/** "City, Country" of an account, or "". */
export function accountPlace(a: Pick<ConvertAccountChoice, 'city' | 'country'> | null | undefined): string {
  return [a?.city, a?.country].filter(Boolean).join(', ');
}

/** What the user checks to create a new account although matching ones exist. */
export const DUPLICATE_ACCOUNT_CONFIRMATION = 'I confirm that this is a separate Account and not a duplicate';

/**
 * Why a new account cannot be created yet: accounts like it exist and the user has neither picked
 * one nor confirmed it is a different company. Null when it may be created.
 */
export function duplicateAccountError(matches: readonly ConvertAccountChoice[], confirmed: boolean): string | null {
  if (!matches.length || confirmed) { return null; }
  return matches.length === 1
    ? 'An account like this already exists. Use it, or confirm that this is a separate account.'
    : `${matches.length} accounts like this already exist. Use one of them, or confirm that this is a separate account.`;
}

/** What of a lead an account is matched on. */
export interface LeadForAccountMatch {
  company?: string | null;
  website?: string | null;
  phone?: string | null;
}

/** Words a company name carries that do not tell two companies apart ("Acme Inc." is "Acme"). */
const NAME_NOISE = new Set(['inc', 'incorporated', 'llc', 'ltd', 'limited', 'co', 'company', 'corp', 'corporation',
  'group', 'the', 'plc', 'gmbh', 'sa', 'sarl', 'est', 'llp']);

/** A company name as matching compares it: lower case, no punctuation, no legal suffixes. */
export function accountNameKey(name: string | null | undefined): string {
  return (name || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter(w => w && !NAME_NOISE.has(w)).join(' ');
}

/** A website's domain without scheme, "www." or path. */
export function websiteKey(url: string | null | undefined): string {
  return (url || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
}

/** A phone number's digits, its last 9 (country and trunk prefixes differ); too short to compare reads as none. */
export function phoneKey(phone: string | null | undefined): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}

/**
 * The accounts the lead's company may already be (account matching rule): the same
 * name once punctuation and legal suffixes are set aside, the same website domain, or the same
 * phone number. The same name comes first.
 */
export function matchingAccountsFor(lead: LeadForAccountMatch | null | undefined, accounts: ConvertAccountChoice[]): ConvertAccountChoice[] {
  if (!lead) { return []; }
  const name = accountNameKey(lead.company);
  const site = websiteKey(lead.website);
  const phone = phoneKey(lead.phone);
  const reasons = (a: ConvertAccountChoice): AccountMatchReason[] => [
    ...(name && accountNameKey(a.name) === name ? ['Name' as const] : []),
    ...(site && websiteKey(a.website) === site ? ['Website' as const] : []),
    ...(phone && phoneKey(a.phone) === phone ? ['Phone' as const] : []),
  ];
  const matches = accounts.map(a => ({ ...a, matchedOn: reasons(a) })).filter(a => a.matchedOn.length);
  const byName = (a: ConvertAccountChoice) => a.matchedOn!.includes('Name');
  return [...matches.filter(byName), ...matches.filter(a => !byName(a))];
}
