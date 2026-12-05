import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import type { CrmPricebook, CrmPricebookEntry } from '../leads/crm-data.service';
import type { CrmProduct } from '../CRM.service';
import { CrmPageApi, ServerPage, ServerPageQuery } from '../shared/server-paging';

/**
 * HTTP client for the Products / PriceBooks / PricebookEntries routes of the CRM BFF (CRMProducts,
 * CRMPriceBooks, CRMPricebookEntries). Every read asks for what one screen needs: a record by id, or one page
 * searched and filtered on the server. Nothing here reads a whole table: a catalogue can be large.
 * Errors are passed on, so the screen can show the server's reason.
 */
@Injectable({ providedIn: 'root' })
export class ProductCatalogApiService {

  constructor(private http: HttpClient, private pages: CrmPageApi) { }

  // ── products ───────────────────────────────────────────────────────────────

  /** One product (GET Products/v1/{id}); null when the server has none with that id. */
  product(id: string): Observable<CrmProduct | null> {
    return this.http.get<unknown>(getUrl('Products') + id).pipe(map(b => {
      const row = unwrapEnvelope<any>(b);
      return row?.id ? productFromServer(row) : null;
    }));
  }

  /** One page of products, searched (name, code, SKU, family) and filtered on the server. */
  productsPage(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmProduct>> {
    return this.pages.page<any>('Products', pageIndex, pageSize, query)
      .pipe(map(page => ({ items: page.items.map(productFromServer), total: page.total })));
  }

  createProduct(p: CrmProduct): Observable<CrmProduct> {
    return this.http.post<unknown>(getUrl('Products'), productToServer(p)).pipe(map(b => productFromServer(unwrapEnvelope(b))));
  }

  updateProduct(p: CrmProduct): Observable<CrmProduct> {
    return this.http.put<unknown>(getUrl('Products'), { ...productToServer(p), id: p.id })
      .pipe(map(b => productFromServer(unwrapEnvelope(b))));
  }

  deleteProduct(id: string): Observable<unknown> {
    return this.http.delete<unknown>(getUrl('Products') + id).pipe(map(b => unwrapEnvelope(b)));
  }

  // ── price books ────────────────────────────────────────────────────────────

  /** One price book (GET PriceBooks/v1/{id}); null when the server has none with that id. */
  pricebook(id: string): Observable<CrmPricebook | null> {
    return this.http.get<unknown>(getUrl('PriceBooks') + id).pipe(map(b => {
      const row = unwrapEnvelope<any>(b);
      return row?.id ? pricebookFromServer(row) : null;
    }));
  }

  /** One page of price books. A tenant has a handful, so one page of a few hundred is all of them. */
  pricebooksPage(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmPricebook>> {
    return this.pages.page<any>('PriceBooks', pageIndex, pageSize, query)
      .pipe(map(page => ({ items: page.items.map(pricebookFromServer), total: page.total })));
  }

  createPricebook(pb: CrmPricebook): Observable<CrmPricebook> {
    return this.http.post<unknown>(getUrl('PriceBooks'), { ...pricebookToServer(pb), isStandard: !!pb.isStandard })
      .pipe(map(b => pricebookFromServer(unwrapEnvelope(b))));
  }

  updatePricebook(pb: CrmPricebook): Observable<CrmPricebook> {
    return this.http.put<unknown>(getUrl('PriceBooks'), { ...pricebookToServer(pb), id: pb.id })
      .pipe(map(b => pricebookFromServer(unwrapEnvelope(b))));
  }

  /** The server deletes the book's entries with it. */
  deletePricebook(id: string): Observable<unknown> {
    return this.http.delete<unknown>(getUrl('PriceBooks') + id).pipe(map(b => unwrapEnvelope(b)));
  }

  // ── entries ────────────────────────────────────────────────────────────────

  /** One price book entry (GET PricebookEntries/v1/{id}); null when the server has none with that id. */
  entry(id: string): Observable<CrmPricebookEntry | null> {
    return this.http.get<unknown>(getUrl('PricebookEntries') + id).pipe(map(b => {
      const row = unwrapEnvelope<any>(b);
      return row?.id ? entryFromServer(row) : null;
    }));
  }

  /**
   * One page of price book entries (POST PricebookEntries/v1/page): of one book when `bookId` is given, searched by
   * the product's name or code, filtered on any of the entry's fields (ProductId, Id, IsActive; `in` takes a comma
   * list of ids). Sorted by product name unless the query says otherwise.
   */
  entriesPage(bookId: string | null, pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmPricebookEntry>> {
    const filters = { ...(query.filters ?? {}), ...(bookId ? { PriceBookId: bookId } : {}) };
    return this.pages.page<any>('PricebookEntries', pageIndex, pageSize, { ...query, filters })
      .pipe(map(page => ({ items: page.items.map(entryFromServer), total: page.total })));
  }

  /** Price book entries of one book and/or one product (POST PricebookEntries/v1/all, filtered on the server). */
  entries(filter: { priceBookId?: string; productId?: string } = {}): Observable<CrmPricebookEntry[]> {
    const filters: Record<string, { value: string }> = {};
    if (filter.priceBookId) { filters['PriceBookId'] = { value: filter.priceBookId }; }
    if (filter.productId) { filters['ProductId'] = { value: filter.productId }; }
    return this.http.post<unknown>(getUrl('PricebookEntries') + 'all', { filters })
      .pipe(map(b => unwrapItems<any>(b).map(entryFromServer)));
  }

  /**
   * `useStandardPrice` asks the server to follow the product's standard price (it then sets the list price itself).
   * It refuses that for a book in another currency than the Standard Price Book.
   */
  createEntry(e: CrmPricebookEntry, useStandardPrice: boolean): Observable<CrmPricebookEntry> {
    return this.http.post<unknown>(getUrl('PricebookEntries'), {
      priceBookId: e.pricebookId, productId: e.productId, listPrice: e.listPrice, isActive: e.isActive, useStandardPrice,
    }).pipe(map(b => entryFromServer(unwrapEnvelope(b))));
  }

  /** A new price in the Standard Price Book reaches every entry following it: the server does that. */
  updateEntry(e: CrmPricebookEntry, useStandardPrice: boolean): Observable<CrmPricebookEntry> {
    return this.http.put<unknown>(getUrl('PricebookEntries'), {
      id: e.id, listPrice: e.listPrice, isActive: e.isActive, useStandardPrice,
    }).pipe(map(b => entryFromServer(unwrapEnvelope(b))));
  }

  deleteEntry(id: string): Observable<unknown> {
    return this.http.delete<unknown>(getUrl('PricebookEntries') + id).pipe(map(b => unwrapEnvelope(b)));
  }
}

// ── wire ↔ screen ────────────────────────────────────────────────────────────

function productToServer(p: CrmProduct): Record<string, unknown> {
  return {
    name: p.name,
    code: p.code ?? '',
    sku: p.sku ?? '',
    productFamily: p.family ?? '',
    description: p.description ?? '',
    isActive: p.active !== false,
  };
}

export function productFromServer(row: any): CrmProduct {
  return {
    id: row?.id ?? '',
    name: row?.name ?? '',
    code: row?.code ?? '',
    sku: row?.sku ?? '',
    family: row?.productFamily ?? '',
    description: row?.description ?? '',
    active: row?.isActive !== false,
  };
}

function pricebookToServer(pb: CrmPricebook): Record<string, unknown> {
  return {
    name: pb.name,
    description: pb.description ?? '',
    currency: pb.currency ?? '',
    validFrom: toIso(pb.validFrom),
    validTo: toIso(pb.validTo),
    isActive: pb.isActive !== false,
  };
}

export function pricebookFromServer(row: any): CrmPricebook {
  return {
    id: row?.id ?? '',
    name: row?.name ?? '',
    description: row?.description || undefined,
    currency: row?.currency || undefined,
    isActive: row?.isActive !== false,
    isStandard: !!row?.isStandard,
    validFrom: toLocalInput(row?.validFrom),
    validTo: toLocalInput(row?.validTo),
  };
}

export function entryFromServer(row: any): CrmPricebookEntry {
  return {
    id: row?.id ?? '',
    pricebookId: row?.priceBookId ?? '',
    productId: row?.productId ?? '',
    productName: row?.productName ?? '',
    productCode: row?.productCode ?? '',
    listPrice: Number(row?.listPrice ?? 0),
    isActive: row?.isActive !== false,
    useStandardPrice: !!row?.useStandardPrice,
  };
}

/** The form's local "2026-10-07T09:00" (or a Date) to UTC ISO for the server; empty stays null. */
function toIso(value: string | Date | null | undefined): string | null {
  if (!value) { return null; }
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * A server timestamp — an ISO string, or `{ seconds, nanos }` if the gateway passes the
 * protobuf shape through — to the local "YYYY-MM-DDTHH:mm" a datetime-local input shows.
 */
function toLocalInput(value: any): string | null {
  if (!value) { return null; }
  const d = typeof value === 'object' && 'seconds' in value ? new Date(Number(value.seconds) * 1000) : new Date(value);
  if (isNaN(d.getTime())) { return null; }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
