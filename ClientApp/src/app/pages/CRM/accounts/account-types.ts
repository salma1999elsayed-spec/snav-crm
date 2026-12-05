import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay } from 'rxjs';

import { GUID_PATTERN } from '../crm-payload.util';
import { AccountLookupsService, LookupSelectOption } from './account-lookups.service';
import { AccountsService } from './accounts.service';

/**
 * the standard account types, in the order the Type picklist lists them (backend AccountTypeRules,
 * seeded as ACT-03..07). What each lets the CRM do with the account:
 * - Prospect: opportunities and quotes (sales tracking starts); an order needs a customer.
 * - Customer - Direct, Customer - Channel, Channel Partner: opportunities, quotes and orders.
 * - Competitor: none of them.
 * An account with no type, or one of the older types, takes them all.
 */
export const STANDARD_ACCOUNT_TYPES = ['Prospect', 'Customer - Direct', 'Customer - Channel', 'Channel Partner', 'Competitor'];

/** The types new accounts no longer pick; the accounts that have one keep it. */
const LEGACY_ACCOUNT_TYPES = ['company', 'individual'];

export type AccountRecordKind = 'opportunity' | 'quote' | 'order';

const same = (a: string | null | undefined, b: string) => (a || '').trim().toLowerCase() === b.toLowerCase();

export function isCompetitorType(type: string | null | undefined): boolean { return same(type, 'Competitor'); }
export function isProspectType(type: string | null | undefined): boolean { return same(type, 'Prospect'); }

/** Why an account of this type takes no such record, in the server's words; null when it does. */
export function accountTypeRefusal(type: string | null | undefined, kind: AccountRecordKind): string | null {
  if (isCompetitorType(type)) {
    const plural = kind === 'opportunity' ? 'opportunities' : kind === 'quote' ? 'quotes' : 'orders';
    return `This account is a Competitor, so it takes no ${plural}. Change its Type if it is not one.`;
  }
  if (kind === 'order' && isProspectType(type)) {
    return 'This account is a Prospect. Change its Type to a customer (Customer - Direct or Customer - Channel) before placing an order.';
  }
  return null;
}

/**
 * The Type picklist: the standard types first, in their order, then any other type the tenant
 * added. Company and Individual are left out, except the one the account has already.
 */
export function accountTypeChoices(options: LookupSelectOption[], currentId?: string | null): LookupSelectOption[] {
  const rank = (o: LookupSelectOption) => {
    const i = STANDARD_ACCOUNT_TYPES.findIndex(t => same(o.label, t));
    return i < 0 ? STANDARD_ACCOUNT_TYPES.length : i;
  };
  return options
    .filter(o => o.value === currentId || !LEGACY_ACCOUNT_TYPES.some(t => same(o.label, t)))
    .map((o, i) => ({ o, i }))
    .sort((a, b) => rank(a.o) - rank(b.o) || a.i - b.i)
    .map(({ o }) => o);
}

/**
 * Asks before a quote or order is made for an account whose Type does not take it (the server
 * refuses it too), so the page can say why before anything is sent rather than after the server
 * refused it.
 */
@Injectable({ providedIn: 'root' })
export class AccountTypeGuard {
  private types$?: Observable<LookupSelectOption[]>;

  constructor(private accounts: AccountsService, private lookups: AccountLookupsService) { }

  /** Why the account takes no such record, or null (also when its Type cannot be read: the server decides). */
  refusal(accountId: string | null | undefined, kind: AccountRecordKind): Observable<string | null> {
    if (!accountId || !GUID_PATTERN.test(accountId)) { return of(null); }
    // A read that failed is not kept: the next refusal asks the server again.
    this.types$ ??= this.lookups.getAccountTypes().pipe(
      catchError(() => { this.types$ = undefined; return of([] as LookupSelectOption[]); }),
      shareReplay(1),
    );
    return forkJoin({ account: this.accounts.getById(accountId), types: this.types$ }).pipe(
      map(({ account, types }) => {
        const typeId = (account as any)?.accountTypeId;
        const id = typeId && typeof typeId === 'object' ? typeId.id : typeId;
        return accountTypeRefusal(types.find(t => t.value === id)?.label, kind);
      }),
      catchError(() => of(null)),
    );
  }
}
