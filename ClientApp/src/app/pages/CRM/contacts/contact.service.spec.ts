import { of, throwError } from 'rxjs';
import { ContactService, splitFullName } from './contact.service';
import { toContractPayload } from '../api/crm-api.contract';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONTACT_ID = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';

describe('ContactService', () => {
  let api: { create: jasmine.Spy };
  let service: ContactService;

  beforeEach(() => {
    api = { create: jasmine.createSpy('create').and.callFake((_e: string, body: any) => of({ data: { ...body, id: CONTACT_ID } })) };
    service = new ContactService(api as any, {} as any);
  });

  // fullName is the field CreateContactRequest actually declares: firstName/lastName are dropped
  // in transit, and the server's validator then rejects the create for the very name that was in
  // the payload. Sending fullName is what carries the name across, so it is asserted here.
  it('creates a contact with the account id and the name in the field the contract declares', () => {
    let id: string | undefined;
    service.createForAccount({ accountId: ACCOUNT_ID, firstName: ' Mary Ann ', lastName: 'Buyer', email: 'm@x.example', title: 'CTO' })
      .subscribe(res => id = res.data?.id);

    expect(api.create).toHaveBeenCalledOnceWith('Contacts', {
      accountId: ACCOUNT_ID, firstName: 'Mary Ann', lastName: 'Buyer', fullName: 'Mary Ann Buyer',
      email: 'm@x.example', phone: undefined, title: 'CTO', position: 'CTO',
    });
    expect(id).toBe(CONTACT_ID);
  });

  it('fails a contact the server did not save, with the reason, and keeps nothing of it', () => {
    const refusal = { status: 400, error: { title: "'Account' does not exist." } };
    api.create.and.returnValue(throwError(() => refusal));
    const errors: any[] = [];
    service.add({ fullName: 'Moustafa Kareem' } as any).subscribe({ error: e => errors.push(e) });
    service.createForAccount({ accountId: ACCOUNT_ID, firstName: 'Salt', lastName: 'Burger' })
      .subscribe({ error: e => errors.push(e) });

    expect(errors).toEqual([refusal, refusal]);
  });

  it('splits the server\'s FullName for display as the server splits it: the last word is the last name', () => {
    expect(service.toView({ id: CONTACT_ID, fullName: 'Mary Ann Buyer' })).toEqual(jasmine.objectContaining({ firstName: 'Mary Ann', lastName: 'Buyer' }));
    // A last name alone, as the server keeps it.
    expect(service.toView({ id: 'solo', fullName: 'Buyer' })).toEqual(jasmine.objectContaining({ firstName: '', lastName: 'Buyer' }));
    expect(splitFullName('  Dana   Lee  Buyer ')).toEqual({ first: 'Dana Lee', last: 'Buyer' });
    expect(splitFullName(null)).toEqual({ first: '', last: '' });
  });

  it('reads only the server\'s fields: no lead source, no lead, and the owner and address as the server sent them', () => {
    const view = service.toView({ id: CONTACT_ID, fullName: 'Mary Buyer', owner: 'u-1', mailingCity: 'Cairo' } as any) as any;
    expect(view.owner).toBe('u-1');
    expect(view.mailingCity).toBe('Cairo');
    expect('leadSource' in view).toBeFalse();
    expect('leadId' in view).toBeFalse();
    expect(service.toView({ id: CONTACT_ID, fullName: 'Mary Buyer' }).owner).toBe('');
  });

  it('reads accountId as a plain id when the page returns it as a lookup', () => {
    expect(service.toView({ id: 'x', accountId: { id: ACCOUNT_ID, text: 'Veynor' } as any }).accountId).toBe(ACCOUNT_ID);
    expect(service.toView({ id: 'x', accountId: ACCOUNT_ID }).accountId).toBe(ACCOUNT_ID);
  });
  it('sends the picked account, the mobile and the mailing address on a create and an edit', () => {
    const dto = service.toContactDto({
      accountId: ACCOUNT_ID, accountName: 'Somewhere else', firstName: 'Mona', lastName: 'Adel', phone: '0100', mobile: '0111',
      mailingStreet: '1 Nile St', mailingCity: 'Cairo', mailingState: 'Giza', mailingZip: '12511', mailingCountry: 'Egypt',
    }, [{ id: 'a2a2a2a2-a2a2-42a2-82a2-a2a2a2a2a2a2', name: 'Somewhere else' }]);
    expect(dto.accountId).toBe(ACCOUNT_ID);
    for (const key of ['POST Contacts', 'PUT Contacts'] as const) {
      const body = toContractPayload(key, dto) as any;
      expect(body.mobile).toBe('0111');
      expect([body.mailingStreet, body.mailingCity, body.mailingState, body.mailingZip, body.mailingCountry])
        .toEqual(['1 Nile St', 'Cairo', 'Giza', '12511', 'Egypt']);
    }
  });

  it('still finds the account by name for a form that names it', () => {
    expect(service.toContactDto({ accountName: ' veynor ', lastName: 'A' }, [{ id: ACCOUNT_ID, name: 'Veynor' }]).accountId).toBe(ACCOUNT_ID);
  });

  it('sends the department, and nothing for a blank one (the server keeps the stored one)', () => {
    expect(service.toContactDto({ lastName: 'A', department: ' Finance ' }, []).department).toBe('Finance');
    expect(service.toContactDto({ lastName: 'A', department: '  ' }, []).department).toBeUndefined();
  });

  it('reaches the server: the gateway takes the department on a create and on an edit', () => {
    const dto = service.toContactDto({ lastName: 'A', department: 'Finance' }, []);
    expect(toContractPayload('POST Contacts', dto)).toEqual(jasmine.objectContaining({ department: 'Finance' }));
    expect(toContractPayload('PUT Contacts', dto)).toEqual(jasmine.objectContaining({ department: 'Finance' }));
  });
});
