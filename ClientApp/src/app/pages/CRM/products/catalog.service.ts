import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { EMPTY, Observable, expand, forkJoin, from, map, mergeMap, of, reduce, shareReplay, switchMap, tap, catchError } from 'rxjs';

import { describeApiError } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';
import type { CrmPricebook, CrmPricebookEntry, CrmProduct } from '../leads/crm-data.service';
import { ServerPage, ServerPageQuery } from '../shared/server-paging';
import { ProductCatalogApiService } from './product-catalog-api.service';

/** A tenant has a handful of price books: one page this size is all of them. */
const BOOKS_PAGE = 500;
/** Ids sent in one `in` filter: a page of a list never has more. */
const IDS_PER_REQUEST = 200;
/** Entries read per request while a book is cloned, and how many are written at once. */
const CLONE_PAGE = 500;
const CLONE_WRITES_AT_ONCE = 4;

/** What a new product is made of; its id and dates are the server's. */
export interface NewCatalogProduct {
  name: string;
  code: string;
  sku: string;
  family: string;
  description: string;
  active: boolean;
}

/** A product the server created, with its Standard Price Book entry when a standard price was given and saved. */
export interface CreatedCatalogProduct {
  product: CrmProduct;
  standardEntry: CrmPricebookEntry | null;
  /** Why the standard price was not saved (the product was), or '' when it was or none was given. */
  standardPriceError: string;
}

/** What a clone made: the new book, and how many of the source's entries were copied into it or refused. */
export interface ClonedPricebook {
  book: CrmPricebook;
  copied: number;
  failed: number;
}

/**
 * Whether entries of `book` may inherit the standard price (Use Standard Price): a custom book in the Standard
 * Price Book's currency, as the server allows it. There are no exchange rates: a USD standard price is never an EUR
 * list price (a book naming no currency is let through).
 */
export function canInheritStandardPrice(book: CrmPricebook | null | undefined, standard: CrmPricebook | null | undefined): boolean {
  if (!book || book.isStandard) { return false; }
  return !book.currency || !standard?.currency || book.currency === standard.currency;
}

/**
 * What a deal's Add Product may sell from its price book: the book active, the entry active (a product with no
 * entry in the book is not priced there, so it is not offered), the product active, and a price of 0 or more.
 * One per product, by name. A line item already sold stays as it is whatever this says.
 */
export function sellableEntries(entries: CrmPricebookEntry[], pricebookId: string, products: { id: string; active?: boolean }[],
  books: { id: string; isActive?: boolean }[]): CrmPricebookEntry[] {
  const book = books.find(b => b.id === pricebookId);
  if (book && book.isActive === false) { return []; }
  const active = new Set(products.filter(p => p.active !== false).map(p => p.id));
  const seen = new Set<string>();
  return entries
    .filter(e => e.pricebookId === pricebookId && e.isActive && active.has(e.productId)
      && Number.isFinite(Number(e.listPrice)) && Number(e.listPrice) >= 0)
    .filter(e => !seen.has(e.productId) && !!seen.add(e.productId))
    .sort((a, b) => (a.productName || '').localeCompare(b.productName || ''));
}

/**
 * The server's reason for a refused or failed catalogue call, in words: the envelope's errors, its detail or title,
 * else describeApiError (which says when the server could not be reached).
 */
export function catalogErrorText(err: unknown, fallback = 'The server did not answer.'): string {
  const e = err as { error?: { errors?: unknown; detail?: string; title?: string } } | null;
  const errors = e?.error?.errors;
  if (errors && typeof errors === 'object') {
    const named = Object.entries(errors as Record<string, unknown>).filter(([key]) => key !== 'rootCause').map(([, v]) => v);
    const messages = (named.length ? named : Object.values(errors as Record<string, unknown>))
      .map(v => (Array.isArray(v) ? v.join(' ') : String(v ?? '')).trim()).filter(Boolean);
    if (messages.length) { return [...new Set(messages)].join(' '); }
  }
  if (e?.error?.detail || e?.error?.title) { return String(e.error.detail || e.error.title); }
  if (err instanceof HttpErrorResponse) { return describeApiError(err); }
  return err instanceof Error && err.message ? err.message : fallback;
}

