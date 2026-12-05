import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { InvoiceApiService, invoiceFromServer } from './invoice-api.service';

const INVOICE = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const ORDER = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const ACCOUNT = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const OPP = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';
const PAYMENT = 'e5e5e5e5-e5e5-45e5-85e5-e5e5e5e5e5e5';

/** An InvoiceResponse as the gateway sends it. */
const serverInvoice = (over: any = {}) => ({
  id: INVOICE, invoiceNumber: 'INV-1001', orderId: ORDER, orderNumber: 'ORD-1A2B3C4D', accountId: ACCOUNT, accountName: 'Acme',
  opportunityId: OPP, currency: 'EGP', invoiceDate: '2026-10-01T00:00:00Z', dueDate: '2026-10-31T00:00:00Z', totalAmount: 1000,
  amountPaid: 400, balanceDue: 600, paymentStatus: 'Partial',
  items: [{ id: 'ii-1', invoiceId: INVOICE, productId: 'prod-1', productName: 'Router', productCode: 'RT-1', quantity: 2, unitPrice: 500, totalPrice: 1000 }],
  payments: [{ id: PAYMENT, invoiceId: INVOICE, amount: 400, paymentDate: '2026-10-03T00:00:00Z', method: 'Cash', reference: 'R-1', recordedAt: '2026-10-03T10:00:00Z' }],
  ...over,
});

describe('InvoiceApiService', () => {
  let api: InvoiceApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(InvoiceApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("reads an invoice by GET with the server's figures, lines and payments; null when there is none", () => {
    let invoice: any;
    api.get(INVOICE).subscribe(i => invoice = i);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/Invoices/v1/${INVOICE}`)).flush({ status: 200, data: serverInvoice() });
    expect(invoice).toEqual({
      id: INVOICE, invoiceNumber: 'INV-1001', orderId: ORDER, orderNumber: 'ORD-1A2B3C4D', opportunityId: OPP, opportunityName: '',
      accountId: ACCOUNT, accountName: 'Acme', currency: 'EGP', invoiceDate: '2026-10-01', dueDate: '2026-10-31', totalAmount: 1000,
      amountPaid: 400, balanceDue: 600, paymentStatus: 'Partial',
      items: [{ id: 'ii-1', invoiceId: INVOICE, productId: 'prod-1', productName: 'Router', productCode: 'RT-1', quantity: 2, unitPrice: 500, discount: 0, totalPrice: 1000 }],
      payments: [{ id: PAYMENT, amount: 400, paymentDate: '2026-10-03', method: 'Cash', reference: 'R-1', recordedDate: '2026-10-03T10:00:00.000Z' }],
    });

    api.get(INVOICE).subscribe(i => invoice = i);
    http.expectOne(r => r.method === 'GET').flush({ title: 'RECORD NOT FOUND' }, { status: 404, statusText: 'Not Found' });
    expect(invoice).toBeNull();
  });

  it('has no order for an invoice with none, or one that names only an id with no number', () => {
    expect(invoiceFromServer(serverInvoice({ orderId: '', orderNumber: null })).orderId).toBe('');
    expect(invoiceFromServer(serverInvoice({ orderNumber: null, fromErp: true })).orderId).toBe('');
    expect(invoiceFromServer(serverInvoice()).orderId).toBe(ORDER);
  });

  it('passes a failure on, so the screen can say why', () => {
    let failed: any = null;
    api.get(INVOICE).subscribe({ error: e => failed = e });
    http.expectOne(r => r.method === 'GET').flush(null, { status: 502, statusText: 'Bad Gateway' });
    expect(failed?.status).toBe(502);
  });

  it("reads an order's invoices by GetAll, and an account's by a filter on the page", () => {
    let forOrder: any[] = [];
    api.forOrder(ORDER).subscribe(i => forOrder = i);
    const byOrder = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Invoices/v1/GetAll'));
    expect(byOrder.request.body).toEqual({ orderId: ORDER });
    byOrder.flush({ status: 200, data: { items: [serverInvoice({ items: [] })] } });
    expect(forOrder.map(i => i.invoiceNumber)).toEqual(['INV-1001']);

    let page: any;
    api.forAccount(ACCOUNT).subscribe(p => page = p);
    const byAccount = http.expectOne(r => r.url.endsWith('/Invoices/v1/page'));
    expect(byAccount.request.body.filters).toEqual({ AccountId: { value: ACCOUNT, conOp: 0 } });
    byAccount.flush({ status: 200, data: { items: [serverInvoice()], pageInfo: { totalItems: 4 } } });
    expect(page.total).toBe(4);
  });

  it('generates an invoice from an order (the server numbers it), and passes its refusal on', () => {
    let invoice: any;
    api.generate(ORDER).subscribe(i => invoice = i);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Invoices/v1/GenerateInvoice'));
    expect(req.request.body).toEqual({ orderId: ORDER });
    req.flush({ status: 200, data: serverInvoice({ amountPaid: 0, balanceDue: 1000, paymentStatus: 'Unpaid', payments: [] }) });
    expect(invoice).toEqual(jasmine.objectContaining({ invoiceNumber: 'INV-1001', balanceDue: 1000, paymentStatus: 'Unpaid' }));

    let failed: any = null;
    api.generate(ORDER).subscribe({ error: e => failed = e });
    http.expectOne(r => r.url.endsWith('/Invoices/v1/GenerateInvoice'))
      .flush({ status: 409, title: 'ORD-1 is already invoiced on INV-1001.', errors: null, data: null });
    expect(failed?.error?.title).toBe('ORD-1 is already invoiced on INV-1001.');
  });

  it('records a payment and answers with the invoice as the server then has it', () => {
    let invoice: any;
    api.recordPayment(INVOICE, { amount: 600, paymentDate: '2026-10-04', method: 'Bank Transfer', reference: '' }).subscribe(i => invoice = i);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Payments/v1/RecordPayment'));
    expect(req.request.body).toEqual({
      invoiceId: INVOICE, amount: 600, paymentDate: '2026-10-04T00:00:00.000Z', method: 'Bank Transfer', reference: '',
    });
    req.flush({ status: 200, data: serverInvoice({ amountPaid: 1000, balanceDue: 0, paymentStatus: 'Paid' }) });
    expect(invoice).toEqual(jasmine.objectContaining({ amountPaid: 1000, balanceDue: 0, paymentStatus: 'Paid' }));
  });

});
