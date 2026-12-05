import { Injectable } from '@angular/core';
import { Observable, catchError, concat, forkJoin, map, of, switchMap, toArray } from 'rxjs';

import { AccountTypeGuard } from '../accounts/account-types';
import { Contract } from '../contracts/contract.models';
import { ContractService } from '../contracts/contract.service';
import { InvoiceApiService } from '../invoices/invoice-api.service';
import type { Invoice } from '../invoices/invoice.models';
import type { CrmOpportunity } from '../leads/crm-data.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { catalogErrorText } from '../products/catalog.service';
import { QuoteApiService } from '../quotes/quote-api.service';
import type { Quote } from '../quotes/quote.models';
import { WantedLine, planLineWrites, rollupAmount } from '../shared/line-item-pricing';
import { toLocalDateString } from '../shared/local-date.util';
import { ServerPage } from '../shared/server-paging';
import { OrderApiService, isRealId, newOrderNumber, orderFromServer } from './order-api.service';
import { Order, OrderFailureCode, OrderResult, OrderStatus } from './order.models';

/**
 * Statuses an order may move to next. Draft → Activated → Fulfilled, and it can be
 * cancelled until it is fulfilled. Fulfilled and Cancelled are final.
 */
export function allowedNextOrderStatuses(from: OrderStatus): OrderStatus[] {
  switch (from) {
    case 'Draft': return ['Activated', 'Cancelled'];
    case 'Activated': return ['Fulfilled', 'Cancelled'];
    default: return [];
  }
}

/** The parts of an opportunity an order is created from. */
export type OrderSourceOpportunity = Pick<CrmOpportunity, 'id' | 'name' | 'stage' | 'accountId' | 'accountName'>;

/** The order still in play among a deal's orders: anything not Cancelled. A deal has one at most. */
export function openOrderOf(orders: Order[]): Order | null {
  return orders.find(o => o.status !== 'Cancelled') ?? null;
}

type Failure = { ok: false; code: OrderFailureCode; message: string; existingId?: string };

/**
 * The only thing components talk to for Order data. Every read goes to the server when a screen asks
 * (OrderApiService), every write goes to it directly, and the answer is what the screen shows: nothing of an order,
 * its lines or its invoice is kept on the device. A refused write comes back as a failure carrying the server's reason.
 *
 * The rules the server leaves to the CRM live here — who may create an order, one open order per deal (read from
 * the deal's orders on the server), the status lifecycle and the invoiced-order guard (read from the order's
 * invoices on the server) — so the Orders pages, the Opportunity, the Quote and the Account cannot disagree.
 */
@Injectable({ providedIn: 'root' })
export class OrderService {

  constructor(
    private api: OrderApiService,
    private invoices: InvoiceApiService,
    private contracts: ContractService,
    // The deal's products and its quotes, read from the server when an order is made from them.
    private quotes: QuoteApiService,
    private dealProducts: OpportunityProductApiService,
    // The rules the account's Type sets (a Prospect or a Competitor takes no order).
    private typeGuard: AccountTypeGuard,
  ) { }

  // ── reads ──────────────────────────────────────────────────────────────────

  /**
   * A page of orders as the server sent it (Orders/page rows, each with its names, total and whether it is invoiced),
   * shaped as the list shows them. Their lines are read when an order is opened.
   */
  fromServerRows(rows: any[]): Order[] {
    return rows.map(orderFromServer);
  }

  /** An order with its lines, as the server holds them. Null when there is none. */
  getById(id: string): Observable<Order | null> {
    return this.api.get(id).pipe(switchMap(order => !order
      ? of(null)
      : this.api.lines(order.id).pipe(map(items => ({ ...order, items })))));
  }

  /** A deal's orders, newest first. */
  listForOpportunity(opportunityId: string): Observable<Order[]> {
    return this.api.forOpportunity(opportunityId);
  }

  /** The first page of an account's orders and how many it has. */
  listForAccount(accountId: string, pageSize = 6): Observable<ServerPage<Order>> {
    return this.api.forAccount(accountId, pageSize);
  }

  // ── create ─────────────────────────────────────────────────────────────────

