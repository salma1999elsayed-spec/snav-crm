/**
 * Line-item pricing shared by opportunity products, quotes and the orders made from them.
 *
 * One formula, one validation rule and one rounding rule, so a deal, the quote syncing with
 * it and its order can never total the same lines differently:
 *
 *   total = quantity × sales price × (1 − discount / 100), to the cent
 *
 * Out-of-range values are refused, not clamped: quietly turning a typed 0 into 1, or 150%
 * into 100%, would save a line nobody entered.
 */

/** Money is held to the cent; summing raw floats otherwise drifts (0.1 + 0.2). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function lineTotal(quantity: number, unitPrice: number, discount: number): number {
  return roundMoney(quantity * unitPrice * (1 - (discount || 0) / 100));
}

/** The amount a set of lines rolls up to. */
export function rollupAmount(lines: { totalPrice: number }[]): number {
  return roundMoney(lines.reduce((sum, l) => sum + (Number(l.totalPrice) || 0), 0));
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

/** Why a line cannot be saved, or null when it can. A blank discount means none. */
export function validateLineItem(
  line: { quantity: unknown; unitPrice: unknown; discount?: unknown },
): string | null {
  const quantity = Number(line.quantity);
  if (isBlank(line.quantity) || !Number.isFinite(quantity) || quantity < 1) {
    return 'Quantity must be 1 or more.';
  }
  const unitPrice = Number(line.unitPrice);
  if (isBlank(line.unitPrice) || !Number.isFinite(unitPrice)) {
    return 'Enter a sales price.';
  }
  if (unitPrice < 0) {
    return 'Sales price cannot be negative.';
  }
  const discount = isBlank(line.discount) ? 0 : Number(line.discount);
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    return 'Discount must be between 0% and 100%.';
  }
  return null;
}

// ── price book switching ─────────────────────────────────────────────────────

export interface PricedLine {
  id: string;
  productId: string;
  productName: string;
  pricebookEntryId: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  totalPrice: number;
}

/** An entry of the book being switched to, as far as re-pricing needs it. */
export interface SwitchTargetEntry {
  id: string;
  productId: string;
  listPrice: number;
}

export interface PriceBookSwitchPlan<T extends PricedLine = PricedLine> {
  /** Lines the new book also sells, re-priced at its list price, quantity and discount kept. */
  kept: T[];
  /** Lines for products the new book does not sell, which the switch removes. */
  removed: { lineId: string; productName: string }[];
  amountBefore: number;
  amountAfter: number;
}

/**
 * What moving lines to another price book does to them. Each line points at an entry of the
 * old book, so none can stay as it is: a product the new book sells moves to that book's
 * entry and list price, and one it does not sell is removed. `targetEntries` should be the
 * entries an opportunity may sell from — active, for an active product.
 */
export function planPriceBookSwitch<T extends PricedLine>(
  lines: T[],
  targetEntries: SwitchTargetEntry[],
): PriceBookSwitchPlan<T> {
  const byProduct = new Map(targetEntries.map(e => [e.productId, e]));
  const kept: T[] = [];
  const removed: { lineId: string; productName: string }[] = [];
  lines.forEach(line => {
    const entry = byProduct.get(line.productId);
    if (!entry) {
      removed.push({ lineId: line.id, productName: line.productName });
      return;
    }
    kept.push({
      ...line,
      pricebookEntryId: entry.id,
      unitPrice: entry.listPrice,
      totalPrice: lineTotal(line.quantity, entry.listPrice, line.discount || 0),
    });
  });
  return { kept, removed, amountBefore: rollupAmount(lines), amountAfter: rollupAmount(kept) };
}

// ── writing lines to the server ──────────────────────────────────────────────

/** A line as it should be: which entry it sells, how many, at what price and discount. */
export interface WantedLine {
  pricebookEntryId: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
}

/** The writes that turn the lines the server holds into the wanted ones. */
export interface LineWrites<C, W> {
  /** A line that stays, under its own id, with new figures. */
  update: { current: C; wanted: W }[];
  add: W[];
  remove: C[];
}

/**
 * The fewest writes that make `current` (the lines the server holds) the `wanted` lines: a line of an entry already
 * on the record is updated in place (only when its figures changed), a new entry is added, and a line no longer
 * wanted is removed. The server cannot move a line to another entry, so a product priced from another book is a
 * removal and an addition. Copying a quote onto its deal used to give every line a new id, which deleted and
 * re-created every row on the server.
 */
export function planLineWrites<C extends { id: string } & WantedLine, W extends WantedLine>(current: C[], wanted: W[]): LineWrites<C, W> {
  const unmatched = [...current];
  const writes: LineWrites<C, W> = { update: [], add: [], remove: [] };
  wanted.forEach(w => {
    const at = unmatched.findIndex(c => c.pricebookEntryId === w.pricebookEntryId);
    if (at < 0) { writes.add.push(w); return; }
    const [c] = unmatched.splice(at, 1);
    const same = Number(c.quantity) === Number(w.quantity) && Number(c.unitPrice) === Number(w.unitPrice)
      && (Number(c.discount) || 0) === (Number(w.discount) || 0);
    if (!same) { writes.update.push({ current: c, wanted: w }); }
  });
  writes.remove = unmatched;
  return writes;
}
