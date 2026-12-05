import { invoiceDocument } from '../invoices/invoice-pdf';
import { Invoice } from '../invoices/invoice.models';
import { orderDocument } from '../Sales orders/order-pdf';
import { Order } from '../Sales orders/order.models';
import { buildSalesDocumentPdf, documentDate, loadPdfLogo, printSalesDocument } from './sales-document-pdf';

describe('sales order and invoice PDFs', () => {
  const line = (over: any = {}) => ({
    id: 'l1', productId: 'p1', productName: 'Widget', productCode: 'W-1', quantity: 2, unitPrice: 100, discount: 10, totalPrice: 180, ...over,
  });
  const order = (over: Partial<Order> = {}): Order => ({
    id: 'o1', orderNumber: 'ORD-1001', opportunityId: 'op1', opportunityName: 'Big Deal', accountId: 'a1', accountName: 'Acme',
    quoteId: 'q1', quoteNumber: 'Q-0007', contractId: null, priceBookId: 'pb1', currency: 'USD', status: 'Activated',
    totalAmount: 180, items: [line({ orderId: 'o1', priceBookEntryId: 'e1' })],
    orderDate: '2030-01-03T09:00:00Z', createdDate: '2030-01-02T09:00:00Z', invoiced: false, ...over,
  });
  const invoice = (over: Partial<Invoice> = {}): Invoice => ({
    id: 'i1', invoiceNumber: 'INV-1001', orderId: 'o1', orderNumber: 'ORD-1001', opportunityId: 'op1', opportunityName: 'Big Deal',
    accountId: 'a1', accountName: 'Acme', currency: 'USD', invoiceDate: '2030-01-05', dueDate: '2030-02-04', totalAmount: 180,
    items: [line({ invoiceId: 'i1' })],
    payments: [{ id: 'pay1', amount: 50, paymentDate: '2030-01-10', method: 'Cash', reference: 'R-9', recordedDate: '2030-01-10T10:00:00Z' }],
    amountPaid: 50, balanceDue: 130, paymentStatus: 'Partial', ...over,
  });

  it('prints an order\'s number, customer, references, products and totals, with page numbers', () => {
    const text = buildSalesDocumentPdf(orderDocument(order(), 'Standard')).output();
    for (const expected of ['SALES ORDER', 'Order Number: ORD-1001', 'Status: Activated', 'Acme', 'Opportunity: Big Deal',
      'Quote: Q-0007', 'Price Book: Standard', 'Widget', 'W-1', 'USD 100.00', '10%', 'USD 180.00', 'Subtotal', 'USD 200.00',
      'Discount', 'Page 1 of 1']) {
      expect(text).toContain(expected);
    }
  });

  it('prints an invoice\'s due date, what is paid and due, and its payments', () => {
    const doc = invoiceDocument(invoice());
    expect(doc.totals.slice(-3)).toEqual([['Total', 180], ['Amount Paid', 50], ['Balance Due', 130]]);
    const text = buildSalesDocumentPdf(doc).output();
    for (const expected of ['INVOICE', 'Invoice Number: INV-1001', 'Due Date: Feb 4, 2030', 'Status: Partial', 'Order: ORD-1001',
      'Payments', 'Cash', 'R-9', 'USD 50.00', 'Balance Due', 'USD 130.00']) {
      expect(text).toContain(expected);
    }
  });

  it('runs a long order onto more pages and numbers them all', () => {
    const items = Array.from({ length: 80 }, (_, i) => line({ id: 'l' + i, productName: 'Product ' + i }));
    const doc = buildSalesDocumentPdf(orderDocument(order({ items })));
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(doc.output()).toContain(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`);
  });

  it('draws the logo when there is one', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 30; canvas.height = 10;
    const logo = { dataUrl: canvas.toDataURL('image/png'), width: 120, height: 40 };
    expect(buildSalesDocumentPdf(orderDocument(order()), logo).output()).toContain('/Subtype /Image');
  });

  it('makes the document without a logo it cannot read', async () => {
    expect(await loadPdfLogo('assets/no-such-logo.svg')).toBeNull();
  });

  it('shows a calendar date as that day', () => {
    expect(documentDate('2030-02-04')).toBe('Feb 4, 2030');
    expect(documentDate(null)).toBe('—');
  });

  it('says the print view was blocked when no window opens', async () => {
    spyOn(window, 'open').and.returnValue(null);
    expect(await printSalesDocument(orderDocument(order()))).toBe('blocked');
  });
});
