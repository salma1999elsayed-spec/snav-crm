import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable, throwError } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { AccountDto, CrmApiResponse } from '../crm-api.models';
import { ImportResult, ImportAction, ImportRowMatch } from '../shared/data-import-wizard/import-schema';
import { commitImportRows, resolveLookupId, matchImportRows } from '../shared/data-import-wizard/crm-import.util';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { AccountLookupsService } from './account-lookups.service';
import { ACCOUNT_LOOKUP_FIELDS } from './account.mapper';
import { CrmApiClient } from '../api/crm-api-client.service';
import { CrmRecordChangesService } from '../api/crm-record-changes.service';
import { contractDeclares, unwrapEnvelope, unwrapItems, LIST_FETCH_SIZE } from '../api/crm-api.contract';

export { GUID_PATTERN } from '../crm-payload.util';

/**
 * Accounts on the CRM BFF. CrmApiClient builds every body from the Swagger contract
 * (CreateAccountRequest / UpdateAccountRequest) and sends them flat; a call the server cannot
 * take fails with the reason.
 */
@Injectable({
  providedIn: 'root'
})
export class AccountsService implements ICustomGridService {

  constructor(private api: CrmApiClient, private accountLookups: AccountLookupsService, private http: HttpClient, private recordChanges: CrmRecordChangesService) { }

  LoadDate(event: LazyLoadEvent): Observable<DataResult<AccountDto>> {
    return this.api.page<AccountDto>('Accounts', event).pipe(
      map(page => ({ Data: page.items, TotalCount: page.pageInfo.totalItems })),
    );
  }

  /**
   * POST Accounts/v1/all — this backend has no `/lookup/all` route for any entity; Accounts'
   * own "get all" endpoint is a suffix on its own route (unlike the Lead/Opportunity
   * reference-data lookups, which use {Entity}/v1/all). The rows arrive inside the BFF
   * envelope, at data.items; unwrapItems reads them there and still accepts a bare
   * `{ items }`, so this holds whichever shape the route answers with.
   */
  getLookup(): Observable<AccountDto[]> {
    // When `all` fails or comes back empty, the accounts are read the way the Accounts list reads
    // them (page). Without this, every account picker that used it (the contact's Edit and Add
    // Account, New Opportunity) showed "No results found" while the Accounts list had accounts.
    const fromPage$ = this.LoadDate({ first: 0, rows: LIST_FETCH_SIZE } as any).pipe(map(res => res.Data || []));
    return this.http.post<unknown>(getUrl('Accounts') + 'all', {}).pipe(
      map(body => unwrapItems<AccountDto>(body)),
      catchError(() => of([] as AccountDto[])),
      switchMap(items => items.length ? of(items) : fromPage$),
    );
  }

  getAccountsLookup(): Observable<AccountDto[]> {
    return this.getLookup();
  }

  deleteDataAcoount(id: string): Observable<CrmApiResponse<AccountDto>> {
    return this.api.remove<AccountDto>('Accounts', id);
  }

  getById(id: string): Observable<AccountDto> {
    return this.api.getById<AccountDto>('Accounts', id);
  }

