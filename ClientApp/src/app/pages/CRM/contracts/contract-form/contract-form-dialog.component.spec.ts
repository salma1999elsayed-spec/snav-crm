import { of, throwError } from 'rxjs';

import { ContractFormDialogComponent } from './contract-form-dialog.component';

const ACME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';

describe('ContractFormDialogComponent', () => {
  let contracts: { create: jasmine.Spy; update: jasmine.Spy };
  let dialog: ContractFormDialogComponent;

  beforeEach(() => {
    contracts = {
      create: jasmine.createSpy('create').and.returnValue(of({ id: 'c1' })),
      update: jasmine.createSpy('update').and.returnValue(of({ id: 'c1' })),
    };
    dialog = new ContractFormDialogComponent(contracts as any);
    dialog.ngOnInit();
  });

  it('fixes the Account to the account page it was opened from, shown by name', () => {
    dialog.openNew(ACME, { lockAccount: true, accountName: 'Acme' });
    expect(dialog.accountLocked).toBeTrue();
    expect(dialog.accountOptions).toEqual([{ label: 'Acme', value: ACME }]);
    expect(dialog.form.accountId).toBe(ACME);
  });

  it('saves the name of an account picked in the search', () => {
    dialog.openNew();
    dialog.rememberAccount({ id: OTHER, text: 'Other Co' });
    dialog.form.accountId = OTHER;
    dialog.save();
    expect(contracts.create.calls.mostRecent().args[0].accountName).toBe('Other Co');
  });

  it('saves the contract under that account even if the field was changed', () => {
    dialog.openNew(ACME, { lockAccount: true, accountName: 'Acme' });
    dialog.form.accountId = OTHER;
    dialog.save();
    expect(contracts.create.calls.mostRecent().args[0].accountId).toBe(ACME);
  });

  it('lets the Contracts page pick any account, even with an account filter', () => {
    dialog.openNew(ACME);
    expect(dialog.accountLocked).toBeFalse();
    dialog.form.accountId = OTHER;
    dialog.save();
    expect(contracts.create.calls.mostRecent().args[0].accountId).toBe(OTHER);
  });

  it('keeps an existing contract on its account', () => {
    dialog.openEdit({ id: 'c1', status: 'Draft', accountId: ACME, accountName: 'Acme', startDate: '2026-01-15', termMonths: 12 } as any);
    expect(dialog.accountLocked).toBeTrue();
    dialog.openNew();
    expect(dialog.accountLocked).toBeFalse();
  });

  it("stays open with the server's reason when the contract cannot be read or saved", () => {
    contracts.update.and.returnValue(throwError(() => ({ status: 500, error: { title: 'The CRM database is down.' } })));
    dialog.openEdit({ id: 'c1', status: 'Draft', accountId: ACME, accountName: 'Acme', startDate: '2026-01-15', termMonths: 12 } as any);
    dialog.save();
    expect(dialog.visible).toBeTrue();
    expect(dialog.saving).toBeFalse();
    expect(dialog.formError).toBe('The CRM database is down.');
  });
});
