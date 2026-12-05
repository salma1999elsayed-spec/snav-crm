import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { toContractPayload } from '../api/crm-api.contract';
import { ContactService } from './contact.service';

/**
 * Convert Lead and New Contact: MyCRM's CreateContact takes FirstName and LastName. The generated gateway contract
 * declares FullName only, so the two names were dropped in transit and every contact create was a 400.
 */
describe('a new contact\'s name, as sent to the server', () => {
  it('keeps the first and last name (MYCRM_REQUEST_FIELDS), with the full name too', () => {
    const body = toContractPayload<any>('POST Contacts', { accountId: 'a1', firstName: 'Salma', lastName: 'Soliman', fullName: 'Salma Soliman', salutation: 'Ms.' });
    expect(body.firstName).toBe('Salma');
    expect(body.lastName).toBe('Soliman');
    expect(body.fullName).toBe('Salma Soliman');
    expect(body.salutation).toBe('Ms.');
  });

  describe('createForAccount (Convert Lead, New Contact on an account)', () => {
    let http: HttpTestingController;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      http = TestBed.inject(HttpTestingController);
    });
    afterEach(() => http.verify());

    it('posts Contacts/v1 with firstName and lastName on the account', () => {
      TestBed.inject(ContactService).createForAccount({ accountId: '11111111-1111-1111-1111-111111111111', firstName: ' Salma ', lastName: 'Soliman', email: 's@example.com' } as any).subscribe();
      const req = http.expectOne(r => r.method === 'POST' && /\/Contacts\/v1\/?$/.test(r.url));
      expect(req.request.body).toEqual(jasmine.objectContaining({
        accountId: '11111111-1111-1111-1111-111111111111', firstName: 'Salma', lastName: 'Soliman', fullName: 'Salma Soliman',
      }));
      req.flush({ id: 'c1' });
    });
  });
});
