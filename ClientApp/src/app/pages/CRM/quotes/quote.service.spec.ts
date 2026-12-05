import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable, of, throwError } from 'rxjs';

import { AccountLifecycleService } from '../accounts/account-lifecycle.service';
import { AccountTypeGuard } from '../accounts/account-types';
import { AccountsService } from '../accounts/accounts.service';
import { OpportnitiesService } from '../opportunities/opportnities.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { CatalogStub, provideCatalogStub } from '../products/catalog.testing';
import { OrderService } from '../Sales orders/order.service';
import { QuoteResult } from './quote.models';
import {
  QuoteService, allowedNextStatuses, computeQuoteTotals, lineTotal, toIsoDate, validateQuoteLine,
} from './quote.service';
import { formatQuoteMoney } from './quote-ui';
import { SalesServerStub, provideSalesServerStub } from './sales-server.testing';

const OPP = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const OTHER_OPP = '4fa85f64-5717-4562-b3fc-2c963f66afa7';
const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The stubs answer with of(), so each call has settled by the time subscribe returns. */
function settle<T>(source: Observable<T>): T {
  let emitted = false;
  let value!: T;
  source.subscribe(v => { value = v; emitted = true; }).unsubscribe();
  if (!emitted) { throw new Error('Expected a synchronous emission'); }
  return value;
}

function ok<T>(source: Observable<QuoteResult<T>>): T {
  const result = settle(source);
  if (!result.ok) { throw new Error(`Expected success but got ${result.code}: ${result.message}`); }
  return result.value;
}

function refused<T>(source: Observable<QuoteResult<T>>): { code: string; message: string } {
  const result = settle(source);
  if (result.ok) { throw new Error('Expected the call to be refused'); }
  return result;
}

describe('quote rules', () => {
  it('formats money with its currency code and an ordinary space', () => {
    expect(formatQuoteMoney(1250, 'USD')).toBe('USD 1,250.00');
    expect(formatQuoteMoney(800000, 'EGP')).toBe('EGP 800,000.00');
  });

  it('computes a discounted line total to the cent', () => {
    expect(lineTotal(3, 19.99, 15)).toBe(50.97);
    expect(lineTotal(2, 50000, 10)).toBe(90000);
  });

  it('derives subtotal, discount and grand total from the lines', () => {
    expect(computeQuoteTotals([
      { quantity: 2, unitPrice: 100, totalPrice: 180 },
      { quantity: 1, unitPrice: 50, totalPrice: 50 },
    ])).toEqual({ subtotal: 250, discount: 8, grandTotal: 230 });
    expect(computeQuoteTotals([])).toEqual({ subtotal: 0, discount: 0, grandTotal: 0 });
  });

  it('blocks a quantity below 1, a missing or negative sales price, and a discount out of range', () => {
    expect(validateQuoteLine({ quantity: 0, unitPrice: 10 })).toContain('Quantity');
    expect(validateQuoteLine({ quantity: -2, unitPrice: 10 })).toContain('Quantity');
    expect(validateQuoteLine({ quantity: null, unitPrice: 10 })).toContain('Quantity');
    expect(validateQuoteLine({ quantity: 1, unitPrice: -0.01 })).toContain('negative');
    expect(validateQuoteLine({ quantity: 1, unitPrice: '' })).toContain('sales price');
    expect(validateQuoteLine({ quantity: 1, unitPrice: 10, discount: 101 })).toContain('Discount');
    expect(validateQuoteLine({ quantity: 1, unitPrice: 0, discount: 100 })).toBeNull();
  });

  it('advances one review step at a time and treats Accepted and Rejected as final', () => {
    expect(allowedNextStatuses('Draft')).toEqual(['In Review', 'Rejected']);
    expect(allowedNextStatuses('Presented')).toEqual(['Accepted', 'Rejected']);
    expect(allowedNextStatuses('Accepted')).toEqual([]);
    expect(allowedNextStatuses('Rejected')).toEqual([]);
  });
});

