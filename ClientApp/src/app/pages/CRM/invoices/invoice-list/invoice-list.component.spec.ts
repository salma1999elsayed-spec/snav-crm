import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { InvoiceListComponent } from './invoice-list.component';

describe('InvoiceListComponent', () => {
  let component: InvoiceListComponent;
  let fixture: ComponentFixture<InvoiceListComponent>;
  /** What the last Invoices page asked the server for. */
  let lastQuery: ServerPageQuery | undefined;
  let rows: any[];
  const pageApi = {
    page: (entity: string, _i: number, _s: number, q: ServerPageQuery = {}) => {
      if (entity !== 'Invoices') { return of({ items: [], total: 0 }); }
      lastQuery = q;
      return of({ items: rows, total: rows.length });
    },
  };

  beforeEach(async () => {
    rows = [];
    await TestBed.configureTestingModule({
      imports: [InvoiceListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        { provide: CrmPageApi, useValue: pageApi },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InvoiceListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("shows the server's figures for each invoice: paid, balance due and payment status", () => {
    rows = [{
      id: '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a01', invoiceNumber: 'INV-1001', orderNumber: 'ORD-1A2B3C4D', totalAmount: 1000,
      amountPaid: 400, balanceDue: 600, paymentStatus: 'Partial', currency: 'USD', invoiceDate: '2026-10-01T00:00:00Z', dueDate: '2026-10-31T00:00:00Z',
    }];
    component.paging.load();
    fixture.detectChanges();
    expect(component.paging.items.map(i => [i.invoiceNumber, i.amountPaid, i.balanceDue, i.paymentStatus]))
      .toEqual([['INV-1001', 400, 600, 'Partial']]);
  });

  it('asks the server for one payment status, with buttons that count nothing on the device', () => {
    const buttons = () => Array.from(fixture.nativeElement.querySelectorAll('[aria-label="Filter by payment status"] button') as NodeListOf<HTMLButtonElement>);
    expect(buttons().map(b => b.textContent!.trim())).toEqual(['All', 'Unpaid', 'Partial', 'Paid', 'Overdue']);
    component.setStatusFilter('Overdue');
    expect(lastQuery?.filters?.['PaymentStatus']).toBe('Overdue');
  });

  it('tells no invoices yet from no match, and says when the server could not be read', () => {
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No invoices yet');
    component.setStatusFilter('Paid');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No invoices match your search and filters.');

    spyOn(pageApi, 'page').and.returnValue(throwError(() => new Error('Gateway down')) as any);
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="list-error"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No invoices yet');
  });
});
