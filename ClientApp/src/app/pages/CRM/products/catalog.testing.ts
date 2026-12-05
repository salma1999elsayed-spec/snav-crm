import { Observable, of, throwError } from 'rxjs';

import type { CrmPricebook, CrmPricebookEntry, CrmProduct } from '../leads/crm-data.service';
import { ServerPage, ServerPageQuery, pageOfRows } from '../shared/server-paging';
import {
  CatalogService, ClonedPricebook, CreatedCatalogProduct, NewCatalogProduct, canInheritStandardPrice, sellableEntries,
} from './catalog.service';

/**
 * For specs: a CatalogService that answers at once from the catalogue below (or one a spec gives it), as the server
 * would for these reads and writes. The app reads the catalogue from the server; the specs of the screens and
 * services that sell from it (opportunities, quotes, orders) were written against these records.
 */
export interface CatalogTestData {
  pricebooks: CrmPricebook[];
  entries: CrmPricebookEntry[];
  products: CrmProduct[];
}

export function catalogTestData(): CatalogTestData {
  const entry = (id: string, pricebookId: string, productId: string, productName: string, productCode: string, listPrice: number): CrmPricebookEntry =>
    ({ id, pricebookId, productId, productName, productCode, listPrice, isActive: true, useStandardPrice: false });
  return {
    pricebooks: [
      { id: 'pb-standard', name: 'Standard Price Book', description: 'Default price book', isActive: true, isStandard: true, currency: 'USD' },
      { id: 'pb-egypt-2025', name: 'Egypt — EGP 2025', description: 'Egyptian market pricing', isActive: true, isStandard: false, currency: 'EGP' },
      { id: 'pb-gulf-premium', name: 'Gulf — Premium Tier', description: 'Premium pricing for GCC', isActive: true, isStandard: false, currency: 'USD' },
      { id: 'pb-reseller-discount', name: 'Reseller Discount', description: '20% off list price for partners', isActive: false, isStandard: false, currency: 'USD' },
    ],
    entries: [
      entry('pbe-1', 'pb-standard', 'prod-1', 'CRM Enterprise License', 'CRM-ENT-001', 50000),
      entry('pbe-2', 'pb-standard', 'prod-2', 'CRM Professional License', 'CRM-PRO-001', 25000),
      entry('pbe-3', 'pb-standard', 'prod-3', 'Implementation Services', 'SVC-IMP-001', 15000),
      entry('pbe-4', 'pb-standard', 'prod-4', 'Training Package — Basic', 'TRN-BAS-001', 2000),
      entry('pbe-5', 'pb-standard', 'prod-5', 'Training Package — Advanced', 'TRN-ADV-001', 4500),
      entry('pbe-6', 'pb-standard', 'prod-6', 'Annual Support Contract', 'SUP-ANN-001', 8000),
      entry('pbe-7', 'pb-egypt-2025', 'prod-1', 'CRM Enterprise License', 'CRM-ENT-001', 800000),
      entry('pbe-8', 'pb-egypt-2025', 'prod-2', 'CRM Professional License', 'CRM-PRO-001', 400000),
      entry('pbe-9', 'pb-egypt-2025', 'prod-3', 'Implementation Services', 'SVC-IMP-001', 250000),
      entry('pbe-10', 'pb-egypt-2025', 'prod-4', 'Training Package — Basic', 'TRN-BAS-001', 35000),
      entry('pbe-11', 'pb-egypt-2025', 'prod-5', 'Training Package — Advanced', 'TRN-ADV-001', 75000),
      entry('pbe-12', 'pb-gulf-premium', 'prod-1', 'CRM Enterprise License', 'CRM-ENT-001', 65000),
      entry('pbe-13', 'pb-gulf-premium', 'prod-2', 'CRM Professional License', 'CRM-PRO-001', 32000),
      entry('pbe-14', 'pb-gulf-premium', 'prod-3', 'Implementation Services', 'SVC-IMP-001', 20000),
      entry('pbe-15', 'pb-reseller-discount', 'prod-1', 'CRM Enterprise License', 'CRM-ENT-001', 40000),
      entry('pbe-16', 'pb-reseller-discount', 'prod-2', 'CRM Professional License', 'CRM-PRO-001', 20000),
      entry('pbe-17', 'pb-reseller-discount', 'prod-3', 'Implementation Services', 'SVC-IMP-001', 12000),
      entry('pbe-18', 'pb-reseller-discount', 'prod-4', 'Training Package — Basic', 'TRN-BAS-001', 1600),
      entry('pbe-19', 'pb-reseller-discount', 'prod-5', 'Training Package — Advanced', 'TRN-ADV-001', 3600),
    ],
    products: [
      { id: 'prod-1', name: 'CRM Enterprise License', code: 'CRM-ENT-001', sku: 'SKU-001', description: 'Full CRM suite', family: 'Software', active: true },
      { id: 'prod-2', name: 'CRM Professional License', code: 'CRM-PRO-001', sku: 'SKU-002', description: 'Professional CRM', family: 'Software', active: true },
      { id: 'prod-3', name: 'Implementation Services', code: 'SVC-IMP-001', sku: 'SKU-003', description: 'On-site implementation', family: 'Services', active: true },
      { id: 'prod-4', name: 'Training Package — Basic', code: 'TRN-BAS-001', sku: 'SKU-004', description: '2-day training', family: 'Training', active: true },
      { id: 'prod-5', name: 'Training Package — Advanced', code: 'TRN-ADV-001', sku: 'SKU-005', description: '5-day advanced training', family: 'Training', active: true },
      { id: 'prod-6', name: 'Annual Support Contract', code: 'SUP-ANN-001', sku: 'SKU-006', description: '24/7 support', family: 'Support', active: true },
    ],
  };
}

