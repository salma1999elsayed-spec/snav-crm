import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';

import { CatalogService, canInheritStandardPrice, catalogErrorText, sellableEntries } from './catalog.service';

describe('CatalogService', () => {
  let catalog: CatalogService;
  let http: HttpTestingController;
  const STD = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
  const EGP = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2';
  const OFF = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
  const BOOKS = [
    { id: EGP, name: 'Egypt', currency: 'EGP', isActive: true, isStandard: false },
    { id: STD, name: 'Standard Price Book', currency: 'USD', isActive: true, isStandard: true },
    { id: OFF, name: 'Old', currency: 'USD', isActive: false, isStandard: false },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    catalog = TestBed.inject(CatalogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const page = (items: any[], total = items.length) => ({ status: 200, data: { items, pageInfo: { totalItems: total } } });
  const isPage = (entity: string) => (r: { method: string; url: string }) => r.method === 'POST' && r.url.endsWith(`/${entity}/v1/page`);
  const answerBooks = () => http.expectOne(isPage('PriceBooks')).flush(page(BOOKS));

  describe('price books', () => {
    it('reads them once, the Standard first, and shares them until one is written here', () => {
      let first: any[] = [], second: any[] = [];
      catalog.pricebooks().subscribe(b => first = b);
      catalog.pricebooks().subscribe(b => second = b);
      answerBooks();
      expect(first.map(b => b.name)).toEqual(['Standard Price Book', 'Egypt', 'Old']);
      expect(second).toBe(first);
      expect(catalog.knownPricebooks()).toBe(first);

      catalog.createPricebook({ name: 'KSA', currency: 'SAR', isActive: true }).subscribe();
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PriceBooks/v1/')).flush({ status: 200, data: { id: 'new', name: 'KSA' } });
      catalog.pricebooks().subscribe();
      http.expectOne(isPage('PriceBooks')).flush(page(BOOKS));
    });

    it('does not keep a failed read: the next screen asks again', () => {
      let failed = false;
      catalog.pricebooks().subscribe({ error: () => failed = true });
      http.expectOne(isPage('PriceBooks')).flush('down', { status: 502, statusText: 'Bad Gateway' });
      expect(failed).toBeTrue();
      catalog.pricebooks().subscribe();
      answerBooks();
    });

    it('keeps the Standard Price Book active when it is saved', () => {
      catalog.updatePricebook({ id: STD, name: 'Standard Price Book', isActive: false, isStandard: true }).subscribe();
      const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/PriceBooks/v1/'));
      expect(req.request.body.isActive).toBeTrue();
      req.flush({ status: 200, data: { id: STD } });
    });

    it('lets a custom book follow the standard price only in the Standard book\'s currency', () => {
      const std = BOOKS[1] as any;
      expect(canInheritStandardPrice({ ...BOOKS[0], currency: 'USD' } as any, std)).toBeTrue();
      expect(canInheritStandardPrice(BOOKS[0] as any, std)).toBeFalse();
      expect(canInheritStandardPrice(std, std)).toBeFalse();
      expect(canInheritStandardPrice({ ...BOOKS[0], currency: undefined } as any, std)).toBeTrue();
    });
  });

  describe('standard prices', () => {
    it('reads only the given products\' entries in the Standard Price Book', () => {
      let prices = new Map<string, number>();
      catalog.standardPrices(['p1', 'p2', 'p1', '']).subscribe(p => prices = p);
      answerBooks();
      const req = http.expectOne(isPage('PricebookEntries'));
      expect(req.request.body.filters).toEqual({ ProductId: { value: 'p1,p2', conOp: 3 }, PriceBookId: { value: STD, conOp: 0 } });
      req.flush(page([{ id: 'e1', priceBookId: STD, productId: 'p1', listPrice: 150 }]));
      expect([...prices.entries()]).toEqual([['p1', 150]]);
    });

    it('gives none in another currency than the Standard book\'s, without asking for entries', () => {
      let prices: Map<string, number> | undefined;
      catalog.standardPrices(['p1'], 'EGP').subscribe(p => prices = p);
      answerBooks();
      expect(prices!.size).toBe(0);
    });
  });

  describe('what a deal can sell', () => {
    it('reads one page of the book\'s active entries, then their products, and drops an inactive product', () => {
      let result: any;
      catalog.sellableEntriesPage(STD, 1, 50, 'lic').subscribe(r => result = r);
      answerBooks();
      const entries = http.expectOne(isPage('PricebookEntries'));
      expect(entries.request.body.search).toBe('lic');
      expect(entries.request.body.filters).toEqual(jasmine.objectContaining({ IsActive: { value: 'true', conOp: 0 }, PriceBookId: { value: STD, conOp: 0 } }));
      entries.flush(page([
        { id: 'e1', priceBookId: STD, productId: 'p1', productName: 'B licence', listPrice: 10, isActive: true },
        { id: 'e2', priceBookId: STD, productId: 'p2', productName: 'A licence', listPrice: 20, isActive: true },
      ], 2));
      const products = http.expectOne(isPage('Products'));
      expect(products.request.body.filters).toEqual({ Id: { value: 'p1,p2', conOp: 3 } });
      products.flush(page([{ id: 'p1', name: 'B', isActive: true }, { id: 'p2', name: 'A', isActive: false }]));
      expect(result.items.map((e: any) => e.id)).toEqual(['e1']);
      expect(result.total).toBe(2);
    });

    it('sells nothing from an inactive book, and asks for none of its entries', () => {
      let result: any;
      catalog.sellableEntriesPage(OFF, 1, 50).subscribe(r => result = r);
      answerBooks();
      expect(result).toEqual({ items: [], total: 0 });
    });

    it('offers only active, priced products of an active book, once each, by name', () => {
      const BOOK = 'b';
      const entry = (id: string, productId: string, over: any = {}) =>
        ({ id, pricebookId: BOOK, productId, productName: productId.slice(-1), productCode: '', listPrice: 10, isActive: true, useStandardPrice: false, ...over });
      const products = [{ id: 'pa', active: true }, { id: 'pb', active: true }, { id: 'pc', active: false }, { id: 'pd', active: true }];
      const entries = [
        entry('e1', 'pb'), entry('e2', 'pa'), entry('e3', 'pa'),   // the same product twice
        entry('e4', 'pc'),                                          // product inactive
        entry('e5', 'pd', { isActive: false }),                     // entry inactive
        entry('e6', 'pd', { pricebookId: 'other' }),
        entry('e7', 'pd', { listPrice: -1 }),
      ] as any[];
      expect(sellableEntries(entries, BOOK, products, [{ id: BOOK, isActive: true }]).map(e => e.productId)).toEqual(['pa', 'pb']);
      expect(sellableEntries(entries, BOOK, products, [{ id: BOOK, isActive: false }])).toEqual([]);
    });
  });

  it('reads the entries a list of lines names once, then from memory', () => {
    const ids = ['e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1', 'e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2'];
    let found = new Map<string, any>();
    catalog.entryLookup([...ids, ids[0]]).subscribe(m => found = m);
    const req = http.expectOne(isPage('PricebookEntries'));
    expect(req.request.body.filters).toEqual({ Id: { value: ids.join(','), conOp: 3 } });
    req.flush(page(ids.map((id, i) => ({ id, productId: `p${i}`, productName: `P${i}` }))));
    expect(found.get(ids[1])?.productId).toBe('p1');

    catalog.entryLookup(ids).subscribe(m => found = m);
    http.expectNone(isPage('PricebookEntries'));
    expect(found.get(ids[0])?.productName).toBe('P0');
  });

  describe('products', () => {
    const input = { name: 'Laptop', code: 'LT-1', sku: 'LT-1', family: 'Hardware', description: '', active: true };

    it('creates the product, then its Standard Price Book entry', () => {
      let created: any;
      catalog.createProduct(input, 150).subscribe(c => created = c);
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Products/v1/')).flush({ status: 200, data: { id: 'p9', name: 'Laptop' } });
      answerBooks();
      const entry = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/'));
      expect(entry.request.body).toEqual(jasmine.objectContaining({ priceBookId: STD, productId: 'p9', listPrice: 150, useStandardPrice: false }));
      entry.flush({ status: 200, data: { id: 'e9', priceBookId: STD, productId: 'p9', listPrice: 150 } });
      expect(created.product.id).toBe('p9');
      expect(created.standardEntry.id).toBe('e9');
      expect(created.standardPriceError).toBe('');
    });

    it('keeps a product the server made when its standard price is refused, saying why', () => {
      let created: any;
      catalog.createProduct(input, 150).subscribe(c => created = c);
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Products/v1/')).flush({ status: 200, data: { id: 'p9', name: 'Laptop' } });
      answerBooks();
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/'))
        .flush({ status: 400, errors: { message: 'Not today.' }, data: null });
      expect(created.product.id).toBe('p9');
      expect(created.standardEntry).toBeNull();
      expect(created.standardPriceError).toBe('Not today.');
    });

    it('asks the server whether another product has the code', () => {
      let taken: boolean | undefined;
      catalog.isCodeTaken(' lt-1 ', 'p1').subscribe(t => taken = t);
      const req = http.expectOne(isPage('Products'));
      expect(req.request.body.filters).toEqual({ Code: { value: 'lt-1', conOp: 0 } });
      req.flush(page([{ id: 'p2', code: 'LT-1' }]));
      expect(taken).toBeTrue();
    });

    it('reads the product before saving it with the new active flag', () => {
      catalog.setProductActive('p1', false).subscribe();
      http.expectOne(r => r.method === 'GET' && r.url.endsWith('/Products/v1/p1'))
        .flush({ status: 200, data: { id: 'p1', name: 'Laptop', code: 'LT-1', isActive: true } });
      const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/Products/v1/'));
      expect(put.request.body).toEqual(jasmine.objectContaining({ id: 'p1', name: 'Laptop', code: 'LT-1', isActive: false }));
      put.flush({ status: 200, data: { id: 'p1' } });
    });
  });

  it('clones a book on the server: the copy, then each of its entries, page by page', () => {
    let result: any;
    catalog.clonePricebook({ id: EGP, name: 'Egypt', currency: 'EGP', isActive: true, isStandard: false }).subscribe(r => result = r);
    const book = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PriceBooks/v1/'));
    expect(book.request.body).toEqual(jasmine.objectContaining({ name: 'Egypt (Copy)', currency: 'EGP', isStandard: false }));
    book.flush({ status: 200, data: { id: 'copy', name: 'Egypt (Copy)', currency: 'EGP' } });
    const first = http.expectOne(isPage('PricebookEntries'));
    expect(first.request.body).toEqual(jasmine.objectContaining({ pageIndex: 1, filters: { PriceBookId: { value: EGP, conOp: 0 } } }));
    first.flush(page([{ id: 'e1', priceBookId: EGP, productId: 'p1', listPrice: 5 }, { id: 'e2', priceBookId: EGP, productId: 'p2', listPrice: 6 }], 2));
    const writes: TestRequest[] = http.match(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/'));
    expect(writes.map(w => [w.request.body.priceBookId, w.request.body.productId, w.request.body.listPrice])).toEqual([['copy', 'p1', 5], ['copy', 'p2', 6]]);
    writes[0].flush({ status: 200, data: { id: 'n1' } });
    writes[1].flush({ status: 400, errors: { message: 'No.' }, data: null });
    expect(result).toEqual(jasmine.objectContaining({ copied: 1, failed: 1 }));
    expect(result.book.id).toBe('copy');
  });

  it('words a refusal with the server\'s reason', () => {
    expect(catalogErrorText({ status: 400, error: { errors: { message: 'Already in this price book.', rootCause: 'x' } } })).toBe('Already in this price book.');
    expect(catalogErrorText({ error: { detail: 'No standard price.' } })).toBe('No standard price.');
    expect(catalogErrorText(new HttpErrorResponse({ status: 0 }))).toBe('The server could not be reached.');
  });
});
