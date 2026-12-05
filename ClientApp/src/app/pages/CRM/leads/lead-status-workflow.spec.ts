import {
  contactedStatusFor, isLeadConverted, isReadyToConvert, leadPhase, leadStatusLabel, missingAdvancedFields,
  openLeadStatuses, selectableLeadStatuses,
} from './lead-status-workflow';

describe('lead status lifecycle', () => {
  const tenant = ['Unqualified', 'Qualified', 'Nurturing', 'New', 'Contacted'];

  it('orders the open statuses New, Contacted, Nurturing', () => {
    expect(openLeadStatuses(tenant)).toEqual(['New', 'Contacted', 'Nurturing']);
  });

  it('keeps a status of the tenant\'s own among the open ones, after the standard ones', () => {
    expect(openLeadStatuses(['Hot', 'New', 'Contacted'])).toEqual(['New', 'Contacted', 'Hot']);
  });

  it('never lets Converted be chosen; Unqualified can be', () => {
    expect(selectableLeadStatuses(tenant)).toEqual(['Unqualified', 'Nurturing', 'New', 'Contacted']);
  });

  it('reads a converted lead as Converted, whatever state it is stored in', () => {
    expect(leadStatusLabel({ status: 'Qualified', isConverted: true })).toBe('Converted');
    expect(leadStatusLabel({ status: 'New', isConverted: true })).toBe('Converted');
    expect(leadPhase({ status: 'Converted' })).toBe('converted');
  });

  it('does not lock a lead moved to Qualified by hand and never converted', () => {
    const lead = { status: 'Qualified', isConverted: false };
    expect(isLeadConverted(lead)).toBeFalse();
    expect(isReadyToConvert(lead)).toBeTrue();
    expect(leadStatusLabel(lead)).toBe('Qualified');
  });

  it('moves only a New lead to Contacted on first contact', () => {
    expect(contactedStatusFor({ status: 'New' }, tenant)).toBe('Contacted');
    expect(contactedStatusFor({ status: 'Nurturing' }, tenant)).toBeUndefined();
    expect(contactedStatusFor({ status: 'New', isConverted: true }, tenant)).toBeUndefined();
    expect(contactedStatusFor({ status: 'New' }, ['New', 'Unqualified'])).toBeUndefined();
  });

  it('asks for the amount and close date before Nurturing and before converting', () => {
    expect(missingAdvancedFields({ amount: 0 }, 'Nurturing').map(f => f.key)).toEqual(['amount', 'expectedCloseDate']);
    expect(missingAdvancedFields({ amount: 5, expectedCloseDate: '2026-11-01' }, null)).toEqual([]);
    expect(missingAdvancedFields({}, 'Contacted')).toEqual([]);
  });
});
