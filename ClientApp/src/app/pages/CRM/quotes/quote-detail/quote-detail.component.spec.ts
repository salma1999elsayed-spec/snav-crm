import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Location } from '@angular/common';
import { ActivatedRoute, Navigation, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { AccountLifecycleService } from '../../accounts/account-lifecycle.service';
import { AccountTypeGuard } from '../../accounts/account-types';
import { ContractService } from '../../contracts/contract.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { CatalogStub, provideCatalogStub } from '../../products/catalog.testing';
import { ServerQuote } from '../quote-api.service';
import { QuoteDetailComponent } from './quote-detail.component';
import { SalesServerStub, provideSalesServerStub } from '../sales-server.testing';

const OPP = '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e';

describe('QuoteDetailComponent', () => {
  let fixture: ComponentFixture<QuoteDetailComponent>;
  let component: QuoteDetailComponent;
  let server: SalesServerStub;
  let messages: MessageService;
  let onOpportunityWon: jasmine.Spy;
  let edit: jasmine.Spy;
  let dealStage: string;
  const params = new BehaviorSubject(convertToParamMap({}));
  const STAGES = [{ id: 'stage-open', description: 'Qualification' }, { id: 'stage-won', description: 'Closed Won' }];

  beforeEach(async () => {
    server = new SalesServerStub(new CatalogStub());
    server.deal(OPP, { name: 'SNavCRM Renewal', accountName: 'SNavCRM', priceBookId: 'pb-standard', currencyCode: 'USD' });
    dealStage = 'stage-open';
    edit = jasmine.createSpy('edit').and.callFake((_id: string, changes: any) => {
      if (changes.opportunityStageId) { dealStage = changes.opportunityStageId; }
      return of({ data: {} });
    });
    await TestBed.configureTestingModule({
      imports: [QuoteDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        provideAllPermissions(),
        // The server's catalogue and its quotes, answered at once.
        provideCatalogStub(server.catalog),
        ...provideSalesServerStub(server),
        { provide: AccountTypeGuard, useValue: { refusal: () => of(null) } },
        {
          provide: OpportnitiesService, useValue: {
            getById: () => of({ id: OPP, description: 'SNavCRM Renewal', opportunityStageId: dealStage }),
            getOpportunityStagesLookup: () => of(STAGES),
            edit: (...args: unknown[]) => edit(...args),
          },
        },
      ],
    }).compileComponents();

    onOpportunityWon = spyOn(TestBed.inject(AccountLifecycleService), 'onOpportunityWon').and.returnValue(of(null) as any);
  });

  /** A quote on the server carrying two CRM Enterprise licences at 10% off. */
  const quoteOnServer = (over: Partial<ServerQuote> = {}): ServerQuote =>
    server.seedQuote({ opportunityId: OPP, name: 'SNavCRM Proposal', ...over }, [{ entry: 'pbe-1', quantity: 2, unitPrice: 50000, discount: 10 }]);

  const open = (quoteId: string) => {
    params.next(convertToParamMap({ id: quoteId }));
    fixture = TestBed.createComponent(QuoteDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    messages = fixture.debugElement.injector.get(MessageService);
  };

  /** Moves the open quote through each review step with the Change Status dialog. */
  const walkToAccepted = () => {
    for (const step of ['In Review', 'Approved', 'Presented', 'Accepted'] as const) {
      component.openStatus();
      expect(component.statusOptions[0]).toBe(step);
      component.saveStatus();
    }
  };

  it('reads the quote and its lines from the server when it opens, named from its id and with its totals', () => {
    const quote = quoteOnServer();
    open(quote.id);
    expect(component.quote).toEqual(jasmine.objectContaining({
      quoteNumber: quote.quoteNumber, opportunityName: 'SNavCRM Renewal', grandTotal: 90000, subtotal: 100000, discount: 10,
    }));
    expect(fixture.nativeElement.textContent).not.toContain('Billing Address');
    expect(fixture.nativeElement.textContent).not.toContain('Terms');
  });

  it('says why the quote could not be read, keeps nothing older, and can try again', () => {
    const quote = quoteOnServer();
    server.failReads = { status: 0 };
    open(quote.id);
    const error = () => fixture.nativeElement.querySelector('[data-test="quote-error"]') as HTMLElement | null;
    expect(component.quote).toBeNull();
    expect(error()?.textContent).toContain('could not be read from the server');

    server.failReads = null;
    (error()!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.quote?.id).toBe(quote.id);
    expect(error()).toBeNull();
  });

  it("syncs from the quote page: the server replaces the deal's products with the quote's lines", () => {
    const quote = quoteOnServer();
    server.seedDealLine(OPP, 'pbe-4', 3);
    open(quote.id);

    component.openSync();
    expect(component.displaySync).toBeTrue();
    expect(component.syncTarget).toEqual({ count: 1, amount: 6000 });
    component.confirmSync();

    expect(component.quote!.isSyncing).toBeTrue();
    expect(server.writes).toContain(`POST Quotes/SyncQuote ${quote.id}`);
    expect(server.dealLines.map(i => [i.pricebookEntryId, i.quantity, i.totalPrice])).toEqual([['pbe-1', 2, 90000]]);
    expect(server.deals.get(OPP)!.amount).toBe(90000);
    // The server has no call that stops a sync, so the page offers none.
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Stop Sync');
  });

  it('adds products on the server and shows the quote as the server then holds it', () => {
    const quote = quoteOnServer();
    open(quote.id);
    component.openAdd();
    const row = component.addRows.find(r => r.entry.id === 'pbe-4')!;
    row.selected = true;
    row.quantity = 3;
    component.addProducts();

    expect(server.writes).toEqual(['POST QuoteLineItems']);
    expect(component.displayAdd).toBeFalse();
    expect(component.quote!.lineItems.length).toBe(2);
    expect(component.quote!.grandTotal).toBe(96000);
  });

  it('accepting the syncing quote moves the opportunity to Closed Won on the server and says so', () => {
    const quote = quoteOnServer({ isSynced: true });
    open(quote.id);
    const toast = spyOn(messages, 'add');

    walkToAccepted();

    expect(component.quote!.status).toBe('Accepted');
    expect(edit).toHaveBeenCalledWith(OPP, jasmine.objectContaining({ opportunityStageId: 'stage-won', probability: 100 }));
    expect(onOpportunityWon).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: OPP }), 'quote');
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ summary: 'Quote accepted — deal won' }));
  });

  it('accepting a quote that is not syncing leaves the opportunity open', () => {
    const quote = quoteOnServer();
    open(quote.id);
    const toast = spyOn(messages, 'add');

    walkToAccepted();

    expect(component.quote!.status).toBe('Accepted');
    expect(edit).not.toHaveBeenCalled();
    expect(onOpportunityWon).not.toHaveBeenCalled();
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ summary: 'Status changed' }));
  });

  it('keeps a refused status change in the dialog, with the server\'s reason', () => {
    const quote = quoteOnServer();
    open(quote.id);
    server.refuse = { status: 400, error: { errors: { Status: 'Status is locked.' } } };
    component.openStatus();
    component.saveStatus();
    expect(component.displayStatus).toBeTrue();
    expect(component.statusError).toContain('Status is locked.');
    expect(component.quote!.status).toBe('Draft');
  });

  it('keeps the saved totals in the PDF Preview while the lines are being edited', () => {
    open(quoteOnServer().id);
    component.startEditLines();
    component.lineDrafts[component.quote!.lineItems[0].id].unitPrice = 10;
    expect(component.displayTotals.subtotal).toBe(20);

    component.activeTab = 'preview';
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('− USD10,000.00');
  });

  describe('Back', () => {
    /** Opens the quote as if the app navigated to it from `from`; with no `from`, as a pasted link or a reload. */
    const openFrom = (quoteId: string, from?: string) => {
      const router = TestBed.inject(Router);
      const previous = from ? { finalUrl: router.parseUrl(from), extractedUrl: router.parseUrl(from) } : null;
      spyOn(router, 'getCurrentNavigation').and.returnValue({ previousNavigation: previous } as unknown as Navigation);
      open(quoteId);
      return router;
    };
    const backButton = () => fixture.nativeElement.querySelector('[data-test="quote-back"]') as HTMLButtonElement;

    it('goes back to the opportunity the quote was opened from, as the browser would, keeping its state', () => {
      const quote = quoteOnServer();
      openFrom(quote.id, `/crm/leads/opportunity-detail/${OPP}?tab=quotes`);
      const back = spyOn(TestBed.inject(Location), 'back');

      expect(backButton().textContent).toContain('Back to Opportunity');
      backButton().click();
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('says where it goes back to: the quote list, or just Back from any other page', () => {
      const quote = quoteOnServer();
      openFrom(quote.id, '/crm/quotes');
      expect(component.backLabel).toBe('Back to Quotes');

      fixture.destroy();
      const router = TestBed.inject(Router);
      (router.getCurrentNavigation as jasmine.Spy).and.returnValue({
        previousNavigation: { finalUrl: router.parseUrl('/crm/leads/accounts/9') },
      } as unknown as Navigation);
      open(quote.id);
      expect(component.backLabel).toBe('Back');
    });

    it(`opened directly, goes to the quote's opportunity instead of leaving the app`, () => {
      const quote = quoteOnServer();
      const router = openFrom(quote.id);
      const navigate = spyOn(router, 'navigate').and.resolveTo(true);
      const back = spyOn(TestBed.inject(Location), 'back');

      expect(backButton().textContent).toContain('Back to Opportunity');
      backButton().click();
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/opportunity-detail', OPP]);
      expect(back).not.toHaveBeenCalled();
    });
  });

  describe('orders', () => {
    const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const createButton = () => fixture.nativeElement.querySelector('[data-test="quote-create-order"]') as HTMLButtonElement | null;
    const ordersError = () => fixture.nativeElement.querySelector('[data-test="quote-orders-error"]') as HTMLElement | null;

    beforeEach(() => {
      // The account has no contracts (the server's list, read by account when an order is made).
      spyOn(TestBed.inject(ContractService), 'listForAccount').and.returnValue(of([]));
    });

    it("creates the order from the accepted quote on the server (which copies its lines), then shows it as the quote's order", () => {
      const quote = quoteOnServer({ status: 'Accepted', accountId: ACCOUNT, accountName: 'SNavCRM' });
      open(quote.id);
      fixture.detectChanges();
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      createButton()!.click();

      const [order] = server.fulfillment.orders;
      expect(server.writes).toEqual(['POST Orders']);
      expect(order.quoteId).toBe(quote.id);
      expect(server.fulfillment.orderLines.map(l => [l.productCode, l.quantity])).toEqual([['CRM-ENT-001', 2]]);
      expect(navigate).toHaveBeenCalledWith(['/crm/orders', order.id]);

      open(quote.id);
      fixture.detectChanges();
      expect(createButton()).toBeNull();
      expect(fixture.nativeElement.textContent).toContain(`View Order ${order.orderNumber}`);
    });

    it("says why the deal's orders could not be read, and can try again", () => {
      const quote = quoteOnServer({ status: 'Accepted', accountId: ACCOUNT });
      open(quote.id);
      server.failReads = { status: 503 };
      component.loadOrders();
      fixture.detectChanges();
      expect(ordersError()?.textContent).toContain('could not be read from the server');

      server.failReads = null;
      (ordersError()!.querySelector('a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(ordersError()).toBeNull();
    });
  });
});