/** `ids` without blanks or repeats, in groups small enough for one `in` filter each. */
export function idGroups(ids: (string | null | undefined)[]): string[][] {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  const groups: string[][] = [];
  for (let i = 0; i < unique.length; i += IDS_PER_REQUEST) { groups.push(unique.slice(i, i + IDS_PER_REQUEST)); }
  return groups;
}

/** A page large enough for every id of a group (the server serves 10 for a page of 5 or fewer). */
export function pageFor(ids: string[]): number {
  return Math.max(ids.length, 6);
}

/**
 * Products, price books and price book entries, read from the server when a screen needs them and written to it
 * directly. Nothing is kept on the device: the only memory is the price books list (a tenant has a few, and every
 * screen naming a book reads it) and the entries already looked up by id for the lines that name only their entry.
 * A failed read is not kept, so the next screen asks again. Errors carry the server's reason (catalogErrorText).
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {

  constructor(private api: ProductCatalogApiService) { }

  // ── price books ────────────────────────────────────────────────────────────

  private books$?: Observable<CrmPricebook[]>;
  private lastBooks: CrmPricebook[] = [];

  /**
   * Every price book, the Standard one first, then by name. Read once and shared until a book is written here
   * (or refreshPricebooks); a failed read is not kept.
   */
  pricebooks(): Observable<CrmPricebook[]> {
    if (!this.books$) {
      this.books$ = this.api.pricebooksPage(1, BOOKS_PAGE, { sort: { field: 'Name', dir: 'asc' } }).pipe(
        map(page => page.items.filter(b => !!b.id)
          .sort((a, b) => Number(b.isStandard) - Number(a.isStandard) || (a.name || '').localeCompare(b.name || ''))),
        tap({
          next: books => { this.lastBooks = books; },
          error: () => { this.books$ = undefined; },
        }),
        shareReplay(1),
      );
    }
    return this.books$;
  }

  /** The price books as last read, for naming a book where nothing can wait for the server; [] before the first read. */
  knownPricebooks(): CrmPricebook[] {
    return this.lastBooks;
  }

  /** Reads the price books again the next time they are asked for. */
  refreshPricebooks(): void {
    this.books$ = undefined;
  }

  activePricebooks(): Observable<CrmPricebook[]> {
    return this.pricebooks().pipe(map(books => books.filter(b => b.isActive)));
  }

  pricebook(id: string | null | undefined): Observable<CrmPricebook | null> {
    if (!id) { return of(null); }
    return this.pricebooks().pipe(map(books => books.find(b => b.id === id) ?? null));
  }

  standardPricebook(): Observable<CrmPricebook | null> {
    return this.pricebooks().pipe(map(books => books.find(b => b.isStandard) ?? null));
  }

  /** Whether entries of this book may follow the standard price (see canInheritStandardPrice). */
  canInheritStandardPrice(bookId: string): Observable<boolean> {
    return this.pricebooks().pipe(map(books =>
      canInheritStandardPrice(books.find(b => b.id === bookId), books.find(b => b.isStandard))));
  }

  /** A new custom book: there is one Standard Price Book, which the server made, never this form. */
  createPricebook(pb: Omit<CrmPricebook, 'id' | 'isStandard'>): Observable<CrmPricebook> {
    return this.api.createPricebook({ ...pb, id: '', isStandard: false }).pipe(tap(() => this.refreshPricebooks()));
  }

  updatePricebook(pb: CrmPricebook): Observable<CrmPricebook> {
    // The Standard Price Book stays active: every other book inherits its prices.
    return this.api.updatePricebook({ ...pb, isActive: pb.isStandard ? true : pb.isActive }).pipe(tap(() => this.refreshPricebooks()));
  }

  setPricebookActive(pb: CrmPricebook, isActive: boolean): Observable<CrmPricebook> {
    return this.updatePricebook({ ...pb, isActive });
  }

  /** Deletes a custom book; the server drops its entries with it. */
  deletePricebook(id: string): Observable<void> {
    return this.api.deletePricebook(id).pipe(map(() => undefined), tap(() => this.refreshPricebooks()));
  }

  /**
   * Clone with its products: a custom book named "<name> (Copy)" with the same currency, dates and description, then
   * each of the source's entries created in it on the server, at the same list price (following the standard price
   * where the source's entry did). A clone of the Standard Price Book is a custom one. The source's entries are read a
   * page at a time; one the server refuses is counted, not retried.
   */
  clonePricebook(source: CrmPricebook): Observable<ClonedPricebook> {
    return this.createPricebook({
      name: `${source.name} (Copy)`, description: source.description, currency: source.currency,
      validFrom: source.validFrom ?? null, validTo: source.validTo ?? null, isActive: source.isActive,
    }).pipe(
      switchMap(book => {
        const read = (pageIndex: number) => this.api.entriesPage(source.id, pageIndex, CLONE_PAGE).pipe(map(page => ({ pageIndex, page })));
        return read(1).pipe(
          expand(({ pageIndex, page }) => page.items.length && pageIndex * CLONE_PAGE < page.total ? read(pageIndex + 1) : EMPTY),
          mergeMap(({ page }) => from(page.items)),
          mergeMap(e => this.api.createEntry({ ...e, id: '', pricebookId: book.id },
            !source.isStandard && !!e.useStandardPrice).pipe(map(() => true), catchError(() => of(false))), CLONE_WRITES_AT_ONCE),
          reduce((result, ok) => ok ? { ...result, copied: result.copied + 1 } : { ...result, failed: result.failed + 1 },
            { book, copied: 0, failed: 0 } as ClonedPricebook),
        );
      }),
    );
  }

  // ── products ───────────────────────────────────────────────────────────────

  /** One product by id; null when the server has none. */
  product(id: string): Observable<CrmProduct | null> {
    return this.api.product(id);
  }

  productsPage(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmProduct>> {
    return this.api.productsPage(pageIndex, pageSize, query);
  }

  /** The products with these ids (a page's), by id. */
  productsByIds(ids: (string | null | undefined)[]): Observable<Map<string, CrmProduct>> {
    const groups = idGroups(ids);
    if (!groups.length) { return of(new Map()); }
    return forkJoin(groups.map(group => this.api.productsPage(1, pageFor(group), { filters: { Id: { value: group.join(','), op: 'in' } } })))
      .pipe(map(pages => new Map(pages.flatMap(p => p.items).map(p => [p.id, p] as [string, CrmProduct]))));
  }

  /** Whether another product already has this code (codes are unique), asked of the server. */
  isCodeTaken(code: string, exceptId?: string): Observable<boolean> {
    const wanted = (code || '').trim();
    if (!wanted) { return of(false); }
    return this.api.productsPage(1, 10, { filters: { Code: wanted } }).pipe(
      map(page => page.items.some(p => p.id !== exceptId && (p.code || '').trim().toLowerCase() === wanted.toLowerCase())));
  }

  /**
   * Creates the product on the server and, when a standard price is given, its Standard Price Book entry: a product
   * without one cannot be sold. The product stays made when the entry is refused; the answer says why it was.
   */
  createProduct(input: NewCatalogProduct, standardPrice?: number | null): Observable<CreatedCatalogProduct> {
    return this.api.createProduct({ ...input, id: '' }).pipe(
      switchMap(product => {
        if (standardPrice == null || String(standardPrice) === '') { return of({ product, standardEntry: null, standardPriceError: '' }); }
        return this.standardPricebook().pipe(
          switchMap(standard => !standard
            ? of({ product, standardEntry: null, standardPriceError: 'There is no Standard Price Book.' })
            : this.addEntry(standard.id, product.id, Number(standardPrice)).pipe(
              map(standardEntry => ({ product, standardEntry, standardPriceError: '' })))),
          catchError(err => of({ product, standardEntry: null, standardPriceError: catalogErrorText(err) })),
        );
      }),
    );
  }

  updateProduct(product: CrmProduct): Observable<CrmProduct> {
    return this.api.updateProduct(product);
  }

  /** Reads the product, then saves it with the new active flag (the server's update takes the whole product). */
  setProductActive(id: string, isActive: boolean): Observable<CrmProduct> {
    return this.api.product(id).pipe(switchMap(product => {
      if (!product) { throw new Error('That product is no longer on the server.'); }
      return this.api.updateProduct({ ...product, active: isActive });
    }));
  }

  /** Deletes a product; the server refuses one in a price book (deactivate it instead), with its reason. */
  deleteProduct(id: string): Observable<void> {
    return this.api.deleteProduct(id).pipe(map(() => undefined));
  }

  // ── entries ────────────────────────────────────────────────────────────────

  /** Entries already read by id, for the lines (a deal's, a quote's, an order's) that name only their entry. */
  private readonly entryCache = new Map<string, CrmPricebookEntry>();

  /** One page of a book's entries, searched by product name or code, filtered on the entry's fields. */
  entriesPage(bookId: string, pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmPricebookEntry>> {
    return this.api.entriesPage(bookId, pageIndex, pageSize, query);
  }

  /** How many entries a book has (that match the filters), without their rows. */
  entryCount(bookId: string, query: ServerPageQuery = {}): Observable<number> {
    return this.api.entriesPage(bookId, 1, 6, query).pipe(map(page => page.total));
  }

  /** Every entry of one product: a product is in a few books. */
  entriesForProduct(productId: string): Observable<CrmPricebookEntry[]> {
    return this.api.entries({ productId });
  }

  /** The entries with these ids, as the server holds them now. */
  entriesByIds(ids: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    const groups = idGroups(ids);
    if (!groups.length) { return of([]); }
    return forkJoin(groups.map(group =>
      this.api.entriesPage(null, 1, pageFor(group), { filters: { Id: { value: group.join(','), op: 'in' } } })))
      .pipe(
        map(pages => pages.flatMap(p => p.items)),
        tap(entries => entries.forEach(e => this.entryCache.set(e.id, e))),
      );
  }

  /**
   * The entries a list of lines names, by id: those already read come from memory, the rest from the server in one
   * request. For the product of a line the server names only through its entry; a failed read gives what is known.
   */
  entryLookup(ids: (string | null | undefined)[]): Observable<Map<string, CrmPricebookEntry>> {
    const unknown = [...new Set(ids.filter((id): id is string => !!id && GUID_PATTERN.test(id) && !this.entryCache.has(id)))];
    const known = () => new Map([...this.entryCache.entries()]);
    if (!unknown.length) { return of(known()); }
    return this.entriesByIds(unknown).pipe(map(known), catchError(() => of(known())));
  }

  /**
   * One page of what a deal can sell from a book (sellableEntries): its active entries, searched, then those whose
   * product is active (the page's products are read by id). An inactive book sells nothing. The total is the
   * server's count of the book's active entries that match.
   */
  sellableEntriesPage(bookId: string, pageIndex: number, pageSize: number, search = ''): Observable<ServerPage<CrmPricebookEntry>> {
    return this.pricebook(bookId).pipe(
      switchMap(book => book && !book.isActive ? of({ items: [], total: 0 })
        : this.api.entriesPage(bookId, pageIndex, pageSize, { search, filters: { IsActive: 'true' } }).pipe(
          switchMap(page => this.productsByIds(page.items.map(e => e.productId)).pipe(
            map(products => ({
              items: sellableEntries(page.items, bookId, [...products.values()], book ? [book] : []),
              total: page.total,
            })))))),
    );
  }

  /** What a book sells of these products (a deal's few), by the same rules as sellableEntriesPage. */
  sellableEntriesForProducts(bookId: string, productIds: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    const groups = idGroups(productIds);
    if (!groups.length || !bookId) { return of([]); }
    return this.pricebook(bookId).pipe(
      switchMap(book => book && !book.isActive ? of([] as CrmPricebookEntry[])
        : forkJoin(groups.map(group => this.api.entriesPage(bookId, 1, pageFor(group),
          { filters: { IsActive: 'true', ProductId: { value: group.join(','), op: 'in' } } }))).pipe(
          map(pages => pages.flatMap(p => p.items)),
          switchMap(entries => this.productsByIds(entries.map(e => e.productId)).pipe(
            map(products => sellableEntries(entries, bookId, [...products.values()], book ? [book] : [])))))),
    );
  }

  /** Which of these entries a deal can sell from the book (sellableEntries), as the server holds them now. */
  sellableEntriesByIds(bookId: string, entryIds: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    if (!idGroups(entryIds).length) { return of([]); }
    return this.pricebook(bookId).pipe(
      switchMap(book => book && !book.isActive ? of([] as CrmPricebookEntry[])
        : this.entriesByIds(entryIds).pipe(
          switchMap(entries => this.productsByIds(entries.map(e => e.productId)).pipe(
            map(products => sellableEntries(entries, bookId, [...products.values()], book ? [book] : []))))),
      ),
    );
  }

  /**
   * The standard price of each of these products, by product id: its price in the Standard Price Book. None in
   * another currency than that book's (there are no exchange rates), so a target currency that differs gives none.
   */
  standardPrices(productIds: (string | null | undefined)[], targetCurrency?: string | null): Observable<Map<string, number>> {
    const groups = idGroups(productIds);
    if (!groups.length) { return of(new Map()); }
    return this.standardPricebook().pipe(switchMap(standard => {
      if (!standard || (targetCurrency && standard.currency && targetCurrency !== standard.currency)) {
        return of(new Map<string, number>());
      }
      return forkJoin(groups.map(group => this.api.entriesPage(standard.id, 1, pageFor(group),
        { filters: { ProductId: { value: group.join(','), op: 'in' } } }))).pipe(
        map(pages => new Map(pages.flatMap(p => p.items).map(e => [e.productId, e.listPrice] as [string, number]))));
    }));
  }

  /**
   * Adds a product to a book on the server, which checks the rest: a custom book takes a product only once it has a
   * standard price, once per book, and follows the standard price only in the Standard book's currency.
   */
  addEntry(bookId: string, productId: string, listPrice: number, options: { isActive?: boolean; useStandardPrice?: boolean } = {}): Observable<CrmPricebookEntry> {
    const entry: CrmPricebookEntry = {
      id: '', pricebookId: bookId, productId, productName: '', productCode: '', listPrice: Number(listPrice) || 0,
      isActive: options.isActive !== false, useStandardPrice: !!options.useStandardPrice,
    };
    return this.api.createEntry(entry, !!options.useStandardPrice).pipe(tap(saved => this.entryCache.set(saved.id, saved)));
  }

  /**
   * Saves an entry's price, active flag or Use Standard Price. On, the server sets the standard price and keeps it in
   * step; off, the entry keeps the price it has as its own. A new price in the Standard book reaches every entry
   * following it (the server does that).
   */
  updateEntry(entry: CrmPricebookEntry, changes: { listPrice?: number; isActive?: boolean; useStandardPrice?: boolean }): Observable<CrmPricebookEntry> {
    const next: CrmPricebookEntry = {
      ...entry,
      ...(changes.listPrice !== undefined ? { listPrice: Number(changes.listPrice) || 0 } : {}),
      ...(changes.isActive !== undefined ? { isActive: changes.isActive } : {}),
      ...(changes.useStandardPrice !== undefined ? { useStandardPrice: changes.useStandardPrice } : {}),
    };
    return this.api.updateEntry(next, !!next.useStandardPrice).pipe(
      // The answer may leave out the product's name; the entry had it.
      map(saved => ({ ...saved, productName: saved.productName || entry.productName, productCode: saved.productCode || entry.productCode })),
      tap(saved => this.entryCache.set(saved.id, saved)),
    );
  }

  /** Takes the product out of the book; the product itself stays. */
  deleteEntry(id: string): Observable<void> {
    return this.api.deleteEntry(id).pipe(map(() => undefined), tap(() => this.entryCache.delete(id)));
  }
}
