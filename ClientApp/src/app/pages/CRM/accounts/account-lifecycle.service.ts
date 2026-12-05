import { Injectable } from '@angular/core';
import { forkJoin } from 'rxjs';
import { take } from 'rxjs/operators';
import { AccountDto } from '../crm-api.models';
import { GUID_PATTERN } from '../crm-payload.util';
import { LookupSelectOption } from '../crm-lookup.util';
import { AccountLookupsService } from './account-lookups.service';
import { AccountsService } from './accounts.service';

export const ACTIVE_CUSTOMER_TYPE = 'Active Customer';

/** Account types a won deal promotes. Anything else — Customer, Partner — is left alone. */
const PROMOTABLE_TYPES = ['prospect', 'lead'];

export function isPromotableAccountType(type: string | null | undefined): boolean {
  return PROMOTABLE_TYPES.includes((type || '').toLowerCase().trim());
}

/** The parts of a won opportunity needed to find and describe its account. */
export interface WonOpportunityRef {
  id: string;
  name: string;
  accountId?: string;
  accountName?: string;
}

/**
 * Every field UpdateAccountRequest accepts. The update is built from these alone: the read
 * DTO can carry fields the protobuf request rejects, and mapping through the account page's
 * form model would drop fields that form does not collect (email, fax, directors) and blank
 * them on the server.
 */
const ACCOUNT_UPDATE_FIELDS: (keyof AccountDto)[] = [
  'id', 'code', 'description', 'arabicDescription', 'email', 'phone', 'fax', 'url', 'address', 'cityId', 'note',
  'accountTypeId', 'sectorId', 'totalEmployees', 'annualRevenue', 'ownerName', 'boardChairmanName',
  'hrdirectorName', 'salesDirectorName', 'chiefExecutiveOfficerName', 'trainingDirectorName',
  'serviceSupportDirectorName', 'financialDirectorName', 'itdirectorName', 'operationsDirectorName',
  'environment', 'locationOnMap',
];

export function accountUpdatePayload(dto: AccountDto, accountTypeId: string): AccountDto {
  const payload: Record<string, unknown> = {};
  ACCOUNT_UPDATE_FIELDS.forEach(field => {
    if (dto[field] !== undefined) { payload[field] = dto[field]; }
  });
  payload['accountTypeId'] = accountTypeId;
  return payload as AccountDto;
}

/**
 * What happens to an account when one of its deals is won: a Prospect (or Lead) becomes an
 * Active Customer.
 *
 * The account's type is a server field (accountTypeId, from the tenant's AccountTypes), so it is
 * updated on the server, which records the change in the account's history (RecordHistories); an
 * opportunity whose account the server does not hold changes nothing. Nothing is kept on this device.
 */
@Injectable({ providedIn: 'root' })
export class AccountLifecycleService {

  constructor(
    private accountsApi: AccountsService,
    private accountLookups: AccountLookupsService,
  ) { }

  /**
   * Runs the Closed Won rules for a deal's account. Safe to call more than once: an account
   * that is no longer a Prospect or Lead is not changed or logged again.
   */
  onOpportunityWon(opp: WonOpportunityRef, via: 'quote' | 'manual'): void {
    const reason = via === 'quote'
      ? `a quote on "${opp.name}" was accepted`
      : `"${opp.name}" was closed as won`;

    if (opp.accountId && GUID_PATTERN.test(opp.accountId)) {
      this.promoteBackendAccount(opp.accountId, reason);
    }
  }

  private promoteBackendAccount(accountId: string, reason: string): void {
    forkJoin({
      dto: this.accountsApi.getById(accountId).pipe(take(1)),
      types: this.accountLookups.getAccountTypes().pipe(take(1)),
    }).subscribe({
      next: ({ dto, types }) => {
        const current = types.find(t => t.value === dto?.accountTypeId);
        if (!dto || !current || !isPromotableAccountType(current.label)) { return; }

        const active = this.findType(types, ACTIVE_CUSTOMER_TYPE);
        if (!active) {
          console.warn(`[CRM] ${reason[0].toUpperCase()}${reason.slice(1)}, but this tenant has no "${ACTIVE_CUSTOMER_TYPE}" account type, so the account stays ${current.label}.`);
          return;
        }
        // AccountsService.edit strips any "...Id" field that is not a Guid, so a malformed id
        // would be dropped silently and the save would "succeed" without changing the type.
        if (!GUID_PATTERN.test(active.value)) {
          console.warn(`[CRM] ${reason[0].toUpperCase()}${reason.slice(1)}, but the "${active.label}" account type has an invalid id, so the account stays ${current.label}.`);
          return;
        }
        this.accountsApi.edit(accountId, accountUpdatePayload(dto, active.value)).subscribe({
          error: () => console.warn(`[CRM] ${reason[0].toUpperCase()}${reason.slice(1)}, but the account's change to ${active.label} could not be saved to the server.`),
        });
      },
      // Nothing is known about the account, so there is nothing truthful to log.
      error: () => { },
    });
  }

  private findType(types: LookupSelectOption[], label: string): LookupSelectOption | undefined {
    const target = label.toLowerCase();
    return types.find(t => (t.label || '').toLowerCase().trim() === target);
  }
}
