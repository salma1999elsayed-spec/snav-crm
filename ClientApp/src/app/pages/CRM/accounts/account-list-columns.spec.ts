import { withLookupLabels } from './account.mapper';

describe('the Accounts list columns', () => {
  const lists = { industries: [{ label: 'Retail', value: 'i-retail' }], classifications: [], lifecycleStatuses: [], types: [{ label: 'Customer', value: 't-customer' }] };

  it('names the industry and type, and reads Billing State/Country as one column', () => {
    const row = withLookupLabels({ industryId: 'i-retail', accountTypeId: 't-customer', billingState: 'Riyadh Province', billingCountry: 'Saudi Arabia' } as any, lists) as any;
    expect(row.industry).toBe('Retail');
    expect(row.type).toBe('Customer');
    expect(row.billingRegion).toBe('Riyadh Province, Saudi Arabia');
  });

  it('shows whichever of the billing state and country is set', () => {
    expect((withLookupLabels({ billingCountry: 'Egypt' } as any, lists) as any).billingRegion).toBe('Egypt');
    expect((withLookupLabels({} as any, lists) as any).billingRegion).toBe('');
  });
});
