import { of, throwError } from 'rxjs';

import { AccountTypeGuard, accountTypeChoices, accountTypeRefusal } from './account-types';

const ACCOUNT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

describe('account types', () => {
  const options = [
    { label: 'Company', value: 't-company' },
    { label: 'Competitor', value: 't-competitor' },
    { label: 'Individual', value: 't-individual' },
    { label: 'Customer - Channel', value: 't-channel' },
    { label: 'Prospect', value: 't-prospect' },
    { label: 'Channel Partner', value: 't-partner' },
    { label: 'Customer - Direct', value: 't-direct' },
  ];

  it('lists the standard types in their order, without Company and Individual for a new account', () => {
    expect(accountTypeChoices(options).map(o => o.label))
      .toEqual(['Prospect', 'Customer - Direct', 'Customer - Channel', 'Channel Partner', 'Competitor']);
  });

  it('keeps the older type an account has already, after the standard ones', () => {
    expect(accountTypeChoices(options, 't-company').map(o => o.label))
      .toEqual(['Prospect', 'Customer - Direct', 'Customer - Channel', 'Channel Partner', 'Competitor', 'Company']);
  });

  it('takes no opportunity, quote or order for a Competitor, and no order for a Prospect', () => {
    for (const kind of ['opportunity', 'quote', 'order'] as const) {
      expect(accountTypeRefusal('Competitor', kind)).toContain('Competitor');
      expect(accountTypeRefusal('Customer - Direct', kind)).toBeNull();
      expect(accountTypeRefusal('Channel Partner', kind)).toBeNull();
      expect(accountTypeRefusal('Company', kind)).toBeNull();
      expect(accountTypeRefusal('', kind)).toBeNull();
    }
    expect(accountTypeRefusal('Prospect', 'opportunity')).toBeNull();
    expect(accountTypeRefusal('Prospect', 'quote')).toBeNull();
    expect(accountTypeRefusal('prospect', 'order')).toContain('Change its Type to a customer');
  });

  it('reads the account\'s Type to say why, and leaves the decision to the server when it cannot', () => {
    const accounts = { getById: jasmine.createSpy('getById').and.returnValue(of({ id: ACCOUNT, accountTypeId: 't-prospect' })) };
    const lookups = { getAccountTypes: jasmine.createSpy('types').and.returnValue(of(options)) };
    const guard = new AccountTypeGuard(accounts as any, lookups as any);

    let order: string | null = null;
    let quote: string | null = 'x';
    guard.refusal(ACCOUNT, 'order').subscribe(r => order = r);
    guard.refusal(ACCOUNT, 'quote').subscribe(r => quote = r);
    expect(order!).toContain('Prospect');
    expect(quote).toBeNull();
    expect(lookups.getAccountTypes).toHaveBeenCalledTimes(1);

    let local: string | null = 'x';
    guard.refusal('acc-local-1', 'order').subscribe(r => local = r);
    expect(local).toBeNull();
  });

  it('keeps no failed read of the types: the next refusal asks the server again', () => {
    const accounts = { getById: jasmine.createSpy('getById').and.returnValue(of({ id: ACCOUNT, accountTypeId: 't-prospect' })) };
    const lookups = { getAccountTypes: jasmine.createSpy('types').and.returnValue(throwError(() => ({ status: 500 }))) };
    const guard = new AccountTypeGuard(accounts as any, lookups as any);

    let first: string | null = 'x';
    guard.refusal(ACCOUNT, 'order').subscribe(r => first = r);
    expect(first).toBeNull();

    lookups.getAccountTypes.and.returnValue(of(options));
    let second: string | null = null;
    guard.refusal(ACCOUNT, 'order').subscribe(r => second = r);
    expect(second!).toContain('Prospect');
    expect(lookups.getAccountTypes).toHaveBeenCalledTimes(2);

    guard.refusal(ACCOUNT, 'order').subscribe();
    expect(lookups.getAccountTypes).toHaveBeenCalledTimes(2);
  });
});
