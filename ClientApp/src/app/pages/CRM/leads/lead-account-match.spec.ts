import { rememberUserNames } from '../shared/user-display.util';
import { ConvertAccountChoice, accountChoiceFromDto, accountNameKey, duplicateAccountError, matchingAccountsFor } from './lead-account-match';

describe('matchingAccountsFor', () => {
  const account = (id: string, name: string, extra: Partial<ConvertAccountChoice> = {}): ConvertAccountChoice =>
    ({ id, name, owner: '', phone: '', website: '', city: '', country: '', type: '', ...extra });
  const accounts = [
    account('a', 'Acme Inc.'),
    account('b', 'Globex', { website: 'https://www.globex.com/about' }),
    account('c', 'Initech', { phone: '+20 100 123 4567' }),
    account('d', 'Acme Rockets'),
  ];

  it('matches the same name without punctuation or legal suffixes', () => {
    expect(accountNameKey('ACME, Inc.')).toBe('acme');
    expect(matchingAccountsFor({ company: 'acme' }, accounts).map(a => a.id)).toEqual(['a']);
  });

  it('matches the same website domain or phone number, after the name matches', () => {
    expect(matchingAccountsFor({ company: 'Acme', website: 'globex.com' }, accounts).map(a => a.id)).toEqual(['a', 'b']);
    expect(matchingAccountsFor({ company: 'New Co', phone: '01001234567' }, accounts).map(a => a.id)).toEqual(['c']);
  });

  it('finds nothing for a company not on file', () => {
    expect(matchingAccountsFor({ company: 'Umbrella' }, accounts)).toEqual([]);
  });

  it('lets a new account through only with no match, or once the user confirms', () => {
    expect(duplicateAccountError([], false)).toBeNull();
    expect(duplicateAccountError([accounts[0]], false)).toContain('An account like this already exists');
    expect(duplicateAccountError(accounts, false)).toContain('4 accounts like this already exist');
    expect(duplicateAccountError(accounts, true)).toBeNull();
  });

  it('reads an account from the server with its code, phone, website and place', () => {
    expect(accountChoiceFromDto({ id: 'x', description: 'Old Name', code: 'CR-1', phone: '1', url: 'a.com', billingCity: 'Riyadh', billingCountry: 'Saudi Arabia' }))
      .toEqual(jasmine.objectContaining({ name: 'Old Name', code: 'CR-1', phone: '1', website: 'a.com', city: 'Riyadh', country: 'Saudi Arabia' }));
  });
});

describe('what a matching account shows', () => {
  const account = (id: string, name: string, extra: Partial<ConvertAccountChoice> = {}): ConvertAccountChoice =>
    ({ id, name, owner: '', phone: '', website: '', city: '', country: '', type: '', ...extra });

  it('says what each match was matched on: the name, the website domain, the phone', () => {
    const matches = matchingAccountsFor({ company: 'Acme Inc', website: 'http://acme.com', phone: '+20 100 123 4567' }, [
      account('a', 'ACME', { website: 'www.acme.com/en', phone: '0100 123 4567' }),
      account('b', 'Other', { phone: '01001234567' }),
      account('c', 'Unrelated'),
    ]);
    expect(matches.map(m => [m.id, m.matchedOn])).toEqual([['a', ['Name', 'Website', 'Phone']], ['b', ['Phone']]]);
  });

  it('names the owner and gives the billing address on one line', () => {
    const OWNER = '11111111-1111-4111-8111-111111111111';
    rememberUserNames([{ id: OWNER, name: 'Mona Adel' }]);
    const choice = accountChoiceFromDto({ id: 'x', name: 'Veynor', ownerName: OWNER,
      billingStreet: '1 Nile St', billingCity: 'Cairo', billingZip: '11511', billingCountry: 'Egypt' });
    expect(choice.owner).toBe('Mona Adel');
    expect(choice.billingAddress).toBe('1 Nile St, Cairo, 11511, Egypt');
  });
});