  /**
   * Creates a Draft order from a Closed Won opportunity, with its products (read from the server). When a quote is
   * syncing with the deal its lines are the deal's products, so the order is made from that quote and the server
   * copies its lines; otherwise the deal's products go onto the order one by one.
   */
  createFromOpportunity(opp: OrderSourceOpportunity | null): Observable<OrderResult> {
    if (!opp) { return of(this.failure('NOT_FOUND', 'That opportunity could not be found.')); }
    if (opp.stage !== 'Closed Won') {
      return of(this.failure('OPPORTUNITY_NOT_WON',
        `"${opp.name}" is ${opp.stage ? `at ${opp.stage}` : 'still open'}. Close it as won before creating an order.`));
    }
    return forkJoin([
      this.api.forOpportunity(opp.id),
      this.dealProducts.list(opp.id),
      this.quotes.forOpportunity(opp.id),
    ]).pipe(
      switchMap(([orders, lines, quotes]): Observable<OrderResult> => {
        const blocked = this.openOrderBlock(orders, opp.name);
        if (blocked) { return of(blocked); }
        if (!lines.length) {
          return of(this.failure('NO_PRODUCTS', `"${opp.name}" has no products to order. Add products to the opportunity first.`));
        }
        if (!isRealId(opp.accountId)) { return of(this.noAccount(`"${opp.name}"`)); }
        const synced = quotes.find(q => q.isSynced) ?? null;
        return this.whenTypeAllows(opp.accountId, () => this.place({
          accountId: opp.accountId!,
          opportunityId: opp.id,
          quoteId: synced?.id ?? null,
          lines: synced ? [] : lines.map(l => ({ pricebookEntryId: l.pricebookEntryId, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount || 0 })),
        }));
      }),
      catchError(err => of(this.failure('SERVER', `The order was not created: ${catalogErrorText(err)}`))),
    );
  }

  /** Creates a Draft order from an accepted quote: the server copies the quote's lines into it. */
  createFromQuote(quoteId: string): Observable<OrderResult> {
    return this.quotes.get(quoteId).pipe(
      switchMap((quote): Observable<OrderResult> => {
        if (!quote) { return of(this.failure('NOT_FOUND', 'That quote no longer exists.')); }
        if (quote.status !== 'Accepted') {
          return of(this.failure('QUOTE_NOT_ACCEPTED',
            `${quote.quoteNumber} is ${quote.status}. Only an accepted quote can become an order.`));
        }
        return forkJoin([this.api.forOpportunity(quote.opportunityId), this.quotes.lines(quoteId)]).pipe(
          switchMap(([orders, lines]): Observable<OrderResult> => {
            const blocked = this.openOrderBlock(orders, quote.opportunityName);
            if (blocked) { return of(blocked); }
            if (!lines.length) { return of(this.failure('NO_PRODUCTS', `${quote.quoteNumber} has no line items to order.`)); }
            if (!isRealId(quote.accountId)) { return of(this.noAccount(quote.quoteNumber)); }
            return this.whenTypeAllows(quote.accountId, () => this.place({
              accountId: quote.accountId, opportunityId: quote.opportunityId, quoteId: quote.id, lines: [],
            }));
          }),
        );
      }),
      catchError(err => of(this.failure('SERVER', `The order was not created: ${catalogErrorText(err)}`))),
    );
  }

  /**
   * One open order per deal, whichever page it is created from — otherwise a quote page and the opportunity page
   * could each put the same products into fulfilment. Read from the deal's orders on the server.
   */
  private openOrderBlock(orders: Order[], opportunityName: string): Failure | null {
    const open = openOrderOf(orders);
    return open
      ? this.failure('ORDER_EXISTS',
        `${open.orderNumber} is already ${open.status.toLowerCase()} for "${opportunityName}". Cancel it before creating another order.`,
        open.id)
      : null;
  }

  private noAccount(what: string): Failure {
    return this.failure('NO_ACCOUNT', `${what} is not on an account the server holds, and an order needs one. Set its account first.`);
  }

