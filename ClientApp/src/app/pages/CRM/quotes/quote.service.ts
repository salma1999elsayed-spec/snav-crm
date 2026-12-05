import { toLocalDateString } from '../shared/local-date.util';
import { lineTotal, planLineWrites, rollupAmount, roundMoney, validateLineItem as validateQuoteLine } from '../shared/line-item-pricing';
import { Injectable } from '@angular/core';
import { Observable, concat, forkJoin, of, throwError } from 'rxjs';
import { catchError, map, switchMap, take, toArray } from 'rxjs/operators';
import { CrmOpportunity, CrmPricebook, OpportunityLineItem } from '../leads/crm-data.service';
import { AccountsService } from '../accounts/accounts.service';
import { OpportnitiesService } from '../opportunities/opportnities.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { GUID_PATTERN, parseServerTimestamp } from '../crm-payload.util';
import { PriceBookEntry } from '../price-books/price-book.models';
import { PriceBookService } from '../price-books/price-book.service';
import { CatalogService, catalogErrorText } from '../products/catalog.service';
import { ServerPage } from '../shared/server-paging';
import { AccountLifecycleService } from '../accounts/account-lifecycle.service';
import { AccountTypeGuard } from '../accounts/account-types';
import { OrderService } from '../Sales orders/order.service';
import { quoteClosedReason } from '../opportunities/opportunity-sales-gates';
import { opportunitySummary } from '../opportunities/opportunity-stage.util';
import { NewServerQuoteLine, QuoteApiService, ServerQuote, ServerQuoteLine, quoteFromServer } from './quote-api.service';
import {
  CreateQuoteOptions, Quote, QuoteDetailsPatch, QuoteFailureCode, QuoteLineItem,
  QuoteLineItemChange, QuoteLineItemInput, QuoteOpportunityOption, QuoteResult, QuoteStatus, QuoteStatusChange,
  QuoteSyncOutcome,
} from './quote.models';

// ── pure rules ───────────────────────────────────────────────────────────────
// Exported so the UI can preview a total or flag a bad row with exactly the arithmetic
// and validation the save will apply. The line formula and validation are shared with
// opportunity products (line-item-pricing), so a quote and the deal it syncs with cannot
// total the same lines differently.

export { lineTotal, roundMoney, validateQuoteLine };

/**
 * Subtotal is before line discounts and grand total after, so the quote-level discount is
 * derived from the two rather than stored independently where it could disagree.
 */
export function computeQuoteTotals(
  lines: { quantity: number; unitPrice: number; totalPrice: number }[],
): { subtotal: number; discount: number; grandTotal: number } {
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0));
  const grandTotal = roundMoney(lines.reduce((sum, l) => sum + l.totalPrice, 0));
  const discount = subtotal > 0 ? roundMoney((1 - grandTotal / subtotal) * 100) : 0;
  return { subtotal, discount, grandTotal };
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

const REVIEW_SEQUENCE: QuoteStatus[] = ['Draft', 'In Review', 'Approved', 'Presented', 'Accepted'];

/**
 * Statuses a quote may move to next. A quote advances one review step at a time and can be
 * rejected at any point before acceptance. Accepted and Rejected are final: revising a
 * rejected offer means a new quote, so the one the customer saw stays on record as sent.
 */
export function allowedNextStatuses(from: QuoteStatus): QuoteStatus[] {
  if (from === 'Accepted' || from === 'Rejected') { return []; }
  const next = REVIEW_SEQUENCE[REVIEW_SEQUENCE.indexOf(from) + 1];
  return next ? [next, 'Rejected'] : ['Rejected'];
}

const NAME_MAX = 80;
const DEFAULT_VALIDITY_DAYS = 30;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A local calendar date as yyyy-mm-dd — the format quote expiration dates are held in. */
export function toIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Failure = { ok: false; code: QuoteFailureCode; message: string };


/** How many of the server's opportunities the New Quote list offers for a search. */
const OPPORTUNITY_OPTIONS_PAGE = 50;

/**
 * The only thing components talk to for Quote data. Every read goes to the server when a screen asks
 * (QuoteApiService), every write goes to it directly and the answer is read back from it: nothing of a
 * quote, its lines or its deal's products is kept on the device. A refused write comes back as a failure
 * carrying the server's reason.
 *
 * Every rule lives here — totals, line validation, status transitions, the Price Book Guard and
 * syncing — so the Quotes pages, the Opportunity and the Account cannot disagree about any of them.
 */
