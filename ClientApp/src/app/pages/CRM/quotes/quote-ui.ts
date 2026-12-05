import { GUID_PATTERN } from '../crm-payload.util';
import { Quote, QuoteStatus } from './quote.models';
import { toIsoDate } from './quote.service';

/**
 * Presentation helpers shared by every page that shows a quote — the Quotes pages, the
 * Opportunity and the Account — so a status looks the same wherever it appears.
 */

const STATUS_STYLES: Record<QuoteStatus, { background: string; color: string; border: string }> = {
  'Draft': { background: 'var(--brand-surface-subtle)', color: 'var(--brand-text-secondary)', border: '1px solid var(--brand-border)' },
  'In Review': { background: 'var(--brand-warning-tint)', color: 'var(--brand-warning)', border: '1px solid var(--brand-warning-tint)' },
  'Approved': { background: 'var(--brand-primary-tint)', color: 'var(--brand-primary)', border: '1px solid var(--brand-primary-tint-strong)' },
  'Presented': { background: 'var(--brand-secondary-tint)', color: 'var(--brand-secondary)', border: '1px solid var(--brand-secondary-tint)' },
  'Accepted': { background: 'var(--brand-success-tint)', color: 'var(--brand-success)', border: '1px solid var(--brand-success-tint)' },
  'Rejected': { background: 'var(--brand-danger-tint)', color: 'var(--brand-danger)', border: '1px solid var(--brand-danger-tint)' },
};

/** Inline badge colours for a status, for use with [ngStyle]. */
export function quoteStatusStyle(status: QuoteStatus): { background: string; color: string; border: string } {
  return STATUS_STYLES[status] ?? STATUS_STYLES['Draft'];
}

/** Past its expiration date while still open. Accepted and Rejected quotes cannot lapse. */
export function isQuoteExpired(quote: Pick<Quote, 'expirationDate' | 'status'>): boolean {
  return !!quote.expirationDate
    && quote.status !== 'Accepted'
    && quote.status !== 'Rejected'
    && quote.expirationDate < toIsoDate(new Date());
}

/**
 * Only backend accounts are addressable at /crm/account-detail/:id — that page rejects
 * anything but a GUID — so seeded accounts are shown as text rather than a dead link.
 */
export function isBackendAccountId(id: string | null | undefined): boolean {
  return GUID_PATTERN.test(id || '');
}

/**
 * Money with its ISO currency code ("USD 1,250.00"). The code rather than the symbol, since
 * several price book currencies share a symbol or have one the PDF font cannot draw. Intl
 * separates code and amount with a non-breaking space; NFKC normalisation turns it into a
 * plain one, so the text reads the same in a toast, a PDF, or pasted elsewhere.
 */
export function formatQuoteMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency: currency || 'USD', currencyDisplay: 'code',
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(value || 0).normalize('NFKC');
  } catch {
    return `${currency} ${(value || 0).toFixed(2)}`;
  }
}
