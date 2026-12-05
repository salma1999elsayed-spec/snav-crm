import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';

import { SalesServerStub, provideSalesServerStub } from '../quotes/sales-server.testing';
import { toIsoDate } from '../quotes/quote.service';
import { FulfillmentServerStub } from '../Sales orders/fulfillment-server.testing';
import { CrmPageApi } from '../shared/server-paging';
import { Invoice } from './invoice.models';
import { InvoiceService, validatePayment } from './invoice.service';

type Result<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

const OPP = '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a01';
const ACCOUNT = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b01';

function settle<T>(source: Observable<T>): T {
  let emitted = false;
  let value!: T;
  source.subscribe(v => { value = v; emitted = true; }).unsubscribe();
  if (!emitted) { throw new Error('Expected a synchronous emission'); }
  return value;
}

function ok<T>(source: Observable<Result<T>>): T {
  const result = settle(source);
  if (!result.ok) { throw new Error(`Expected success but got ${result.code}: ${result.message}`); }
  return result.value;
}

function refused<T>(source: Observable<Result<T>>): { code: string; message: string } {
  const result = settle(source);
  if (result.ok) { throw new Error('Expected the call to be refused'); }
  return result;
}

describe('InvoiceService', () => {
  let server: SalesServerStub;
  let fulfillment: FulfillmentServerStub;
  let invoices: InvoiceService;
  const today = toIsoDate(new Date());
  /** Opportunities/page, as the server answers it for an invoice's opportunity. */
  const pageApi = { page: jasmine.createSpy('page') };

  beforeEach(() => {
    server = new SalesServerStub();
    fulfillment = server.fulfillment;
    server.deal(OPP, { name: 'SNavCRM - Opportunity', accountId: ACCOUNT, accountName: 'SNavCRM', currencyCode: 'USD' });
    pageApi.page.and.callFake((entity: string) => of({ items: entity === 'Opportunitys' ? [{ id: OPP, description: 'SNavCRM - Opportunity' }] : [], total: 1 }));
    TestBed.configureTestingModule({
      providers: [
        ...provideSalesServerStub(server),
        { provide: CrmPageApi, useValue: pageApi },
      ],
    });
    invoices = TestBed.inject(InvoiceService);
  });

  /** An order on the server for the deal: 2 × 50,000 at 10% off and 3 × 2,000, 96,000 in all. */
  function order(status: 'Draft' | 'Activated' | 'Fulfilled' | 'Cancelled' = 'Activated', lines = true) {
    return fulfillment.seedOrder({ accountId: ACCOUNT, accountName: 'SNavCRM', opportunityId: OPP, status },
      lines ? [{ entry: 'pbe-1', quantity: 2, unitPrice: 50000, discount: 10 }, { entry: 'pbe-4', quantity: 3, unitPrice: 2000 }] : []);
  }

  describe('generateFromOrder', () => {
    it('has the server bill an activated order in full: its number, lines and total are the server\'s', () => {
      const o = order();
      const invoice = ok(invoices.generateFromOrder(o.id));

      expect(server.writes).toEqual([`POST Invoices/GenerateInvoice ${o.id}`]);
      expect(invoice).toEqual(jasmine.objectContaining({
        invoiceNumber: 'INV-1001', orderId: o.id, orderNumber: o.orderNumber, accountId: ACCOUNT, totalAmount: 96000,
        amountPaid: 0, balanceDue: 96000, paymentStatus: 'Unpaid', invoiceDate: today,
      }));
      expect(invoice.items.map(i => [i.productCode, i.quantity, i.totalPrice])).toEqual([['CRM-ENT-001', 2, 90000], ['TRN-BAS-001', 3, 6000]]);
      expect(ok(invoices.generateFromOrder(order('Fulfilled').id)).invoiceNumber).toBe('INV-1002');
    });

    it("says the server's reason when it refuses: an order not activated, already invoiced, or with no lines", () => {
      expect(refused(invoices.generateFromOrder(order('Draft').id)).message).toContain('Activate the order before invoicing it.');
      expect(refused(invoices.generateFromOrder(order('Cancelled').id)).message).toContain('is cancelled and cannot be invoiced.');
      expect(refused(invoices.generateFromOrder(order('Activated', false).id)).message).toContain('has no line items to invoice.');

      const o = order();
      ok(invoices.generateFromOrder(o.id));
      const again = refused(invoices.generateFromOrder(o.id));
      expect(again.code).toBe('SERVER');
      expect(again.message).toContain(`${o.orderNumber} is already invoiced on INV-1001.`);
      expect(fulfillment.invoices.length).toBe(1);
    });

  });

  describe('reads', () => {
    it("reads an invoice with its lines and payments, and names its opportunity", () => {
      const invoice = ok(invoices.generateFromOrder(order().id));
      const read = settle(invoices.getById(invoice.id))!;
      expect(read.items.length).toBe(2);
      expect(read.opportunityName).toBe('SNavCRM - Opportunity');
      expect(pageApi.page).toHaveBeenCalledWith('Opportunitys', 1, 6, { filters: { Id: { value: OPP, op: 'in' } } });
      expect(settle(invoices.getById('0d0d0d0d-0d0d-40d0-80d0-0d0d0d0d0d0d'))).toBeNull();
    });

    it("still shows the invoice when its opportunity's name cannot be read", () => {
      const invoice = ok(invoices.generateFromOrder(order().id));
      pageApi.page.and.returnValue(new Observable(s => s.error({ status: 0 })));
      const read = settle(invoices.getById(invoice.id))!;
      expect(read.id).toBe(invoice.id);
      expect(read.opportunityName).toBe('');
    });

    it("lists an order's invoices and an account's, a page at a time", () => {
      const o = order();
      ok(invoices.generateFromOrder(o.id));
      ok(invoices.generateFromOrder(order().id));
      expect(settle(invoices.listForOrder(o.id)).map(i => i.invoiceNumber)).toEqual(['INV-1001']);
      const page = settle(invoices.listForAccount(ACCOUNT, 1));
      expect(page.total).toBe(2);
      expect(page.items.map(i => i.invoiceNumber)).toEqual(['INV-1002']);
    });

    it('passes a failed read on, so the screen can say why', () => {
      server.failReads = { status: 0 };
      let failed: any = null;
      invoices.getById('0d0d0d0d-0d0d-40d0-80d0-0d0d0d0d0d0d').subscribe({ error: e => failed = e });
      expect(failed?.status).toBe(0);
    });
  });

  describe('recordPayment', () => {
    let invoice: Invoice;
    beforeEach(() => {
      invoice = ok(invoices.generateFromOrder(order().id));
      server.writes = [];
    });

    const pay = (amount: number | string | null, over: Partial<{ paymentDate: string; method: string; reference: string }> = {}) =>
      invoices.recordPayment(invoice, { amount, paymentDate: today, method: 'Bank Transfer', reference: '', ...over }, today);

    it('records a payment on the server and shows its figures: paid, balance due and status', () => {
      const partial = ok(pay(40000, { reference: ' TX-1 ' }));
      expect(server.writes).toEqual([`POST Payments/RecordPayment ${invoice.id}`]);
      expect(partial).toEqual(jasmine.objectContaining({ amountPaid: 40000, balanceDue: 56000, paymentStatus: 'Partial' }));
      expect(partial.payments.map(p => [p.amount, p.method, p.reference])).toEqual([[40000, 'Bank Transfer', 'TX-1']]);

      invoice = partial;
      const paid = ok(pay(56000));
      expect(paid).toEqual(jasmine.objectContaining({ amountPaid: 96000, balanceDue: 0, paymentStatus: 'Paid' }));
    });

    it('checks the payment as the dialog does before asking the server', () => {
      expect(refused(pay(null)).message).toBe('Enter the amount received.');
      expect(refused(pay(0)).message).toBe('Payment amount must be greater than zero.');
      expect(refused(pay(100000)).message).toContain('cannot exceed the balance due');
      expect(refused(pay(10, { paymentDate: '2099-01-01' })).message).toBe('Payment date cannot be in the future.');
      expect(refused(pay(10, { method: 'Barter' })).message).toBe('Choose a payment method.');
      expect(server.writes).toEqual([]);
    });

    it("says the server's reason when it refuses the payment", () => {
      server.refuse = { status: 400, error: { detail: 'This invoice is already paid in full.' } };
      const failure = refused(pay(10));
      expect(failure.code).toBe('SERVER');
      expect(failure.message).toContain('This invoice is already paid in full.');
    });

  });

  it('validates a payment against the balance, the dates and the method', () => {
    const inv = { balanceDue: 100, invoiceDate: '2026-10-01', currency: 'USD' };
    expect(validatePayment({ amount: 50, paymentDate: '2026-10-02', method: 'Cash' }, inv, '2026-10-05')).toBeNull();
    expect(validatePayment({ amount: 50, paymentDate: '2026-09-30', method: 'Cash' }, inv, '2026-10-05'))
      .toBe('Payment date cannot be before the invoice date.');
    expect(validatePayment({ amount: 50, paymentDate: '2026-10-02', method: 'Cash' }, { ...inv, balanceDue: 0 }, '2026-10-05'))
      .toBe('This invoice is already paid in full.');
  });
});
