import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, switchMap } from 'rxjs';

import { catalogErrorText } from '../products/catalog.service';
import { formatQuoteMoney } from '../quotes/quote-ui';
import { roundMoney } from '../shared/line-item-pricing';
import { CrmPageApi, ServerPage } from '../shared/server-paging';
import { InvoiceApiService, invoiceFromServer } from './invoice-api.service';
import { Invoice, InvoiceFailureCode, InvoiceResult, PAYMENT_METHODS, PaymentInput } from './invoice.models';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Why a payment cannot be recorded, or null when it can: what the payment dialog says as the user types. The
 * server checks the same (paid in full, more than the balance, a date before the invoice) and has the last word.
 */
export function validatePayment(
  input: PaymentInput,
  invoice: Pick<Invoice, 'balanceDue' | 'invoiceDate' | 'currency'>,
  today: string,
): string | null {
  if (roundMoney(invoice.balanceDue) <= 0) { return 'This invoice is already paid in full.'; }
  const raw = input.amount;
  const amount = Number(raw);
  if (raw === null || raw === undefined || String(raw).trim() === '' || !Number.isFinite(amount)) {
    return 'Enter the amount received.';
  }
  if (roundMoney(amount) <= 0) { return 'Payment amount must be greater than zero.'; }
  if (roundMoney(amount) > roundMoney(invoice.balanceDue)) {
    return `Payment cannot exceed the balance due of ${formatQuoteMoney(invoice.balanceDue, invoice.currency)}.`;
  }
  if (!ISO_DATE.test(input.paymentDate || '')) { return 'Enter the payment date.'; }
  if (input.paymentDate > today) { return 'Payment date cannot be in the future.'; }
  if (input.paymentDate < invoice.invoiceDate) { return 'Payment date cannot be before the invoice date.'; }
  if (!(PAYMENT_METHODS as readonly string[]).includes(input.method)) { return 'Choose a payment method.'; }
  return null;
}

type Failure = { ok: false; code: InvoiceFailureCode; message: string };

/**
 * What the screens ask for invoices: read from the server when a screen opens (InvoiceApiService), generated and paid
 * on the server, which numbers them and works out what is paid, due and overdue. A refused write comes back as a
 * failure carrying the server's reason; nothing is kept on the device.
 */
@Injectable({ providedIn: 'root' })
export class InvoiceService {

  constructor(
    private api: InvoiceApiService,
    // Names an invoice's opportunity (the server sends its id only).
    private pageApi: CrmPageApi,
  ) { }

  // ── reads ──────────────────────────────────────────────────────────────────

  /** A page of invoices as the server sent it (Invoices/page rows), shaped as the list shows them. */
  fromServerRows(rows: any[]): Invoice[] {
    return rows.map(invoiceFromServer);
  }

  /**
   * An invoice with its lines and payments, and its opportunity's name (read by id; without it the page still links
   * to the opportunity). Null when the server has no such invoice; a failed read errors with the server's reason.
   */
  getById(id: string): Observable<Invoice | null> {
    return this.api.get(id).pipe(switchMap(invoice => {
      if (!invoice?.opportunityId) { return of(invoice); }
      return this.pageApi.page<any>('Opportunitys', 1, 6, { filters: { Id: { value: invoice.opportunityId, op: 'in' } } }).pipe(
        map(page => {
          const opp = page.items.find(o => o?.id === invoice.opportunityId);
          return { ...invoice, opportunityName: opp?.description || opp?.name || '' };
        }),
        catchError(() => of(invoice)),
      );
    }));
  }

  /** An order's invoices, as the server lists them (no lines). */
  listForOrder(orderId: string): Observable<Invoice[]> {
    return this.api.forOrder(orderId);
  }

  /** The first page of an account's invoices and how many it has. */
  listForAccount(accountId: string, pageSize = 6): Observable<ServerPage<Invoice>> {
    return this.api.forAccount(accountId, pageSize);
  }

  // ── generate ───────────────────────────────────────────────────────────────

  /**
   * Bills an Activated or Fulfilled order in full, on the server, which numbers the invoice and makes it due in its
   * default terms. Its refusals (an order not activated, already invoiced, with no lines) come back
   * with its reason.
   */
  generateFromOrder(orderId: string): Observable<InvoiceResult> {
    return this.api.generate(orderId).pipe(
      map(invoice => this.succeed(invoice)),
      catchError(err => of(this.failure('SERVER', `The invoice was not generated: ${catalogErrorText(err)}`))),
    );
  }

  // ── payments ───────────────────────────────────────────────────────────────

  /**
   * Records a payment on the server. It is checked first as the dialog checks it; the answer is the invoice as the
   * server then has it (paid, balance due and status are its own), its opportunity's name kept.
   */
  recordPayment(invoice: Invoice, input: PaymentInput, today: string): Observable<InvoiceResult> {
    const error = validatePayment(input, invoice, today);
    if (error) { return of(this.failure('VALIDATION', error)); }
    return this.api.recordPayment(invoice.id, {
      amount: roundMoney(Number(input.amount)),
      paymentDate: input.paymentDate,
      method: input.method,
      reference: (input.reference || '').trim(),
    }).pipe(
      map(saved => this.succeed({ ...saved, opportunityName: saved.opportunityName || invoice.opportunityName })),
      catchError(err => of(this.failure('SERVER', `The payment was not recorded: ${catalogErrorText(err)}`))),
    );
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private succeed<T>(value: T): InvoiceResult<T> {
    return { ok: true, value };
  }

  private failure(code: InvoiceFailureCode, message: string): Failure {
    return { ok: false, code, message };
  }
}
