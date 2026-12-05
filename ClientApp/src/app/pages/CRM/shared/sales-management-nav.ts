import { CRM_PERMISSIONS } from '../permission/permission.service';

/** One page under Sales Management in the CRM's tab bar (leads.component). */
export interface SalesNavItem {
  key: 'contracts' | 'quotes' | 'orders' | 'invoices';
  label: string;
  icon: string;
  /** Where the item opens: its list. Its records open under the same path (…/:id). */
  link: string;
  /** Needed to see the item at all; without it the item is not in the menu. */
  viewPermission: string;
}

/**
 * The sales cycle after the deal, in order: the agreement, the offer, the order, the bill.
 * Contracts open inside the CRM's leads area (/crm/leads/contracts): the shell mounts no
 * /crm/contracts. Quotes, Orders and Invoices are mounted by the shell at /crm/quotes, /crm/orders
 * and /crm/invoices, and show the same tab bar there (their routes use leads.component as layout).
 */
export const SALES_NAV_ITEMS: readonly SalesNavItem[] = [
  { key: 'contracts', label: 'Contracts', icon: 'pi pi-file-edit', link: '/crm/leads/contracts', viewPermission: CRM_PERMISSIONS.CONTRACTS.GET },
  { key: 'quotes', label: 'Quotes', icon: 'pi pi-file', link: '/crm/quotes', viewPermission: CRM_PERMISSIONS.QUOTES.GET },
  { key: 'orders', label: 'Orders', icon: 'pi pi-shopping-cart', link: '/crm/orders', viewPermission: CRM_PERMISSIONS.ORDERS.GET },
  { key: 'invoices', label: 'Invoices', icon: 'pi pi-money-bill', link: '/crm/invoices', viewPermission: CRM_PERMISSIONS.INVOICES.GET },
];

/** The Sales Management item a URL is on (its list or one of its records), or null. */
export function activeSalesItem(url: string): SalesNavItem | null {
  const path = (url || '').split(/[?#]/)[0].replace(/\/+$/, '');
  return SALES_NAV_ITEMS.find(item => path === item.link || path.startsWith(item.link + '/')) ?? null;
}