/** The server's refusal, in the shape the screens read its reason from. */
function refused(detail: string): Observable<never> {
  return throwError(() => ({ status: 400, error: { detail } }));
}

let nextId = 0;

export class CatalogStub {
  constructor(public data: CatalogTestData = catalogTestData()) { }

  private newId(prefix: string): string {
    nextId += 1;
    return `${prefix}-test-${nextId}`;
  }

  private standard(): CrmPricebook | null {
    return this.data.pricebooks.find(b => b.isStandard) ?? null;
  }

  private entriesQuery(rows: CrmPricebookEntry[], pageIndex: number, pageSize: number, query: ServerPageQuery): ServerPage<CrmPricebookEntry> {
    return pageOfRows<CrmPricebookEntry>(rows.map(e => ({ ...e, priceBookId: e.pricebookId })), pageIndex, pageSize,
      { ...query, sort: query.sort ?? { field: 'ProductName', dir: 'asc' } }, ['productName', 'productCode']);
  }

  // ── price books ──

  pricebooks(): Observable<CrmPricebook[]> { return of(this.data.pricebooks.map(b => ({ ...b }))); }
  knownPricebooks(): CrmPricebook[] { return this.data.pricebooks.map(b => ({ ...b })); }
  refreshPricebooks(): void { }
  activePricebooks(): Observable<CrmPricebook[]> { return of(this.data.pricebooks.filter(b => b.isActive).map(b => ({ ...b }))); }
  pricebook(id: string | null | undefined): Observable<CrmPricebook | null> {
    const book = this.data.pricebooks.find(b => b.id === id);
    return of(book ? { ...book } : null);
  }
  standardPricebook(): Observable<CrmPricebook | null> { return of(this.standard()); }
  canInheritStandardPrice(bookId: string): Observable<boolean> {
    return of(canInheritStandardPrice(this.data.pricebooks.find(b => b.id === bookId), this.standard()));
  }
  createPricebook(pb: Omit<CrmPricebook, 'id' | 'isStandard'>): Observable<CrmPricebook> {
    const book: CrmPricebook = { ...pb, id: this.newId('pb'), isStandard: false };
    this.data.pricebooks = [...this.data.pricebooks, book];
    return of({ ...book });
  }
  updatePricebook(pb: CrmPricebook): Observable<CrmPricebook> {
    this.data.pricebooks = this.data.pricebooks.map(b => b.id === pb.id ? { ...pb } : b);
    return of({ ...pb });
  }
  setPricebookActive(pb: CrmPricebook, isActive: boolean): Observable<CrmPricebook> { return this.updatePricebook({ ...pb, isActive }); }
  deletePricebook(id: string): Observable<void> {
    this.data.pricebooks = this.data.pricebooks.filter(b => b.id !== id);
    this.data.entries = this.data.entries.filter(e => e.pricebookId !== id);
    return of(undefined);
  }
  clonePricebook(source: CrmPricebook): Observable<ClonedPricebook> {
    let book!: CrmPricebook;
    this.createPricebook({ ...source, name: `${source.name} (Copy)` }).subscribe(b => book = b);
    const copies = this.data.entries.filter(e => e.pricebookId === source.id)
      .map(e => ({ ...e, id: this.newId('pbe'), pricebookId: book.id, useStandardPrice: !source.isStandard && !!e.useStandardPrice }));
    this.data.entries = [...this.data.entries, ...copies];
    return of({ book, copied: copies.length, failed: 0 });
  }

