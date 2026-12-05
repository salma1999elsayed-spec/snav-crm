/**
 * Invoice domain models.
 *
 * Invoices and their payments are the CRM server's (Invoices, Payments): read when a screen needs them
 * (InvoiceApiService) and written to it directly. The server numbers an invoice (INV-1001…) and works out what
 * is paid, what is still due and the payment status; the screens show its figures, nothing is worked out or kept
 * on the device.
 */

export const PAYMENT_STATUSES = ['Unpaid', 'Partial', 'Paid', 'Overdue'] as const;

export type PaymentStatus = typeof PAYMENT_STATUSES[number];

export const PAYMENT_METHODS = ['Bank Transfer', 'Credit Card', 'Cash', 'Check', 'Other'] as const;

export type PaymentMethod = typeof PAYMENT_METHODS[number];

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  productId: string;
  productName: string;
  productCode: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  totalPrice: number;
}

export interface InvoicePayment {
  id: string;
  amount: number;
  /** yyyy-mm-dd — when the money was received. */
  paymentDate: string;
  method: string;
  reference: string;
  /** ISO timestamp — when it was recorded on the server. */
  recordedDate: string;
}

export interface Invoice {
  id: string;
  /** The server's number (INV-1001…). */
  invoiceNumber: string;
  /** '' when the server names no order. */
  orderId: string;
  orderNumber: string;
  opportunityId: string;
  /** The server sends the opportunity's id only: the screens that show its name read it. */
  opportunityName: string;
  accountId: string;
  accountName: string;
  currency: string;
  /** yyyy-mm-dd */
  invoiceDate: string;
  /** yyyy-mm-dd */
  dueDate: string;
  totalAmount: number;
  /** What the server says is paid. */
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  /** The lines; empty on a list row (the server lists invoices without them). */
  items: InvoiceItem[];
  payments: InvoicePayment[];
}

export interface PaymentInput {
  amount: number | string | null;
  paymentDate: string;
  method: string;
  reference?: string;
}

export type InvoiceFailureCode =
  | 'NOT_FOUND'
  | 'VALIDATION'
  /** The server could not be reached, or refused; the message says why. */
  | 'SERVER';

export type InvoiceResult<T = Invoice> =
  | { ok: true; value: T }
  | { ok: false; code: InvoiceFailureCode; message: string };
