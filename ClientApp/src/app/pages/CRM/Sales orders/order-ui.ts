import { OrderStatus } from './order.models';

/**
 * Presentation helpers shared by every page that shows an order — the Orders pages, the
 * Opportunity and the Account — so a status looks the same wherever it appears.
 */

const STATUS_STYLES: Record<OrderStatus, { background: string; color: string; border: string }> = {
  'Draft': { background: 'var(--brand-surface-subtle)', color: 'var(--brand-text-secondary)', border: '1px solid var(--brand-border)' },
  'Activated': { background: 'var(--brand-primary-tint)', color: 'var(--brand-primary)', border: '1px solid var(--brand-primary-tint-strong)' },
  'Fulfilled': { background: 'var(--brand-success-tint)', color: 'var(--brand-success)', border: '1px solid var(--brand-success-tint)' },
  'Cancelled': { background: 'var(--brand-danger-tint)', color: 'var(--brand-danger)', border: '1px solid var(--brand-danger-tint)' },
};

export function orderStatusStyle(status: OrderStatus): { background: string; color: string; border: string } {
  return STATUS_STYLES[status] ?? STATUS_STYLES['Draft'];
}