@Injectable({ providedIn: 'root' })
export class QuoteService {

  constructor(
    private api: QuoteApiService,
    // A deal's products, read and written on the server: a synced quote and its deal follow each other.
    private dealProducts: OpportunityProductApiService,
    private priceBooks: PriceBookService,
    // Price books and their entries, read from the server when a quote needs them.
    private catalog: CatalogService,
    private opportunitiesApi: OpportnitiesService,
    private accountsApi: AccountsService,
    private accountLifecycle?: AccountLifecycleService,
    // Optional, like accountLifecycle: OrderService only needs to hear about a synced
    // quote's line items changing (see followOrder below), not the other way round.
    private orderService?: OrderService,
    // Optional: the rules the account's Type sets (a Competitor takes no quote).
    private typeGuard?: AccountTypeGuard,
  ) { }

  // ── translation ────────────────────────────────────────────────────────────

  private toLineItem(l: ServerQuoteLine): QuoteLineItem {
    return {
      id: l.id,
      quoteId: l.quoteId,
      productId: l.productId,
      priceBookEntryId: l.pricebookEntryId,
      productName: l.productName,
      productCode: l.productCode,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      listPrice: l.listPrice,
      discount: l.discount,
      totalPrice: l.totalPrice,
    };
  }

  /**
   * The book a quote is priced from: its own (its opportunity's), or the Standard Price Book when it names none
   * (a deal without a book), so products can still be added to it.
   */
  private bookFor(pricebookId: string | null | undefined, books: CrmPricebook[]): CrmPricebook | undefined {
    return books.find(b => b.id === pricebookId) ?? books.find(b => b.isStandard && b.isActive);
  }

  /**
   * A server quote as the screens show it. With its lines (a quote opened) the totals are worked out from the
   * lines the server holds; without them (a list) the server's grand total stands for them.
   */
  private toQuote(q: ServerQuote, lines: ServerQuoteLine[] | null, books: CrmPricebook[]): Quote {
    const book = this.bookFor(q.pricebookId, books);
    const listed = q.grandTotal ?? 0;
    const totals = lines ? computeQuoteTotals(lines) : { subtotal: listed, discount: 0, grandTotal: listed };
    return {
      id: q.id,
      quoteNumber: q.quoteNumber,
      name: q.name,
      opportunityId: q.opportunityId,
      opportunityName: q.opportunityName,
      accountId: q.accountId,
      accountName: q.accountName,
      priceBookId: book?.id ?? q.pricebookId,
      priceBookName: book?.name,
      currency: q.currencyCode || book?.currency || 'USD',
      status: q.status,
      isSyncing: q.isSynced,
      expirationDate: q.expirationDate,
      ...totals,
      description: q.description,
      lineItems: (lines ?? []).map(l => this.toLineItem(l)),
      createdDate: q.createdAt ?? '',
      createdAt: q.createdAt,
    };
  }

  /** The names of these accounts, as fromOpportunityDto reads an account. */
  private accountNames(ids: (string | null | undefined)[]): Observable<any[]> {
    return this.accountsApi.namesByIds(ids).pipe(
      map(list => list.map(a => ({ id: a.id, description: a.name }))),
      catchError(() => of([] as any[])),
    );
  }

