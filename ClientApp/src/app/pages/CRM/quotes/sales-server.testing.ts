import { Observable, defer, of, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { InvoiceApiService } from '../invoices/invoice-api.service';
import type { OpportunityLineItem } from '../leads/crm-data.service';
import { DealLineInput, OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { CatalogStub } from '../products/catalog.testing';
import { lineTotal, planLineWrites, rollupAmount } from '../shared/line-item-pricing';
import { ServerPage } from '../shared/server-paging';
import { FulfillmentServerStub } from '../Sales orders/fulfillment-server.testing';
import { OrderApiService } from '../Sales orders/order-api.service';
import {
  NewServerQuote, NewServerQuoteLine, QuoteApiService, ServerQuote, ServerQuoteLine, ServerQuoteLineUpdate,
  ServerQuoteUpdate, quoteNumberOf,
} from './quote-api.service';

/** A deal as the server names it for its quotes (a CRM quote's account, price book and currency are its deal's). */
export interface StubDeal {
  name: string;
  accountId?: string;
  accountName?: string;
  priceBookId?: string;
  currencyCode?: string;
  /** The amount the server keeps; it rolls it up from the deal's products on each write. */
  amount?: number;
}

let nextId = 0;

/** A Guid the services take for a server id. */
export function stubGuid(): string {
  nextId += 1;
  return `00000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`;
}

/**
 * For specs: the CRM server's quotes, quote lines and opportunity products, answering at once as the server would
 * for QuoteApiService and OpportunityProductApiService — SyncQuote replaces a deal's products with the quote's lines,
 * and each product write rolls the deal's amount up. Lines name their product from the catalogue stub's entries, as the services name
 * them from CatalogService. `writes` lists every write, in order; `refuse` makes the next writes fail with it.
 * Its orders, invoices and payments are `fulfillment` (FulfillmentServerStub), which shares all of that.
 */
export class SalesServerStub {
  deals = new Map<string, StubDeal>();
  quotes: ServerQuote[] = [];
  quoteLines: ServerQuoteLine[] = [];
  dealLines: OpportunityLineItem[] = [];
  writes: string[] = [];
  /** An error every write fails with while set (the server refusing, or unreachable). */
  refuse: unknown = null;
  /** An error every read fails with while set. */
  failReads: unknown = null;
  private clock = Date.parse('2026-10-01T09:00:00Z');
  /** The server's orders, order lines, invoices and payments. */
  readonly fulfillment = new FulfillmentServerStub(this);

  constructor(public catalog: CatalogStub = new CatalogStub()) { }

  /** A new server id. */
  guid(): string { return stubGuid(); }

  // ── setting up ─────────────────────────────────────────────────────────────

  deal(id: string, deal: StubDeal): this {
    this.deals.set(id, { ...deal });
    return this;
  }

  /** A quote already on the server, with these lines (entry, quantity, price, discount). */
  seedQuote(over: Partial<ServerQuote> & { opportunityId: string }, lines: { entry: string; quantity: number; unitPrice?: number; discount?: number }[] = []): ServerQuote {
    const id = over.id ?? stubGuid();
    this.clock += 60000;
    const quote: ServerQuote = {
      quoteNumber: quoteNumberOf(id), name: 'Quote', opportunityName: '', accountId: '', accountName: '', pricebookId: '',
      currencyCode: null, status: 'Draft', isSynced: false, expirationDate: null, description: '', grandTotal: null,
      createdAt: new Date(this.clock).toISOString(),
      ...over, id,
    };
    this.quotes.push(quote);
    lines.forEach(l => this.quoteLines.push(this.quoteLine(id, l.entry, l.quantity, l.unitPrice, l.discount ?? 0)));
    return this.quoteRow(id)!;
  }

  /** A product already on a deal. */
  seedDealLine(opportunityId: string, entry: string, quantity: number, unitPrice?: number, discount = 0): OpportunityLineItem {
    const line = this.dealLine(opportunityId, { pricebookEntryId: entry, quantity, unitPrice: unitPrice ?? this.entry(entry)?.listPrice ?? 0, discount });
    this.dealLines.push(line);
    this.rollUp(opportunityId);
    return line;
  }

  /** The services, answered by this stub. */
  get quoteApi(): QuoteApiService { return this as unknown as QuoteApiService; }
  get dealProductApi(): OpportunityProductApiService { return new DealProductsView(this) as unknown as OpportunityProductApiService; }

  // ── QuoteApiService ────────────────────────────────────────────────────────

  get(id: string): Observable<ServerQuote | null> {
    return this.read(() => this.quoteRow(id));
  }

  forOpportunity(opportunityId: string): Observable<ServerQuote[]> {
    return this.read(() => this.quotes.filter(q => q.opportunityId === opportunityId).map(q => this.quoteRow(q.id)!).reverse());
  }

  forOpportunities(ids: (string | null | undefined)[]): Observable<ServerQuote[]> {
    const wanted = new Set(ids);
    return this.read(() => this.quotes.filter(q => wanted.has(q.opportunityId)).map(q => this.quoteRow(q.id)!).reverse());
  }

  lines(quoteId: string): Observable<ServerQuoteLine[]> {
    return this.read(() => this.quoteLines.filter(l => l.quoteId === quoteId).map(l => ({ ...l })));
  }

  create(quote: NewServerQuote): Observable<ServerQuote> {
    return this.write(`POST Quotes`, () => this.seedQuote({ ...quote, id: stubGuid() }));
  }

  update(quote: ServerQuoteUpdate): Observable<ServerQuote> {
    return this.write(`PUT Quotes ${quote.id}`, () => {
      const found = this.quotes.find(q => q.id === quote.id);
      if (!found) { throw { status: 404, error: { title: 'RECORD NOT FOUND' } }; }
      Object.assign(found, {
        name: quote.name, status: quote.status, expirationDate: quote.expirationDate, description: quote.description,
      });
      return this.quoteRow(found.id)!;
    });
  }

  remove(id: string): Observable<void> {
    return this.write(`DELETE Quotes ${id}`, () => {
      this.quotes = this.quotes.filter(q => q.id !== id);
      this.quoteLines = this.quoteLines.filter(l => l.quoteId !== id);
    });
  }

  sync(id: string): Observable<ServerQuote> {
    return this.write(`POST Quotes/SyncQuote ${id}`, () => {
      const quote = this.quotes.find(q => q.id === id)!;
      this.quotes.filter(q => q.opportunityId === quote.opportunityId).forEach(q => { q.isSynced = q.id === id; });
      // The server wipes the deal's products and makes them again from the quote's lines.
      this.dealLines = [
        ...this.dealLines.filter(l => l.opportunityId !== quote.opportunityId),
        ...this.quoteLines.filter(l => l.quoteId === id).map(l => this.dealLine(quote.opportunityId, l)),
      ];
      this.rollUp(quote.opportunityId, true);
      return this.quoteRow(id)!;
    });
  }

  addLine(line: NewServerQuoteLine): Observable<ServerQuoteLine> {
    return this.write(`POST QuoteLineItems`, () => {
      const added = this.quoteLine(line.quoteId, line.pricebookEntryId, line.quantity, line.unitPrice, line.discount);
      this.quoteLines.push(added);
      return { ...added };
    });
  }

  updateLine(line: ServerQuoteLineUpdate): Observable<ServerQuoteLine> {
    return this.write(`PUT QuoteLineItems ${line.id}`, () => {
      const found = this.quoteLines.find(l => l.id === line.id)!;
      Object.assign(found, { quantity: line.quantity, unitPrice: line.unitPrice, discount: line.discount,
        totalPrice: lineTotal(line.quantity, line.unitPrice, line.discount) });
      return { ...found };
    });
  }

  removeLine(id: string): Observable<void> {
    return this.write(`DELETE QuoteLineItems ${id}`, () => { this.quoteLines = this.quoteLines.filter(l => l.id !== id); });
  }

  // ── what the server works out ──────────────────────────────────────────────

  /** A quote as the server lists it: its deal's names, book and currency, and the total of its lines. */
  quoteRow(id: string): ServerQuote | null {
    const q = this.quotes.find(x => x.id === id);
    if (!q) { return null; }
    const deal = this.deals.get(q.opportunityId);
    const lines = this.quoteLines.filter(l => l.quoteId === id);
    return {
      ...q,
      opportunityName: deal?.name ?? q.opportunityName,
      accountId: q.accountId || deal?.accountId || '',
      accountName: q.accountName || deal?.accountName || '',
      pricebookId: q.pricebookId || deal?.priceBookId || '',
      currencyCode: q.currencyCode || deal?.currencyCode || null,
      grandTotal: Math.round(lines.reduce((sum, l) => sum + l.totalPrice, 0) * 100) / 100,
    };
  }

  entry(id: string) {
    return this.catalog.data.entries.find(e => e.id === id);
  }

  private quoteLine(quoteId: string, entryId: string, quantity: number, unitPrice?: number, discount = 0): ServerQuoteLine {
    const entry = this.entry(entryId);
    const price = unitPrice ?? entry?.listPrice ?? 0;
    return {
      id: stubGuid(), quoteId, pricebookEntryId: entryId, productId: entry?.productId ?? '',
      productName: entry?.productName ?? '', productCode: entry?.productCode ?? '',
      quantity, unitPrice: price, listPrice: entry?.listPrice ?? 0, discount, totalPrice: lineTotal(quantity, price, discount),
    };
  }

  dealLine(opportunityId: string, l: { pricebookEntryId: string; quantity: number; unitPrice: number; discount?: number; description?: string }): OpportunityLineItem {
    const entry = this.entry(l.pricebookEntryId);
    return {
      id: stubGuid(), opportunityId, pricebookEntryId: l.pricebookEntryId, productId: entry?.productId ?? '',
      productName: entry?.productName ?? '', productCode: entry?.productCode ?? '', productFamily: '',
      quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount || 0,
      totalPrice: lineTotal(l.quantity, l.unitPrice, l.discount || 0), description: l.description ?? '',
    };
  }

  /** The deal's amount, rolled up from its products; with none left it keeps the last one, as the server does. */
  rollUp(opportunityId: string, always = false): void {
    const lines = this.dealLines.filter(l => l.opportunityId === opportunityId);
    const deal = this.deals.get(opportunityId);
    if (deal && (lines.length || always)) { deal.amount = rollupAmount(lines); }
  }

  read<T>(answer: () => T): Observable<T> {
    return defer(() => this.failReads ? throwError(() => this.failReads) : of(answer()));
  }

  write<T>(label: string, apply: () => T): Observable<T> {
    return defer(() => {
      if (this.refuse) { return throwError(() => this.refuse); }
      this.writes.push(label);
      try { return of(apply()); } catch (err) { return throwError(() => err); }
    });
  }
}

/** OpportunityProductApiService over the stub's deal products. */
class DealProductsView {
  constructor(private server: SalesServerStub) { }

  list(opportunityId: string): Observable<OpportunityLineItem[]> {
    return this.server.read(() => this.server.dealLines.filter(l => l.opportunityId === opportunityId).map(l => ({ ...l })));
  }

  forEntries(entryIds: (string | null | undefined)[], pageSize = 200): Observable<ServerPage<OpportunityLineItem>> {
    const wanted = new Set(entryIds);
    return this.server.read(() => {
      const all = this.server.dealLines.filter(l => wanted.has(l.pricebookEntryId));
      return { items: all.slice(0, pageSize).map(l => ({ ...l })), total: all.length };
    });
  }

  add(opportunityId: string, line: DealLineInput): Observable<OpportunityLineItem> {
    return this.server.write('POST OpportunityProducts', () => {
      const added = this.server.dealLine(opportunityId, { ...line, unitPrice: line.unitPrice });
      this.server.dealLines.push(added);
      this.server.rollUp(opportunityId);
      return { ...added };
    });
  }

  update(line: Pick<OpportunityLineItem, 'id' | 'quantity' | 'unitPrice' | 'discount' | 'description'>): Observable<OpportunityLineItem> {
    return this.server.write(`PUT OpportunityProducts ${line.id}`, () => {
      const found = this.server.dealLines.find(l => l.id === line.id)!;
      Object.assign(found, { quantity: line.quantity, unitPrice: line.unitPrice, discount: line.discount || 0,
        description: line.description ?? found.description, totalPrice: lineTotal(line.quantity, line.unitPrice, line.discount || 0) });
      this.server.rollUp(found.opportunityId);
      return { ...found };
    });
  }

  remove(id: string): Observable<void> {
    return this.server.write(`DELETE OpportunityProducts ${id}`, () => {
      const found = this.server.dealLines.find(l => l.id === id);
      this.server.dealLines = this.server.dealLines.filter(l => l.id !== id);
      if (found) { this.server.rollUp(found.opportunityId); }
    });
  }

  replace(opportunityId: string, wanted: DealLineInput[]): Observable<OpportunityLineItem[]> {
    return defer(() => {
      const plan = planLineWrites(this.server.dealLines.filter(l => l.opportunityId === opportunityId), wanted);
      const run = (o: Observable<unknown>) => { let failed: unknown = null; o.subscribe({ error: e => failed = e }); return failed; };
      for (const { current, wanted: w } of plan.update) {
        const failed = run(this.update({ ...current, quantity: w.quantity, unitPrice: w.unitPrice, discount: w.discount ?? 0 }));
        if (failed) { return throwError(() => failed); }
      }
      for (const w of plan.add) {
        const failed = run(this.add(opportunityId, w));
        if (failed) { return throwError(() => failed); }
      }
      for (const c of plan.remove) {
        const failed = run(this.remove(c.id));
        if (failed) { return throwError(() => failed); }
      }
      return this.list(opportunityId);
    });
  }
}

/** The providers for a spec's TestBed: the quote, deal product, order and invoice services, answered by this stub. */
export function provideSalesServerStub(stub: SalesServerStub) {
  return [
    { provide: QuoteApiService, useValue: stub.quoteApi },
    { provide: OpportunityProductApiService, useValue: stub.dealProductApi },
    { provide: OrderApiService, useValue: stub.fulfillment.orderApi },
    { provide: InvoiceApiService, useValue: stub.fulfillment.invoiceApi },
  ];
}
