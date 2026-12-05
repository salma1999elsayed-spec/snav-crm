import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { CatalogService, idGroups, pageFor } from '../products/catalog.service';
import { CrmPageApi } from '../shared/server-paging';
import { QuoteStatus } from './quote.models';
import { postGetAll } from '../api/crm-get-all';

/** A quote as the server holds it (QuoteResponse), in the names QuoteService works with. */
export interface ServerQuote {
  id: string;
  /** Q- and the first 8 characters of its id. */
  quoteNumber: string;
  name: string;
  opportunityId: string;
  opportunityName: string;
  accountId: string;
  accountName: string;
  /** A CRM quote's is its opportunity's. */
  pricebookId: string;
  currencyCode: string | null;
  status: QuoteStatus;
  /** The server's flag: set by SyncQuote, on one quote of a deal at most. */
  isSynced: boolean;
  /** yyyy-mm-dd, or null when the quote does not expire. */
  expirationDate: string | null;
  description: string;
  /** The sum of the line totals, as the server works it out for a list; null when it did not say (GET by id). */
  grandTotal: number | null;
  /** When the server created it (ISO); null when it did not say. */
  createdAt: string | null;
}

/** A quote line as the server holds it, named from its price book entry when the server leaves the product out. */
export interface ServerQuoteLine {
  id: string;
  quoteId: string;
  pricebookEntryId: string;
  productId: string;
  productName: string;
  productCode: string;
  quantity: number;
  unitPrice: number;
  /** The entry's price, so a price typed on the line stays visible next to it. */
  listPrice: number;
  discount: number;
  totalPrice: number;
}

/** What a new quote is made of; the server gives it its id and its dates. */
export interface NewServerQuote {
  name: string;
  opportunityId: string;
  status: QuoteStatus;
  expirationDate: string | null;
  description: string;
}

/** What the server keeps of a quote that can change: UpdateQuoteRequest replaces all of it. */
export type ServerQuoteUpdate = Pick<ServerQuote, 'id' | 'name' | 'status' | 'expirationDate' | 'description'>;

/** What a quote line is made of, and what of it can change. */
export interface NewServerQuoteLine {
  quoteId: string;
  pricebookEntryId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}
export type ServerQuoteLineUpdate = Pick<ServerQuoteLine, 'id' | 'quantity' | 'unitPrice' | 'discount'>;

/** A server id (a Guid that is not the empty one). */
function isRealId(id: unknown): id is string {
  return typeof id === 'string' && GUID_PATTERN.test(id) && /[1-9a-f]/i.test(id.replace(/-/g, ''));
}

/** A server Timestamp as the yyyy-mm-dd quote expiration dates are held in. */
function dateOnly(value: unknown): string | null {
  const iso = serverTimestamp(value);
  return iso ? iso.slice(0, 10) : null;
}

/** What a quote is called: Q- and the first 8 characters of its id, which every device reads the same. */
export function quoteNumberOf(id: string): string {
  return `Q-${(id || '').slice(0, 8).toUpperCase()}`;
}

/** A QuoteResponse as QuoteService reads it. */
export function quoteFromServer(s: any): ServerQuote {
  const id = String(s?.id ?? '');
  return {
    id,
    quoteNumber: quoteNumberOf(id),
    name: s?.name ?? '',
    opportunityId: s?.opportunityId || '',
    opportunityName: s?.opportunityName || '',
    accountId: s?.accountId || '',
    accountName: s?.accountName || '',
    pricebookId: s?.priceBookId || s?.pricebookId || '',
    currencyCode: s?.currencyCode || null,
    status: (s?.status || 'Draft') as QuoteStatus,
    isSynced: !!s?.isSynced,
    expirationDate: dateOnly(s?.expirationDate),
    description: s?.description ?? '',
    grandTotal: s?.grandTotal == null ? null : Number(s.grandTotal) || 0,
    createdAt: serverTimestamp(s?.createdAt) ?? null,
  };
}

/** A QuoteLineItemResponse, its product taken from its entry where the server sends none. */
export function quoteLineFromServer(s: any, entries: Map<string, { productId: string; productName?: string; productCode?: string; listPrice?: number }>): ServerQuoteLine {
  const entry = entries.get(s?.pricebookEntryId);
  return {
    id: String(s?.id ?? ''),
    quoteId: s?.quoteId || '',
    pricebookEntryId: s?.pricebookEntryId || '',
    productId: entry?.productId ?? '',
    productName: s?.productName || entry?.productName || '',
    productCode: s?.productCode || entry?.productCode || '',
    quantity: Number(s?.quantity) || 0,
    unitPrice: Number(s?.unitPrice) || 0,
    listPrice: Number(s?.listPrice) || Number(entry?.listPrice) || 0,
    discount: Number(s?.discount) || 0,
    totalPrice: Number(s?.totalPrice) || 0,
  };
}

/** The body of PUT Quotes/v1. */
export function quoteServerUpdate(q: ServerQuoteUpdate): object {
  return {
    id: q.id, name: q.name, status: q.status,
    expirationDate: serverTimestamp(q.expirationDate) ?? null, description: q.description || '',
  };
}

