import { SalesDocument, documentDate, grossOf } from '../shared/sales-document-pdf';
import { Order } from './order.models';

/**
 * The sales order as the customer gets it (Generate PDF and Print View). The price book's name is read by the
 * page (the order carries only its id); the server keeps no activated or fulfilled date, only the order date.
 */
export function orderDocument(order: Order, priceBookName = ''): SalesDocument {
  const subtotal = grossOf(order.items);
  const discount = Math.round((subtotal - order.totalAmount) * 100) / 100;
  const meta: [string, string][] = [
    ['Order Number', order.orderNumber],
    ['Order Date', documentDate(order.orderDate || order.createdDate)],
  ];
  meta.push(['Status', order.status]);
  return {
    title: 'SALES ORDER',
    heading: order.opportunityName,
    meta,
    customer: [order.accountName],
    references: [
      ['Opportunity', order.opportunityName],
      ['Quote', order.quoteNumber || ''],
      ['Price Book', priceBookName],
    ],
    currency: order.currency,
    lines: order.items,
    totals: [
      ['Subtotal', subtotal],
      ...(discount > 0 ? [['Discount', -discount] as [string, number]] : []),
      ['Total', order.totalAmount],
    ],
  };
}
