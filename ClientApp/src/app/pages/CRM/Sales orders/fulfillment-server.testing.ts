import { Observable } from 'rxjs';

import { InvoiceApiService, NewServerPayment } from '../invoices/invoice-api.service';
import { Invoice, PaymentStatus } from '../invoices/invoice.models';
import { quoteNumberOf } from '../quotes/quote-api.service';
import type { SalesServerStub } from '../quotes/sales-server.testing';
import { lineTotal, rollupAmount, roundMoney } from '../shared/line-item-pricing';
import { ServerPage } from '../shared/server-paging';
import { NewServerOrder, NewServerOrderLine, OrderApiService, ServerOrderLineUpdate, ServerOrderUpdate, isRealId } from './order-api.service';
import { Order, OrderItem } from './order.models';

/** A line to seed on an order: its entry, quantity, price (the entry's list price by default) and discount. */
export interface StubOrderLine {
  entry: string;
  quantity: number;
  unitPrice?: number;
  discount?: number;
}

/** The server's refusal, in the shape the screens read its reason from (catalogErrorText). */
function refusal(detail: string, status = 409): unknown {
  return { status, error: { detail } };
}

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * For specs: the CRM server's orders, order lines, invoices and payments, answering at once as the server would for
 * OrderApiService and InvoiceApiService. It is part of a SalesServerStub (`server.fulfillment`), whose deals, quotes
 * and catalogue it reads — an order made from a quote gets that quote's lines, as on the server — and whose `writes`,
 * `refuse` and `failReads` it shares. Its rules are the server's: an order's lines change only while it is Draft, an
 * Activated order takes no edit but a status, only a Draft changes contract, invoices are numbered INV-1001 and up
 * and refuse an order not activated, already invoiced or with no lines, and a payment cannot exceed the balance.
 */
export class FulfillmentServerStub {
  /** Orders as the server stores them; their names, total and invoiced flag are worked out when one is read. */
  orders: Order[] = [];
  orderLines: OrderItem[] = [];
  invoices: Invoice[] = [];
  private nextInvoice = 1001;
  private clock = Date.parse('2026-10-05T09:00:00Z');

  constructor(readonly sales: SalesServerStub) { }

  /** The services, answered by this stub. */
  get orderApi(): OrderApiService { return new OrdersView(this) as unknown as OrderApiService; }
  get invoiceApi(): InvoiceApiService { return new InvoicesView(this) as unknown as InvoiceApiService; }

  // ── setting up ─────────────────────────────────────────────────────────────

  /** An order already on the server, with these lines. */
  seedOrder(over: Partial<Order> & { accountId: string }, lines: StubOrderLine[] = []): Order {
    const id = over.id ?? this.sales.guid();
    this.clock += 60000;
    this.orders.push({
      orderNumber: `ORD-${id.slice(-8).toUpperCase()}`, opportunityId: '', opportunityName: '', accountName: '',
      quoteId: null, quoteNumber: null, contractId: null, priceBookId: '', currency: 'USD', status: 'Draft', totalAmount: 0,
      items: [], orderDate: new Date(this.clock).toISOString(), createdDate: new Date(this.clock).toISOString(),
      invoiced: false,
      ...over, id,
    });
    lines.forEach(l => this.orderLines.push(this.orderLine(id, l.entry, l.quantity, l.unitPrice, l.discount ?? 0)));
    return this.orderRow(id)!;
  }

  // ── what the server works out ──────────────────────────────────────────────

  /** An order as the server lists it: its deal's names, book and currency, its lines' total, whether it is invoiced. */
  orderRow(id: string): Order | null {
    const o = this.orders.find(x => x.id === id);
    if (!o) { return null; }
    const deal = this.sales.deals.get(o.opportunityId);
    return {
      ...o,
      items: [],
      opportunityName: deal?.name ?? o.opportunityName,
      accountName: o.accountName || deal?.accountName || '',
      priceBookId: o.priceBookId || deal?.priceBookId || '',
      currency: deal?.currencyCode || o.currency,
      quoteNumber: o.quoteNumber ?? (o.quoteId ? quoteNumberOf(o.quoteId) : null),
      totalAmount: rollupAmount(this.orderLines.filter(l => l.orderId === id)),
      invoiced: this.invoices.some(i => i.orderId === id),
    };
  }

  /** What an order write answers with: the order without the names a list joins in. */
  savedOrder(id: string): Order {
    return { ...this.orderRow(id)!, accountName: '', opportunityName: '', invoiced: false };
  }

  invoiceRow(id: string): Invoice | null {
    const i = this.invoices.find(x => x.id === id);
    return i ? { ...i, items: i.items.map(l => ({ ...l })), payments: i.payments.map(p => ({ ...p })) } : null;
  }

  orderLine(orderId: string, entryId: string, quantity: number, unitPrice?: number, discount = 0): OrderItem {
    const entry = this.sales.entry(entryId);
    const price = unitPrice ?? entry?.listPrice ?? 0;
    return {
      id: this.sales.guid(), orderId, priceBookEntryId: entryId, productId: entry?.productId ?? '',
      productName: entry?.productName ?? '', productCode: entry?.productCode ?? '',
      quantity, unitPrice: price, discount, totalPrice: lineTotal(quantity, price, discount),
    };
  }

