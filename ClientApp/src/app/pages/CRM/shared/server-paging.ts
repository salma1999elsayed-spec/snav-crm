import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, Subscription, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getUrl } from 'src/environments/environment';
import { isUnavailableEndpoint } from 'src/app/shared/missing-endpoint';
import { describeApiError, listRoute, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { ListPaging } from './list-paging';

/** How a filter compares: equal, one of a comma list, from/to (dates, amounts), not equal, contains (text). */
export type ServerFilterOp = 'eq' | 'in' | 'gte' | 'lte' | 'ne' | 'like';

/** A filter value, or a value with how to compare it. */
export type ServerFilter = string | { value: string; op: ServerFilterOp };

export type SortDir = 'asc' | 'desc';

/** The column a list is sorted by on the server, and which way. */
export interface ServerSort {
  field: string;
  dir: SortDir;
}

/** What a list asks the server for besides the page: its search, its field filters, its sort. */
export interface ServerPageQuery {
  search?: string;
  /** Field name → value, as the server's record has it (Status, AccountId, PaymentStatus...). Empty values are left out. */
  filters?: Record<string, ServerFilter | null | undefined>;
  /** Newest first when none is given. */
  sort?: ServerSort | null;
}

export interface ServerPage<T> {
  items: T[];
  total: number;
}

/** The server's CommonCondOpValue numbers (api/common/v1/common-dtos.proto). */
const CON_OP: Record<ServerFilterOp, number> = { eq: 0, gte: 2, in: 3, lte: 5, ne: 6, like: 8 };

/**
 * The names the gateway resolves for a page's foreign keys (`lookupsV2`: AccountId → the account's name, AssignTo →
 * the user's), put on each row as `$names`: `row.$names.account`, `row.$names.assignTo`. Lists show related names
 * from here instead of reading a whole table (Accounts/all) to look them up.
 */
export function attachLookupNames(rows: any[], lookupsV2: any): void {
  if (!Array.isArray(lookupsV2) || !rows.length) { return; }
  const camel = (k: string) => k ? k.charAt(0).toLowerCase() + k.slice(1) : k;
  lookupsV2.forEach((lookup: { props?: string[]; dic?: Record<string, { text?: string }> }) => {
    const dic = lookup?.dic ?? {};
    (lookup?.props ?? []).map(camel).forEach(idProp => {
      const nameProp = idProp.endsWith('Id') ? idProp.slice(0, -2) : idProp;
      rows.forEach(row => {
        const id = row?.[idProp];
        const text = id != null ? dic[id]?.text : undefined;
        if (text) { row.$names = { ...(row.$names ?? {}), [nameProp]: text }; }
      });
    });
  });
}

/**
 * `POST CRM/{Entity}/v1/page`: one page of a list, searched, filtered and sorted on the server. Every CRM list
 * reads its rows this way; none loads a whole table into the browser.
 */
@Injectable({ providedIn: 'root' })
export class CrmPageApi {
  constructor(private http: HttpClient) { }

  /**
   * `strict`: a missing route still fails (for a record read by its id on a detail page, where an empty page would
   * read as "not found"). Lists and sub-panels leave it off and get an empty page instead.
   */
  page<T = any>(entity: string, pageIndex: number, pageSize: number, query: ServerPageQuery = {}, options: PageReadOptions = {}): Observable<ServerPage<T>> {
    return this.post<T>(getUrl(entity) + 'page', pageIndex, pageSize, query, options);
  }

  /** A custom paged action of an entity (e.g. Tasks/GetActivityPage), same request and answer as `page`. */
  action<T = any>(entity: string, action: string, pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<T>> {
    return this.post<T>(getUrl(entity) + action, pageIndex, pageSize, query);
  }

  /**
   * A page made in the browser from a service's GetAll, for the services whose gateway proto declares no GetPage
   * (Cases, KnowledgeArticles: their /page answers 404 NotFoundException). The search, filters and sort are applied
   * as the server's /page applies them (see pageOfRows); the rows come back as the server sent them.
   */
  pageFromAll<T = any>(entity: string, pageIndex: number, pageSize: number, query: ServerPageQuery, searchFields: string[]): Observable<ServerPage<T>> {
    return this.http.post<unknown>(getUrl(entity) + listRoute(entity), {}).pipe(map(body => {
      const rows = unwrapItems<any>(body);
      attachLookupNames(rows, (body as any)?.lookupsV2 ?? (body as any)?.LookupsV2);
      return pageOfRows<T>(rows, pageIndex, pageSize, query, searchFields);
    }), emptyPageWhenUnavailable<T>());
  }

  /** How many records match, without their rows (the smallest page the server serves). */
  count(entity: string, query: ServerPageQuery = {}): Observable<number> {
    return this.page(entity, 1, 6, query).pipe(map(p => p.total));
  }

  private post<T>(url: string, pageIndex: number, pageSize: number, query: ServerPageQuery, options: PageReadOptions = {}): Observable<ServerPage<T>> {
    const read = this.http.post<unknown>(url, toPageRequestBody(pageIndex, pageSize, query)).pipe(map(body => {
      const data = unwrapEnvelope<any>(body);
      const info = data?.pageInfo ?? data?.PageInfo;
      const items = (data?.items ?? data?.Items ?? []) as T[];
      attachLookupNames(items as any[], (body as any)?.lookupsV2 ?? (body as any)?.LookupsV2);
      return { items, total: Number(info?.totalItems ?? info?.TotalItems) || 0 };
    }));
    return options.strict ? read : read.pipe(emptyPageWhenUnavailable<T>());
  }
}

export interface PageReadOptions {
  /** A missing route fails instead of reading as an empty page (record reads by id). */
  strict?: boolean;
}

/**
 * A list the server has no endpoint for (the standalone backend: Quotes, Orders, Invoices, Cases, CampaignMembers…
 * have no REST page) reads as an empty page, so the list or sub-panel shows its empty state, not a red error. Only a
 * missing route counts (isUnavailableEndpoint); a real failure still errors.
 */
export function emptyPageWhenUnavailable<T>() {
  return catchError<ServerPage<T>, Observable<ServerPage<T>>>(err =>
    isUnavailableEndpoint(err) ? of({ items: [] as T[], total: 0 }) : throwError(() => err));
}

/** A row's value for a server field name (PascalCase on the wire's filters, camelCase on the rows). */
function fieldOf(row: any, field: string): unknown {
  return row?.[field.charAt(0).toLowerCase() + field.slice(1)] ?? row?.[field];
}

/** Numbers as numbers, dates as times, the rest as lower-case text: how two values are compared. */
function comparable(v: unknown): number | string {
  if (typeof v === 'number') { return v; }
  const text = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text) && !Number.isNaN(Date.parse(text))) { return Date.parse(text); }
  if (text !== '' && !Number.isNaN(Number(text))) { return Number(text); }
  return text.toLowerCase();
}

