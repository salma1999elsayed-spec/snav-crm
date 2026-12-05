import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CatalogStub, provideCatalogStub } from '../products/catalog.testing';
import { QuoteApiService, quoteFromServer, quoteNumberOf } from './quote-api.service';

const QUOTE = 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7';
const OPP = 'b8b8b8b8-b8b8-48b8-88b8-b8b8b8b8b8b8';
const OTHER_OPP = 'c9c9c9c9-c9c9-49c9-89c9-c9c9c9c9c9c9';
const ACCOUNT = 'f3f3f3f3-f3f3-43f3-83f3-f3f3f3f3f3f3';
const LINE = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
const ENTRY = 'e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2';

describe('QuoteApiService', () => {
  let api: QuoteApiService;
  let http: HttpTestingController;
  let catalog: CatalogStub;

  beforeEach(() => {
    catalog = new CatalogStub();
    catalog.data.entries.push({ id: ENTRY, pricebookId: 'pb-standard', productId: 'prod-9', productName: 'Router', productCode: 'RT-1', listPrice: 120, isActive: true });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideCatalogStub(catalog)] });
    api = TestBed.inject(QuoteApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const page = (items: any[]) => ({ status: 200, data: { items, pageInfo: { totalItems: items.length } } });

  it('reads a CRM quote as one row of Quotes/page, with the names, total and book the list gives it', () => {
    let quote: any;
    api.get(QUOTE).subscribe(q => quote = q);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Quotes/v1/page'));
    expect(req.request.body.filters).toEqual({ Id: { value: QUOTE, conOp: 3 } });
    req.flush(page([{
      id: QUOTE, name: 'Offer', opportunityId: OPP, opportunityName: 'Deal', accountName: 'Acme', priceBookId: 'pb-1',
      currencyCode: 'EGP', status: 'Approved', isSynced: true, expirationDate: '2026-12-01T00:00:00Z', grandTotal: 1500,
      createdAt: '2026-10-01T08:00:00Z',
    }]));
    expect(quote).toEqual(jasmine.objectContaining({
      quoteNumber: `Q-${QUOTE.slice(0, 8).toUpperCase()}`, opportunityName: 'Deal', accountName: 'Acme', pricebookId: 'pb-1',
      currencyCode: 'EGP', status: 'Approved', isSynced: true, expirationDate: '2026-12-01', grandTotal: 1500,
      createdAt: '2026-10-01T08:00:00.000Z',
    }));
  });

  it('passes a failure on, so the screen can say why', () => {
    let failed: any = null;
    api.get(QUOTE).subscribe({ error: e => failed = e });
    http.expectOne(r => r.url.endsWith('/Quotes/v1/page')).flush(null, { status: 0, statusText: 'Unknown Error' });
    expect(failed?.status).toBe(0);
  });

  it("reads one deal's quotes by GetAll, and an account's deals' quotes by an OpportunityId filter", () => {
    let quotes: any[] = [];
    api.forOpportunity(OPP).subscribe(q => quotes = q);
    const one = http.expectOne(r => r.url.endsWith('/Quotes/v1/GetAll'));
    expect(one.request.body).toEqual({ opportunityId: OPP });
    one.flush({ status: 200, data: { items: [
      { id: QUOTE, name: 'Older', createdAt: '2026-09-01T00:00:00Z' },
      { id: LINE, name: 'Newer', createdAt: '2026-10-01T00:00:00Z' },
    ] } });
    expect(quotes.map(q => q.name)).toEqual(['Newer', 'Older']);

    api.forOpportunities([OPP, OTHER_OPP, 'local-deal']).subscribe(q => quotes = q);
    const many = http.expectOne(r => r.url.endsWith('/Quotes/v1/page'));
    expect(many.request.body.filters).toEqual({ OpportunityId: { value: `${OPP},${OTHER_OPP}`, conOp: 3 } });
    many.flush(page([{ id: QUOTE, name: 'A' }]));
    expect(quotes.map(q => q.name)).toEqual(['A']);
  });

  it("reads a quote's lines by GetAll, naming each product from its price book entry", () => {
    let lines: any[] = [];
    api.lines(QUOTE).subscribe(l => lines = l);
    const req = http.expectOne(r => r.url.endsWith('/QuoteLineItems/v1/GetAll'));
    expect(req.request.body).toEqual({ quoteId: QUOTE });
    req.flush({ status: 200, data: { items: [{ id: LINE, quoteId: QUOTE, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 10, totalPrice: 180 }] } });
    expect(lines).toEqual([jasmine.objectContaining({
      id: LINE, productId: 'prod-9', productName: 'Router', productCode: 'RT-1', listPrice: 120, quantity: 2, totalPrice: 180,
    })]);
  });

  it('creates, updates, syncs and deletes on the server, refusing an answer without an id', () => {
    let created: any;
    api.create({ name: 'Offer', opportunityId: OPP, status: 'Draft', expirationDate: '2026-12-01', description: '' }).subscribe(q => created = q);
    const post = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Quotes/v1/'));
    expect(post.request.body).toEqual(jasmine.objectContaining({ name: 'Offer', opportunityId: OPP, expirationDate: '2026-12-01T00:00:00.000Z' }));
    post.flush({ status: 200, data: { id: QUOTE, name: 'Offer' } });
    expect(created.id).toBe(QUOTE);

    api.update({ id: QUOTE, name: 'Offer', status: 'In Review', expirationDate: null, description: '' }).subscribe();
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/Quotes/v1/'));
    expect(put.request.body).toEqual(jasmine.objectContaining({ status: 'In Review' }));
    put.flush({ status: 200, data: { id: QUOTE } });

    api.sync(QUOTE).subscribe();
    const sync = http.expectOne(r => r.url.endsWith('/Quotes/v1/SyncQuote'));
    expect(sync.request.body).toEqual({ id: QUOTE });
    sync.flush({ status: 200, data: { id: QUOTE, isSynced: true } });

    api.remove(QUOTE).subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`/Quotes/v1/${QUOTE}`)).flush({ status: 200, data: null });

    let failed: any = null;
    api.create({ name: 'Offer', opportunityId: OPP, status: 'Draft', expirationDate: null, description: '' }).subscribe({ error: e => failed = e });
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Quotes/v1/')).flush({ status: 200, data: {} });
    expect(failed?.message).toContain('without the quote');
  });

  it('writes quote lines on the server', () => {
    api.addLine({ quoteId: QUOTE, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 0 }).subscribe();
    const post = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/QuoteLineItems/v1/'));
    expect(post.request.body).toEqual({ quoteId: QUOTE, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 0 });
    post.flush({ status: 200, data: { id: LINE } });

    api.updateLine({ id: LINE, quantity: 3, unitPrice: 90, discount: 5 }).subscribe();
    expect(http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/QuoteLineItems/v1/')).request.body)
      .toEqual({ id: LINE, quantity: 3, unitPrice: 90, discount: 5 });

    api.removeLine(LINE).subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`/QuoteLineItems/v1/${LINE}`)).flush({ status: 200, data: null });
  });
});

describe('a quote read from the server', () => {
  it('takes when it was created from the server (created_at), and says nothing when the server does not', () => {
    expect(quoteFromServer({ id: QUOTE, createdAt: '2026-08-10T12:30:00Z' }).createdAt).toBe('2026-08-10T12:30:00.000Z');
    expect(quoteFromServer({ id: QUOTE }).createdAt).toBeNull();
  });

  it('is named from its id, the same on every device', () => {
    expect(quoteNumberOf(QUOTE)).toBe('Q-A7A7A7A7');
  });
});