  /** The names of the accounts with these ids (lookup/getallbyids): a page's accounts, not every account. */
  namesByIds(ids: (string | null | undefined)[]): Observable<{ id: string; name: string }[]> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    if (!wanted.length) { return of([]); }
    return this.http.post<unknown>(getUrl('Accounts') + 'lookup/getallbyids', { ids: wanted }).pipe(
      map(body => {
        const data = unwrapEnvelope<any>(body);
        return ((data?.items ?? data ?? []) as any[]).map(a => ({ id: String(a?.id ?? ''), name: String(a?.text ?? a?.name ?? a?.description ?? '') }));
      }),
      catchError(() => of([] as { id: string; name: string }[])),
    );
  }

  /**
   * UpdateAccountRequest replaces the whole record, so this merges into the server's copy:
   * fields absent from `account` keep their value, blank ones are cleared.
   */
  edit(id: string, account: AccountDto): Observable<CrmApiResponse<AccountDto>> {
    return this.api.update<AccountDto>('Accounts', id, this.forGateway(account));
  }

  /**
   * Posts an Account Update, or a comment on one (updateId), on the server: it rides on the
   * account's PUT as feedPost, since the gateway has no route of its own for the feed, and the
   * server then applies nothing else in the request. Answers with the account and its feed.
   * Sent only once the gateway takes feedPost: before that the request would carry nothing the
   * server could post.
   */
  postFeed(accountId: string, content: string, updateId: string | null = null): Observable<AccountDto> {
    if (!accountFeedAvailable()) {
      return throwError(() => new Error('Account Updates cannot be posted yet: the API gateway does not take them. Nothing was saved.'));
    }
    return this.http.put<unknown>(getUrl('Accounts'), {
      id: accountId,
      feedPost: { content, ...(updateId ? { updateId } : {}) },
    }).pipe(map(body => unwrapEnvelope<AccountDto>(body)));
  }

  add(item: AccountDto): Observable<CrmApiResponse<AccountDto>> {
    return this.api.create<AccountDto>('Accounts', this.forGateway(item));
  }

  /** The workspace's currencies (Currencies/v1/all) for the account's Currency, by code. An empty list when unreadable. */
  currencies(): Observable<{ label: string; value: string }[]> {
    return this.http.post<unknown>(getUrl('Currencies') + 'all', {}).pipe(
      map(body => unwrapItems<{ code?: string; name?: string; isActive?: boolean }>(body)
        .filter(c => c?.code && c.isActive !== false)
        .map(c => ({ label: c.name ? `${c.code} — ${c.name}` : String(c.code), value: String(c.code) }))),
      catchError(() => of([] as { label: string; value: string }[])),
    );
  }

  /** Leaves out the lookup fields while the gateway would reject them (see ACCOUNT_LOOKUP_FIELDS). */
  private forGateway(account: AccountDto): AccountDto {
    if (this.accountLookups.lookupsAvailable) { return account; }
    const body: Record<string, unknown> = { ...account };
    ACCOUNT_LOOKUP_FIELDS.forEach(field => delete body[field]);
    return body as AccountDto;
  }

  /**
   * Commits rows from the Data Import Wizard. AccountDto carries the account name in
   * `description` and the website in `url`; billingCountry has nowhere to go, which is
   * why the schema marks it notPersisted and it is not mapped here.
   */
  importAccounts(rows: any[], action: ImportAction, matches?: ImportRowMatch[]): Observable<ImportResult> {
    return forkJoin({
      sectors: this.accountLookups.getSectors().pipe(catchError(() => of([] as any[]))),
      types: this.accountLookups.getAccountTypes().pipe(catchError(() => of([] as any[]))),
      matches: matches ? of(matches) : this.matchAccounts(rows).pipe(catchError(() => of(rows.map((): ImportRowMatch => ({ existingId: null }))))),
    }).pipe(
      switchMap(({ sectors, types, matches }) => commitImportRows<AccountDto>({
        rows,
        action,
        matches,
        singular: 'account',
        toDto: (r) => ({
          description: r.accountName,
          email: r.email,
          phone: r.phone,
          url: r.website,
          address: r.billingStreet,
          annualRevenue: r.annualRevenue !== undefined && r.annualRevenue !== ''
            ? Number(String(r.annualRevenue).replace(/[$€£¥%, ]/g, ''))
            : undefined,
          sectorId: resolveLookupId(sectors, r.industry),
          accountTypeId: resolveLookupId(types, r.type),
        }),
        add: (dto) => this.add(dto),
        edit: (id, dto) => this.edit(id, dto),
        describe: (r, i) => r.accountName || `Row ${r.__row ?? i + 2}`,
      })),
    );
  }

  /**
   * The existing account each import row matches: by Account ID, then Name, then Email, against the
   * accounts the server lists (its first 1000). A failure reaches the caller.
   */
  matchAccounts(rows: any[]): Observable<ImportRowMatch[]> {
    return this.LoadDate({ first: 0, rows: LIST_FETCH_SIZE } as any).pipe(
      map(res => matchImportRows(rows, (res.Data || []) as any[], [
        { label: 'Account ID', row: r => r.recordId, record: d => d.id },
        { label: 'Name', row: r => r.accountName, record: d => d.description },
        { label: 'Email', row: r => r.email, record: d => d.email },
      ])),
    );
  }

}

/** Whether the gateway takes Account Updates (UpdateAccountRequest feedPost). */
export function accountFeedAvailable(): boolean {
  return contractDeclares('PUT Accounts', 'feedPost');
}

/**
 * No answer, or a failure on the server's side. Unlike a refusal, the record asked for may have been made all the same,
 * so asking again past the duplicate check (allowDuplicate) can make a second one.
 */
export function replyLost(err: any): boolean {
  return err?.status === 0 || err?.status >= 500;
}

export function extractApiErrorMessage(err: any, fallback: string): string {
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    // `rootCause` is the diagnostic the gRPC servers attach for the log — usually the same
    // sentence as the named error, which read back to the user twice ("This Lead has already
    // been converted and is Read-Only. This Lead has already been converted and is Read-Only.").
    // Keep it only when nothing else explains the failure, and never say the same thing twice.
    const named = Object.entries(errors)
      .filter(([key]) => key !== 'rootCause')
      .map(([, v]) => v);
    const source = named.length ? named : Object.values(errors);
    const messages = source
      .map(v => (Array.isArray(v) ? v.join(' ') : String(v)).trim())
      .filter(Boolean);
    const unique = [...new Set(messages)];
    if (unique.length) {
      return unique.join(' ');
    }
  }
  // detail before title: a business-rule rejection (e.g. ConflictException on a 409) carries
  // its actual reason in detail ("This Lead has already been converted and is Read-Only.")
  // and only the exception's type name in title ("ConflictException"), which says nothing
  // the user can act on.
  return err?.error?.detail || err?.error?.title || fallback;
}
