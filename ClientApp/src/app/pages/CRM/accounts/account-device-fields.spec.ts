import { addressLine, toAccountDto, withLookupLabels } from './account.mapper';
import { toContractPayload } from '../api/crm-api.contract';

describe('account address and key contact fields', () => {
  const CONTACT = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';

  it('are sent with the save', () => {
    const body = toContractPayload('PUT Accounts', toAccountDto({
      id: 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1', name: 'TMG', billingStreet: '1 Nile St', billingCity: 'Cairo', shippingCity: 'Alexandria', primaryContactId: CONTACT,
    })) as any;
    expect(body.billingStreet).toBe('1 Nile St');
    expect(body.billingCity).toBe('Cairo');
    expect(body.shippingCity).toBe('Alexandria');
    expect(body.primaryContactId).toBe(CONTACT);
  });

  it('read as one line per address', () => {
    expect(addressLine({ billingStreet: '1 Nile St', billingCity: 'Cairo', billingCountry: 'Egypt' }, 'billing')).toBe('1 Nile St, Cairo, Egypt');
    expect(addressLine({ billingCity: 'Cairo' }, 'shipping')).toBeNull();
  });
});

describe('account type', () => {
  it('is named from the account types the server holds', () => {
    const lists = { industries: [], classifications: [], lifecycleStatuses: [], types: [{ label: 'Prospect', value: 't1' }] };
    expect((withLookupLabels({ accountTypeId: 't1' } as any, lists) as any).type).toBe('Prospect');
    expect((withLookupLabels({ accountTypeId: 'unknown' } as any, lists) as any).type).toBe('');
  });
});