/** Whether a row answers one filter, with the operators ApplyCrmFilters gives them (eq, ne, in, gte, lte, like). */
export function rowMatchesFilter(row: any, field: string, filter: ServerFilter | null | undefined): boolean {
  if (filter == null) { return true; }
  const { value, op } = typeof filter === 'string' ? { value: filter, op: 'eq' as ServerFilterOp } : filter;
  if (value == null || String(value).trim() === '') { return true; }
  const actual = fieldOf(row, field);
  switch (op) {
    case 'ne': return comparable(actual) !== comparable(value);
    case 'in': return String(value).split(',').some(v => comparable(v) === comparable(actual));
    case 'gte': return actual != null && comparable(actual) >= comparable(value);
    case 'lte': return actual != null && comparable(actual) <= comparable(value);
    case 'like': return String(actual ?? '').toLowerCase().includes(String(value).toLowerCase());
    default: return comparable(actual) === comparable(value);
  }
}

/**
 * One page of rows the browser holds, searched, filtered and sorted as the server's /page would: the search in any
 * of `searchFields`, every filter, the sort's field (else newest first, by createdAt), then the page.
 */
export function pageOfRows<T>(rows: any[], pageIndex: number, pageSize: number, query: ServerPageQuery = {}, searchFields: string[] = []): ServerPage<T> {
  const search = query.search?.trim().toLowerCase() ?? '';
  const matched = rows.filter(row =>
    (!search || searchFields.some(f => String(fieldOf(row, f) ?? '').toLowerCase().includes(search)))
    && Object.entries(query.filters ?? {}).every(([field, filter]) => rowMatchesFilter(row, field, filter)));
  const sort = query.sort?.field ? query.sort : { field: 'CreatedAt', dir: 'desc' as const };
  const dir = sort.dir === 'desc' ? -1 : 1;
  const sorted = [...matched].sort((a, b) => {
    const x = comparable(fieldOf(a, sort.field)), y = comparable(fieldOf(b, sort.field));
    return x === y ? 0 : (x > y ? dir : -dir);
  });
  const start = (Math.max(pageIndex, 1) - 1) * pageSize;
  return { items: sorted.slice(start, start + pageSize) as T[], total: matched.length };
}

/**
 * A list's own filters with its built-in view's added. The server takes one filter per column, so on a column both
 * set the list's own stands, as on the Cases list: what the user chose in the filter panel is never dropped unseen.
 */
