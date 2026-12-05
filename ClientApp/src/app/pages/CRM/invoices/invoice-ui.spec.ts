import { invoiceFromServer } from './invoice-api.service';
import { invoiceDocument } from './invoice-pdf';
import { invoiceStatus, paymentStatusStyle } from './invoice-ui';

describe('the status an invoice shows', () => {

  it('is the payment status', () => {
    expect(invoiceStatus({ paymentStatus: 'Overdue' })).toBe('Overdue');
    expect(invoiceStatus({ paymentStatus: 'Partial' })).toBe('Partial');
  });

  it('has a badge of its own for Cancelled, unlike Overdue', () => {
    expect(paymentStatusStyle('Cancelled')).not.toEqual(paymentStatusStyle('Overdue'));
    expect(paymentStatusStyle('Cancelled')).not.toEqual(paymentStatusStyle('Unpaid'));
  });

  it('is what the printed invoice says', () => {
    const invoice = invoiceFromServer({ id: 'i1', invoiceNumber: 'SI-1', paymentStatus: 'Overdue' });
    expect(invoiceDocument(invoice).meta).toContain(['Status', 'Overdue']);
  });
});
