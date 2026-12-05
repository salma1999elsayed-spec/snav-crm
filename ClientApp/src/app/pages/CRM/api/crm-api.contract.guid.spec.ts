import { mergeForUpdate, toContractPayload } from './crm-api.contract';

const EMPTY = '00000000-0000-0000-0000-000000000000';
const LEAD_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('Guid.Empty references', () => {
  it('are not sent, whether given as an id or as a lookup', () => {
    expect(toContractPayload('PUT Leads', { id: LEAD_ID, currencyId: EMPTY, leadTypeId: { id: EMPTY, text: '' }, firstName: 'Mary' }))
      .toEqual({ id: LEAD_ID, firstName: 'Mary' });
  });

  it('an unset reference the server reports as Guid.Empty is not merged back into an update', () => {
    const merged = mergeForUpdate('PUT Leads', { id: LEAD_ID, leadSourceId: EMPTY, lastName: 'Buyer' }, { firstName: 'Mary' });
    expect(toContractPayload('PUT Leads', { ...merged, id: LEAD_ID })).toEqual({ id: LEAD_ID, lastName: 'Buyer', firstName: 'Mary' });
  });
});
