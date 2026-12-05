import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { serverTimestamp } from '../crm-payload.util';
import { isRealId } from '../Sales orders/order-api.service';
import { CrmPageApi, ServerPage } from '../shared/server-paging';
import { Invoice, PAYMENT_STATUSES, PaymentStatus } from './invoice.models';
import { postGetAll } from '../api/crm-get-all';

/** A payment as RecordPayment takes it. */
export interface NewServerPayment {
  amount: number;
  /** yyyy-mm-dd */
  paymentDate: string;
  method: string;
  reference: string;
}

/** A server Timestamp as the yyyy-mm-dd invoice and payment dates are shown in. */
function dateOnly(value: unknown): string {
  return serverTimestamp(value)?.slice(0, 10) ?? '';
}

/**
 * An InvoiceResponse as the screens read it: the server's number, totals, amount paid, balance due and payment
 * status, its lines (GET by id; a list has none) and its payments.
 */
export function invoiceFromServer(s: any): Invoice {
  const id = String(s?.id ?? '');
  return {
    id,
    invoiceNumber: s?.invoiceNumber || '',
    orderId: isRealId(s?.orderId) && s?.orderNumber ? s.orderId : '',
    orderNumber: s?.orderNumber || '',
    opportunityId: isRealId(s?.opportunityId) ? s.opportunityId : '',
    opportunityName: s?.opportunityName || '',
    accountId: isRealId(s?.accountId) ? s.accountId : '',
    accountName: s?.accountName || '',
    currency: s?.currency || 'USD',
    invoiceDate: dateOnly(s?.invoiceDate),
    dueDate: dateOnly(s?.dueDate),
    totalAmount: Number(s?.totalAmount) || 0,
    amountPaid: Number(s?.amountPaid) || 0,
    balanceDue: Number(s?.balanceDue) || 0,
    paymentStatus: (PAYMENT_STATUSES as readonly string[]).includes(s?.paymentStatus) ? s.paymentStatus as PaymentStatus : 'Unpaid',
    items: (s?.items ?? []).map((i: any) => ({
      id: String(i?.id ?? ''), invoiceId: id, productId: i?.productId || '', productName: i?.productName || '',
      productCode: i?.productCode || '', quantity: Number(i?.quantity) || 0, unitPrice: Number(i?.unitPrice) || 0,
      discount: Number(i?.discount) || 0, totalPrice: Number(i?.totalPrice) || 0,
    })),
    payments: (s?.payments ?? []).map((p: any) => ({
      id: String(p?.id ?? ''), amount: Number(p?.amount) || 0, paymentDate: dateOnly(p?.paymentDate), method: p?.method || '',
      reference: p?.reference || '', recordedDate: serverTimestamp(p?.recordedAt) ?? '',
    })),
  };
}

/**
 * Invoices and their payments on the CRM server (CRMInvoices, CRMPayments), read when a screen needs them and written
 * to it directly. The server numbers invoices and works out what is paid and due; nothing is kept on the device. A
 * failed call errors with the server's reason (catalogErrorText reads it).
 */
@Injectable({ providedIn: 'root' })
export class InvoiceApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi) { }

  /** An invoice with its lines and payments (GET by id). Null when there is none. */
  get(id: string): Observable<Invoice | null> {
    if (!isRealId(id)) { return of(null); }
    return this.http.get<unknown>(getUrl('Invoices') + id).pipe(
      map(body => {
        const data = unwrapEnvelope<any>(body);
        return data?.id ? invoiceFromServer(data) : null;
      }),
      catchError(err => notFound(err) ? of(null) : throwError(() => err)),
    );
  }

  /** An order's invoices (Invoices/GetAll { orderId }), without their lines. An order is invoiced once. */
  forOrder(orderId: string): Observable<Invoice[]> {
    if (!isRealId(orderId)) { return of([]); }
    return postGetAll(this.http, 'Invoices', { orderId })
      .pipe(map(body => unwrapItems<any>(body).map(invoiceFromServer)));
  }

  /** The first page of an account's invoices (the CRM's, newest first) and how many it has. */
  forAccount(accountId: string, pageSize = 6): Observable<ServerPage<Invoice>> {
    if (!isRealId(accountId)) { return of({ items: [], total: 0 }); }
    return this.pageApi.page('Invoices', 1, pageSize, { filters: { AccountId: accountId } })
      .pipe(map(page => ({ items: page.items.map(invoiceFromServer), total: page.total })));
  }

  /**
   * Bills an Activated or Fulfilled order in full (Invoices/GenerateInvoice): the server numbers the invoice, copies
   * the order's lines into it and makes it due in its default terms. It refuses an order not activated,
   * one already invoiced and one with no lines, saying why.
   */
  generate(orderId: string): Observable<Invoice> {
    return this.http.post<unknown>(getUrl('Invoices') + 'GenerateInvoice', { orderId })
      .pipe(map(body => invoiceFromServer(saved(unwrapEnvelope<any>(body)))));
  }

  /** Records a payment (Payments/RecordPayment); the answer is the invoice with its new balance and status. */
  recordPayment(invoiceId: string, payment: NewServerPayment): Observable<Invoice> {
    return this.http.post<unknown>(getUrl('Payments') + 'RecordPayment', {
      invoiceId,
      amount: Number(payment.amount),
      paymentDate: serverTimestamp(payment.paymentDate),
      method: payment.method,
      reference: payment.reference || '',
    }).pipe(map(body => invoiceFromServer(saved(unwrapEnvelope<any>(body)))));
  }
}

function notFound(err: unknown): boolean {
  const status = err instanceof HttpErrorResponse ? err.status : (err as { status?: number } | null)?.status;
  return status === 404;
}

function saved(row: any): any {
  if (!isRealId(row?.id)) { throw new Error('The server answered without the invoice.'); }
  return row;
}
