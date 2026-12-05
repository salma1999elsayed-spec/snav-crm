import { of, throwError } from 'rxjs';
import { AccountKeyContactService } from './account-key-contact.service';

describe('AccountKeyContactService', () => {
  const ACCOUNT = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const CONTACT = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
  let accounts: { getById: jasmine.Spy; edit: jasmine.Spy };
  let service: AccountKeyContactService;

  beforeEach(() => {
    accounts = { getById: jasmine.createSpy('getById'), edit: jasmine.createSpy('edit').and.returnValue(of({})) };
    service = new AccountKeyContactService(accounts as any);
  });

  it("reads the account's key contact from the server", () => {
    accounts.getById.and.returnValue(of({ id: ACCOUNT, primaryContactId: CONTACT }));
    let id: string | null | undefined;
    service.keyContactOf(ACCOUNT).subscribe(v => id = v);
    expect(id).toBe(CONTACT);
  });

  it('is none when the server has none, and a failed read reaches the caller', () => {
    accounts.getById.and.returnValue(of({ id: ACCOUNT, primaryContactId: '' }));
    let id: string | null | undefined;
    service.keyContactOf(ACCOUNT).subscribe(v => id = v);
    expect(id).toBeNull();

    accounts.getById.and.returnValue(throwError(() => new Error('offline')));
    let failed = false;
    service.keyContactOf(ACCOUNT).subscribe({ error: () => failed = true });
    expect(failed).toBeTrue();
  });

  it('saves it on the account and answers with what the server then holds', () => {
    accounts.getById.and.returnValue(of({ id: ACCOUNT, primaryContactId: CONTACT }));
    let result: string | null | undefined;
    service.set(ACCOUNT, CONTACT).subscribe(r => result = r);
    expect(accounts.edit).toHaveBeenCalledWith(ACCOUNT, jasmine.objectContaining({ primaryContactId: CONTACT }));
    expect(result).toBe(CONTACT);
  });

  it('passes a refusal on, with nothing kept on the device', () => {
    accounts.edit.and.returnValue(throwError(() => ({ status: 400, error: { title: 'No' } })));
    let error: any;
    service.set(ACCOUNT, CONTACT).subscribe({ error: e => error = e });
    expect(error.error.title).toBe('No');
    expect(accounts.getById).not.toHaveBeenCalled();
  });
});
