import { reportsToChoices } from './contact-reports-to';

describe('reportsToChoices', () => {
  const contacts = [
    { id: 'me', fullName: 'Sara Adel', accountId: 'acme' },
    { id: 'boss', fullName: 'Omar Fathy', title: 'CEO', accountId: 'acme' },
    { id: 'peer', fullName: 'Nour Ali', accountId: 'acme' },
    { id: 'report', fullName: 'Hany Said', accountId: 'acme', reportsToId: 'me' },
    { id: 'report2', fullName: 'Mona Zaki', accountId: 'acme', reportsToId: 'report' },
    { id: 'other', fullName: 'Ali Hassan', accountId: 'globex' },
  ];

  it('offers the account\'s contacts, never the contact itself nor anyone below it', () => {
    expect(reportsToChoices(contacts, 'me', 'acme').map(o => o.id)).toEqual(['peer', 'boss']);
    expect(reportsToChoices(contacts, 'me', 'acme').find(o => o.id === 'boss')).toEqual({ id: 'boss', name: 'Omar Fathy', title: 'CEO' });
  });

  it('offers any contact to one without an account', () => {
    expect(reportsToChoices(contacts, 'me', null).map(o => o.id)).toContain('other');
  });
});