  /** The order, once the account's Type takes one; else why not (the server refuses it too). */
  private whenTypeAllows(accountId: string, make: () => Observable<OrderResult>): Observable<OrderResult> {
    return this.typeGuard.refusal(accountId, 'order').pipe(
      switchMap(refusal => refusal ? of(this.failure('ACCOUNT_TYPE', refusal)) : make()),
    );
  }

  /**
   * Makes the order on the server as a Draft — under the account's one contract in force, if it has exactly one; with
   * more, the rep picks one on the order — then puts its lines on it, one at a time (each re-totals the order). An
   * order made from a quote gets the quote's lines from the server and none are sent. A line refused takes the new
   * order back off the server, so no half-made order is left behind. Contracts that cannot be read stop the order with
   * the server's reason: it would otherwise be made outside the contract it belongs under.
   */
  private place(src: { accountId: string; opportunityId: string; quoteId: string | null; lines: WantedLine[] }): Observable<OrderResult> {
    return this.contracts.listForAccount(src.accountId).pipe(
      map(() => {
        const usable = this.contracts.contractsForOrder(src.accountId);
        return usable.length === 1 ? usable[0].id : null;
      }),
      switchMap(contractId => this.api.create({
        orderNumber: newOrderNumber(), accountId: src.accountId, opportunityId: src.opportunityId, quoteId: src.quoteId,
        contractId, status: 'Draft', orderDate: new Date().toISOString(),
      })),
      switchMap(order => !src.lines.length
        ? of(this.succeed(order))
        : sequence(src.lines.map(l => this.api.addLine({ orderId: order.id, ...l, discount: l.discount ?? 0 }))).pipe(
          map(items => this.succeed({ ...order, items, totalAmount: rollupAmount(items) })),
          catchError(err => this.api.remove(order.id).pipe(
            map(() => this.failure('SERVER', `The order was not created: ${catalogErrorText(err)}`)),
            catchError(() => of(this.failure('SERVER',
              `${order.orderNumber} was created without all of its products (${catalogErrorText(err)}), and could not be removed again.`, order.id))),
          )),
        )),
    );
  }

  // ── syncing ────────────────────────────────────────────────────────────────

  /**
   * Re-prices the deal's order from a synced quote's lines, on the server, so an order does not sit next to an updated
   * quote showing the products it had when it was made. Called by QuoteService whenever a synced quote's lines change.
   *
   * Only a Draft order follows: the server locks an order's lines once it is activated (and only an activated order
   * can be invoiced). A product the order already has keeps its line, updated in place; only the products added to or
   * taken off the quote come and go (planLineWrites).
   *
   * Emits '' when the order followed (or there was none to follow), else why it did not; it never errors, since the
   * quote's own change is saved either way.
   */
  syncOrderFromQuote(quote: Pick<Quote, 'id' | 'opportunityId' | 'quoteNumber' | 'lineItems'>): Observable<string> {
    if (!isRealId(quote.opportunityId)) { return of(''); }
    return this.api.forOpportunity(quote.opportunityId).pipe(
      switchMap(orders => {
        const order = openOrderOf(orders);
        if (!order || order.status !== 'Draft') { return of(''); }
        return this.api.lines(order.id).pipe(
          switchMap(current => {
            const plan = planLineWrites(
              current.map(i => ({ id: i.id, pricebookEntryId: i.priceBookEntryId, quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount })),
              quote.lineItems.map(l => ({ pricebookEntryId: l.priceBookEntryId, quantity: Number(l.quantity), unitPrice: Number(l.unitPrice), discount: Number(l.discount) || 0 })));
            return sequence<unknown>([
              ...plan.update.map(({ current: c, wanted: w }) => this.api.updateLine({ id: c.id, quantity: w.quantity, unitPrice: w.unitPrice, discount: w.discount ?? 0 })),
              ...plan.add.map(w => this.api.addLine({ orderId: order.id, ...w, discount: w.discount ?? 0 })),
              ...plan.remove.map(c => this.api.removeLine(c.id)),
            ]);
          }),
          map(() => ''),
          catchError(err => of(`Order ${order.orderNumber} was not updated to match ${quote.quoteNumber}: ${catalogErrorText(err)}`)),
        );
      }),
      catchError(err => of(`The deal's order could not be read to update it to match ${quote.quoteNumber}: ${catalogErrorText(err)}`)),
    );
  }

