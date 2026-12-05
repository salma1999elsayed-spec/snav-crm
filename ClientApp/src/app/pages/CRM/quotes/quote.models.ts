/**
 * Quote domain models for the Quotes workflow.
 *
 * The records are the server's (CRMQuotes, CRMQuoteLineItems), read through QuoteApiService when a screen needs
 * them; QuoteService translates them, so the UI only ever sees the names below. Nothing of a quote is kept on the
 * device: what the server has no field for (a quote number sequence, addresses, terms, a history) is not kept.
 */

export const QUOTE_STATUSES = [
  'Draft',
  'In Review',
  'Approved',
  'Presented',
  'Accepted',
  'Rejected',
] as const;

export type QuoteStatus = typeof QUOTE_STATUSES[number];

export interface QuoteLineItem {
  id: string;
  quoteId: string;
  productId: string;
  priceBookEntryId: string;
  productName: string;
  productCode: string;
  quantity: number;
  /** Sales price. Starts at the list price and can be overridden per quote. */
  unitPrice: number;
  /** The price book entry's price when the line was added, so a price override stays visible. */
  listPrice: number;
  /** Percentage, 0–100, taken off quantity × unitPrice. */
  discount: number;
  /** quantity × unitPrice × (1 − discount / 100). Always computed, never entered. */
  totalPrice: number;
}

export interface Quote {
  id: string;
  /** Q- and the first 8 characters of its id, the same on every device. */
  quoteNumber: string;
  name: string;
  opportunityId: string;
  opportunityName: string;
  /** The backend account id for real opportunities; the store id for seeded ones. */
  accountId: string;
  accountName: string;
  /** Inherited from the opportunity when the quote is created. */
  priceBookId: string;
  priceBookName?: string;
  /** ISO 4217 code of the price book the quote is priced in. */
  currency: string;
  status: QuoteStatus;
  /** The server's flag (set by Start Sync): at most one quote per opportunity carries it. */
  isSyncing: boolean;
  /** yyyy-mm-dd, or null when the quote does not expire. */
  expirationDate: string | null;
  /** Sum of quantity × unitPrice over the lines the server holds, before line discounts; the grand total until they are read. */
  subtotal: number;
  /** Effective discount across the whole quote, as a percentage of the subtotal. Derived from the lines. */
  discount: number;
  /** The server's sum of the line totals — what the opportunity amount becomes while this quote syncs. */
  grandTotal: number;
  description: string;
  /** The lines as the server holds them; empty in a list, which reads none. */
  lineItems: QuoteLineItem[];
  /** When the server created it (ISO); '' when it did not say. */
  createdDate: string;
  /** When the server says the quote was created (ISO timestamp); null when it has not said. */
  createdAt?: string | null;
}

/** An opportunity a new quote can be created from, for the "New Quote" picker. */
export interface QuoteOpportunityOption {
  id: string;
  name: string;
  accountName: string;
  /** Empty when the opportunity has no price book, which the Price Book Guard handles. */
  priceBookId: string;
  /** Why it takes no new quote (closed won or lost), or ''; New Quote shows it but does not offer it. */
  closedReason: string;
}

export type QuoteFailureCode =
  | 'NOT_FOUND'
  | 'OPPORTUNITY_NOT_FOUND'
  | 'OPPORTUNITY_MISMATCH'
  /** The opportunity is closed (won or lost) or has an order: quoting on it is over. */
  | 'OPPORTUNITY_CLOSED'
  | 'PRICE_BOOK_REQUIRED'
  | 'PRICE_BOOK_INVALID'
  | 'INVALID_TRANSITION'
  | 'VALIDATION'
  /** The account's Type takes no quotes (a Competitor). */
  | 'ACCOUNT_TYPE'
  /** The server refused the write or could not be reached; the message is its reason. */
  | 'SERVER';

/**
 * Every write returns why it failed instead of throwing, so a blocked rule reaches the user
 * as the rule's own message rather than a generic error.
 */
export type QuoteResult<T = Quote> =
  /** `warning`: saved, but something it leads to was not (the synced opportunity not updated, say), and why. */
  | { ok: true; value: T; warning?: string }
  | { ok: false; code: QuoteFailureCode; message: string };

export interface CreateQuoteOptions {
  name?: string;
  /** Only read when the opportunity has no price book yet — see the Price Book Guard. */
  priceBookId?: string;
  expirationDate?: string | null;
  description?: string;
}

export interface QuoteDetailsPatch {
  name?: string;
  expirationDate?: string | null;
  description?: string;
}

/** A product to add, picked from the quote's price book. */
export interface QuoteLineItemInput {
  priceBookEntryId: string;
  quantity: number;
  /** Defaults to the entry's list price. */
  unitPrice?: number;
  /** Defaults to 0. */
  discount?: number;
}

export interface QuoteLineItemChange {
  id: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export interface QuoteSyncOutcome {
  quote: Quote;
  /** Always true: the server has no call that stops a sync (another quote starting one does). */
  isSyncing: boolean;
  /** Products on the opportunity after the toggle. */
  opportunityLineItems: number;
  /** The opportunity amount after the toggle. */
  opportunityAmount: number;
}

/** A status change, and whether accepting the synced quote won its opportunity on the server. */
export interface QuoteStatusChange {
  quote: Quote;
  /** The opportunity moved to Closed Won with this acceptance. */
  dealClosed: boolean;
}