/**
 * Quotes and their lines on the CRM server (CRMQuotes, CRMQuoteLineItems), read when a screen needs them and written
 * to it directly. Nothing is kept on the device. A failed call errors with the server's reason (catalogErrorText
 * reads it), so the screen says why instead of showing an old copy.
 */
@Injectable({ providedIn: 'root' })
export class QuoteApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi, private catalog: CatalogService) { }

  /**
   * A quote by id, read as one row of Quotes/page, which names its opportunity and account and gives its total, price
   * book and currency. Null when the server has none.
   */
  get(id: string): Observable<ServerQuote | null> {
    if (!isRealId(id)) { return of(null); }
    return this.pageApi.page('Quotes', 1, 6, { filters: { Id: { value: id, op: 'in' } } }, { strict: true }).pipe(
      map(page => {
        const row = page.items.find((q: any) => q?.id === id);
        return row ? quoteFromServer(row) : null;
      }),
    );
  }

  /** An opportunity's quotes (Quotes/GetAll by OpportunityId), each with its names and total, newest first. */
  forOpportunity(opportunityId: string): Observable<ServerQuote[]> {
    if (!isRealId(opportunityId)) { return of([]); }
    return postGetAll(this.http, 'Quotes', { opportunityId }).pipe(
      map(body => newestFirst(unwrapItems<any>(body).map(quoteFromServer))),
    );
  }

  /** The quotes of these opportunities (an account's deals), a page of Quotes per group of ids, newest first. */
  forOpportunities(opportunityIds: (string | null | undefined)[]): Observable<ServerQuote[]> {
    const groups = idGroups(opportunityIds.filter(isRealId));
    if (!groups.length) { return of([]); }
    return forkJoin(groups.map(group => this.pageApi.page('Quotes', 1, Math.max(pageFor(group), 500),
      { filters: { OpportunityId: { value: group.join(','), op: 'in' } } }))).pipe(
      map(pages => newestFirst(pages.flatMap(p => p.items).map(quoteFromServer))),
    );
  }

  /**
   * A quote's lines (QuoteLineItems/GetAll { quoteId }). A line names its product
   * only through its price book entry, which is read by id (CatalogService.entryLookup, kept in memory).
   */
  lines(quoteId: string): Observable<ServerQuoteLine[]> {
    if (!isRealId(quoteId)) { return of([]); }
    return postGetAll(this.http, 'QuoteLineItems', { quoteId }).pipe(
      map(body => unwrapItems<any>(body)),
      switchMap(rows => {
        const entryIds = rows.map(r => r?.pricebookEntryId).filter(isRealId);
        return (entryIds.length ? this.catalog.entryLookup(entryIds) : of(new Map()))
          .pipe(map(entries => rows.map(r => ({ ...quoteLineFromServer(r, entries), quoteId: r?.quoteId || quoteId }))));
      }),
    );
  }

  create(quote: NewServerQuote): Observable<ServerQuote> {
    return this.http.post<unknown>(getUrl('Quotes'), {
      name: quote.name, opportunityId: quote.opportunityId, status: quote.status,
      expirationDate: serverTimestamp(quote.expirationDate) ?? null, description: quote.description || '',
    }).pipe(map(body => quoteFromServer(saved(unwrapEnvelope<any>(body), 'quote'))));
  }

  update(quote: ServerQuoteUpdate): Observable<ServerQuote> {
    return this.http.put<unknown>(getUrl('Quotes'), quoteServerUpdate(quote))
      .pipe(map(body => quoteFromServer(saved(unwrapEnvelope<any>(body) ?? { id: quote.id }, 'quote'))));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Quotes') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }

  /**
   * Makes a quote its opportunity's synced quote on the server (Quotes/SyncQuote): any other quote of the deal stops
   * syncing, the deal's products become the quote's lines and its amount their total.
   */
  sync(id: string): Observable<ServerQuote> {
    return this.http.post<unknown>(getUrl('Quotes') + 'SyncQuote', { id })
      .pipe(map(body => quoteFromServer(saved(unwrapEnvelope<any>(body) ?? { id }, 'quote'))));
  }

  addLine(line: NewServerQuoteLine): Observable<ServerQuoteLine> {
    return this.http.post<unknown>(getUrl('QuoteLineItems'), {
      quoteId: line.quoteId, pricebookEntryId: line.pricebookEntryId,
      quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
    }).pipe(map(body => quoteLineFromServer(saved(unwrapEnvelope<any>(body), 'quote line'), new Map())));
  }

  updateLine(line: ServerQuoteLineUpdate): Observable<ServerQuoteLine> {
    return this.http.put<unknown>(getUrl('QuoteLineItems'), {
      id: line.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
    }).pipe(map(body => quoteLineFromServer(unwrapEnvelope<any>(body) ?? line, new Map())));
  }

  removeLine(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('QuoteLineItems') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }
}

function newestFirst(quotes: ServerQuote[]): ServerQuote[] {
  return [...quotes].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

/** A created or saved row, which must carry the server's id. */
function saved(row: any, what: string): any {
  if (!isRealId(row?.id)) { throw new Error(`The server answered without the ${what}.`); }
  return row;
}