  // ── contract ───────────────────────────────────────────────────────────────

  /**
   * The contracts this order could be placed under: its account's, Activated, covering the order date. They are the
   * account's contracts ContractService last read (the order page reads them when it opens).
   */
  contractChoices(order: Order): Contract[] {
    const when = new Date(order.orderDate || order.createdDate || Date.now());
    return this.contracts.contractsForOrder(order.accountId, toLocalDateString(isNaN(when.getTime()) ? new Date() : when));
  }

  /**
   * Places a Draft order under a contract, or takes it off one (null), on the server. Once activated an order keeps
   * its contract, as the server enforces too. The answer is the order as the server then has it.
   */
  setContract(order: Order, contractId: string | null): Observable<OrderResult> {
    if ((order.contractId ?? null) === contractId) { return of(this.succeed(order)); }
    if (order.status !== 'Draft') {
      return of(this.failure('CONTRACT_NOT_USABLE', `${order.orderNumber} is ${order.status}. Only a Draft order can change its contract.`));
    }
    if (contractId && !this.contractChoices(order).some(c => c.id === contractId)) {
      return of(this.failure('CONTRACT_NOT_USABLE',
        `That contract cannot take this order. It must be Activated, for ${order.accountName || 'the order\'s account'}, and cover the order date.`));
    }
    return this.api.update({ id: order.id, status: order.status, orderDate: order.orderDate, contractId: contractId ?? '' }).pipe(
      map(saved => this.succeed(this.merge(order, saved))),
      catchError(err => of(this.failure('SERVER', `The contract was not changed: ${catalogErrorText(err)}`))),
    );
  }

  // ── lifecycle ──────────────────────────────────────────────────────────────

  /**
   * Moves an order on, on the server. The lifecycle is the CRM's (the server takes any status), and so is the rule
   * that an invoiced order cannot be cancelled: its invoices are read from the server first. The answer is the order
   * as the server then has it.
   */
  changeStatus(order: Order, to: OrderStatus): Observable<OrderResult> {
    const from = order.status;
    if (from === to) { return of(this.succeed(order)); }
    const allowed = allowedNextOrderStatuses(from);
    if (!allowed.includes(to)) {
      return of(this.failure('INVALID_TRANSITION', allowed.length
        ? `An order in "${from}" can only move to ${allowed.map(s => `"${s}"`).join(' or ')}.`
        : `"${from}" is final.`));
    }
    const invoice$: Observable<Invoice | null> = to === 'Cancelled' ? this.invoices.forOrder(order.id).pipe(map(list => list[0] ?? null)) : of(null);
    return invoice$.pipe(
      switchMap((invoice): Observable<OrderResult> => invoice
        ? of(this.failure('ORDER_INVOICED',
          `${order.orderNumber} has been invoiced (${invoice.invoiceNumber}), so it cannot be cancelled.`, invoice.id))
        : this.api.update({ id: order.id, status: to, orderDate: order.orderDate }).pipe(
          map(saved => this.succeed(this.merge(order, saved))))),
      catchError(err => of(this.failure('SERVER', `The status was not changed: ${catalogErrorText(err)}`))),
    );
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /** The order on screen with what the server answered an update with (the answer names nothing, so the names stay). */
  private merge(order: Order, saved: Order): Order {
    return { ...order, status: saved.status, contractId: saved.contractId, orderDate: saved.orderDate ?? order.orderDate };
  }

  private succeed<T>(value: T): OrderResult<T> {
    return { ok: true, value };
  }

  private failure(code: OrderFailureCode, message: string, existingId?: string): Failure {
    return existingId ? { ok: false, code, message, existingId } : { ok: false, code, message };
  }
}

/** Writes one after another (the server re-totals the order on each), emitting their answers once all are done. */
function sequence<T>(writes: Observable<T>[]): Observable<T[]> {
  return writes.length ? concat(...writes).pipe(toArray()) : of([]);
}
