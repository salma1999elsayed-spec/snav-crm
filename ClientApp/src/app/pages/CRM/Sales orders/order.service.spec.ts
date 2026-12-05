import { TestBed } from '@angular/core/testing';
import { Observable, Subject, defer, of, throwError } from 'rxjs';

import { AccountTypeGuard } from '../accounts/account-types';
import { ContractService } from '../contracts/contract.service';
import { CrmOpportunity } from '../leads/crm-data.service';
import { CatalogStub } from '../products/catalog.testing';
import { Quote } from '../quotes/quote.models';
import { SalesServerStub, provideSalesServerStub } from '../quotes/sales-server.testing';
import { toLocalDateString } from '../shared/local-date.util';
import { FulfillmentServerStub } from './fulfillment-server.testing';
import { Order } from './order.models';
import { OrderService, allowedNextOrderStatuses } from './order.service';

type Result<T> = { ok: true; value: T } | { ok: false; code: string; message: string; existingId?: string };

const OPP = '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a01';
const OTHER_OPP = '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a02';
const ACCOUNT = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b01';

/** The stub answers at once, so each call has settled when subscribe returns. */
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

function refused<T>(source: Observable<Result<T>>): { code: string; message: string; existingId?: string } {
  const result = settle(source);
  if (result.ok) { throw new Error('Expected the call to be refused'); }
  return result;
}