  /** The order whose lines may change: a Draft CRM order, as OrderLineItemRules.GetEditableOrderAsync has it. */
  editable(orderId: string): Order {
    const order = this.orders.find(o => o.id === orderId);
    if (!order) { throw refusal(`There is NO Order with this Id (${orderId})`); }
    if (order.status !== 'Draft') {
      throw refusal(`Order ${order.orderNumber} is ${order.status}. Line items can only change while the order is Draft.`, 400);
    }
    return order;
  }

  read<T>(answer: () => T): Observable<T> { return this.sales.read(answer); }
  write<T>(label: string, apply: () => T): Observable<T> { return this.sales.write(label, apply); }

  tick(): string {
    this.clock += 60000;
    return new Date(this.clock).toISOString();
  }

  issueNumber(): string {
    return `INV-${this.nextInvoice++}`;
  }
}

/** OrderApiService over the stub's orders. */
class OrdersView {
  constructor(private f: FulfillmentServerStub) { }

  get(id: string): Observable<Order | null> { return this.f.read(() => this.f.orderRow(id)); }

  lines(orderId: string): Observable<OrderItem[]> {
    return this.f.read(() => this.f.orderLines.filter(l => l.orderId === orderId).map(l => ({ ...l })));
  }

  forOpportunity(opportunityId: string): Observable<Order[]> {
    return this.f.read(() => this.f.orders.filter(o => o.opportunityId === opportunityId)
      .map(o => this.f.orderRow(o.id)!).reverse());
  }

  forAccount(accountId: string, pageSize = 6): Observable<ServerPage<Order>> {
    return this.f.read(() => {
      const all = this.f.orders.filter(o => o.accountId === accountId).map(o => this.f.orderRow(o.id)!).reverse();
      return { items: all.slice(0, pageSize), total: all.length };
    });
  }

  create(order: NewServerOrder): Observable<Order> {
    return this.f.write('POST Orders', () => {
      if (!order.orderNumber) { throw refusal('Order Number must not be empty.', 400); }
      if (!isRealId(order.accountId)) { throw refusal(`There is NO Account with this Id (${order.accountId})`); }
      const id = this.f.sales.guid();
      const when = this.f.tick();
      this.f.orders.push({
        id, orderNumber: order.orderNumber, accountId: order.accountId, accountName: '',
        opportunityId: order.opportunityId || '', opportunityName: '', quoteId: order.quoteId || null, quoteNumber: null,
        contractId: order.contractId || null, priceBookId: '', currency: 'USD', status: order.status, totalAmount: 0, items: [],
        orderDate: order.orderDate, createdDate: when, invoiced: false,
      });
      // Made from a quote, the order gets the quote's lines.
      if (order.quoteId) {
        this.f.sales.quoteLines.filter(l => l.quoteId === order.quoteId).forEach(l =>
          this.f.orderLines.push(this.f.orderLine(id, l.pricebookEntryId, l.quantity, l.unitPrice, l.discount)));
      }
      return this.f.savedOrder(id);
    });
  }

  update(change: ServerOrderUpdate): Observable<Order> {
    return this.f.write(`PUT Orders ${change.id}`, () => {
      const order = this.f.orders.find(o => o.id === change.id);
      if (!order) { throw refusal(`Not Found Record with id(${change.id}) !`, 400); }
        if (order.status === 'Activated' && change.status === 'Activated') {
        throw refusal('This Order is already Activated and cannot be edited further. Only its status may move to Fulfilled or Cancelled.', 400);
      }
      if (change.contractId !== undefined) {
        const requested = change.contractId || null;
        if (requested !== order.contractId) {
          if (order.status !== 'Draft') { throw refusal('Only a Draft Order can change its Contract.', 400); }
          order.contractId = requested;
        }
      }
      order.status = change.status;
      order.orderDate = change.orderDate;
      return this.f.savedOrder(order.id);
    });
  }

  remove(id: string): Observable<void> {
    return this.f.write(`DELETE Orders ${id}`, () => {
      this.f.orders = this.f.orders.filter(o => o.id !== id);
      this.f.orderLines = this.f.orderLines.filter(l => l.orderId !== id);
    });
  }

  addLine(line: NewServerOrderLine): Observable<OrderItem> {
    return this.f.write('POST OrderLineItems', () => {
      this.f.editable(line.orderId);
      const entry = this.f.sales.entry(line.pricebookEntryId);
      if (!entry || !entry.isActive) { throw refusal('The price book entry is not active, so it cannot be sold.', 400); }
      const added = this.f.orderLine(line.orderId, line.pricebookEntryId, line.quantity, line.unitPrice, line.discount);
      this.f.orderLines.push(added);
      return { ...added, productId: '', productName: '', productCode: '' };
    });
  }

