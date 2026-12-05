import { formatQuoteMoney } from '../quotes/quote-ui';
import { SalesDocument, documentDate, grossOf } from '../shared/sales-document-pdf';
import { invoiceStatus } from './invoice-ui';
import { Invoice } from './invoice.models';

/** The invoice as the customer gets it (Generate PDF and Print View), with its payments. */
export function invoiceDocument(invoice: Invoice): SalesDocument {
  const subtotal = grossOf(invoice.items);
  const discount = Math.round((subtotal - invoice.totalAmount) * 100) / 100;
  return {
    title: 'INVOICE',
    heading: invoice.accountName || invoice.opportunityName,
    meta: [
      ['Invoice Number', invoice.invoiceNumber],
      ['Invoice Date', documentDate(invoice.invoiceDate)],
      ['Due Date', documentDate(invoice.dueDate)],
      ['Status', invoiceStatus(invoice)],
    ],
    customer: [invoice.accountName],
    references: [
      ['Order', invoice.orderNumber],
      ['Opportunity', invoice.opportunityName],
    ],
    currency: invoice.currency,
    lines: invoice.items,
    totals: [
      ['Subtotal', subtotal],
      ...(discount > 0 ? [['Discount', -discount] as [string, number]] : []),
      ['Total', invoice.totalAmount],
      ['Amount Paid', invoice.amountPaid],
      ['Balance Due', invoice.balanceDue],
    ],
    tables: [{
      heading: 'Payments',
      head: ['Date', 'Method', 'Reference', 'Amount'],
      rightAligned: [3],
      body: invoice.payments.map(p => [
        documentDate(p.paymentDate), p.method, p.reference || '', formatQuoteMoney(p.amount, invoice.currency),
      ]),
      emptyText: 'No payments recorded.',
    }],
  };
}
