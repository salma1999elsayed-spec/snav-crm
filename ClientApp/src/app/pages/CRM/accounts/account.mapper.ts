import { ConvertAccountChoice, matchingAccountsFor } from '../leads/lead-account-match';
import { AccountDto } from '../crm-api.models';
import { userDisplayName } from '../shared/user-display.util';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { deactivationOf } from '../shared/activation/record-activation.service';

function guidOrUndefined(value: any): string | undefined {
  return typeof value === 'string' && GUID_PATTERN.test(value) ? value : undefined;
}

// Every field of CreateAccountRequest/UpdateAccountRequest. Values go through as the form
// holds them: CrmApiClient converts each to its contract type and drops what cannot be sent,
// and on an edit it merges into the server's record — a field the form does not have
// (undefined here) keeps its server value, and a field the user blanked is cleared. Pruning
// blanks here would make a cleared field impossible to save.
export function toAccountDto(a: any): AccountDto {
  return ({
    id: a.id,
    code: a.code,
    // Path B: send the account name in the first-class `name` field of Create/UpdateAccountRequest.
    // `description` still carries it too so records read back correctly during the transition
    // (fromAccountDto below prefers `name` and falls back to `description` for legacy rows).
    name: a.name,
    description: a.name,
    arabicDescription: a.arabicDescription,
    email: a.email,
    phone: a.phone,
    fax: a.fax,
    url: a.website,
    address: a.billingStreet || a.address,
    cityId: a.cityId,
    note: a.description,
    accountTypeId: a.accountTypeId,
    sectorId: a.sectorId,
    totalEmployees: a.employees,
    annualRevenue: a.annualRevenue,
    // The owner's user id; a name typed before owners were users is kept as it is.
    ownerName: a.ownerId || a.owner,
    boardChairmanName: a.boardChairmanName,
    hrdirectorName: a.hrdirectorName,
    salesDirectorName: a.salesDirectorName,
    chiefExecutiveOfficerName: a.chiefExecutiveOfficerName,
    trainingDirectorName: a.trainingDirectorName,
    serviceSupportDirectorName: a.serviceSupportDirectorName,
    financialDirectorName: a.financialDirectorName,
    itdirectorName: a.itdirectorName,
    operationsDirectorName: a.operationsDirectorName,
    environment: a.environment,
    locationOnMap: a.locationOnMap,
    // The lookup ids are sent only once their lists load — see ACCOUNT_LOOKUP_FIELDS. The parent always is.
    industryId: a.industryId,
    accountClassificationId: a.accountClassificationId,
    accountLifecycleStatusId: a.accountLifecycleStatusId,
    parentAccountId: a.parentAccountId,
    // Saved on the server (the contract declares them since 2026-10-18), never on this device.
    billingStreet: a.billingStreet,
    billingCity: a.billingCity,
    billingState: a.billingState,
    billingZip: a.billingZip,
    billingCountry: a.billingCountry,
    shippingStreet: a.shippingStreet,
    shippingCity: a.shippingCity,
    shippingState: a.shippingState,
    shippingZip: a.shippingZip,
    shippingCountry: a.shippingCountry,
    currencyCode: a.currencyCode,
    primaryContactId: a.primaryContactId,
  }) as AccountDto;
}

/**
 * The account fields that name the account lookups. AccountsService leaves them out until the
 * lookups answer (AccountLookupsService.lookupsAvailable): without the lists nothing can be picked
 * for them. The parent account is not one of them: it names another account, not a lookup, and the
 * staging gateway declares parentAccountId on Create/UpdateAccountRequest (checked 2026-10-14), so
 * it is always sent. Stripping it with the lookups meant Parent Account was never saved.
 */
export const ACCOUNT_LOOKUP_FIELDS = [
  'industryId', 'accountClassificationId', 'accountLifecycleStatusId',
] as const;

