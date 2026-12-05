import { SALES_NAV_ITEMS, activeSalesItem } from './sales-management-nav';

describe('Sales Management navigation', () => {
  it('lists the sales cycle after the deal, in order', () => {
    expect(SALES_NAV_ITEMS.map(i => i.label)).toEqual(['Contracts', 'Quotes', 'Orders', 'Invoices']);
    expect(SALES_NAV_ITEMS.map(i => i.viewPermission)).toEqual(['CRM.Contracts.Get', 'CRM.Quotes.Get', 'CRM.Orders.Get', 'CRM.Invoices.Get']);
  });

  it('finds the item for its list and its records, with or without a query', () => {
    expect(activeSalesItem('/crm/leads/contracts')?.key).toBe('contracts');
    expect(activeSalesItem('/crm/leads/contracts/ctr-1?x=1')?.key).toBe('contracts');
    expect(activeSalesItem('/crm/leads/contracts?account=a1&status=Expired')?.key).toBe('contracts');
    expect(activeSalesItem('/crm/quotes/00000000-0000-4000-8000-000000000001')?.key).toBe('quotes');
    expect(activeSalesItem('/crm/orders')?.key).toBe('orders');
    expect(activeSalesItem('/crm/invoices/')?.key).toBe('invoices');
  });

  it('finds none elsewhere, nor for a path that only starts with the same letters', () => {
    expect(activeSalesItem('/crm/leads/accounts')).toBeNull();
    expect(activeSalesItem('/crm/quotes-archive')).toBeNull();
    expect(activeSalesItem('')).toBeNull();
  });
});
