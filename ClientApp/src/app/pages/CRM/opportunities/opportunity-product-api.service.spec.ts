import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CatalogStub, provideCatalogStub } from '../products/catalog.testing';
import { planLineWrites } from '../shared/line-item-pricing';
import { OpportunityProductApiService } from './opportunity-product-api.service';

const OPP = 'b8b8b8b8-b8b8-48b8-88b8-b8b8b8b8b8b8';
const LINE_A = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
const LINE_B = 'd2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2';
const ENTRY_A = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1';
const ENTRY_B = 'e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2';
const ENTRY_C = 'e3e3e3e3-e3e3-43e3-83e3-e3e3e3e3e3e3';

describe('OpportunityProductApiService', () => {
  let api: OpportunityProductApiService;
  let http: HttpTestingController;
  let catalog: CatalogStub;

  beforeEach(() => {
    catalog = new CatalogStub();
    const entry = (id: string, productId: string, productName: string) =>
      ({ id, pricebookId: 'pb-standard', productId, productName, productCode: productName.slice(0, 3).toUpperCase(), listPrice: 100, isActive: true });
    catalog.data.entries.push(entry(ENTRY_A, 'prod-a', 'Alpha'), entry(ENTRY_B, 'prod-b', 'Beta'), entry(ENTRY_C, 'prod-c', 'Gamma'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideCatalogStub(catalog)] });
    api = TestBed.inject(OpportunityProductApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const row = (id: string, entry: string, quantity: number, over: any = {}) =>
    ({ id, opportunityId: OPP, pricebookEntryId: entry, quantity, unitPrice: 100, discount: 0, totalPrice: quantity * 100, ...over });
  const answerList = (rows: any[]) => {
    const req = http.expectOne(r => r.url.endsWith('/OpportunityProducts/v1/GetAll'));
    expect(req.request.body).toEqual({ opportunityId: OPP });
    req.flush({ status: 200, data: { items: rows } });
  };

  it("reads one deal's products (not every deal's), naming each from its entry", () => {
    let lines: any[] = [];
    api.list(OPP).subscribe(l => lines = l);
    answerList([row(LINE_A, ENTRY_A, 2, { description: 'Rack' })]);
    expect(lines).toEqual([jasmine.objectContaining({
      id: LINE_A, opportunityId: OPP, productId: 'prod-a', productName: 'Alpha', quantity: 2, totalPrice: 200, description: 'Rack',
    })]);

    // An id that is not a server id: nothing is asked.
    api.list('opp-local-1').subscribe(l => lines = l);
    expect(lines).toEqual([]);
  });

  it('writes a product on the server: added with its entry, updated in place, removed by id', () => {
    api.add(OPP, { pricebookEntryId: ENTRY_A, quantity: 1, unitPrice: 90, discount: 20, productName: 'Alpha' }).subscribe();
    const post = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/OpportunityProducts/v1/'));
    expect(post.request.body).toEqual({ opportunityId: OPP, pricebookEntryId: ENTRY_A, quantity: 1, unitPrice: 90, discount: 20, description: '' });
    post.flush({ status: 200, data: row(LINE_A, ENTRY_A, 1) });

    api.update({ id: LINE_A, quantity: 4, unitPrice: 90, discount: 0, description: 'x' }).subscribe();
    expect(http.expectOne(r => r.method === 'PUT').request.body).toEqual({ id: LINE_A, quantity: 4, unitPrice: 90, discount: 0, description: 'x' });

    api.remove(LINE_A).subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`/OpportunityProducts/v1/${LINE_A}`)).flush({ status: 200, data: null });
  });

  it('replaces a deal\'s products with the fewest writes, one at a time, then reads them back', () => {
    let result: any[] = [];
    api.replace(OPP, [
      { pricebookEntryId: ENTRY_A, quantity: 5, unitPrice: 100, discount: 0 },
      { pricebookEntryId: ENTRY_C, quantity: 1, unitPrice: 100, discount: 0 },
    ]).subscribe(r => result = r);
    answerList([row(LINE_A, ENTRY_A, 2), row(LINE_B, ENTRY_B, 1)]);

    // The product already on the deal keeps its line (and id); the new one is added; the one no longer wanted goes.
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: LINE_A, quantity: 5 }));
    put.flush({ status: 200, data: row(LINE_A, ENTRY_A, 5) });
    const post = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/OpportunityProducts/v1/'));
    expect(post.request.body.pricebookEntryId).toBe(ENTRY_C);
    post.flush({ status: 200, data: row('d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3', ENTRY_C, 1) });
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(LINE_B)).flush({ status: 200, data: null });

    answerList([row(LINE_A, ENTRY_A, 5), row('d3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3', ENTRY_C, 1)]);
    expect(result.map(l => l.productName)).toEqual(['Alpha', 'Gamma']);
  });

  it('sends nothing when the deal already has the wanted products', () => {
    let result: any[] = [];
    api.replace(OPP, [{ pricebookEntryId: ENTRY_A, quantity: 2, unitPrice: 100, discount: 0 }]).subscribe(r => result = r);
    answerList([row(LINE_A, ENTRY_A, 2)]);
    expect(result.length).toBe(1);
  });

  it("counts and lists the deal lines that sell a product's entries", () => {
    let page: any;
    api.forEntries([ENTRY_A, ENTRY_B]).subscribe(p => page = p);
    const req = http.expectOne(r => r.url.endsWith('/OpportunityProducts/v1/page'));
    expect(req.request.body.filters).toEqual({ PricebookEntryId: { value: `${ENTRY_A},${ENTRY_B}`, conOp: 3 } });
    req.flush({ status: 200, data: { items: [row(LINE_A, ENTRY_A, 2)], pageInfo: { totalItems: 7 } } });
    expect(page.total).toBe(7);
    expect(page.items[0].productName).toBe('Alpha');
  });
});

describe('planLineWrites', () => {
  const line = (id: string, entry: string, quantity: number) => ({ id, pricebookEntryId: entry, quantity, unitPrice: 10, discount: 0 });

  it('updates a line of an entry already there only when its figures changed, adds new entries and removes the rest', () => {
    const plan = planLineWrites(
      [line('a', 'e1', 1), line('b', 'e2', 2), line('c', 'e3', 3)],
      [{ pricebookEntryId: 'e1', quantity: 1, unitPrice: 10 }, { pricebookEntryId: 'e2', quantity: 5, unitPrice: 10 }, { pricebookEntryId: 'e4', quantity: 1, unitPrice: 10 }],
    );
    expect(plan.update.map(u => [u.current.id, u.wanted.quantity])).toEqual([['b', 5]]);
    expect(plan.add.map(a => a.pricebookEntryId)).toEqual(['e4']);
    expect(plan.remove.map(r => r.id)).toEqual(['c']);
  });
});
