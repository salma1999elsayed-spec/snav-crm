import { PIPELINE_STAGES, toPipelineStage } from './opportunity-stage.util';

/** Whether the opportunity page may create a quote or create an order now, and when not, the reason shown to the user. */
export interface SalesGate {
  allowed: boolean;
  /** Why not, as the disabled button's tooltip and the empty section's guidance. Empty when allowed. */
  reason: string;
  /** The steps the deal still needs before a quote, as a checklist (the stage, price book, products, primary contact). */
  checklist?: GateStep[];
}

/** One prerequisite of a quote, met or not. */
export interface GateStep {
  label: string;
  done: boolean;
}

/** What the deal has, for Create Quote's prerequisites. */
export interface QuotePrerequisites {
  hasPriceBook: boolean;
  productCount: number;
  hasPrimaryContact: boolean;
  /** The deal's open (not cancelled) order, by number; null or absent when it has none. */
  orderNumber?: string | null;
}

/** The first stage a quote can be made at: a deal is priced once it is being proposed (Proposal/Price Quote). */
export const QUOTE_FROM_STAGE = 'Propose';

const ALLOWED: SalesGate = { allowed: true, reason: '' };
const refuse = (reason: string): SalesGate => ({ allowed: false, reason });

/**
 * Why a deal takes no new quote whatever else it has, or '': quoting ends once the deal is closed (won or lost) or
 * has an order. Create Quote on the opportunity page, New Quote on the Quotes page and the quote service all ask it.
 */
export function quoteClosedReason(stage: string | null | undefined, orderNumber?: string | null): string {
  const at = toPipelineStage(stage);
  if (at === 'Closed Won' || at === 'Closed Lost') {
    return `Quotes cannot be created because this opportunity is ${at}.`;
  }
  if (orderNumber != null) {
    return `Quotes cannot be created because this opportunity already has an order (${orderNumber}).`;
  }
  return '';
}

/**
 * Create Quote, as the standard quote process has it: the deal at the Propose stage or later, on a Price Book, with
 * products to quote and a primary contact to send the quote to. Every step not met is listed, so the page says all
 * that is missing at once. A stage the pipeline does not know (a tenant's own name, or none while the deal is read)
 * does not block. A closed deal (won or lost) and a deal with an order are not steps to take, so they refuse outright.
 */
export function quoteGate(stage: string | null | undefined, has: QuotePrerequisites): SalesGate {
  const closed = quoteClosedReason(stage, has.orderNumber);
  if (closed) { return refuse(closed); }
  const at = PIPELINE_STAGES.indexOf(toPipelineStage(stage));
  const checklist: GateStep[] = [
    { label: `Advance the opportunity to the ${QUOTE_FROM_STAGE} stage`, done: at < 0 || at >= PIPELINE_STAGES.indexOf(QUOTE_FROM_STAGE) },
    { label: 'Select a Price Book', done: has.hasPriceBook },
    { label: 'Add products', done: has.productCount > 0 },
    { label: 'Add a primary contact role', done: has.hasPrimaryContact },
  ];
  const missing = checklist.filter(step => !step.done);
  if (!missing.length) { return ALLOWED; }
  return { allowed: false, reason: `To create a quote: ${missing.map(s => s.label.toLowerCase()).join('; ')}.`, checklist };
}

/** Create Order: the same rules OrderService.createFromOpportunity applies, said before the click. */
export function orderGate(stage: string | null | undefined, activeOrderNumber: string | null, productCount: number): SalesGate {
  if (toPipelineStage(stage) !== 'Closed Won') { return refuse('Orders can be created once this opportunity is Closed Won.'); }
  if (activeOrderNumber != null) { return refuse(`This opportunity already has an order (${activeOrderNumber}).`); }
  if (productCount === 0) { return refuse('Add products to this opportunity to create an order.'); }
  return ALLOWED;
}
