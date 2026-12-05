/**
 * Order domain models for the post-sales workflow (Closed Won → Order → Invoice).
 *
 * Orders and their lines are the CRM server's (Orders, OrderLineItems): read when a screen needs them
 * (OrderApiService) and written to it directly. Nothing of them is kept on the device.
 */

export const ORDER_STATUSES = ['Draft', 'Activated', 'Fulfilled', 'Cancelled'] as const;

export type OrderStatus = typeof ORDER_STATUSES[number];

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  productCode: string;
  priceBookEntryId: string;
  quantity: number;
  unitPrice: number;
  /** Percentage, 0–100, carried over from the quote or opportunity line. */
  discount: number;
  /** quantity × unitPrice × (1 − discount / 100), as the server works it out. */
  totalPrice: number;
}

export interface Order {
  id: string;
  /**
   * What the server holds: ORD- and 8 characters of a random id for an order made here (the server does not number
   * orders).
   */
  orderNumber: string;
  opportunityId: string;
  opportunityName: string;
  accountId: string;
  accountName: string;
  /** The quote the order was created from (the server copied its lines), if any. */
  quoteId: string | null;
  quoteNumber: string | null;
  /**
   * The Activated contract the order is placed under, if any. Its term must cover the order date;
   * it can change only while the order is Draft.
   */
  contractId: string | null;
  /** The price book of the order's opportunity (its name is read from the catalogue when a screen shows it). */
  priceBookId: string;
  /** ISO 4217 code. */
  currency: string;
  status: OrderStatus;
  /** The sum of the line totals, as the server keeps it. */
  totalAmount: number;
  /** The lines as the server holds them; empty on a list row (they are read when the order is opened). */
  items: OrderItem[];
  /** The order date the server keeps (ISO), sent back unchanged with every update; null when it has none. */
  orderDate: string | null;
  /** When the server created it (ISO); '' when it did not say. */
  createdDate: string;
  /** Whether the server holds an invoice for it. */
  invoiced: boolean;
}

export type OrderFailureCode =
  | 'NOT_FOUND'
  | 'OPPORTUNITY_NOT_WON'
  | 'QUOTE_NOT_ACCEPTED'
  | 'NO_PRODUCTS'
  /** The deal (or quote) is on no account the server holds, and an order needs one. */
  | 'NO_ACCOUNT'
  | 'ORDER_EXISTS'
  | 'INVALID_TRANSITION'
  | 'ORDER_INVOICED'
  | 'CONTRACT_NOT_USABLE'
  /** The account's Type takes no orders (a Prospect or a Competitor). */
  | 'ACCOUNT_TYPE'
  /** The server could not be read, or refused the write; the message says why. */
  | 'SERVER';

/**
 * Writes return why they failed instead of throwing. `existingId` names the record that
 * blocked the write (the open order, say), so the UI can link straight to it.
 */
export type OrderResult<T = Order> =
  | { ok: true; value: T }
  | { ok: false; code: OrderFailureCode; message: string; existingId?: string };
