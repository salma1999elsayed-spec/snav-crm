import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CatalogStub, provideCatalogStub } from '../products/catalog.testing';
import { OrderApiService, newOrderNumber, orderFromServer } from './order-api.service';

const ORDER = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const OPP = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const ACCOUNT = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const QUOTE = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';
const ENTRY = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';
const LINE = 'f6f6f6f6-f6f6-46f6-86f6-f6f6f6f6f6f6';
const CONTRACT = '17171717-1717-4717-8717-171717171717';
const EMPTY = '00000000-0000-0000-0000-000000000000';

describe('OrderApiService', () => {
  let api: OrderApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    const catalog = new CatalogStub();
    catalog.data.entries.push({ id: ENTRY, pricebookId: 'pb-standard', productId: 'prod-9', productName: 'Router', productCode: 'RT-1', listPrice: 120, isActive: true });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideCatalogStub(catalog)] });
    api = TestBed.inject(OrderApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const page = (items: any[]) => ({ status: 200, data: { items, pageInfo: { totalItems: items.length } } });

  it('reads a CRM order as one row of Orders/page, with the names, total and invoiced flag the list gives it', () => {
    let order: any;
    api.get(ORDER).subscribe(o => order = o);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Orders/v1/page'));
    expect(req.request.body.filters).toEqual({ Id: { value: ORDER, conOp: 3 } });
    req.flush(page([{
      id: ORDER, orderNumber: 'ORD-1A2B3C4D', accountId: ACCOUNT, accountName: 'Acme', opportunityId: OPP, opportunityName: 'Deal',
      quoteId: QUOTE, contractId: CONTRACT, status: 'Activated', orderDate: '2026-10-02T08:00:00Z', totalAmount: 1500,
      currencyCode: 'EGP', priceBookId: ENTRY, invoiced: true, createdAt: '2026-10-01T08:00:00Z',
    }]));
    expect(order).toEqual({
      id: ORDER, orderNumber: 'ORD-1A2B3C4D', accountId: ACCOUNT, accountName: 'Acme', opportunityId: OPP, opportunityName: 'Deal',
      quoteId: QUOTE, quoteNumber: `Q-${QUOTE.slice(0, 8).toUpperCase()}`, contractId: CONTRACT, priceBookId: ENTRY, currency: 'EGP',
      status: 'Activated', totalAmount: 1500, items: [], orderDate: '2026-10-02T08:00:00.000Z', createdDate: '2026-10-01T08:00:00.000Z',
      invoiced: true,
    });
  });

  it('passes a failure on, so the screen can say why', () => {
    let failed: any = null;
    api.get(ORDER).subscribe({ error: e => failed = e });
    http.expectOne(r => r.url.endsWith('/Orders/v1/page')).flush(null, { status: 0, statusText: 'Unknown Error' });
    expect(failed?.status).toBe(0);
  });

  it("reads an order's lines by GetAll, naming a CRM line's product from its entry and an ERP line from the server", () => {
    let lines: any[] = [];
    api.lines(ORDER).subscribe(l => lines = l);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/OrderLineItems/v1/GetAll'));
    expect(req.request.body).toEqual({ orderId: ORDER });
    req.flush({ status: 200, data: { items: [
      { id: LINE, orderId: ORDER, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 10, totalPrice: 180 },
      { id: 'erp-line-1', pricebookEntryId: EMPTY, productName: 'ERP item', productCode: 'IT-9', quantity: 1, unitPrice: 50, totalPrice: 50 },
    ] } });
    expect(lines).toEqual([
      { id: LINE, orderId: ORDER, productId: 'prod-9', productName: 'Router', productCode: 'RT-1', priceBookEntryId: ENTRY,
        quantity: 2, unitPrice: 100, discount: 10, totalPrice: 180 },
      { id: 'erp-line-1', orderId: ORDER, productId: '', productName: 'ERP item', productCode: 'IT-9', priceBookEntryId: '',
        quantity: 1, unitPrice: 50, discount: 0, totalPrice: 50 },
    ]);
  });

  it("reads a deal's orders and an account's by a filter on the page (GetAll takes an account only)", () => {
    let deal: any[] = [];
    api.forOpportunity(OPP).subscribe(o => deal = o);
    const byDeal = http.expectOne(r => r.url.endsWith('/Orders/v1/page'));
    expect(byDeal.request.body.filters).toEqual({ OpportunityId: { value: OPP, conOp: 0 } });
    byDeal.flush(page([{ id: ORDER, orderNumber: 'ORD-1', status: 'Cancelled' }]));
    expect(deal.map(o => [o.orderNumber, o.status])).toEqual([['ORD-1', 'Cancelled']]);

    let account: any;
    api.forAccount(ACCOUNT, 6).subscribe(p => account = p);
    const byAccount = http.expectOne(r => r.url.endsWith('/Orders/v1/page'));
    expect(byAccount.request.body).toEqual(jasmine.objectContaining({ pageIndex: 1, pageSize: 6, filters: { AccountId: { value: ACCOUNT, conOp: 0 } } }));
    byAccount.flush({ status: 200, data: { items: [{ id: ORDER, orderNumber: 'ORD-1' }], pageInfo: { totalItems: 9 } } });
    expect(account.total).toBe(9);
    expect(account.items.length).toBe(1);

    // An id that is not a server id has no orders on the server.
    api.forOpportunity('opp-local-1').subscribe(o => deal = o);
    expect(deal).toEqual([]);
  });

  it('creates an order with its number, account, deal, quote and contract ("" for none), and passes a refusal on', () => {
    let created: any;
    api.create({ orderNumber: 'ORD-ABCDEF12', accountId: ACCOUNT, opportunityId: OPP, quoteId: null, contractId: null, status: 'Draft', orderDate: '2026-10-05T09:00:00.000Z' })
      .subscribe(o => created = o);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Orders/v1/'));
    expect(req.request.body).toEqual({
      orderNumber: 'ORD-ABCDEF12', accountId: ACCOUNT, opportunityId: OPP, contractId: '', quoteId: '', status: 'Draft',
      orderDate: '2026-10-05T09:00:00.000Z',
    });
    req.flush({ status: 200, data: { id: ORDER, orderNumber: 'ORD-ABCDEF12', accountId: ACCOUNT, status: 'Draft' } });
    expect(created.id).toBe(ORDER);

    let failed: any = null;
    api.create({ orderNumber: 'ORD-1', accountId: ACCOUNT, opportunityId: null, quoteId: QUOTE, contractId: null, status: 'Draft', orderDate: null })
      .subscribe({ error: e => failed = e });
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Orders/v1/'))
      .flush({ status: 409, title: 'Conflict', errors: { order: ['Orders are made in the ERP.'] }, data: null });
    expect(failed?.error?.errors).toEqual({ order: ['Orders are made in the ERP.'] });
  });

  it('updates the status with the order date it holds, sending the contract only when it changes', () => {
    api.update({ id: ORDER, status: 'Activated', orderDate: '2026-10-02T08:00:00.000Z' }).subscribe();
    const plain = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/Orders/v1/'));
    expect(plain.request.body).toEqual({ id: ORDER, status: 'Activated', orderDate: '2026-10-02T08:00:00.000Z' });
    plain.flush({ status: 200, data: { id: ORDER, status: 'Activated' } });

    let saved: any;
    api.update({ id: ORDER, status: 'Draft', orderDate: null, contractId: '' }).subscribe(o => saved = o);
    const cleared = http.expectOne(r => r.method === 'PUT');
    expect(cleared.request.body).toEqual({ id: ORDER, status: 'Draft', orderDate: null, contractId: '' });
    cleared.flush({ status: 200, data: { id: ORDER, status: 'Draft' } });
    expect(saved.contractId).toBeNull();
  });

  it('writes and removes the lines of a Draft order, and removes an order', () => {
    api.addLine({ orderId: ORDER, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 0 }).subscribe();
    const add = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/OrderLineItems/v1/'));
    expect(add.request.body).toEqual({ orderId: ORDER, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, discount: 0 });
    add.flush({ status: 200, data: { id: LINE, orderId: ORDER, pricebookEntryId: ENTRY, quantity: 2, unitPrice: 100, totalPrice: 200 } });

    api.updateLine({ id: LINE, quantity: 3, unitPrice: 90, discount: 5 }).subscribe();
    const update = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/OrderLineItems/v1/'));
    expect(update.request.body).toEqual({ id: LINE, quantity: 3, unitPrice: 90, discount: 5 });
    update.flush({ status: 200, data: { id: LINE, quantity: 3 } });

    api.removeLine(LINE).subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`/OrderLineItems/v1/${LINE}`)).flush({ status: 200, data: null });
    api.remove(ORDER).subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`/Orders/v1/${ORDER}`)).flush({ status: 200, data: null });
  });

  it('numbers a new order ORD- and 8 characters of a random id, never the same twice', () => {
    const a = newOrderNumber();
    const b = newOrderNumber();
    expect(a).toMatch(/^ORD-[0-9A-F]{8}$/);
    expect(b).not.toBe(a);
  });

  it('reads a status it does not know as Draft, and an order with no dates as having none', () => {
    expect(orderFromServer({ id: ORDER, status: 'Weird' })).toEqual(jasmine.objectContaining({
      status: 'Draft', orderDate: null, createdDate: '', currency: 'USD', quoteNumber: null, contractId: null,
    }));
  });
});