/** The lookup lists a page has loaded, as { label, value: id } options. */
export interface AccountLookupLists {
  industries: { label: string; value: string }[];
  classifications: { label: string; value: string }[];
  lifecycleStatuses: { label: string; value: string }[];
  /** The tenant's account types (AccountTypes), which name accountTypeId. */
  types?: { label: string; value: string }[];
}

/** An account with the label of each lookup it names, for display, filtering and export. */
export function withLookupLabels<T extends Record<string, any>>(account: T, lists: AccountLookupLists): T {
  const label = (options: { label: string; value: string }[], id: unknown) =>
    (typeof id === 'string' && options.find(o => o.value === id)?.label) || '';
  return {
    ...account,
    industry: label(lists.industries, account['industryId']) || account['industry'] || '',
    rating: label(lists.classifications, account['accountClassificationId']) || account['rating'] || '',
    lifecycleStatus: label(lists.lifecycleStatuses, account['accountLifecycleStatusId']) || account['lifecycleStatus'] || '',
    // One Type: the account type the server holds (accountTypeId). The page used to show a second,
    // device-only "Type" next to "Account Type", and that one was never saved.
    type: typeLabel(account, label(lists.types ?? [], account['accountTypeId'])),
    // The Billing State/Country column: "Riyadh Province, Saudi Arabia", or whichever one is set.
    billingRegion: [account['billingState'], account['billingCountry']].map(v => (v || '').toString().trim()).filter(Boolean).join(', '),
  };
}

/**
 * The account's Type: its name in the AccountTypes lookup, else the name the server sent with the
 * account (AccountResponse account_type) while it is still the same type. Type read "—" whenever
 * the lookup had not loaded or did not list the type. A device account keeps its own type name.
 */
function typeLabel(account: Record<string, any>, fromLookup: string): string {
  if (fromLookup) { return fromLookup; }
  if (!('serverAccountType' in account)) { return account['type'] || ''; }
  const sent = account['serverAccountType'] as { id: string; name: string } | null;
  return sent && sent.id === account['accountTypeId'] ? sent.name : '';
}

/** The account type's name the server sent with the account, and which type it names. */
function serverAccountType(dto: any): { id: string; name: string } | null {
  const id = guidOrUndefined(dto.accountTypeId);
  const name = (dto.accountType ?? dto.account_type)?.description;
  return id && typeof name === 'string' && name.trim() ? { id, name: name.trim() } : null;
}

export function fromAccountDto(dto: any): any {
  return {
    id: dto.id,
    // Path B: prefer the first-class Name; fall back to Description for rows created before the
    // Name field existed (their Name is null while the name lives in Description).
    name: dto.name ?? dto.description,
    email: dto.email,
    phone: dto.phone,
    website: dto.url,
    // The billing address the server holds (a converted lead's lands there); the one-line address otherwise.
    billingStreet: dto.billingStreet || dto.address,
    billingCity: dto.billingCity || undefined,
    billingState: dto.billingState || undefined,
    billingZip: dto.billingZip || undefined,
    billingCountry: dto.billingCountry || undefined,
    currencyCode: dto.currencyCode || undefined,
    shippingStreet: dto.shippingStreet || undefined,
    shippingCity: dto.shippingCity || undefined,
    shippingState: dto.shippingState || undefined,
    shippingZip: dto.shippingZip || undefined,
    shippingCountry: dto.shippingCountry || undefined,
    // The account's key contact.
    primaryContactId: guidOrUndefined(dto.primaryContactId) ?? null,
    address: dto.address,
    description: dto.note,
    employees: dto.totalEmployees,
    annualRevenue: dto.annualRevenue,
    // ownerName holds the owner's user id (Change Owner sets it); shown as their name.
    ownerId: dto.ownerName || undefined,
    owner: userDisplayName(dto.ownerName),
    // The API has been observed returning these Guid references as "" rather than null,
    // which would otherwise be fed straight back on the next save.
    cityId: guidOrUndefined(dto.cityId),
    accountTypeId: guidOrUndefined(dto.accountTypeId),
    sectorId: guidOrUndefined(dto.sectorId),
    industryId: guidOrUndefined(dto.industryId),
    accountClassificationId: guidOrUndefined(dto.accountClassificationId),
    accountLifecycleStatusId: guidOrUndefined(dto.accountLifecycleStatusId),
    // Labels for the three lookups are filled in by the page once their lists load (withLookupLabels).
    industry: '',
    type: '',
    serverAccountType: serverAccountType(dto),
    rating: '',
    lifecycleStatus: '',
    parentAccountId: guidOrUndefined(dto.parentAccountId) ?? null,
    // When it was created (the server's), never "now": a list ordered by it came out in no order.
    createdDate: serverTimestamp(dto.createdAt) ?? dto.createdDate ?? null,
    createdBy: userDisplayName(dto.createdBy) || undefined,
    // An account the server has never deactivated may not carry the flag at all.
    isActive: dto.isActive !== false,
    deactivation: deactivationOf(dto, dto.isActive !== false),
  };
}