  private fromOpportunityDto(dto: any, accounts: any[]): CrmOpportunity {
    const account = accounts.find(a => a.id === dto.accountId);
    return {
      id: dto.id,
      name: dto.description || '',
      accountName: account?.description || account?.code || '',
      // The server names the stage in opportunityStage; a closed deal takes no new quote.
      stage: opportunitySummary(dto).stage,
      closeDate: dto.expectedCloseDate || '',
      ownerAlias: '',
      amount: dto.amount,
      createdDate: parseServerTimestamp(dto.createdAt),
      accountId: dto.accountId,
      // The server keeps the deal's price book (OpportunityResponse PriceBookId).
      pricebookId: dto.priceBookId || undefined,
    };
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  /** The price books that name a quote's book and currency (read once and shared); without them a quote shows unnamed. */
  private books$(): Observable<CrmPricebook[]> {
    return this.catalog.pricebooks().pipe(take(1), catchError(() => of(this.catalog.knownPricebooks())));
  }

  /** A page of quotes as the server sent it (GetPage rows, each with its grand total and names), shaped as the list shows them. */
  fromServerRows(rows: any[]): Observable<Quote[]> {
    return this.books$().pipe(map(books => rows.map(row => this.toQuote(quoteFromServer(row), null, books))));
  }

  /** A quote and its lines as the server holds them now; null when there is none. */
  getById(id: string): Observable<Quote | null> {
    return this.api.get(id).pipe(switchMap(q => q ? this.withLines(q) : of(null)));
  }

  private withLines(q: ServerQuote): Observable<Quote> {
    return forkJoin([this.api.lines(q.id), this.books$()]).pipe(map(([lines, books]) => this.toQuote(q, lines, books)));
  }

  /** A quote's lines alone. */
  linesOf(quoteId: string): Observable<QuoteLineItem[]> {
    return this.api.lines(quoteId).pipe(map(lines => lines.map(l => this.toLineItem(l))));
  }

  /** An opportunity's quotes, newest first, as the server lists them (without their lines). */
  listForOpportunity(opportunityId: string): Observable<Quote[]> {
    return forkJoin([this.api.forOpportunity(opportunityId), this.books$()])
      .pipe(map(([quotes, books]) => quotes.map(q => this.toQuote(q, null, books))));
  }

  /** The quotes of these opportunities (an account's deals: a CRM quote is on its account through its deal). */
  listForOpportunities(opportunityIds: string[]): Observable<Quote[]> {
    return forkJoin([this.api.forOpportunities(opportunityIds), this.books$()])
      .pipe(map(([quotes, books]) => quotes.map(q => this.toQuote(q, null, books))));
  }

  /** What a sync would overwrite on the opportunity, for the confirmation dialog: its products as the server holds them. */
  opportunityProducts(opportunityId: string): Observable<{ count: number; amount: number }> {
    return this.dealProducts.list(opportunityId).pipe(map(items => ({ count: items.length, amount: rollupAmount(items) })));
  }

  /**
   * One page of the products a quote may add: active entries of its price book whose product is active, searched by
   * product name or code on the server.
   */
  addableEntriesPage(priceBookId: string, pageIndex: number, pageSize: number, search = ''): Observable<ServerPage<PriceBookEntry>> {
    return this.priceBooks.sellableEntriesPage(priceBookId, pageIndex, pageSize, search);
  }

  /** The opportunities a quote can be created from: a page of the server's matching the search, with their accounts' names. */
  listOpportunityOptions(search = ''): Observable<QuoteOpportunityOption[]> {
    return this.opportunitiesApi.LoadDate({ first: 0, rows: OPPORTUNITY_OPTIONS_PAGE, globalFilter: search.trim() } as any).pipe(
      switchMap(page => this.accountNames((page.Data || []).map((dto: any) => dto.accountId)).pipe(
        map(accounts => (page.Data || []).map((dto: any) => this.fromOpportunityDto(dto, accounts))))),
      map(opps => opps
        .map(o => ({
          id: o.id,
          name: o.name || '(unnamed opportunity)',
          accountName: o.accountName || '',
          priceBookId: o.pricebookId || '',
          closedReason: quoteClosedReason(o.stage),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))),
    );
  }

  // ── create ─────────────────────────────────────────────────────────────────

  /**
   * Creates a Draft quote on the server that inherits the opportunity's account, price book and current
   * products (read from the server). The lines are copied, not shared: later edits on either side leave the other
   * alone unless the quote is syncing.
   *
   * Price Book Guard: a quote is priced from its opportunity's price book. When the
   * opportunity has none, `options.priceBookId` must name an active book, and that book is
   * saved on the opportunity first, so the two never price from different books.
   *
   * @param knownOpportunity the caller's copy of the opportunity, read from the server, which saves reading it again.
   */
  createQuoteFromOpportunity(
    opportunityId: string,
    options: CreateQuoteOptions = {},
    knownOpportunity?: CrmOpportunity | null,
  ): Observable<QuoteResult> {
    const name = (options.name ?? '').trim();
    if (name.length > NAME_MAX) {
      return of(this.failure('VALIDATION', `Quote name cannot be longer than ${NAME_MAX} characters.`));
    }
    if (options.expirationDate && !ISO_DATE.test(options.expirationDate)) {
      return of(this.failure('VALIDATION', 'Expiration date must be a valid date.'));
    }

    return this.resolveOpportunity(opportunityId, knownOpportunity).pipe(
      switchMap((found): Observable<QuoteResult> => {
        if (!found.ok) { return of(found); }
        const opp = found.value;
        // Quoting ends once the deal is closed (won or lost); the server refuses one too.
        const closed = quoteClosedReason(opp.stage);
        if (closed) { return of(this.failure('OPPORTUNITY_CLOSED', closed)); }
        return this.resolvePriceBook(opp, options.priceBookId).pipe(switchMap((book): Observable<QuoteResult> => {
          if (!book.ok) { return of(book); }
          // A competitor takes no quotes (the account's Type); the server refuses one too.
          const refusal$ = this.typeGuard ? this.typeGuard.refusal(opp.accountId, 'quote') : of(null);
          return refusal$.pipe(switchMap(refusal => refusal
            ? of(this.failure('ACCOUNT_TYPE', refusal))
            : this.assignPriceBook(opp.id, opp.pricebookId, book.value).pipe(
              switchMap(assigned => assigned.ok ? this.insertQuote(opp, name, options) : of(assigned)))));
        }));
      }),
    );
  }

  /** The opportunity as the server holds it; only a server opportunity can have a quote. */
  private resolveOpportunity(id: string, known?: CrmOpportunity | null): Observable<QuoteResult<CrmOpportunity>> {
    if (!GUID_PATTERN.test(id)) {
      return of(this.failure('OPPORTUNITY_NOT_FOUND', 'That opportunity is not on the CRM server, so it cannot have a quote.'));
    }
    if (known && known.id === id) { return of(this.succeed(known)); }
    // The opportunity, then its account's name by id (not every account).
    return this.opportunitiesApi.getById(id).pipe(
      switchMap((dto: any) => !dto
        ? of(this.failure('OPPORTUNITY_NOT_FOUND', 'That opportunity could not be found.'))
        : this.accountNames([dto.accountId]).pipe(map(accounts => this.succeed(this.fromOpportunityDto(dto, accounts))))),
      catchError(err => of(this.failure('OPPORTUNITY_NOT_FOUND', `The opportunity could not be read: ${catalogErrorText(err)}`))),
    );
  }

  /** The opportunity's price book, else the one chosen, which must be active (read from the server). */
  private resolvePriceBook(opp: CrmOpportunity, chosenId?: string): Observable<QuoteResult<string>> {
    if (opp.pricebookId) { return of({ ok: true, value: opp.pricebookId }); }
    if (!chosenId) {
      return of(this.failure('PRICE_BOOK_REQUIRED',
        `"${opp.name}" has no price book yet. Choose one before creating a quote.`));
    }
    return this.catalog.pricebook(chosenId).pipe(
      map((book): QuoteResult<string> => !book || !book.isActive
        ? this.failure('PRICE_BOOK_INVALID', 'Choose an active price book.')
        : { ok: true, value: book.id }),
      catchError(err => of(this.failure('PRICE_BOOK_INVALID', `The price book could not be read: ${catalogErrorText(err)}`))),
    );
  }

  /** Saves a price book on the opportunity on the server (a CRM quote is priced from its deal's book), when it has another. */
  private assignPriceBook(opportunityId: string, current: string | null | undefined, bookId: string): Observable<QuoteResult<string>> {
    if (!bookId || bookId === current) { return of(this.succeed(bookId)); }
    return this.opportunitiesApi.edit(opportunityId, { priceBookId: bookId }).pipe(
      map(() => this.succeed(bookId)),
      catchError(err => of(this.failure('PRICE_BOOK_INVALID',
        `The price book could not be saved on the opportunity: ${catalogErrorText(err)}`))),
    );
  }

  /** The quote on the server, then a copy of each of the deal's products as its lines, then the quote as the server holds it. */
  private insertQuote(opp: CrmOpportunity, name: string, options: CreateQuoteOptions): Observable<QuoteResult> {
    const expires = new Date();
    expires.setDate(expires.getDate() + DEFAULT_VALIDITY_DAYS);
    return this.dealProducts.list(opp.id).pipe(
      switchMap(dealLines => this.api.create({
        name: name || `${opp.name || 'Opportunity'} Quote`.slice(0, NAME_MAX),
        opportunityId: opp.id,
        status: 'Draft',
        expirationDate: options.expirationDate === undefined ? toIsoDate(expires) : (options.expirationDate || null),
        description: (options.description || '').trim(),
      }).pipe(switchMap(created => this.sequence(dealLines.map(li => this.api.addLine({
        quoteId: created.id, pricebookEntryId: li.pricebookEntryId,
        quantity: li.quantity, unitPrice: li.unitPrice, discount: li.discount || 0,
      })))
        .pipe(
          switchMap(() => this.getById(created.id)),
          map(quote => quote ? this.succeed(quote) : this.notFound()),
          catchError(err => of(this.failure('SERVER',
            `The quote was created, but the opportunity's products could not all be copied to it: ${catalogErrorText(err)}`))),
        )))),
      catchError(err => of(this.failure('SERVER', `The quote was not created: ${catalogErrorText(err)}`))),
    );
  }

  // ── edit ───────────────────────────────────────────────────────────────────

  /** Saves the quote's name, expiration date or description on the server, read first (its update replaces all of it). */
  updateDetails(quoteId: string, patch: QuoteDetailsPatch): Observable<QuoteResult> {
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (!trimmed) { return of(this.failure('VALIDATION', 'Quote name is required.')); }
      if (trimmed.length > NAME_MAX) {
        return of(this.failure('VALIDATION', `Quote name cannot be longer than ${NAME_MAX} characters.`));
      }
    }
    if (patch.expirationDate && !ISO_DATE.test(patch.expirationDate)) {
      return of(this.failure('VALIDATION', 'Expiration date must be a valid date.'));
    }

    return this.readQuote(quoteId, existing => {
      const text = (next: string | undefined, current: string) => next === undefined ? current : next.trim();
      const next = {
        name: text(patch.name, existing.name),
        expirationDate: patch.expirationDate === undefined ? existing.expirationDate : (patch.expirationDate || null),
        description: text(patch.description, existing.description),
      };
      // Saving an untouched form sends nothing.
      const changed = (Object.keys(next) as (keyof typeof next)[]).some(k => next[k] !== existing[k]);
      if (!changed) { return this.withLines(existing).pipe(map(quote => this.succeed(quote))); }
      return this.api.update({ id: existing.id, status: existing.status, ...next }).pipe(
        switchMap(() => this.readBack(quoteId)),
        catchError(err => of(this.failure('SERVER', `The quote was not saved: ${catalogErrorText(err)}`))),
      );
    });
  }

  /**
   * Moves the quote's status on the server. Accepting the synced quote also wins its opportunity there; whether it
   * did is in the answer, and why it could not is its warning (the quote stays accepted either way).
   */
  changeStatus(quoteId: string, to: QuoteStatus): Observable<QuoteResult<QuoteStatusChange>> {
    return this.readQuote(quoteId, (existing): Observable<QuoteResult<QuoteStatusChange>> => {
      const from = existing.status;
      if (from === to) {
        return this.withLines(existing).pipe(map(quote => this.succeed({ quote, dealClosed: false })));
      }
      const allowed = allowedNextStatuses(from);
      if (!allowed.includes(to)) {
        return of(this.failure('INVALID_TRANSITION', allowed.length
          ? `A quote in "${from}" can only move to ${allowed.map(s => `"${s}"`).join(' or ')}.`
          : `"${from}" is final. Create a new quote to revise this offer.`));
      }
      return this.api.update({ ...existing, status: to }).pipe(
        switchMap(() => to === 'Accepted' && existing.isSynced
          ? this.closeOpportunityOnAcceptance(existing)
          : of({ dealClosed: false, warning: '' })),
        switchMap(deal => this.readBack(quoteId).pipe(map((read): QuoteResult<QuoteStatusChange> => !read.ok ? read : {
          ok: true, value: { quote: read.value, dealClosed: deal.dealClosed }, ...(deal.warning ? { warning: deal.warning } : {}),
        }))),
        catchError(err => of(this.failure('SERVER', `The status was not saved: ${catalogErrorText(err)}`))),
      );
    });
  }

  /**
   * Accepting the syncing quote wins its opportunity on the server: the Closed Won stage, 100% probability and
   * today's close date, in one update (fields of UpdateOpportunityRequest; ChangeOpportunityState moves the approval
   * state, a different lookup). Only the syncing quote does this: its lines already are the opportunity's, so the
   * deal closes at the amount the customer accepted. A deal already Closed Won is left alone.
   */
  private closeOpportunityOnAcceptance(quote: ServerQuote): Observable<{ dealClosed: boolean; warning: string }> {
    if (!GUID_PATTERN.test(quote.opportunityId)) { return of({ dealClosed: false, warning: '' }); }
    const label = (s: { description?: string; text?: string }) => (s.description || s.text || '').toLowerCase().trim();
    return forkJoin({
      stages: this.opportunitiesApi.getOpportunityStagesLookup().pipe(take(1)),
      deal: this.opportunitiesApi.getById(quote.opportunityId),
    }).pipe(
      switchMap(({ stages, deal }: { stages: any[]; deal: any }) => {
        const won = stages.find(s => label(s) === 'closed won') ?? stages.find(s => label(s).includes('won'));
        if (!won?.id) {
          return of({ dealClosed: false, warning: 'This tenant has no "Closed Won" opportunity stage, so the opportunity was not closed.' });
        }
        if (deal?.opportunityStageId === won.id) { return of({ dealClosed: false, warning: '' }); }
        return this.opportunitiesApi.edit(quote.opportunityId, {
          opportunityStageId: won.id, probability: 100, closedDate: toLocalDateString(new Date()),
        }).pipe(map(() => {
          // The server records the stage change in the deal's history (RecordHistories).
          this.accountLifecycle?.onOpportunityWon({
            id: quote.opportunityId, name: quote.opportunityName || deal?.description || '',
            accountId: quote.accountId || deal?.accountId, accountName: quote.accountName,
          }, 'quote');
          return { dealClosed: true, warning: '' };
        }));
      }),
      catchError(err => of({ dealClosed: false,
        warning: `The quote was accepted, but its opportunity was not moved to Closed Won: ${catalogErrorText(err)}` })),
    );
  }

  /**
   * Deletes the quote on the server. A syncing quote stops syncing with it: the opportunity keeps the products the
   * quote last pushed, which are the deal's real line items now.
   */
  delete(quoteId: string): Observable<void> {
    return this.api.remove(quoteId);
  }

  // ── syncing ────────────────────────────────────────────────────────────────

  /**
   * Starts syncing a quote with its opportunity, on the server (Quotes/SyncQuote): it becomes the one synced
   * quote of the deal (any other stops), and the deal's products and amount become the quote's. The server has
   * no call that stops a sync; another quote starting one, or deleting the quote, ends it.
   */
  startSync(quoteId: string, opportunityId: string): Observable<QuoteResult<QuoteSyncOutcome>> {
    return this.readQuote(quoteId, (quote): Observable<QuoteResult<QuoteSyncOutcome>> => {
      if (quote.opportunityId !== opportunityId) {
        return of(this.failure('OPPORTUNITY_MISMATCH',
          `${quote.quoteNumber} belongs to a different opportunity, so it cannot sync with this one.`));
      }
      return (quote.isSynced ? of(quote) : this.api.sync(quoteId)).pipe(
        switchMap(() => forkJoin([this.getById(quoteId), this.dealProducts.list(opportunityId)])),
        switchMap(([synced, products]): Observable<QuoteResult<QuoteSyncOutcome>> => {
          if (!synced) { return of(this.notFound()); }
          // The deal's Draft order (if any) takes the quote's lines too.
          return this.followOrder(synced).pipe(map(warning => this.withWarning(this.succeed({
            quote: synced, isSyncing: true, opportunityLineItems: products.length, opportunityAmount: rollupAmount(products),
          }), warning)));
        }),
        catchError(err => of(this.failure('SERVER', `The quote did not start syncing: ${catalogErrorText(err)}`))),
      );
    });
  }

  /**
   * The other half of the sync: the deal's products were edited on the opportunity (or moved to another price book),
   * so the quote syncing with it takes them, line by line on the server (sync runs both ways while a quote syncs).
   * Nothing is pushed back: the deal already holds these lines. Emits the quote that followed — with why the deal's
   * order did not follow it too, if it did not — or null when none syncs.
   */
  followOpportunity(opportunityId: string, dealLines: OpportunityLineItem[]): Observable<{ quote: Quote; warning: string } | null> {
    return this.api.forOpportunity(opportunityId).pipe(
      switchMap(quotes => {
        const synced = quotes.find(q => q.isSynced);
        if (!synced) { return of(null); }
        return this.api.lines(synced.id).pipe(
          switchMap(current => this.writeQuoteLines(synced.id, current, dealLines.map(li => ({
            pricebookEntryId: li.pricebookEntryId, quantity: li.quantity, unitPrice: li.unitPrice, discount: li.discount || 0,
          })))),
          switchMap(() => this.getById(synced.id)),
          // The deal's order follows its synced quote, as it does when the quote is edited.
          switchMap(quote => !quote ? of(null) : this.followOrder(quote).pipe(map(warning => ({ quote, warning })))),
        );
      }),
    );
  }

  /**
   * Copies a quote's lines onto its opportunity on the server: a product the deal already has is updated in place,
   * a new one added and one the quote no longer has removed (planLineWrites), so the deal's lines keep their ids.
   */
  private pushToOpportunity(quote: Quote): Observable<void> {
    return this.dealProducts.replace(quote.opportunityId, quote.lineItems.map(l => ({
      pricebookEntryId: l.priceBookEntryId, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount,
      productId: l.productId, productName: l.productName, productCode: l.productCode,
    }))).pipe(map(() => undefined));
  }

  /**
   * The deal's Draft order takes a synced quote's lines, on the server (OrderService.syncOrderFromQuote) — without
   * this it would go stale next to every later edit of the quote. Emits '' when it did (or there is none), else why not.
   */
  private followOrder(quote: Quote): Observable<string> {
    return this.orderService ? this.orderService.syncOrderFromQuote(quote) : of('');
  }

  /** A success that carries a warning when something it led to was not saved. */
  private withWarning<T>(result: QuoteResult<T>, warning: string): QuoteResult<T> {
    return result.ok && warning ? { ...result, warning } : result;
  }

  // ── line items ─────────────────────────────────────────────────────────────

  addLineItems(quoteId: string, rows: QuoteLineItemInput[]): Observable<QuoteResult> {
    if (!rows.length) {
      return of(this.failure('VALIDATION', 'Choose at least one product to add.'));
    }
    // The quote's book (or the Standard one when its deal has none), and the chosen entries as the server holds them now.
    return forkJoin([this.api.get(quoteId), this.books$()]).pipe(
      switchMap(([quote, books]): Observable<QuoteResult> => {
        if (!quote) { return of(this.notFound()); }
        const bookId = this.bookFor(quote.pricebookId, books)?.id ?? quote.pricebookId;
        return this.catalog.sellableEntriesByIds(bookId, rows.map(r => r.priceBookEntryId)).pipe(
          switchMap((entries): Observable<QuoteResult> => {
            const lines = this.newLines(quoteId, rows, entries);
            if (!lines.ok) { return of(lines); }
            const added: NewServerQuoteLine[] = lines.value;
            // A quote priced from the Standard book by default: its deal keeps that book from now on, as the quote is priced from the deal's.
            const book$: Observable<unknown> = bookId !== quote.pricebookId && GUID_PATTERN.test(quote.opportunityId)
              ? this.opportunitiesApi.edit(quote.opportunityId, { priceBookId: bookId })
              : of(null);
            return book$.pipe(
              switchMap(() => this.sequence<ServerQuoteLine>(added.map(line => this.api.addLine(line)))),
              switchMap(() => this.afterLinesChanged(quoteId)),
            );
          }),
        );
      }),
      catchError(err => of(this.failure('SERVER', `The products were not added: ${catalogErrorText(err)}`))),
    );
  }

  private newLines(quoteId: string, rows: QuoteLineItemInput[], entries: { id: string; productName?: string; listPrice: number }[]): QuoteResult<NewServerQuoteLine[]> {
    const lines: NewServerQuoteLine[] = [];
    for (const row of rows) {
      const entry = entries.find(e => e.id === row.priceBookEntryId);
      if (!entry) {
        return this.failure('VALIDATION', "A selected product is no longer sold from this quote's price book.");
      }
      const unitPrice = row.unitPrice === undefined ? entry.listPrice : row.unitPrice;
      const discount = row.discount === undefined ? 0 : row.discount;
      const error = validateQuoteLine({ quantity: row.quantity, unitPrice, discount });
      if (error) {
        return this.failure('VALIDATION', `${entry.productName || 'Product'}: ${error}`);
      }
      lines.push({
        quoteId, pricebookEntryId: entry.id, quantity: Number(row.quantity), unitPrice: Number(unitPrice),
        discount: isBlank(discount) ? 0 : Number(discount),
      });
    }
    return this.succeed(lines);
  }

  /** Saves inline edits on the server. One invalid row blocks the whole batch, so nothing half-saves. */
  updateLineItems(quoteId: string, changes: QuoteLineItemChange[]): Observable<QuoteResult> {
    return this.api.lines(quoteId).pipe(
      switchMap((current): Observable<QuoteResult> => {
        for (const change of changes) {
          const line = current.find(l => l.id === change.id);
          if (!line) {
            return of(this.failure('NOT_FOUND', 'A line item being edited was removed from this quote.'));
          }
          const error = validateQuoteLine(change);
          if (error) {
            return of(this.failure('VALIDATION', `${line.productName}: ${error}`));
          }
        }
        return this.sequence(changes.map(c => this.api.updateLine({
          id: c.id, quantity: Number(c.quantity), unitPrice: Number(c.unitPrice), discount: isBlank(c.discount) ? 0 : Number(c.discount),
        }))).pipe(switchMap(() => this.afterLinesChanged(quoteId)));
      }),
      catchError(err => of(this.failure('SERVER', `The line items were not saved: ${catalogErrorText(err)}`))),
    );
  }

  removeLineItem(quoteId: string, lineItemId: string): Observable<QuoteResult> {
    return this.api.lines(quoteId).pipe(
      switchMap((current): Observable<QuoteResult> => current.some(l => l.id === lineItemId)
        ? this.api.removeLine(lineItemId).pipe(switchMap(() => this.afterLinesChanged(quoteId)))
        : of(this.failure('NOT_FOUND', 'That line item is no longer on this quote.'))),
      catchError(err => of(this.failure('SERVER', `The product was not removed: ${catalogErrorText(err)}`))),
    );
  }

  /**
   * After a change to a quote's lines: the quote as the server now holds it (its line totals are the server's),
   * and — while it syncs — its opportunity takes the lines. When the opportunity could not, the change stays
   * saved and the answer's warning says why.
   */
  private afterLinesChanged(quoteId: string): Observable<QuoteResult> {
    return this.getById(quoteId).pipe(
      switchMap((quote): Observable<QuoteResult> => {
        if (!quote) { return of(this.notFound()); }
        if (!quote.isSyncing) { return of(this.succeed(quote)); }
        return this.pushToOpportunity(quote).pipe(
          // Then the deal's order follows the quote, as the deal did.
          switchMap(() => this.followOrder(quote).pipe(map(warning => this.withWarning(this.succeed(quote), warning)))),
          catchError(err => of({ ok: true as const, value: quote,
            warning: `The quote was saved, but "${quote.opportunityName || 'its opportunity'}" was not updated to match: ${catalogErrorText(err)}` })),
        );
      }),
      catchError(err => of(this.failure('SERVER', `The change was saved, but the quote could not be read again: ${catalogErrorText(err)}`))),
    );
  }

  /** The writes that make a quote's lines the wanted ones (planLineWrites), one at a time. */
  private writeQuoteLines(quoteId: string, current: ServerQuoteLine[],
    wanted: { pricebookEntryId: string; quantity: number; unitPrice: number; discount: number }[]): Observable<unknown[]> {
    const plan = planLineWrites(current, wanted);
    return this.sequence<unknown>([
      ...plan.update.map(({ current: c, wanted: w }) => this.api.updateLine({ id: c.id, quantity: w.quantity, unitPrice: w.unitPrice, discount: w.discount })),
      ...plan.add.map(w => this.api.addLine({ quoteId, ...w })),
      ...plan.remove.map(c => this.api.removeLine(c.id)),
    ]);
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /** Reads the quote from the server, then runs `next` on it; not found or unreadable comes back as the failure. */
  private readQuote<T>(quoteId: string, next: (quote: ServerQuote) => Observable<QuoteResult<T>>): Observable<QuoteResult<T>> {
    let read = false;
    return this.api.get(quoteId).pipe(
      switchMap(quote => { read = true; return quote ? next(quote) : of(this.notFound()); }),
      catchError(err => of(this.failure('SERVER', read
        ? `The change was not saved: ${catalogErrorText(err)}`
        : `The quote could not be read from the server: ${catalogErrorText(err)}`))),
    );
  }

  /** The quote as the server holds it after a write. */
  private readBack(quoteId: string): Observable<QuoteResult> {
    return this.getById(quoteId).pipe(map(quote => quote ? this.succeed(quote) : this.notFound()));
  }

  /** Writes one after another (the server re-rolls totals on each), emitting their answers once all are done. */
  private sequence<T>(writes: Observable<T>[]): Observable<T[]> {
    return writes.length ? concat(...writes).pipe(toArray()) : of([]);
  }

  private succeed<T>(value: T): QuoteResult<T> {
    return { ok: true, value };
  }

  private failure(code: QuoteFailureCode, message: string): Failure {
    return { ok: false, code, message };
  }

  private notFound(): Failure {
    return this.failure('NOT_FOUND', 'That quote no longer exists.');
  }
}
