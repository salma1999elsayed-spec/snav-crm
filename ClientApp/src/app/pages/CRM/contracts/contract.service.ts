import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, of, switchMap, throwError, tap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../api/crm-get-all';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { extractApiErrorMessage } from '../accounts/accounts.service';
import { GUID_PATTERN, serverTimestamp, toIsoTimestamp } from '../crm-payload.util';
import { toLocalDateString } from '../shared/local-date.util';
import { CrmPageApi, PageReadOptions, ServerPage, ServerPageQuery } from '../shared/server-paging';
import { userDisplayName } from '../shared/user-display.util';
import {
  CONTRACT_STATUSES, Contract, ContractDisplayStatus, ContractInput, ContractRecord, ContractStatus,
} from './contract.models';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TERM_MONTHS = 120;

/**
 * Where a contract can go next. Approval is optional, as in a standard CRM: a Draft can be
 * activated straight away or sent for approval first. Only an Activated contract can be
 * terminated, and Terminated is final. The CRM service enforces the same.
 */
export function allowedContractTransitions(from: ContractStatus): ContractStatus[] {
  switch (from) {
    case 'Draft': return ['In Approval Process', 'Activated'];
    case 'In Approval Process': return ['Draft', 'Activated'];
    case 'Activated': return ['Terminated'];
    default: return [];
  }
}

/** The last day a contract runs: the start plus the term in months, less one day. */
export function contractEndDate(startDate: string, termMonths: number): string {
  const [y, m, d] = startDate.split('-').map(Number);
  const end = new Date(y, m - 1 + termMonths, d);
  end.setDate(end.getDate() - 1);
  return toLocalDateString(end);
}

/** The term in whole months between a start and an end date (the server keeps the dates, not the term). */
export function contractTermMonths(startDate: string, endDate: string): number {
  // The shortest term whose end date reaches the end date (the same rule contractEndDate applies).
  for (let months = 1; months <= MAX_TERM_MONTHS; months++) {
    if (contractEndDate(startDate, months) >= endDate) { return months; }
  }
  return MAX_TERM_MONTHS;
}

/** A contract's terms can change only before it is activated. */
export function isContractEditable(status: ContractStatus): boolean {
  return status === 'Draft' || status === 'In Approval Process';
}

/** How close to its end an activated contract counts as Expiring Soon. */
export const EXPIRING_SOON_DAYS = 30;

/** An activated contract that ends within EXPIRING_SOON_DAYS, today included: time to renew it. */
export function isExpiringSoon(c: Pick<Contract, 'displayStatus' | 'daysToEnd'>): boolean {
  return c.displayStatus === 'Activated' && c.daysToEnd >= 0 && c.daysToEnd <= EXPIRING_SOON_DAYS;
}

/**
 * Why contracts could not be read or saved, in words for the page. "Not available" is for a route the gateway does not
 * have (an HTTP 404 or 405); a status inside the server's answer comes with its own reason.
 */
export function contractError(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 405)) {
    return 'Contracts are not available yet: the API gateway has no Contracts route. Nothing was saved.';
  }
  if ((err as any)?.status === 0) { return 'The server could not be reached. Try again.'; }
  if (err instanceof Error && !(err instanceof HttpErrorResponse)) { return err.message; }
  return extractApiErrorMessage(err, fallback);
}

/** Why contracts could not be read, in words for the page: nothing was being saved. */
export function contractReadError(err: unknown): string {
  return contractError(err, 'The contracts could not be read.').replace(' Nothing was saved.', '');
}

/**
 * The only thing pages talk to for contracts, server first (CRMContracts on the CRM service):
 * every contract is read from the server, and a contract is created, changed or deleted on the
 * server before any page shows it. A read that fails errors with the server's reason
 * (contractReadError), for the page to show; it never comes back as an empty list. Nothing is kept
 * on this device. The rows last read stay in memory for what asks synchronously (an order's
 * contract, a contract's breadcrumb).
 */
@Injectable({ providedIn: 'root' })
export class ContractService {

  private records: ContractRecord[] = [];

  constructor(private http: HttpClient, private pageApi: CrmPageApi) { }

  // ── reads ──────────────────────────────────────────────────────────────────

  /** One page of contracts, searched, filtered and sorted on the server (Contracts/page: see GetPageContracts). */
  page(pageIndex: number, pageSize: number, query: ServerPageQuery = {}, options: PageReadOptions = {}): Observable<ServerPage<Contract>> {
    return this.pageApi.page<any>('Contracts', pageIndex, pageSize, query, options).pipe(
      map(page => ({ items: page.items.map(s => withStatus(fromServer(s, s.accountName || ''))), total: page.total })),
      tap(page => this.remember(page.items)),
    );
  }