export function withListView(
  filters: Record<string, ServerFilter | null | undefined>, view: Record<string, ServerFilter>,
): Record<string, ServerFilter | null | undefined> {
  return { ...view, ...Object.fromEntries(Object.entries(filters).filter(([, filter]) => filter != null && filter !== '')) };
}

/** A server page in the `{ Data, TotalCount }` shape the older services' LoadDate answered with. */
export function asLoadResult<T>(page$: Observable<ServerPage<T>>): Observable<{ Data: T[]; TotalCount: number }> {
  return page$.pipe(map(p => ({ Data: p.items, TotalCount: p.total })));
}

/** The CommonGetPageReqDto a page asks for: 1-based page, search, filters with their operators, one sort. */
export function toPageRequestBody(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Record<string, unknown> {
  const filters: Record<string, { value: string; conOp: number }> = {};
  Object.entries(query.filters ?? {}).forEach(([key, filter]) => {
    if (filter == null) { return; }
    const { value, op } = typeof filter === 'string' ? { value: filter, op: 'eq' as ServerFilterOp } : filter;
    if (value == null || String(value).trim() === '') { return; }
    filters[key] = { value: String(value), conOp: CON_OP[op] };
  });
  const orders: Record<string, number> = {};
  if (query.sort?.field) { orders[query.sort.field] = query.sort.dir === 'desc' ? 1 : 0; }
  return { pageIndex, pageSize, search: query.search?.trim() ?? '', filters, orders };
}

/**
 * ListPaging for a list the server pages: `items` is the page the server sent, `total` the count it gave,
 * and moving page, page size or sort asks the server again. It keeps ListPaging's shape, so a screen's table
 * and its <crm-list-paginator> stay as they are.
 *
 * Records the page has that the server's page does not list yet (one just created, say) cannot be in a
 * server page; `pinned` puts them at the top of page 1, so a new record shows straight away.
 */
export class ServerPaging<T> extends ListPaging<T> {
  /** The rows of the current page, as the server sent them (already shaped by the screen's `fetch`). */
  pageRows: T[] = [];
  serverTotal = 0;
  loading = false;
  /** Why the last page did not come, for the screen to show; '' when it did. */
  error = '';
  /** The column the server sorts by; null for the list's own order (newest first). */
  sort: ServerSort | null = null;

  private request?: Subscription;

  constructor(
    private readonly fetch: (pageIndex: number, pageSize: number, sort: ServerSort | null) => Observable<ServerPage<T>>,
    private readonly pinned: () => readonly T[] = () => [],
  ) {
    super(() => []);
  }

  override get total(): number {
    return this.serverTotal + this.pinned().length;
  }

  override get items(): T[] {
    return this.currentPage === 1 ? [...this.pinned(), ...this.pageRows] : this.pageRows;
  }

  override get firstRow(): number {
    return this.total ? (this.currentPage - 1) * this.pageSize + 1 : 0;
  }

  override get lastRow(): number {
    return this.total ? this.firstRow + this.items.length - 1 : 0;
  }

  override goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) { return; }
    this.currentPage = page;
    this.load();
  }

  override onPageSizeChange(): void {
    this.currentPage = 1;
    this.load();
  }

  /** Back to page 1 and ask again: after the search or a filter changed, or a record was added or removed. */
  override reset(): void {
    this.currentPage = 1;
    this.load();
  }

  /** Sorts by a column: ascending first, then descending, then back to the list's own order. */
  setSort(field: string): void {
    if (this.sort?.field !== field) { this.sort = { field, dir: 'asc' }; }
    else if (this.sort.dir === 'asc') { this.sort = { field, dir: 'desc' }; }
    else { this.sort = null; }
    this.reset();
  }

  /** Asks the server for the current page; an answer to an older request is dropped. */
  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.request = this.fetch(this.currentPage, this.pageSize, this.sort).subscribe({
      next: page => {
        this.pageRows = page.items;
        this.serverTotal = page.total;
        this.loading = false;
        this.error = '';
      },
      error: err => {
        this.loading = false;
        this.error = describeApiError(err);
      },
    });
  }

  /** Takes a row out of the page shown, after it was deleted, without asking the server again. */
  removeRow(match: (row: T) => boolean): void {
    const before = this.pageRows.length;
    this.pageRows = this.pageRows.filter(r => !match(r));
    this.serverTotal = Math.max(0, this.serverTotal - (before - this.pageRows.length));
  }

  /** Replaces a row of the page shown, after it was saved, without asking the server again. */
  replaceRow(match: (row: T) => boolean, row: T): void {
    this.pageRows = this.pageRows.map(r => (match(r) ? row : r));
  }

  dispose(): void {
    this.request?.unsubscribe();
  }
}
