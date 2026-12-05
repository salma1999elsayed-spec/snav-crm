import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ProductCatalogApiService, productFromServer } from './product-catalog-api.service';

describe('ProductCatalogApiService', () => {
  let api: ProductCatalogApiService;
  let http: HttpTestingController;
  const PRODUCT = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const BOOK = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ProductCatalogApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const page = (items: any[], total = items.length) => ({ status: 200, data: { items, pageInfo: { totalItems: total } } });

  it('reads one product by id, and answers null for none', () => {
    let product: any;
    api.product(PRODUCT).subscribe(p => product = p);
    const req = http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/Products/v1/${PRODUCT}`));
    req.flush({ status: 200, data: { id: PRODUCT, name: 'Laptop', code: 'LT-1', productFamily: 'Hardware', isActive: false } });
    expect(product).toEqual(jasmine.objectContaining({ id: PRODUCT, name: 'Laptop', family: 'Hardware', active: false }));

    api.product('missing').subscribe(p => product = p);
    http.expectOne(r => r.url.endsWith('/Products/v1/missing')).flush({ status: 200, data: null });
    expect(product).toBeNull();
  });

  it('gives a product no created date: the server sends none, and none is made up', () => {
    expect('createdDate' in productFromServer({ id: PRODUCT, name: 'Laptop' })).toBeFalse();
  });

  it('reads one page of products, searched and filtered on the server', () => {
    let result: any;
    api.productsPage(2, 25, { search: 'lap', filters: { IsActive: 'true', Priced: 'false' } }).subscribe(r => result = r);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Products/v1/page'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      pageIndex: 2, pageSize: 25, search: 'lap',
      filters: { IsActive: { value: 'true', conOp: 0 }, Priced: { value: 'false', conOp: 0 } },
    }));
    req.flush(page([{ id: PRODUCT, name: 'Laptop' }], 40));
    expect(result.total).toBe(40);
    expect(result.items.map((p: any) => p.name)).toEqual(['Laptop']);
  });

  it('reads one page of a book\'s entries, with the book and the other filters on the server', () => {
    let result: any;
    api.entriesPage(BOOK, 1, 50, { search: 'lt', filters: { ProductId: { value: 'p1,p2', op: 'in' } } }).subscribe(r => result = r);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/page'));
    expect(req.request.body.filters).toEqual({ ProductId: { value: 'p1,p2', conOp: 3 }, PriceBookId: { value: BOOK, conOp: 0 } });
    expect(req.request.body.search).toBe('lt');
    req.flush(page([{ id: 'e1', priceBookId: BOOK, productId: 'p1', productName: 'Laptop', listPrice: 12.5, useStandardPrice: true }]));
    expect(result.items).toEqual([jasmine.objectContaining({ id: 'e1', pricebookId: BOOK, productId: 'p1', listPrice: 12.5, useStandardPrice: true })]);
  });

  it('reads entries by id without a book', () => {
    api.entriesPage(null, 1, 6, { filters: { Id: { value: 'e1,e2', op: 'in' } } }).subscribe();
    const req = http.expectOne(r => r.url.endsWith('/PricebookEntries/v1/page'));
    expect(req.request.body.filters).toEqual({ Id: { value: 'e1,e2', conOp: 3 } });
    req.flush(page([]));
  });

  it('reads one product\'s entries with the GetAll filter', () => {
    api.entries({ productId: PRODUCT }).subscribe();
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/all'));
    expect(req.request.body).toEqual({ filters: { ProductId: { value: PRODUCT } } });
    req.flush({ status: 200, data: { items: [] } });
  });

  it('creates an entry asking the server to follow the standard price, and passes a refusal on', () => {
    let failed: any;
    api.createEntry({ id: '', pricebookId: BOOK, productId: PRODUCT, productName: '', productCode: '', listPrice: 9, isActive: true }, true)
      .subscribe({ error: e => failed = e });
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/PricebookEntries/v1/'));
    expect(req.request.body).toEqual({ priceBookId: BOOK, productId: PRODUCT, listPrice: 9, isActive: true, useStandardPrice: true });
    req.flush({ status: 400, title: 'ValidationException', errors: { message: 'This product has no standard price yet.' }, data: null });
    expect(failed.error.errors.message).toBe('This product has no standard price yet.');
  });
});