  /** How many contracts match, without their rows. */
  count(query: ServerPageQuery = {}): Observable<number> {
    return this.pageApi.count('Contracts', query);
  }

  /** One account's contracts, read from the server for that account only (GetAll by accountId, not every contract). */
  listForAccount(accountId: string): Observable<Contract[]> {
    if (!accountId) { return of([]); }
    return postGetAll(this.http, 'Contracts', { accountId }).pipe(
      map(body => unwrapItems<any>(body).map(s => fromServer(s, s.accountName || ''))),
      // Every contract the account has now: one deleted since the last read goes too.
      tap(rows => { this.records = [...rows, ...this.records.filter(c => !sameId(c.accountId, accountId))]; }),
      map(rows => rows.map(r => withStatus(r)).sort((a, b) => b.createdDate.localeCompare(a.createdDate))),
    );
  }

  /** The contract as the server holds it now (a page of Contracts filtered by Id): null when it has no such contract. */
  getById(id: string): Observable<Contract | null> {
    if (!GUID_PATTERN.test(id || '')) { return of(null); }
    return this.page(1, 6, { filters: { Id: { value: id, op: 'in' } } }, { strict: true }).pipe(
      map(page => page.items.find(c => sameId(c.id, id)) ?? null));
  }

  /** The name of a contract's deal, read by id (a contract row carries the id only): '' when the server has none. */
  opportunityName(opportunityId: string): Observable<string> {
    return this.pageApi.page<any>('Opportunitys', 1, 6, { filters: { Id: { value: opportunityId, op: 'in' } } }).pipe(
      map(page => {
        const opp = page.items.find(o => sameId(o?.id, opportunityId));
        return opp?.description || opp?.name || '';
      }));
  }

  getSnapshot(id: string): Contract | null {
    const row = this.records.find(c => c.id === id);
    return row ? withStatus(row) : null;
  }

  /**
   * The contracts an account's order can be placed under on a day (yyyy-mm-dd): Activated, with
   * a term that covers it. The CRM service checks the same before it saves the order.
   */
  contractsForOrder(accountId: string, day: string = toLocalDateString(new Date())): Contract[] {
    if (!accountId) { return []; }
    return this.records
      .filter(c => c.accountId === accountId && c.status === 'Activated' && c.startDate <= day && day <= c.endDate)
      .map(c => withStatus(c))
      .sort((a, b) => a.endDate.localeCompare(b.endDate));
  }

  // ── writes (server first) ──────────────────────────────────────────────────

  /** A new Draft, numbered by the server (CT-00001 and up). */
  create(input: ContractInput): Observable<Contract> {
    const problem = this.problem(input);
    if (problem) { return throwError(() => new Error(problem)); }
    const term = Number(input.termMonths);
    return this.http.post<unknown>(getUrl('Contracts'), clean({
      accountId: input.accountId,
      opportunityId: GUID_PATTERN.test(input.opportunityId || '') ? input.opportunityId : undefined,
      startDate: toIsoTimestamp(input.startDate),
      endDate: toIsoTimestamp(contractEndDate(input.startDate, term)),
      status: 'Draft',
      renewalTerms: (input.renewalTerms || '').trim(),
      contractValue: toValue(input.contractValue) ?? undefined,
      description: (input.description || '').trim(),
    })).pipe(
      map(body => fromServer(savedContract(body), input.accountName)),
      tap(row => this.remember([row])),
      map(row => withStatus(row)),
    );
  }

  update(id: string, input: ContractInput): Observable<Contract> {
    const problem = this.problem(input);
    if (problem) { return throwError(() => new Error(problem)); }
    const term = Number(input.termMonths);
    return this.current(id).pipe(switchMap(existing => {
      if (!isContractEditable(existing.status)) {
        return throwError(() => new Error(`An ${existing.status} contract cannot be edited. Its terms are fixed once it is activated.`));
      }
      return this.put({
        ...existing,
        startDate: input.startDate,
        endDate: contractEndDate(input.startDate, term),
        contractValue: toValue(input.contractValue),
        renewalTerms: (input.renewalTerms || '').trim(),
        description: (input.description || '').trim(),
      });
    }));
  }

  changeStatus(id: string, to: ContractStatus): Observable<Contract> {
    return this.current(id).pipe(switchMap(existing => {
      const allowed = allowedContractTransitions(existing.status);
      if (!allowed.includes(to)) {
        return throwError(() => new Error(allowed.length
          ? `A contract in "${existing.status}" can only move to ${allowed.map(s => `"${s}"`).join(' or ')}.`
          : `"${existing.status}" is final.`));
      }
      return this.put({ ...existing, status: to });
    }));
  }