describe('QuoteService on the server', () => {
  let server: SalesServerStub;
  let catalog: CatalogStub;
  let service: QuoteService;
  let stages: { id: string; description: string }[];
  let dealDto: any;
  let editOpportunity: jasmine.Spy;
  let lifecycle: { onOpportunityWon: jasmine.Spy };
  let orders: { syncOrderFromQuote: jasmine.Spy };
  let typeRefusal: string | null;

  beforeEach(() => {
    catalog = new CatalogStub();
    server = new SalesServerStub(catalog);
    server.deal(OPP, { name: 'SNavCRM Renewal', accountId: ACCOUNT, accountName: 'SNavCRM', priceBookId: 'pb-standard', currencyCode: 'USD' });
    stages = [{ id: 'stage-open', description: 'Qualification' }, { id: 'stage-won', description: 'Closed Won' }];
    dealDto = { id: OPP, description: 'SNavCRM Renewal', accountId: ACCOUNT, opportunityStageId: 'stage-open', priceBookId: 'pb-standard' };
    editOpportunity = jasmine.createSpy('edit').and.callFake((id: string, changes: any) => {
      if (changes.priceBookId) { server.deals.get(id)!.priceBookId = changes.priceBookId; }
      return of({ data: {} });
    });
    lifecycle = { onOpportunityWon: jasmine.createSpy('onOpportunityWon') };
    orders = { syncOrderFromQuote: jasmine.createSpy('syncOrderFromQuote').and.returnValue(of('')) };
    typeRefusal = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCatalogStub(catalog),
        ...provideSalesServerStub(server),
        { provide: OrderService, useValue: orders },
        { provide: AccountLifecycleService, useValue: lifecycle },
        { provide: AccountTypeGuard, useValue: { refusal: () => of(typeRefusal) } },
        {
          provide: OpportnitiesService, useValue: {
            getById: (id: string) => id === OPP ? of(dealDto) : throwError(() => ({ status: 404, error: { title: 'RECORD NOT FOUND' } })),
            LoadDate: () => of({ Data: [dealDto, { id: OTHER_OPP, description: 'No Book Deal', accountId: ACCOUNT }], TotalCount: 2 }),
            getOpportunityStagesLookup: () => of(stages),
            edit: (...args: unknown[]) => editOpportunity(...args),
          },
        },
        { provide: AccountsService, useValue: { namesByIds: () => of([{ id: ACCOUNT, name: 'SNavCRM' }]) } },
      ],
    });
    service = TestBed.inject(QuoteService);
  });

  /** Two CRM Enterprise licences at 10% off on the deal: 90,000 in all. */
  const sellOnDeal = () => server.seedDealLine(OPP, 'pbe-1', 2, 50000, 10);

  const createQuote = (name = 'First offer') => ok(service.createQuoteFromOpportunity(OPP, { name }));

  describe('createQuoteFromOpportunity', () => {
    it("makes a Draft quote on the server with a copy of the deal's products, named from its id", () => {
      sellOnDeal();
      const quote = createQuote();

      expect(server.writes).toEqual(['POST Quotes', 'POST QuoteLineItems']);
      expect(quote.quoteNumber).toBe(`Q-${quote.id.slice(0, 8).toUpperCase()}`);
      expect(quote).toEqual(jasmine.objectContaining({
        name: 'First offer', status: 'Draft', opportunityId: OPP, opportunityName: 'SNavCRM Renewal',
        accountName: 'SNavCRM', priceBookId: 'pb-standard', priceBookName: 'Standard Price Book', currency: 'USD',
        isSyncing: false, subtotal: 100000, discount: 10, grandTotal: 90000,
      }));
      expect(quote.lineItems).toEqual([jasmine.objectContaining({
        priceBookEntryId: 'pbe-1', productName: 'CRM Enterprise License', quantity: 2, unitPrice: 50000, listPrice: 50000, discount: 10, totalPrice: 90000,
      })]);
      const expires = new Date();
      expires.setDate(expires.getDate() + 30);
      expect(quote.expirationDate).toBe(toIsoDate(expires));
    });

    it('keeps its own copy of the lines: a later change to the deal leaves the quote alone', () => {
      const line = sellOnDeal();
      const quote = createQuote();
      server.dealLines = server.dealLines.filter(l => l.id !== line.id);
      expect(settle(service.getById(quote.id))!.lineItems.length).toBe(1);
    });

    it('refuses a closed deal (won or lost), writing nothing, and says it when New Quote lists it', () => {
      for (const stage of ['Closed Won', 'Closed Lost']) {
        dealDto = { ...dealDto, opportunityStage: stage };
        const refusal = refused(service.createQuoteFromOpportunity(OPP, { name: 'Q' }));
        expect([refusal.code, refusal.message]).toEqual(['OPPORTUNITY_CLOSED', `Quotes cannot be created because this opportunity is ${stage}.`]);
        expect(settle(service.listOpportunityOptions()).find(o => o.id === OPP)!.closedReason).toContain(stage);
      }
      expect(server.writes).toEqual([]);
    });

    it('refuses a deal without a price book until one is chosen, then saves that book on the deal (Price Book Guard)', () => {
      dealDto = { ...dealDto, priceBookId: null };
      server.deals.get(OPP)!.priceBookId = undefined;
      expect(refused(service.createQuoteFromOpportunity(OPP, { name: 'Q' })).code).toBe('PRICE_BOOK_REQUIRED');
      expect(refused(service.createQuoteFromOpportunity(OPP, { name: 'Q', priceBookId: 'pb-reseller-discount' })).code).toBe('PRICE_BOOK_INVALID');
      expect(server.writes).toEqual([]);

      const quote = ok(service.createQuoteFromOpportunity(OPP, { name: 'Q', priceBookId: 'pb-gulf-premium' }));
      expect(editOpportunity).toHaveBeenCalledWith(OPP, { priceBookId: 'pb-gulf-premium' });
      expect(quote.priceBookId).toBe('pb-gulf-premium');
    });

    it('says why when the price book could not be saved on the deal, and makes no quote', () => {
      dealDto = { ...dealDto, priceBookId: null };
      editOpportunity.and.returnValue(throwError(() => ({ status: 400, error: { title: 'The price book is not active.' } })));
      const failure = refused(service.createQuoteFromOpportunity(OPP, { name: 'Q', priceBookId: 'pb-gulf-premium' }));
      expect(failure.message).toContain('The price book is not active.');
      expect(server.writes).toEqual([]);
    });

    it('refuses an opportunity that is not on the server, or that the server does not have', () => {
      expect(refused(service.createQuoteFromOpportunity('opp-local-1', { name: 'Q' })).code).toBe('OPPORTUNITY_NOT_FOUND');
      const missing = refused(service.createQuoteFromOpportunity(OTHER_OPP, { name: 'Q' }));
      expect(missing.message).toContain('RECORD NOT FOUND');
    });

    it("refuses a quote for an account whose Type takes none, with the rule's own words", () => {
      typeRefusal = 'A Competitor account takes no quotes.';
      expect(refused(service.createQuoteFromOpportunity(OPP, { name: 'Q' }))).toEqual(jasmine.objectContaining({
        code: 'ACCOUNT_TYPE', message: 'A Competitor account takes no quotes.',
      }));
    });

    it("gives the server's reason when it refuses the quote", () => {
      server.refuse = { status: 400, error: { errors: { Name: 'Name is too long.' } } };
      const failure = refused(service.createQuoteFromOpportunity(OPP, { name: 'Q' }));
      expect(failure.code).toBe('SERVER');
      expect(failure.message).toContain('Name is too long.');
    });
  });

  describe('reading', () => {
    it("reads a quote and its lines from the server, the deal's names and totals with it; none when it has no such quote", () => {
      const seeded = server.seedQuote({ opportunityId: OPP, name: 'Seeded' }, [{ entry: 'pbe-2', quantity: 1 }]);
      const quote = settle(service.getById(seeded.id))!;
      expect(quote).toEqual(jasmine.objectContaining({ name: 'Seeded', grandTotal: 25000, opportunityName: 'SNavCRM Renewal' }));
      expect(settle(service.getById('00000000-0000-4000-8000-0000000000ff'))).toBeNull();
    });

    it("lists a deal's quotes, and an account's through its deals", () => {
      server.seedQuote({ opportunityId: OPP, name: 'A' });
      server.seedQuote({ opportunityId: OTHER_OPP, name: 'B' });
      expect(settle(service.listForOpportunity(OPP)).map(q => q.name)).toEqual(['A']);
      expect(settle(service.listForOpportunities([OPP, OTHER_OPP])).map(q => q.name).sort()).toEqual(['A', 'B']);
    });

    it("offers the server's opportunities with the price book each has", () => {
      expect(settle(service.listOpportunityOptions())).toEqual([
        { id: OTHER_OPP, name: 'No Book Deal', accountName: 'SNavCRM', priceBookId: '', closedReason: '' },
        { id: OPP, name: 'SNavCRM Renewal', accountName: 'SNavCRM', priceBookId: 'pb-standard', closedReason: '' },
      ]);
    });

    it("reads a deal's created date from createdAt, never today's date", () => {
      const deal = (dto: any) => (service as any).fromOpportunityDto(dto, []);
      expect(deal({ id: OPP, createdAt: '2026-03-04T09:30:00Z' }).createdDate.toISOString()).toBe('2026-03-04T09:30:00.000Z');
      expect(deal({ id: OPP }).createdDate).toBeNull();
    });
  });

  describe('details and status', () => {
    it('saves the details on the server, and sends nothing for an untouched form', () => {
      const quote = createQuote();
      server.writes = [];
      expect(refused(service.updateDetails(quote.id, { name: '  ' })).code).toBe('VALIDATION');
      ok(service.updateDetails(quote.id, { name: quote.name }));
      expect(server.writes).toEqual([]);

      const saved = ok(service.updateDetails(quote.id, { name: 'Renamed', description: ' Net 30 ' }));
      expect(server.writes).toEqual([`PUT Quotes ${quote.id}`]);
      expect(saved).toEqual(jasmine.objectContaining({ name: 'Renamed', description: 'Net 30' }));
    });

    it('moves one review step at a time on the server, and refuses a skipped step without writing', () => {
      const quote = createQuote();
      server.writes = [];
      expect(refused(service.changeStatus(quote.id, 'Accepted')).code).toBe('INVALID_TRANSITION');
      expect(server.writes).toEqual([]);
      const change = ok(service.changeStatus(quote.id, 'In Review'));
      expect(change.quote.status).toBe('In Review');
      expect(change.dealClosed).toBeFalse();
      expect(server.writes).toEqual([`PUT Quotes ${quote.id}`]);
    });

    const walkToPresented = (quoteId: string) =>
      (['In Review', 'Approved', 'Presented'] as const).forEach(s => ok(service.changeStatus(quoteId, s)));

    it('wins the deal on the server when its synced quote is accepted (the server records the stage change)', () => {
      sellOnDeal();
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      walkToPresented(quote.id);

      const change = ok(service.changeStatus(quote.id, 'Accepted'));
      expect(change.dealClosed).toBeTrue();
      expect(editOpportunity).toHaveBeenCalledWith(OPP, jasmine.objectContaining({ opportunityStageId: 'stage-won', probability: 100 }));
      expect(lifecycle.onOpportunityWon).toHaveBeenCalledWith(jasmine.objectContaining({ id: OPP, accountId: ACCOUNT }), 'quote');
    });

    it('leaves the deal open when a quote that does not sync is accepted, and a won deal as it is', () => {
      const quote = createQuote();
      walkToPresented(quote.id);
      expect(ok(service.changeStatus(quote.id, 'Accepted')).dealClosed).toBeFalse();

      const synced = createQuote('Second');
      ok(service.startSync(synced.id, OPP));
      walkToPresented(synced.id);
      dealDto = { ...dealDto, opportunityStageId: 'stage-won' };
      expect(ok(service.changeStatus(synced.id, 'Accepted')).dealClosed).toBeFalse();
      expect(editOpportunity).not.toHaveBeenCalledWith(OPP, jasmine.objectContaining({ opportunityStageId: 'stage-won' }));
    });

    it('accepts the quote but warns when the deal could not be closed on the server', () => {
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      walkToPresented(quote.id);
      editOpportunity.and.returnValue(throwError(() => ({ status: 500, error: { title: 'Server fault' } })));
      const result = settle(service.changeStatus(quote.id, 'Accepted'));
      expect(result.ok).toBeTrue();
      expect(result.ok && result.warning).toContain('Server fault');

      stages = [{ id: 'stage-open', description: 'Qualification' }];
      const other = createQuote('Other');
      ok(service.startSync(other.id, OPP));
      walkToPresented(other.id);
      const noStage = settle(service.changeStatus(other.id, 'Accepted'));
      expect(noStage.ok && noStage.warning).toContain('no "Closed Won" opportunity stage');
    });

    it('deletes the quote on the server', () => {
      const quote = createQuote();
      settle(service.delete(quote.id));
      expect(server.quotes).toEqual([]);
    });
  });

  describe('syncing', () => {
    it("starts a sync on the server: one synced quote per deal, whose lines become the deal's products and amount", () => {
      sellOnDeal();
      const first = createQuote('First');
      const second = createQuote('Second');
      ok(service.addLineItems(second.id, [{ priceBookEntryId: 'pbe-3', quantity: 1 }]));
      ok(service.startSync(first.id, OPP));
      server.writes = [];

      const outcome = ok(service.startSync(second.id, OPP));
      expect(server.writes).toEqual([`POST Quotes/SyncQuote ${second.id}`]);
      expect(outcome).toEqual(jasmine.objectContaining({ isSyncing: true, opportunityLineItems: 2, opportunityAmount: 105000 }));
      expect(settle(service.listForOpportunity(OPP)).filter(q => q.isSyncing).map(q => q.name)).toEqual(['Second']);
      expect(server.deals.get(OPP)!.amount).toBe(105000);
      expect(orders.syncOrderFromQuote).toHaveBeenCalledWith(jasmine.objectContaining({ id: second.id }));
    });

    it('refuses to sync a quote with a deal it does not belong to', () => {
      const quote = createQuote();
      expect(refused(service.startSync(quote.id, OTHER_OPP)).code).toBe('OPPORTUNITY_MISMATCH');
      expect(server.writes).not.toContain(`POST Quotes/SyncQuote ${quote.id}`);
    });

    it("pushes a synced quote's line edits to the deal, updating its lines in place rather than making them again", () => {
      sellOnDeal();
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      const [dealLine] = server.dealLines;
      server.writes = [];

      const [line] = settle(service.getById(quote.id))!.lineItems;
      const saved = ok(service.updateLineItems(quote.id, [{ id: line.id, quantity: 3, unitPrice: 50000, discount: 10 }]));
      expect(saved.grandTotal).toBe(135000);
      expect(server.writes).toEqual([`PUT QuoteLineItems ${line.id}`, `PUT OpportunityProducts ${dealLine.id}`]);
      expect(server.dealLines.map(l => [l.id, l.quantity])).toEqual([[dealLine.id, 3]]);
      expect(server.deals.get(OPP)!.amount).toBe(135000);
    });

    it('leaves the deal alone while the quote does not sync', () => {
      const dealLine = sellOnDeal();
      const quote = createQuote();
      server.writes = [];
      ok(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-3', quantity: 1 }]));
      expect(server.writes).toEqual(['POST QuoteLineItems']);
      expect(server.dealLines.map(l => l.id)).toEqual([dealLine.id]);
    });

    it("saves the quote's lines but warns when the synced deal could not be updated", () => {
      sellOnDeal();
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      spyOn(TestBed.inject(OpportunityProductApiService), 'replace').and.returnValue(throwError(() => ({ status: 0 })));
      const result = settle(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-3', quantity: 1 }]));
      expect(result.ok).toBeTrue();
      expect(result.ok && result.warning).toContain('was not updated to match');
    });

    it("lets the synced quote follow the deal's products, line by line", () => {
      sellOnDeal();
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      const [quoteLine] = settle(service.getById(quote.id))!.lineItems;
      server.dealLines[0].quantity = 5;
      server.writes = [];

      const followed = settle(service.followOpportunity(OPP, server.dealLines))!;
      expect(followed.quote.id).toBe(quote.id);
      expect(followed.warning).toBe('');
      expect(server.writes).toEqual([`PUT QuoteLineItems ${quoteLine.id}`]);
      expect(followed.quote.lineItems[0].quantity).toBe(5);
      // The deal's order follows the quote too.
      expect(orders.syncOrderFromQuote).toHaveBeenCalledWith(jasmine.objectContaining({ id: quote.id }));
      expect(settle(service.followOpportunity(OTHER_OPP, []))).toBeNull();
    });

    it("saves a synced quote's lines but warns when the deal's order could not follow them", () => {
      sellOnDeal();
      const quote = createQuote();
      ok(service.startSync(quote.id, OPP));
      orders.syncOrderFromQuote.and.returnValue(of('Order ORD-1A2B3C4D was not updated to match: The order is locked.'));
      const result = settle(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-3', quantity: 1 }]));
      expect(result.ok).toBeTrue();
      expect(result.ok && result.warning).toContain('The order is locked.');
      expect(orders.syncOrderFromQuote).toHaveBeenCalledWith(jasmine.objectContaining({ id: quote.id }));
    });
  });

  describe('line items', () => {
    it('only adds products sold from the quote price book, and blocks an invalid row without writing', () => {
      const quote = createQuote();
      server.writes = [];
      expect(refused(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-7', quantity: 1 }])).message).toContain('no longer sold');
      expect(refused(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-1', quantity: 0 }])).code).toBe('VALIDATION');
      expect(server.writes).toEqual([]);
    });

    it('prices a quote on a deal without a book from the Standard Price Book, which the deal then keeps', () => {
      server.deals.get(OPP)!.priceBookId = undefined;
      const quote = server.seedQuote({ opportunityId: OPP, name: 'Unpriced' });
      const saved = ok(service.addLineItems(quote.id, [{ priceBookEntryId: 'pbe-2', quantity: 1 }]));
      expect(editOpportunity).toHaveBeenCalledWith(OPP, { priceBookId: 'pb-standard' });
      expect(saved.priceBookId).toBe('pb-standard');
    });

    it('removes a line on the server, and says when it is already gone', () => {
      sellOnDeal();
      const quote = createQuote();
      const [line] = quote.lineItems;
      expect(ok(service.removeLineItem(quote.id, line.id)).lineItems).toEqual([]);
      expect(refused(service.removeLineItem(quote.id, line.id)).code).toBe('NOT_FOUND');
    });
  });

});
