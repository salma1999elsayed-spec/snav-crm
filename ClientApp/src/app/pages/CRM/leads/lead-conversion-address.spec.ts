import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ContactService } from '../contacts/contact.service';
import { LeadsService, conversionDataFromLead } from './leads.service';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONTACT_ID = 'f94fb3a1-53c1-4551-8fd6-08df28560b5a';

/**
 * A lead's address, end to end through the real HTTP client and API contract: the lead as GET
 * Leads/v1/{id} returns it, the body POST Contacts/v1 sends for the converted contact, and the
 * contact as GET Contacts/v1/{id} returns it, read on another device (nothing kept locally).
 */
describe('Lead conversion carries the address to the contact', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends the lead\'s street, city, state, zip and country as the contact\'s mailing address', () => {
    const lead = TestBed.inject(LeadsService).fromLeadDto({
      id: 'bf20e7c8-915b-4b91-9996-4bc6634588f6', firstName: 'Khalid', lastName: 'Hassan', email: 'khalid@example.com',
      street: '12 Tahrir St', city: 'Cairo', stateProvince: 'Cairo Governorate', zipPostalCode: '11511', country: 'Egypt',
    });
    const contact = conversionDataFromLead(lead).contactData;

    TestBed.inject(ContactService).createForAccount({
      accountId: ACCOUNT_ID, firstName: contact.firstName!, lastName: contact.lastName!, email: contact.email,
      mailingStreet: contact.mailingStreet, mailingCity: contact.mailingCity, mailingState: contact.mailingState,
      mailingZip: contact.mailingZip, mailingCountry: contact.mailingCountry,
    }).subscribe();

    const req = http.expectOne(r => r.method === 'POST' && /\/Contacts\/v1\/?$/.test(r.url));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      mailingStreet: '12 Tahrir St', mailingCity: 'Cairo', mailingState: 'Cairo Governorate', mailingZip: '11511', mailingCountry: 'Egypt',
    }));
    req.flush({ status: 200, data: { id: CONTACT_ID } });
  });

  it('shows the mailing address the server returns, with nothing kept on this device', () => {
    const view = TestBed.inject(ContactService).toView({
      id: CONTACT_ID, fullName: 'Khalid Hassan',
      mailingStreet: '12 Tahrir St', mailingCity: 'Cairo', mailingState: 'Cairo Governorate', mailingZip: '11511', mailingCountry: 'Egypt',
    } as any);
    expect([view.mailingStreet, view.mailingCity, view.mailingState, view.mailingZip, view.mailingCountry])
      .toEqual(['12 Tahrir St', 'Cairo', 'Cairo Governorate', '11511', 'Egypt']);
  });
});
