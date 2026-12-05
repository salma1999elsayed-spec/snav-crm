import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AccountTypeGuard } from '../../accounts/account-types';
import { ContractService } from '../../contracts/contract.service';
import { CatalogStub, provideCatalogStub } from '../../products/catalog.testing';
import { SalesServerStub, provideSalesServerStub } from '../../quotes/sales-server.testing';
import { Order } from '../order.models';
import { OrderDetailComponent } from './order-detail.component';

const OPP = '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e';
const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('OrderDetailComponent', () => {
  let component: OrderDetailComponent;
  let fixture: ComponentFixture<OrderDetailComponent>;
  let server: SalesServerStub;
  let messages: MessageService;
  const params = new BehaviorSubject(convertToParamMap({}));

  beforeEach(async () => {
    server = new SalesServerStub(new CatalogStub());
    server.deal(OPP, { name: 'Veynor Renewal', accountId: ACCOUNT, accountName: 'Veynor', priceBookId: 'pb-standard', currencyCode: 'USD' });
    await TestBed.configureTestingModule({
      imports: [OrderDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        provideCatalogStub(server.catalog),
        ...provideSalesServerStub(server),
        { provide: AccountTypeGuard, useValue: { refusal: () => of(null) } },
        MessageService,
        ConfirmationService,
      ],
    }).compileComponents();
    // The account has no contracts (the server's list, read by account).
    spyOn(TestBed.inject(ContractService), 'listForAccount').and.returnValue(of([]));
  });

  /** A Draft order on the server: 2 CRM Enterprise licences at 10% off and 3 training packages, 96,000 in all. */
  const orderOnServer = (over: Partial<Order> = {}): Order => server.fulfillment.seedOrder(
    { accountId: ACCOUNT, opportunityId: OPP, ...over },
    [{ entry: 'pbe-1', quantity: 2, unitPrice: 50000, discount: 10 }, { entry: 'pbe-4', quantity: 3, unitPrice: 2000 }]);

  const open = (orderId: string) => {
    params.next(convertToParamMap({ id: orderId }));
    fixture = TestBed.createComponent(OrderDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    messages = fixture.debugElement.injector.get(MessageService);
  };

  const text = () => (fixture.nativeElement as HTMLElement).textContent || '';
  const button = (label: string) => (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
    .find(b => (b.textContent || '').includes(label) || b.getAttribute('label') === label);

  it('reads the order, its lines, its invoices and its price book from the server when it opens', () => {
    const order = orderOnServer();
    open(order.id);
    expect(component.order).toEqual(jasmine.objectContaining({
      orderNumber: order.orderNumber, status: 'Draft', opportunityName: 'Veynor Renewal', accountName: 'Veynor', totalAmount: 96000,
    }));
    expect(component.order!.items.map(i => i.productCode)).toEqual(['CRM-ENT-001', 'TRN-BAS-001']);
    expect(component.priceBookName).toBe('Standard Price Book');
    fixture.detectChanges();
    expect(text()).toContain('Standard Price Book');
    // Nothing the server does not keep: no history, no activated or fulfilled date.
    expect(text()).not.toContain('History');
    expect(text()).not.toContain('Activated');
  });

  it('says why the order could not be read, keeps nothing older, and can try again', () => {
    const order = orderOnServer();
    server.failReads = { status: 0 };
    open(order.id);
    fixture.detectChanges();
    const error = () => fixture.nativeElement.querySelector('[data-test="order-error"]') as HTMLElement | null;
    expect(component.order).toBeNull();
    expect(error()?.textContent).toContain('could not be read from the server');
    expect(text()).not.toContain('could not be found');

    server.failReads = null;
    (error()!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.order?.id).toBe(order.id);
    expect(error()).toBeNull();
  });

  it('says so when the server has no such order', () => {
    open('0f0f0f0f-0f0f-40f0-80f0-0f0f0f0f0f0f');
    fixture.detectChanges();
    expect(text()).toContain('That order could not be found');
  });

  it("activates the order on the server and shows the server's answer", () => {
    const order = orderOnServer();
    open(order.id);
    fixture.detectChanges();
    const toast = spyOn(messages, 'add');

    component.activate();
    fixture.detectChanges();

    expect(server.writes).toEqual([`PUT Orders ${order.id}`]);
    expect(server.fulfillment.orders[0].status).toBe('Activated');
    expect(component.order!.status).toBe('Activated');
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'success', summary: 'Order activated' }));
  });

  it("shows the server's reason when it refuses, and keeps the order as it was", () => {
    const order = orderOnServer();
    open(order.id);
    const toast = spyOn(messages, 'add');
    server.refuse = { status: 400, error: { detail: 'The order is locked.' } };

    component.activate();

    expect(component.order!.status).toBe('Draft');
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'error', summary: 'Status not changed' }));
    expect(toast.calls.mostRecent().args[0].detail).toContain('The order is locked.');
  });

  it("generates the invoice on the server and opens it; an invoiced order shows it and cannot be cancelled", () => {
    const order = orderOnServer({ status: 'Activated' });
    open(order.id);
    fixture.detectChanges();
    expect(button('Generate Invoice')).toBeDefined();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

    component.generateInvoice();

    const [invoice] = server.fulfillment.invoices;
    expect(invoice.invoiceNumber).toBe('INV-1001');
    expect(navigate).toHaveBeenCalledWith(['/crm/invoices', invoice.id]);

    open(order.id);
    fixture.detectChanges();
    expect(component.invoice?.invoiceNumber).toBe('INV-1001');
    expect(text()).toContain('View Invoice INV-1001');
    expect(component.canCancel).toBeFalse();
    expect(button('Generate Invoice')).toBeUndefined();
  });

  it("says why the order's invoices could not be read, and offers no invoice or cancel until they are", () => {
    const order = orderOnServer({ status: 'Activated' });
    open(order.id);
    server.failReads = { status: 503 };
    component.loadInvoices();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="invoices-error"]')).not.toBeNull();
    expect(component.canGenerateInvoice).toBeFalse();

    server.failReads = null;
    component.loadInvoices();
    expect(component.canGenerateInvoice).toBeTrue();
  });

  describe('the Balance Due in the header', () => {
    const balance = () => (Array.from(fixture.nativeElement.querySelectorAll('.pb-metric-label')) as HTMLElement[])
      .find(l => l.textContent === 'Balance Due')!.nextElementSibling!.textContent!.trim();

    it('on an order with no invoice says it is not invoiced', () => {
      open(orderOnServer().id);
      fixture.detectChanges();
      expect(balance()).toBe('Not invoiced');

      fixture.detectChanges();
      expect(balance()).toBe('Not invoiced');
    });
  });

  describe('the Invoices card with no invoices', () => {
    const card = () => (fixture.nativeElement.querySelector('[data-test="no-invoices"]') as HTMLElement | null)?.textContent?.trim();

    it('on a CRM order points to Generate Invoice, which the page offers', () => {
      open(orderOnServer({ status: 'Activated' }).id);
      fixture.detectChanges();
      expect(card()).toBe('Not invoiced yet. Use Generate Invoice to bill this order.');
      expect(button('Generate Invoice')).toBeDefined();
    });

    it('on a CRM order not yet activated says when it can be invoiced', () => {
      open(orderOnServer().id);
      fixture.detectChanges();
      expect(card()).toBe('Orders are invoiced once they are activated.');
    });

  });

  describe("the account's contracts", () => {
    const listForAccount = () => TestBed.inject(ContractService).listForAccount as jasmine.Spy;
    const error = () => fixture.nativeElement.querySelector('[data-test="contracts-error"]') as HTMLElement | null;

    it("gives the server's reason when they cannot be read, not that the account has none, and can try again", () => {
      listForAccount().and.returnValue(throwError(() => ({ status: 503, error: { title: 'The CRM database is down.' } })));
      open(orderOnServer().id);
      fixture.detectChanges();
      expect(error()?.textContent).toContain('The CRM database is down.');
      expect(text()).not.toContain('No activated contract for this account');

      listForAccount().and.returnValue(of([]));
      (error()!.querySelector('a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(error()).toBeNull();
      expect(text()).toContain('No activated contract for this account');
    });

  });
});
