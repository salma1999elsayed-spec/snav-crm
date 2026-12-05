import { Invoice, PaymentStatus } from './invoice.models';

/** What an invoice's status badge says: its payment status, or Cancelled. */
export type InvoiceStatus = PaymentStatus | 'Cancelled';

/** Badge colours for a payment status, shared by every page that shows an invoice. */

const STATUS_STYLES: Record<InvoiceStatus, { background: string; color: string; border: string }> = {
  'Unpaid': { background: 'var(--brand-primary-tint)', color: 'var(--brand-primary)', border: '1px solid var(--brand-primary-tint-strong)' },
  'Partial': { background: 'var(--brand-warning-tint)', color: 'var(--brand-warning)', border: '1px solid var(--brand-warning-tint)' },
  'Paid': { background: 'var(--brand-success-tint)', color: 'var(--brand-success)', border: '1px solid var(--brand-success-tint)' },
  'Overdue': { background: 'var(--brand-danger-tint)', color: 'var(--brand-danger)', border: '1px solid var(--brand-danger-tint)' },
  'Cancelled': { background: 'var(--brand-surface-subtle)', color: 'var(--brand-text-secondary)', border: '1px solid var(--brand-border)' },
};

export function paymentStatusStyle(status: InvoiceStatus): { background: string; color: string; border: string } {
  return STATUS_STYLES[status] ?? STATUS_STYLES['Unpaid'];
}

/** The status an invoice shows: its payment status, as the server works it out from the due date and balance. */
export function invoiceStatus(invoice: Pick<Invoice, 'paymentStatus'>): InvoiceStatus {
  return invoice.paymentStatus;
}