/**
 * What Clone copies into a new account's form: the account's own fields, never its related
 * records (contacts, opportunities, contracts, files, notes, updates) and never what makes it that
 * record (its id and code, who made it and when, its history, its active state). The key contact
 * is one of its contacts, so it is not copied either; whoever clones it owns the copy.
 */
export const CLONED_ACCOUNT_FIELDS = [
  'name', 'phone', 'website', 'email', 'fax', 'description', 'arabicDescription',
  'accountTypeId', 'industryId', 'sectorId', 'cityId', 'accountClassificationId', 'accountLifecycleStatusId',
  'type', 'industry', 'rating', 'lifecycleStatus',
  'employees', 'annualRevenue', 'parentAccountId', 'environment', 'locationOnMap',
  'boardChairmanName', 'hrdirectorName', 'salesDirectorName', 'chiefExecutiveOfficerName', 'trainingDirectorName',
  'serviceSupportDirectorName', 'financialDirectorName', 'itdirectorName', 'operationsDirectorName',
  'billingStreet', 'billingCity', 'billingState', 'billingZip', 'billingCountry',
  'shippingStreet', 'shippingCity', 'shippingState', 'shippingZip', 'shippingCountry', 'currencyCode',
] as const;

/** The fields Clone copies (CLONED_ACCOUNT_FIELDS) from an account as the pages hold it; the ones it has. */
export function cloneAccountFields(source: Record<string, any> | null | undefined): Record<string, any> {
  const copy: Record<string, any> = {};
  for (const field of CLONED_ACCOUNT_FIELDS) {
    const value = source?.[field];
    if (value !== undefined && value !== null && value !== '') { copy[field] = value; }
  }
  return copy;
}

/**
 * The accounts a clone may duplicate (the account matching rule: the same name, website or phone).
 * Its source counts only on the same name: a clone sharing its source's phone or website is
 * another branch of the same company, which is what Clone is for.
 */
export function cloneDuplicates(
  clone: { name?: string | null; website?: string | null; phone?: string | null },
  sourceId: string,
  accounts: ReadonlyArray<{ id?: string; name?: string; website?: string; phone?: string }>,
): ConvertAccountChoice[] {
  const choices = accounts.filter(a => a?.id).map(a => ({
    id: a.id!, name: a.name || '', owner: '', phone: a.phone || '', website: a.website || '', city: '', country: '', type: '',
  }));
  return matchingAccountsFor({ company: clone.name, website: clone.website, phone: clone.phone }, choices)
    .filter(m => m.id !== sourceId || m.matchedOn!.includes('Name'));
}

/** One line for an address: its filled parts, comma separated. Null when it has none. */
export function addressLine(account: Record<string, any> | null | undefined, kind: 'billing' | 'shipping'): string | null {
  const parts = ['Street', 'City', 'State', 'Zip', 'Country']
    .map(p => account?.[kind + p])
    .map(v => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v)))
    .filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}