  updateLine(line: ServerOrderLineUpdate): Observable<OrderItem> {
    return this.f.write(`PUT OrderLineItems ${line.id}`, () => {
      const found = this.f.orderLines.find(l => l.id === line.id);
      if (!found) { throw refusal(`RECORD NOT FOUND ${line.id}`, 404); }
      this.f.editable(found.orderId);
      Object.assign(found, {
        quantity: line.quantity, unitPrice: line.unitPrice, discount: line.discount,
        totalPrice: lineTotal(line.quantity, line.unitPrice, line.discount),
      });
      return { ...found };
    });
  }

  removeLine(id: string): Observable<void> {
    return this.f.write(`DELETE OrderLineItems ${id}`, () => {
      const found = this.f.orderLines.find(l => l.id === id);
      if (found) { this.f.editable(found.orderId); }
      this.f.orderLines = this.f.orderLines.filter(l => l.id !== id);
    });
  }
}

/** InvoiceApiService over the stub's invoices. */
class InvoicesView {
  constructor(private f: FulfillmentServerStub) { }

  get(id: string): Observable<Invoice | null> { return this.f.read(() => this.f.invoiceRow(id)); }

  forOrder(orderId: string): Observable<Invoice[]> {
    return this.f.read(() => this.f.invoices.filter(i => i.orderId === orderId).map(i => ({ ...this.f.invoiceRow(i.id)!, items: [] })));
  }

  forAccount(accountId: string, pageSize = 6): Observable<ServerPage<Invoice>> {
    return this.f.read(() => {
      const all = this.f.invoices.filter(i => i.accountId === accountId).map(i => ({ ...this.f.invoiceRow(i.id)!, items: [] })).reverse();
      return { items: all.slice(0, pageSize), total: all.length };
    });
  }

  generate(orderId: string): Observable<Invoice> {
    return this.f.write(`POST Invoices/GenerateInvoice ${orderId}`, () => {
      const order = this.f.orderRow(orderId);
      if (!order) { throw refusal(`RECORD NOT FOUND ${orderId}`, 404); }
        if (order.status !== 'Activated' && order.status !== 'Fulfilled') {
        throw refusal(order.status === 'Cancelled'
          ? `${order.orderNumber} is cancelled and cannot be invoiced.`
          : `${order.orderNumber} is ${order.status}. Activate the order before invoicing it.`, 400);
      }
      const existing = this.f.invoices.find(i => i.orderId === orderId);
      if (existing) { throw refusal(`${order.orderNumber} is already invoiced on ${existing.invoiceNumber}.`); }
      const lines = this.f.orderLines.filter(l => l.orderId === orderId);
      if (!lines.length) { throw refusal(`${order.orderNumber} has no line items to invoice.`, 400); }
      const id = this.f.sales.guid();
      const day = today();
      const total = rollupAmount(lines);
      this.f.invoices.push({
        id, invoiceNumber: this.f.issueNumber(), orderId, orderNumber: order.orderNumber, opportunityId: order.opportunityId,
        opportunityName: '', accountId: order.accountId, accountName: order.accountName, currency: order.currency,
        invoiceDate: day, dueDate: addDays(day, 30), totalAmount: total, amountPaid: 0, balanceDue: total, paymentStatus: 'Unpaid',
        items: lines.map(l => ({
          id: this.f.sales.guid(), invoiceId: id, productId: l.productId, productName: l.productName, productCode: l.productCode,
          quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount, totalPrice: l.totalPrice,
        })),
        payments: [],
      });
      return this.f.invoiceRow(id)!;
    });
  }

  recordPayment(invoiceId: string, payment: NewServerPayment): Observable<Invoice> {
    return this.f.write(`POST Payments/RecordPayment ${invoiceId}`, () => {
      const invoice = this.f.invoices.find(i => i.id === invoiceId);
      if (!invoice) { throw refusal(`RECORD NOT FOUND ${invoiceId}`, 404); }
      if (invoice.balanceDue <= 0) { throw refusal('This invoice is already paid in full.', 400); }
      const amount = roundMoney(payment.amount);
      if (amount > invoice.balanceDue) {
        throw refusal(`Payment cannot exceed the balance due of ${invoice.balanceDue.toFixed(2)} ${invoice.currency}.`, 400);
      }
      if (payment.paymentDate < invoice.invoiceDate) { throw refusal('Payment date cannot be before the invoice date.', 400); }
      invoice.payments.push({
        id: this.f.sales.guid(), amount, paymentDate: payment.paymentDate, method: payment.method,
        reference: payment.reference, recordedDate: this.f.tick(),
      });
      invoice.amountPaid = roundMoney(invoice.payments.reduce((sum, p) => sum + p.amount, 0));
      invoice.balanceDue = roundMoney(Math.max(0, invoice.totalAmount - invoice.amountPaid));
      invoice.paymentStatus = paymentStatus(invoice);
      return this.f.invoiceRow(invoiceId)!;
    });
  }
}

/** InvoiceCalculator.PaymentStatus. */
function paymentStatus(i: Invoice): PaymentStatus {
  if (roundMoney(i.totalAmount - i.amountPaid) <= 0) { return 'Paid'; }
  if (i.dueDate < today()) { return 'Overdue'; }
  return i.amountPaid > 0 ? 'Partial' : 'Unpaid';
}