describe('OrderService', () => {
  let server: SalesServerStub;
  let fulfillment: FulfillmentServerStub;
  let orders: OrderService;
  let catalog: CatalogStub;
  /** The contracts the server lists for the account (ContractService reads them by account). */
  let serverContracts: any[];
  /** Why the server could not read them, or null. */
  let contractsFailure: unknown;
  /** Why the account's Type takes no order, or null. */
  let typeRefusal: string | null;

  beforeEach(() => {
    catalog = new CatalogStub();
    server = new SalesServerStub(catalog);
    fulfillment = server.fulfillment;
    server.deal(OPP, { name: 'SNavCRM - Opportunity', accountId: ACCOUNT, accountName: 'SNavCRM', priceBookId: 'pb-standard', currencyCode: 'USD' });
    serverContracts = [];
    contractsFailure = null;
    typeRefusal = null;
    TestBed.configureTestingModule({
      providers: [
        ...provideSalesServerStub(server),
        { provide: AccountTypeGuard, useValue: { refusal: () => of(typeRefusal) } },
        {
          provide: ContractService,
          useFactory: () => new ContractService({
            post: () => defer(() => contractsFailure ? throwError(() => contractsFailure) : of({ status: 200, data: { items: serverContracts } })),
          } as any, {} as any),
        },
      ],
    });
    orders = TestBed.inject(OrderService);
  });

  /** Two CRM Enterprise licences at 10% off plus three training packages on the deal: 96,000 in all. */
  function sell(opportunityId = OPP): void {
    server.seedDealLine(opportunityId, 'pbe-1', 2, 50000, 10);
    server.seedDealLine(opportunityId, 'pbe-4', 3, 2000);
  }

  function won(over: Partial<CrmOpportunity> = {}): CrmOpportunity {
    return { id: OPP, name: 'SNavCRM - Opportunity', accountId: ACCOUNT, accountName: 'SNavCRM', stage: 'Closed Won',
      pricebookId: 'pb-standard', ...over } as CrmOpportunity;
  }

  /** A quote on the server for the deal with one line: 4 × 15,000 implementation services. */
  function addQuote(status: string, isSynced = false): string {
    return server.seedQuote({ opportunityId: OPP, name: 'Implementation', status: status as any, isSynced, accountId: ACCOUNT, accountName: 'SNavCRM' },
      [{ entry: 'pbe-3', quantity: 4, unitPrice: 15000 }]).id;
  }

  const read = (id: string) => settle(orders.getById(id))!;
  const lines = (order: Order) => order.items.map(i => [i.productCode, i.quantity, i.unitPrice, i.discount, i.totalPrice]);

  it('moves Draft → Activated → Fulfilled and can be cancelled until fulfilled', () => {
    expect(allowedNextOrderStatuses('Draft')).toEqual(['Activated', 'Cancelled']);
    expect(allowedNextOrderStatuses('Activated')).toEqual(['Fulfilled', 'Cancelled']);
    expect(allowedNextOrderStatuses('Fulfilled')).toEqual([]);
    expect(allowedNextOrderStatuses('Cancelled')).toEqual([]);
  });

  describe('createFromOpportunity', () => {
    it('refuses an opportunity that is not Closed Won, without writing', () => {
      sell();
      expect(refused(orders.createFromOpportunity(won({ stage: 'Negotiate' }))).code).toBe('OPPORTUNITY_NOT_WON');
      expect(server.writes).toEqual([]);
    });

    it('refuses a won opportunity with no products', () => {
      expect(refused(orders.createFromOpportunity(won())).code).toBe('NO_PRODUCTS');
      expect(server.writes).toEqual([]);
    });

    it("makes a Draft order on the server, then puts the deal's products on it one by one", () => {
      sell();
      const created = ok(orders.createFromOpportunity(won()));

      expect(server.writes).toEqual(['POST Orders', 'POST OrderLineItems', 'POST OrderLineItems']);
      // The server does not number orders: ORD- and 8 characters of a random id.
      expect(created.orderNumber).toMatch(/^ORD-[0-9A-F]{8}$/);
      const order = read(created.id);
      expect(order).toEqual(jasmine.objectContaining({
        orderNumber: created.orderNumber, status: 'Draft', opportunityId: OPP, opportunityName: 'SNavCRM - Opportunity',
        accountId: ACCOUNT, accountName: 'SNavCRM', priceBookId: 'pb-standard', currency: 'USD', totalAmount: 96000, quoteId: null,
      }));
      expect(lines(order)).toEqual([
        ['CRM-ENT-001', 2, 50000, 10, 90000],
        ['TRN-BAS-001', 3, 2000, 0, 6000],
      ]);
      // The deal is only read.
      expect(server.dealLines.length).toBe(2);
    });

    it('makes the order from the quote syncing with the deal: the server copies its lines, and none are sent', () => {
      sell();
      const quoteId = addQuote('Accepted', true);
      const created = ok(orders.createFromOpportunity(won()));

      expect(server.writes).toEqual(['POST Orders']);
      const order = read(created.id);
      expect(order.quoteId).toBe(quoteId);
      expect(order.quoteNumber).toBe(`Q-${quoteId.slice(0, 8).toUpperCase()}`);
      expect(lines(order)).toEqual([['SVC-IMP-001', 4, 15000, 0, 60000]]);
    });

    it('keeps one open order per opportunity, read from the server, and allows another once it is cancelled', () => {
      sell();
      const first = ok(orders.createFromOpportunity(won()));

      const blocked = refused(orders.createFromOpportunity(won()));
      expect(blocked.code).toBe('ORDER_EXISTS');
      expect(blocked.existingId).toBe(first.id);
      expect(blocked.message).toContain(first.orderNumber);

      ok(orders.changeStatus(read(first.id), 'Cancelled'));
      const second = ok(orders.createFromOpportunity(won()));
      expect(second.id).not.toBe(first.id);
      expect(second.orderNumber).not.toBe(first.orderNumber);
    });

    it('says why when the server could not be read, or refused the order', () => {
      sell();
      server.failReads = { status: 0 };
      expect(refused(orders.createFromOpportunity(won())).code).toBe('SERVER');

      server.failReads = null;
      server.refuse = { status: 409, error: { detail: 'Orders are made in the ERP.' } };
      const failure = refused(orders.createFromOpportunity(won()));
      expect(failure.code).toBe('SERVER');
      expect(failure.message).toContain('Orders are made in the ERP.');
      expect(fulfillment.orders).toEqual([]);
    });

    it('takes the new order back off the server when one of its products is refused', () => {
      sell();
      catalog.data.entries.find(e => e.id === 'pbe-4')!.isActive = false;

      const failure = refused(orders.createFromOpportunity(won()));
      expect(failure.message).toContain('not active');
      expect(server.writes[0]).toBe('POST Orders');
      expect(server.writes[server.writes.length - 1]).toMatch(/^DELETE Orders /);
      expect(fulfillment.orders).toEqual([]);
    });

    it("refuses an account whose Type takes no order, and a deal on no server account", () => {
      sell();
      typeRefusal = 'A Prospect takes no orders.';
      expect(refused(orders.createFromOpportunity(won())).message).toBe('A Prospect takes no orders.');
      typeRefusal = null;
      expect(refused(orders.createFromOpportunity(won({ accountId: 'acc-local-1' }))).code).toBe('NO_ACCOUNT');
      expect(server.writes).toEqual([]);
    });

  });

  describe('createFromQuote', () => {
    it('refuses a quote that is not accepted', () => {
      const quoteId = addQuote('Presented');
      expect(refused(orders.createFromQuote(quoteId)).code).toBe('QUOTE_NOT_ACCEPTED');
      expect(server.writes).toEqual([]);
    });

    it("makes the order from the quote (the server copies its lines) and blocks a second open order on the deal", () => {
      const quoteId = addQuote('Accepted');
      const created = ok(orders.createFromQuote(quoteId));

      expect(server.writes).toEqual(['POST Orders']);
      const order = read(created.id);
      expect(order).toEqual(jasmine.objectContaining({ quoteId, opportunityId: OPP, accountId: ACCOUNT, totalAmount: 60000, status: 'Draft' }));
      expect(order.items.length).toBe(1);

      sell();
      expect(refused(orders.createFromOpportunity(won())).code).toBe('ORDER_EXISTS');
      expect(refused(orders.createFromQuote(quoteId)).code).toBe('ORDER_EXISTS');
    });
  });

  describe('changeStatus', () => {
    it('walks the lifecycle on the server and refuses skipped steps', () => {
      sell();
      const order = read(ok(orders.createFromOpportunity(won())).id);
      server.writes = [];

      expect(refused(orders.changeStatus(order, 'Fulfilled')).code).toBe('INVALID_TRANSITION');
      const activated = ok(orders.changeStatus(order, 'Activated'));
      expect(activated.status).toBe('Activated');
      // The names on screen stay: the server's answer to an update names nothing.
      expect(activated.accountName).toBe('SNavCRM');
      const fulfilled = ok(orders.changeStatus(activated, 'Fulfilled'));
      expect(refused(orders.changeStatus(fulfilled, 'Cancelled')).message).toContain('final');

      expect(server.writes).toEqual([`PUT Orders ${order.id}`, `PUT Orders ${order.id}`]);
      expect(read(order.id).status).toBe('Fulfilled');
      // The order date the server holds goes back with each update.
      expect(read(order.id).orderDate).toBe(order.orderDate);
    });

    it('refuses to cancel an order the server holds an invoice for', () => {
      sell();
      const order = read(ok(orders.createFromOpportunity(won())).id);
      const activated = ok(orders.changeStatus(order, 'Activated'));
      let invoice: any;
      fulfillment.invoiceApi.generate(order.id).subscribe(i => invoice = i);

      const failure = refused(orders.changeStatus(activated, 'Cancelled'));
      expect(failure.code).toBe('ORDER_INVOICED');
      expect(failure.existingId).toBe(invoice.id);
      expect(failure.message).toContain('INV-1001');
      expect(read(order.id).status).toBe('Activated');
    });

    it("says the server's reason when it refuses", () => {
      sell();
      const order = read(ok(orders.createFromOpportunity(won())).id);
      server.refuse = { status: 400, error: { detail: 'The order is locked.' } };
      const failure = refused(orders.changeStatus(order, 'Activated'));
      expect(failure.code).toBe('SERVER');
      expect(failure.message).toContain('The order is locked.');
      server.refuse = null;
      expect(read(order.id).status).toBe('Draft');
    });
  });

  describe('syncOrderFromQuote', () => {
    /** The synced quote as QuoteService hands it on after an edit: 2 × 15,000 services and 1 × 8,000 support. */
    const editedQuote = (quoteId: string): Pick<Quote, 'id' | 'opportunityId' | 'quoteNumber' | 'lineItems'> => ({
      id: quoteId, opportunityId: OPP, quoteNumber: `Q-${quoteId.slice(0, 8).toUpperCase()}`,
      lineItems: [
        { id: 'qli-1', quoteId, priceBookEntryId: 'pbe-3', productId: 'prod-3', productName: 'Implementation Services', productCode: 'SVC-IMP-001',
          quantity: 2, unitPrice: 15000, listPrice: 15000, discount: 0, totalPrice: 30000 },
        { id: 'qli-2', quoteId, priceBookEntryId: 'pbe-6', productId: 'prod-6', productName: 'Annual Support Contract', productCode: 'SUP-ANN-001',
          quantity: 1, unitPrice: 8000, listPrice: 8000, discount: 0, totalPrice: 8000 },
      ],
    });

    it("re-prices the deal's Draft order on the server, keeping the line of a product it already has", () => {
      const quoteId = addQuote('Accepted', true);
      const created = ok(orders.createFromQuote(quoteId));
      const [kept] = read(created.id).items;
      server.writes = [];

      expect(settle(orders.syncOrderFromQuote(editedQuote(quoteId)))).toBe('');

      expect(server.writes).toEqual([`PUT OrderLineItems ${kept.id}`, 'POST OrderLineItems']);
      const order = read(created.id);
      expect(order.totalAmount).toBe(38000);
      expect(order.items.map(i => [i.id === kept.id, i.productCode, i.quantity])).toEqual([
        [true, 'SVC-IMP-001', 2], [false, 'SUP-ANN-001', 1],
      ]);
    });

    it('leaves an activated order alone — the server locks its lines', () => {
      const quoteId = addQuote('Accepted', true);
      const created = ok(orders.createFromQuote(quoteId));
      ok(orders.changeStatus(read(created.id), 'Activated'));
      server.writes = [];

      expect(settle(orders.syncOrderFromQuote(editedQuote(quoteId)))).toBe('');
      expect(server.writes).toEqual([]);
      expect(read(created.id).totalAmount).toBe(60000);
    });

    it('does nothing when the deal has no order, and says why when the server refuses', () => {
      const quoteId = addQuote('Accepted', true);
      expect(settle(orders.syncOrderFromQuote(editedQuote(quoteId)))).toBe('');
      expect(server.writes).toEqual([]);

      const created = ok(orders.createFromQuote(quoteId));
      server.refuse = { status: 400, error: { detail: 'Line items can only change while the order is Draft.' } };
      const warning = settle(orders.syncOrderFromQuote(editedQuote(quoteId)));
      expect(warning).toContain(created.orderNumber);
      expect(warning).toContain('Line items can only change while the order is Draft.');
    });
  });

  it("reads an account's orders a page at a time, with how many it has", () => {
    sell();
    ok(orders.createFromOpportunity(won()));
    fulfillment.seedOrder({ accountId: ACCOUNT, opportunityId: OTHER_OPP, status: 'Cancelled' });
    const page = settle(orders.listForAccount(ACCOUNT, 1));
    expect(page.total).toBe(2);
    expect(page.items.length).toBe(1);
    expect(settle(orders.listForAccount('0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b09')).total).toBe(0);
  });

  describe('contract', () => {
    const day = (offset: number) => toLocalDateString(new Date(Date.now() + offset * 86400000));
    const contract = (id: string, status: string, start = day(-30), end = day(300), accountId = ACCOUNT) => ({
      id, contractNumber: `CT-${id.slice(-4)}`, accountId, status, startDate: `${start}T00:00:00Z`, endDate: `${end}T00:00:00Z`,
    });
    const C1 = '0c0c0c0c-0c0c-40c0-80c0-0c0c0c0c0001';
    const C2 = '0c0c0c0c-0c0c-40c0-80c0-0c0c0c0c0002';
    const C9 = '0c0c0c0c-0c0c-40c0-80c0-0c0c0c0c0009';

    it("places the order under the account's one activated contract in force", () => {
      serverContracts = [contract(C1, 'Activated'), contract(C2, 'Draft'), contract(C9, 'Activated', day(-400), day(-10))];
      sell();
      const created = ok(orders.createFromOpportunity(won()));
      expect(read(created.id).contractId).toBe(C1);
    });

    it("makes no order when the account's contracts cannot be read, and says why, rather than leaving it off its contract", () => {
      sell();
      server.writes = [];
      contractsFailure = { status: 503, error: { title: 'The CRM database is down.' } };
      const refusal = refused(orders.createFromOpportunity(won()));
      expect(refusal.code).toBe('SERVER');
      expect(refusal.message).toContain('The order was not created');
      expect(refusal.message).toContain('The CRM database is down.');
      expect(server.writes).toEqual([]);
    });

    it('leaves the choice to the rep when the account has two in force, and saves it on the server', () => {
      serverContracts = [contract(C1, 'Activated'), contract(C2, 'Activated')];
      sell();
      const order = read(ok(orders.createFromOpportunity(won())).id);
      expect(order.contractId).toBeNull();
      expect(orders.contractChoices(order).map(c => c.id).sort()).toEqual([C1, C2]);
      server.writes = [];

      const placed = ok(orders.setContract(order, C2));
      expect(placed.contractId).toBe(C2);
      expect(read(order.id).contractId).toBe(C2);
      const cleared = ok(orders.setContract(placed, null));
      expect(cleared.contractId).toBeNull();
      expect(read(order.id).contractId).toBeNull();
      expect(server.writes).toEqual([`PUT Orders ${order.id}`, `PUT Orders ${order.id}`]);
    });

    it('refuses a contract that cannot take the order, and any change once activated', () => {
      serverContracts = [contract(C1, 'Activated'), contract(C2, 'Activated'), contract(C9, 'Terminated')];
      sell();
      const order = read(ok(orders.createFromOpportunity(won())).id);
      expect(refused(orders.setContract(order, C9)).code).toBe('CONTRACT_NOT_USABLE');

      const placed = ok(orders.setContract(order, C1));
      const activated = ok(orders.changeStatus(placed, 'Activated'));
      expect(refused(orders.setContract(activated, C2)).code).toBe('CONTRACT_NOT_USABLE');
      expect(read(order.id).contractId).toBe(C1);
    });
  });
});
