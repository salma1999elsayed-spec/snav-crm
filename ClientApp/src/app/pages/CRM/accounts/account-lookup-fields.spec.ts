import { of } from 'rxjs';
import { AccountsService } from './accounts.service';
import { fromAccountDto, toAccountDto, withLookupLabels } from './account.mapper';

const INDUSTRY = '00000000-0000-4000-8000-0000000000a1';
const PARENT = '00000000-0000-4000-8000-0000000000b2';

describe('Account lookup fields (Industry, Rating, Lifecycle Status, Parent Account)', () => {

  const form = {
    id: '00000000-0000-4000-8000-0000000000c3', name: 'Acme',
    industryId: INDUSTRY, accountClassificationId: '', accountLifecycleStatusId: undefined, parentAccountId: PARENT,
  };

  function service(lookupsAvailable: boolean) {
    const api = {
      create: jasmine.createSpy('create').and.returnValue(of({})),
      update: jasmine.createSpy('update').and.returnValue(of({})),
    };
    const lookups = { lookupsAvailable } as any;
    return { api, accounts: new AccountsService(api as any, lookups, {} as any, {} as any) };
  }

  it('leaves the lookup ids out while their lists are unavailable, but always sends the parent account', () => {
    const { api, accounts } = service(false);
    accounts.add(toAccountDto(form)).subscribe();
    accounts.edit(form.id, toAccountDto(form)).subscribe();

    const created = api.create.calls.mostRecent().args[1];
    const updated = api.update.calls.mostRecent().args[2];
    for (const body of [created, updated]) {
      expect(body.name).toBe('Acme');
      expect('industryId' in body).toBeFalse();
      // The parent is another account, not a lookup, and the gateway declares it: it always goes.
      expect(body.parentAccountId).toBe(PARENT);
    }
  });

  it('sends them once the account lookups have answered', () => {
    const { api, accounts } = service(true);
    accounts.edit(form.id, toAccountDto(form)).subscribe();

    expect(api.update.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({
      industryId: INDUSTRY, parentAccountId: PARENT,
    }));
  });

  it('reads them back from the server and shows each lookup by its label', () => {
    const account = fromAccountDto({ id: form.id, name: 'Acme', industryId: INDUSTRY, parentAccountId: PARENT, accountClassificationId: '' });
    expect(account.parentAccountId).toBe(PARENT);
    // The server reports an unset reference as "", which must not be sent back as a value.
    expect(account.accountClassificationId).toBeUndefined();

    const labelled = withLookupLabels(account, {
      industries: [{ label: 'Banking', value: INDUSTRY }], classifications: [], lifecycleStatuses: [],
    });
    expect(labelled.industry).toBe('Banking');
    expect(labelled.rating).toBe('');
  });
});
