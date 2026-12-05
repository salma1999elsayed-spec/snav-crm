import { of, throwError } from 'rxjs';
import { AccountLifecycleService, isPromotableAccountType } from './account-lifecycle.service';

const REMOTE_ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
// The AccountTypes lookup returns Guid ids, and AccountsService.edit drops any "...Id" that is not one.
const PROSPECT_TYPE_ID = 'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1';
const CUSTOMER_TYPE_ID = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2';
const ACTIVE_TYPE_ID = 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';

describe('AccountLifecycleService', () => {
  let accountsApi: { getById: jasmine.Spy; edit: jasmine.Spy };
  let lookups: { getAccountTypes: jasmine.Spy };
  let service: AccountLifecycleService;

  const types = [
    { label: 'Prospect', value: PROSPECT_TYPE_ID },
    { label: 'Customer', value: CUSTOMER_TYPE_ID },
    { label: 'Active Customer', value: ACTIVE_TYPE_ID },
  ];

  function build(): void {
    service = new AccountLifecycleService(accountsApi as any, lookups as any);
  }

  beforeEach(() => {
    accountsApi = {
      getById: jasmine.createSpy('getById'),
      edit: jasmine.createSpy('edit').and.returnValue(of({})),
    };
    lookups = { getAccountTypes: jasmine.createSpy('getAccountTypes').and.returnValue(of(types)) };
    build();
  });

  it('promotes Prospect and Lead, in any case, and nothing else', () => {
    expect(isPromotableAccountType('Prospect')).toBeTrue();
    expect(isPromotableAccountType(' LEAD ')).toBeTrue();
    expect(isPromotableAccountType('Customer')).toBeFalse();
    expect(isPromotableAccountType('')).toBeFalse();
    expect(isPromotableAccountType(undefined)).toBeFalse();
  });

  it('changes nothing for an opportunity whose account the server does not hold', () => {
    service.onOpportunityWon({ id: '1', name: 'Deal', accountName: 'SNavCRM' }, 'manual');
    service.onOpportunityWon({ id: '2', name: 'Deal', accountId: 'acc-1' }, 'manual');
    expect(accountsApi.getById).not.toHaveBeenCalled();
    expect(accountsApi.edit).not.toHaveBeenCalled();
  });

  describe('backend accounts', () => {
    const remote = {
      id: REMOTE_ACCOUNT_ID, description: 'Remote Co', email: 'billing@remote.example', fax: '123',
      accountTypeId: PROSPECT_TYPE_ID, hrdirectorName: 'Dana', createdDate: '2026-01-01', unknownField: 'x',
    };

    it('updates the type on the server without dropping or inventing fields', () => {
      accountsApi.getById.and.returnValue(of(remote));
      service.onOpportunityWon({ id: 'o', name: 'Remote Deal', accountId: REMOTE_ACCOUNT_ID }, 'manual');

      expect(accountsApi.edit).toHaveBeenCalledTimes(1);
      const [id, payload] = accountsApi.edit.calls.mostRecent().args;
      expect(id).toBe(REMOTE_ACCOUNT_ID);
      expect(payload).toEqual({
        id: REMOTE_ACCOUNT_ID, description: 'Remote Co', email: 'billing@remote.example', fax: '123',
        accountTypeId: ACTIVE_TYPE_ID, hrdirectorName: 'Dana',
      });
    });

    it('does nothing for a backend account that is already a customer', () => {
      accountsApi.getById.and.returnValue(of({ ...remote, accountTypeId: CUSTOMER_TYPE_ID }));
      service.onOpportunityWon({ id: 'o', name: 'Remote Deal', accountId: REMOTE_ACCOUNT_ID }, 'quote');
      expect(accountsApi.edit).not.toHaveBeenCalled();
    });

    it('changes nothing when the tenant has no Active Customer type', () => {
      spyOn(console, 'warn');
      accountsApi.getById.and.returnValue(of(remote));
      lookups.getAccountTypes.and.returnValue(of(types.filter(t => t.label !== 'Active Customer')));
      service.onOpportunityWon({ id: 'o', name: 'Remote Deal', accountId: REMOTE_ACCOUNT_ID }, 'quote');

      expect(accountsApi.edit).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith(jasmine.stringContaining('no "Active Customer" account type'));
    });

    it('refuses an Active Customer type whose id is not a Guid rather than sending a change that would be dropped', () => {
      spyOn(console, 'warn');
      accountsApi.getById.and.returnValue(of(remote));
      lookups.getAccountTypes.and.returnValue(of([types[0], { label: 'Active Customer', value: 'not-a-guid' }]));
      service.onOpportunityWon({ id: 'o', name: 'Remote Deal', accountId: REMOTE_ACCOUNT_ID }, 'quote');

      expect(accountsApi.edit).not.toHaveBeenCalled();
      expect(console.warn).toHaveBeenCalledWith(jasmine.stringContaining('invalid id'));
    });

    it('keeps nothing on this device when the server rejects the change', () => {
      spyOn(console, 'warn');
      accountsApi.getById.and.returnValue(of(remote));
      accountsApi.edit.and.returnValue(throwError(() => new Error('400')));
      service.onOpportunityWon({ id: 'o', name: 'Remote Deal', accountId: REMOTE_ACCOUNT_ID }, 'quote');

      expect(console.warn).toHaveBeenCalledWith(jasmine.stringContaining('could not be saved'));
    });
  });
});
