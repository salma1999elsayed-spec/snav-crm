import { activityOrigin, originHeading, originLinksOf } from './activity-origin';

describe('where an activity came from', () => {
  const LEAD = '11111111-1111-4111-8111-111111111111';
  const CONTACT = '22222222-2222-4222-8222-222222222222';
  const ACCOUNT = '33333333-3333-4333-8333-333333333333';
  const OPP = '44444444-4444-4444-8444-444444444444';
  const names = (id: string) => (id === LEAD ? 'Mona Adel' : '');

  it('names the lead a converted lead\'s history came from, on the records it became', () => {
    // Conversion links the same row to the contact, account and opportunity; the lead keeps it.
    const links = originLinksOf({ leadId: LEAD, contactId: CONTACT, accountId: ACCOUNT, opportunityId: OPP });
    expect(activityOrigin(links, 'account', names)).toBe('Converted Lead - Mona Adel');
    expect(activityOrigin(links, 'contact', names)).toBe('Converted Lead - Mona Adel');
    expect(activityOrigin(links, 'opportunity', names)).toBe('Converted Lead - Mona Adel');
    expect(activityOrigin(links, 'lead', names)).toBe('Lead');
    expect(activityOrigin({ leadId: LEAD }, 'account', () => '')).toBe('Converted Lead - Lead');
  });

  it('otherwise names the most specific record it was logged on', () => {
    expect(activityOrigin(originLinksOf({ opportunityId: OPP, accountId: ACCOUNT }), 'contact', names)).toBe('Opportunity');
    expect(activityOrigin(originLinksOf({ contactId: CONTACT, accountId: ACCOUNT }), 'opportunity', names)).toBe('Contact');
    expect(activityOrigin(originLinksOf({ accountId: ACCOUNT, leadId: '' }), 'opportunity', names)).toBe('Account');
    expect(activityOrigin(originLinksOf({ leadId: '00000000-0000-0000-0000-000000000000', accountId: ACCOUNT }), 'contact', names)).toBe('Account');
  });

  it('says on the account which contact or opportunity an activity rolled up from', () => {
    const records = (_kind: string, id: string) => (id === CONTACT ? 'Omar Said' : id === OPP ? 'Expansion deal' : '');
    expect(activityOrigin(originLinksOf({ contactId: CONTACT, accountId: ACCOUNT }), 'account', names, records)).toBe('Contact Activity - Omar Said');
    expect(activityOrigin(originLinksOf({ opportunityId: OPP }), 'account', names, records)).toBe('Opportunity Activity - Expansion deal');
    expect(activityOrigin(originLinksOf({ contactId: CONTACT }), 'account', names)).toBe('Contact Activity');
  });

  it('heads a converted lead\'s history "Origin" and the rest "Source"', () => {
    expect(originHeading('Converted Lead - Mona Adel')).toBe('Origin');
    expect(originHeading('Contact Activity - Omar Said')).toBe('Source');
  });

  it('calls one the page has just logged the page\'s own', () => {
    expect(activityOrigin(undefined, 'opportunity', names)).toBe('Opportunity');
    expect(activityOrigin({}, 'contact', names)).toBe('Contact');
  });
});