  /** Only a Draft can be deleted: once sent for approval or activated it is part of the record. */
  delete(id: string): Observable<null> {
    return this.current(id).pipe(switchMap(existing => {
      if (existing.status !== 'Draft') {
        return throwError(() => new Error('Only a Draft contract can be deleted. Terminate an activated one instead.'));
      }
      return this.http.delete<unknown>(getUrl('Contracts') + id).pipe(
        map(body => { unwrapEnvelope(body); return null; }),
        tap(() => { this.records = this.records.filter(c => c.id !== id); }),
      );
    }));
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /**
   * The contract a write starts from, as the server holds it now. Update replaces the whole record, so a copy read
   * earlier would send back an older status and terms over someone else's change.
   */
  private current(id: string): Observable<Contract> {
    return this.getById(id).pipe(switchMap(contract => contract
      ? of(contract)
      : throwError(() => new Error('That contract no longer exists.'))));
  }

  /** The rows just read or saved, in place of any older copy. */
  private remember(rows: ContractRecord[]): void {
    this.records = [...rows, ...this.records.filter(c => !rows.some(r => r.id === c.id))];
  }

  private put(next: ContractRecord): Observable<Contract> {
    return this.http.put<unknown>(getUrl('Contracts'), clean({
      id: next.id,
      startDate: toIsoTimestamp(next.startDate),
      endDate: toIsoTimestamp(next.endDate),
      status: next.status,
      renewalTerms: next.renewalTerms || '',
      contractValue: next.contractValue ?? undefined,
      description: next.description || '',
    })).pipe(
      map(body => fromServer(savedContract(body), next.accountName)),
      tap(row => this.remember([row])),
      map(row => withStatus(row)),
    );
  }

  private problem(input: ContractInput): string | null {
    if (!input.accountId) { return 'Choose the account the contract is with.'; }
    if (!GUID_PATTERN.test(input.accountId)) { return 'The account is not on the server yet, so a contract cannot be made for it.'; }
    if (!input.startDate || !ISO_DATE.test(input.startDate)) { return 'Enter the contract start date.'; }
    const term = Number(input.termMonths);
    if (!Number.isInteger(term) || term < 1 || term > MAX_TERM_MONTHS) {
      return `The contract term must be a whole number of months from 1 to ${MAX_TERM_MONTHS}.`;
    }
    const value = input.contractValue;
    if (value !== null && value !== undefined && value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
      return 'The contract value cannot be negative.';
    }
    return null;
  }
}

/** Two record ids, the same whatever their case (the server's GUIDs come back in either). */
function sameId(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

/** The contract the server saved; an answer without one is a failure, never a contract with no id. */
function savedContract(body: unknown): any {
  const saved = unwrapEnvelope<any>(body);
  if (!saved?.id) { throw new Error('The server did not save the contract. Nothing was saved.'); }
  return saved;
}

/** A contract as the server sends it (ContractResponse). */
export function fromServer(s: any, accountName = ''): ContractRecord {
  const now = new Date().toISOString();
  const day = (v: unknown) => serverTimestamp(v)?.slice(0, 10) ?? null;
  const start = day(s?.startDate) ?? now.slice(0, 10);
  const end = day(s?.endDate) ?? start;
  const created = serverTimestamp(s?.createdAt) ?? now;
  const activated = serverTimestamp(s?.activatedDate) ?? null;
  return {
    id: s?.id ?? '',
    contractNumber: s?.contractNumber ?? '',
    accountId: s?.accountId ?? '',
    accountName: s?.accountName || accountName || '',
    opportunityId: s?.opportunityId ?? '',
    opportunityName: '',
    status: (CONTRACT_STATUSES as readonly string[]).includes(s?.status) ? s.status : 'Draft',
    startDate: start,
    termMonths: contractTermMonths(start, end),
    endDate: end,
    contractValue: typeof s?.contractValue === 'number' ? s.contractValue : null,
    renewalTerms: s?.renewalTerms ?? '',
    description: s?.description ?? '',
    owner: userDisplayName(s?.createdBy) || '',
    ownerId: s?.createdBy || undefined,
    activatedDate: activated,
    // The server keeps when it was created and activated; those are its history.
    history: [{ date: created, action: 'Created' }, ...(activated ? [{ date: activated, action: 'Activated' }] : [])],
    createdDate: created,
    lastModifiedDate: activated && activated > created ? activated : created,
  };
}

/** A contract record with its display status and days to its end. */
export function withStatus(r: ContractRecord): Contract {
  const today = toLocalDateString(new Date());
  const daysToEnd = Math.round((Date.parse(r.endDate) - Date.parse(today)) / 86400000);
  const displayStatus: ContractDisplayStatus = r.status === 'Activated' && daysToEnd < 0 ? 'Expired' : r.status;
  return { ...r, displayStatus, daysToEnd };
}

/** Only what is set: the gateway refuses a null on a proto field. */
function clean(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null));
}

function toValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') { return null; }
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