  // ── products ──

  product(id: string): Observable<CrmProduct | null> {
    const p = this.data.products.find(x => x.id === id);
    return of(p ? { ...p } : null);
  }
  productsPage(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmProduct>> {
    // Priced is no field of a product: with or without an active entry in the Standard Price Book, as the server has it.
    const { Priced, CatalogId, CategoryId, ...filters } = query.filters ?? {};
    const pricedValue = typeof Priced === 'string' ? Priced : Priced?.value;
    const standard = this.standard();
    const priced = new Set(this.data.entries.filter(e => e.pricebookId === standard?.id && e.isActive).map(e => e.productId));
    const rows = this.data.products
      .filter(p => !pricedValue || priced.has(p.id) === (pricedValue === 'true'))
      .map(p => ({ ...p, isActive: p.active, productFamily: p.family }));
    const page = pageOfRows<any>(rows, pageIndex, pageSize, { ...query, filters }, ['name', 'code', 'sku', 'family']);
    return of({ items: page.items.map(({ isActive, productFamily, ...p }) => p as CrmProduct), total: page.total });
  }
  productsByIds(ids: (string | null | undefined)[]): Observable<Map<string, CrmProduct>> {
    const wanted = new Set(ids);
    return of(new Map(this.data.products.filter(p => wanted.has(p.id)).map(p => [p.id, { ...p }] as [string, CrmProduct])));
  }
  isCodeTaken(code: string, exceptId?: string): Observable<boolean> {
    const wanted = (code || '').trim().toLowerCase();
    return of(this.data.products.some(p => p.id !== exceptId && (p.code || '').trim().toLowerCase() === wanted));
  }
  createProduct(input: NewCatalogProduct, standardPrice?: number | null): Observable<CreatedCatalogProduct> {
    const product: CrmProduct = { ...input, id: this.newId('prod') };
    this.data.products = [...this.data.products, product];
    const standard = this.standard();
    let standardEntry: CrmPricebookEntry | null = null;
    if (standardPrice != null && standard) {
      this.addEntry(standard.id, product.id, Number(standardPrice)).subscribe(e => standardEntry = e);
    }
    return of({ product: { ...product }, standardEntry, standardPriceError: '' });
  }
  updateProduct(product: CrmProduct): Observable<CrmProduct> {
    this.data.products = this.data.products.map(p => p.id === product.id ? { ...product } : p);
    return of({ ...product });
  }
  setProductActive(id: string, isActive: boolean): Observable<CrmProduct> {
    const p = this.data.products.find(x => x.id === id);
    return p ? this.updateProduct({ ...p, active: isActive }) : refused('That product is no longer on the server.');
  }
  deleteProduct(id: string): Observable<void> {
    if (this.data.entries.some(e => e.productId === id)) {
      return refused('Product is linked to one or more Price Books and cannot be deleted. Deactivate it instead.');
    }
    this.data.products = this.data.products.filter(p => p.id !== id);
    return of(undefined);
  }

  // ── entries ──

  entriesPage(bookId: string, pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmPricebookEntry>> {
    return of(this.entriesQuery(this.data.entries.filter(e => e.pricebookId === bookId), pageIndex, pageSize, query));
  }
  entryCount(bookId: string, query: ServerPageQuery = {}): Observable<number> {
    return of(this.entriesQuery(this.data.entries.filter(e => e.pricebookId === bookId), 1, 1, query).total);
  }
  entriesForProduct(productId: string): Observable<CrmPricebookEntry[]> {
    return of(this.data.entries.filter(e => e.productId === productId).map(e => ({ ...e })));
  }
  entriesByIds(ids: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    const wanted = new Set(ids);
    return of(this.data.entries.filter(e => wanted.has(e.id)).map(e => ({ ...e })));
  }
  entryLookup(ids: (string | null | undefined)[]): Observable<Map<string, CrmPricebookEntry>> {
    const wanted = new Set(ids);
    return of(new Map(this.data.entries.filter(e => wanted.has(e.id)).map(e => [e.id, { ...e }] as [string, CrmPricebookEntry])));
  }
  sellableEntriesPage(bookId: string, pageIndex: number, pageSize: number, search = ''): Observable<ServerPage<CrmPricebookEntry>> {
    const all = sellableEntries(this.data.entries, bookId, this.data.products, this.data.pricebooks);
    return of(this.entriesQuery(all, pageIndex, pageSize, { search }));
  }
  sellableEntriesForProducts(bookId: string, productIds: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    const wanted = new Set(productIds);
    return of(sellableEntries(this.data.entries, bookId, this.data.products, this.data.pricebooks)
      .filter(e => wanted.has(e.productId)));
  }
  sellableEntriesByIds(bookId: string, entryIds: (string | null | undefined)[]): Observable<CrmPricebookEntry[]> {
    const wanted = new Set(entryIds);
    return of(sellableEntries(this.data.entries.filter(e => wanted.has(e.id)), bookId, this.data.products, this.data.pricebooks));
  }
  standardPrices(productIds: (string | null | undefined)[], targetCurrency?: string | null): Observable<Map<string, number>> {
    const standard = this.standard();
    if (!standard || (targetCurrency && standard.currency && targetCurrency !== standard.currency)) { return of(new Map()); }
    const wanted = new Set(productIds);
    return of(new Map(this.data.entries.filter(e => e.pricebookId === standard.id && wanted.has(e.productId))
      .map(e => [e.productId, e.listPrice] as [string, number])));
  }
  addEntry(bookId: string, productId: string, listPrice: number, options: { isActive?: boolean; useStandardPrice?: boolean } = {}): Observable<CrmPricebookEntry> {
    const book = this.data.pricebooks.find(b => b.id === bookId);
    const product = this.data.products.find(p => p.id === productId);
    if (!book || !product) { return refused('There is no such price book or product.'); }
    if (this.data.entries.some(e => e.pricebookId === bookId && e.productId === productId)) {
      return refused('This product is already in this price book.');
    }
    const standard = this.standard();
    const standardPrice = this.data.entries.find(e => e.pricebookId === standard?.id && e.productId === productId)?.listPrice;
    if (!book.isStandard && standardPrice === undefined) {
      return refused('This product has no standard price yet. Add it to the Standard Price Book first.');
    }
    const follow = !!options.useStandardPrice && canInheritStandardPrice(book, standard);
    const entry: CrmPricebookEntry = {
      id: this.newId('pbe'), pricebookId: bookId, productId, productName: product.name, productCode: product.code,
      listPrice: follow ? standardPrice! : Number(listPrice) || 0, isActive: options.isActive !== false, useStandardPrice: follow,
    };
    this.data.entries = [...this.data.entries, entry];
    return of({ ...entry });
  }
  updateEntry(entry: CrmPricebookEntry, changes: { listPrice?: number; isActive?: boolean; useStandardPrice?: boolean }): Observable<CrmPricebookEntry> {
    const current = this.data.entries.find(e => e.id === entry.id);
    if (!current) { return refused('Not Found Record.'); }
    const next = { ...current, ...entry, ...changes };
    const standard = this.standard();
    if (next.useStandardPrice) {
      next.listPrice = this.data.entries.find(e => e.pricebookId === standard?.id && e.productId === next.productId)?.listPrice ?? next.listPrice;
    }
    this.data.entries = this.data.entries.map(e => e.id === next.id ? next : e);
    // A new standard price reaches every entry following it.
    if (next.pricebookId === standard?.id) {
      this.data.entries = this.data.entries.map(e => e.productId === next.productId && e.useStandardPrice ? { ...e, listPrice: next.listPrice } : e);
    }
    return of({ ...next });
  }
  deleteEntry(id: string): Observable<void> {
    this.data.entries = this.data.entries.filter(e => e.id !== id);
    return of(undefined);
  }
}

/** A catalogue stub, typed as the service it stands in for. */
export function catalogStub(data?: CatalogTestData): CatalogStub & CatalogService {
  return new CatalogStub(data) as unknown as CatalogStub & CatalogService;
}

/** The provider for a spec's TestBed; pass the stub to reach its records. */
export function provideCatalogStub(stub: CatalogStub = new CatalogStub()) {
  return { provide: CatalogService, useValue: stub };
}
