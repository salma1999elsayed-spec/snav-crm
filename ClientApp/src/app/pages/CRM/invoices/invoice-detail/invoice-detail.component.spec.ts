import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of } from 'rxjs';

import { CatalogStub } from '../../products/catalog.testing';
import { SalesServerStub, provideSalesServerStub } from '../../quotes/sales-server.testing';
import { toIsoDate } from '../../quotes/quote.service';
import { CrmPageApi } from '../../shared/server-paging';
import { invoiceFromServer } from '../invoice-api.service';
import { Invoice } from '../invoice.models';
import { InvoiceService } from '../invoice.service';
import { InvoiceDetailComponent } from './invoice-detail.component';

const OPP = '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e';
const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('InvoiceDetailComponent', () => {
  let component: InvoiceDetailComponent;
  let fixture: ComponentFixture<InvoiceDetailComponent>;
  let server: SalesServerStub;
  let messages: MessageService;
  const params = new BehaviorSubject(convertToParamMap({}));

  beforeEach(async () => {
    server = new SalesServerStub(new CatalogStub());
    server.deal(OPP, { name: 'Veynor Renewal', accountId: ACCOUNT, accountName: 'Veynor', currencyCode: 'USD' });
    await TestBed.configureTestingModule({
      imports: [InvoiceDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        ...provideSalesServerStub(server),
        // The invoice's opportunity, named from a page of Opportunitys.
        { provide: CrmPageApi, useValue: { page: () => of({ items: [{ id: OPP, description: 'Veynor Renewal' }], total: 1 }) } },
      ],
    }).compileComponents();
  });

  /** An invoice on the server for an activated order of 96,000. */
  const invoiceOnServer = (): Invoice => {
    const order = server.fulfillment.seedOrder({ accountId: ACCOUNT, accountName: 'Veynor', opportunityId: OPP, status: 'Activated' },
      [{ entry: 'pbe-1', quantity: 2, unitPrice: 50000, discount: 10 }, { entry: 'pbe-4', quantity: 3, unitPrice: 2000 }]);
    let invoice!: Invoice;
    server.fulfillment.invoiceApi.generate(order.id).subscribe(i => invoice = i);
    server.writes = [];
    return invoice;
  };

  const open = (invoiceId: string) => {
    params.next(convertToParamMap({ id: invoiceId }));
    fixture = TestBed.createComponent(InvoiceDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    messages = fixture.debugElement.injector.get(MessageService);
  };

  const text = () => (fixture.nativeElement as HTMLElement).textContent || '';

  it("reads the invoice, its lines and payments from the server, with the server's figures and its opportunity's name", () => {
    const invoice = invoiceOnServer();
    open(invoice.id);
    fixture.detectChanges();
    expect(component.invoice).toEqual(jasmine.objectContaining({
      invoiceNumber: 'INV-1001', totalAmount: 96000, amountPaid: 0, balanceDue: 96000, paymentStatus: 'Unpaid', opportunityName: 'Veynor Renewal',
    }));
    expect(component.invoice!.items.length).toBe(2);
    expect(text()).toContain('Veynor Renewal');
    expect(text()).not.toContain('History');
  });

  it('says why the invoice could not be read, keeps nothing older, and can try again', () => {
    const invoice = invoiceOnServer();
    server.failReads = { status: 0 };
    open(invoice.id);
    fixture.detectChanges();
    const error = () => fixture.nativeElement.querySelector('[data-test="invoice-error"]') as HTMLElement | null;
    expect(component.invoice).toBeNull();
    expect(error()?.textContent).toContain('could not be read from the server');
    expect(text()).not.toContain('could not be found');

    server.failReads = null;
    (error()!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.invoice?.id).toBe(invoice.id);
  });

  it("records a payment on the server and shows the invoice as the server answered", () => {
    const invoice = invoiceOnServer();
    open(invoice.id);
    const toast = spyOn(messages, 'add');

    component.openPayment();
    component.paymentDraft = { amount: 40000, paymentDate: toIsoDate(new Date()), method: 'Cash', reference: 'R-1' };
    component.recordPayment();

    expect(server.writes).toEqual([`POST Payments/RecordPayment ${invoice.id}`]);
    expect(component.displayPayment).toBeFalse();
    expect(component.invoice).toEqual(jasmine.objectContaining({ amountPaid: 40000, balanceDue: 56000, paymentStatus: 'Partial' }));
    expect(component.invoice!.opportunityName).toBe('Veynor Renewal');
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ summary: 'Payment recorded' }));
  });

  it("keeps the dialog open with the server's reason when it refuses the payment", () => {
    const invoice = invoiceOnServer();
    open(invoice.id);
    component.openPayment();
    server.refuse = { status: 400, error: { detail: 'Payment date cannot be before the invoice date.' } };

    component.recordPayment();

    expect(component.displayPayment).toBeTrue();
    expect(component.paymentError).toContain('Payment date cannot be before the invoice date.');
    expect(component.invoice!.balanceDue).toBe(96000);
  });

});
