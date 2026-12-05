import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { OpportunityContactRoleApiService, contactRoleRemoveError } from './opportunity-contact-role-api.service';

const ROLE = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';

describe('OpportunityContactRoleApiService', () => {
  let service: OpportunityContactRoleApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OpportunityContactRoleApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('removes a contact role on the server by its id', () => {
    let done = false;
    service.remove(ROLE).subscribe(() => done = true);
    const req = http.expectOne(r => r.url.endsWith(`OpportunityContactRoles/v1/${ROLE}`));
    expect(req.request.method).toBe('DELETE');
    req.flush({ status: 200, data: null });
    expect(done).toBeTrue();
  });

  it('fails when the server refuses it inside its envelope', () => {
    let failed: any = null;
    service.remove(ROLE).subscribe({ error: e => failed = e });
    http.expectOne(r => r.url.endsWith(`OpportunityContactRoles/v1/${ROLE}`))
      .flush({ status: 404, title: 'Not found', data: null, errors: { Id: ['The contact role does not exist.'] } });
    expect(contactRoleRemoveError(failed)).toContain('gateway');
  });

  it('says the gateway has no route on a 404, and passes the server\'s reason on otherwise', () => {
    expect(contactRoleRemoveError(new HttpErrorResponse({ status: 404 }))).toContain('no OpportunityContactRoles route');
    expect(contactRoleRemoveError(new HttpErrorResponse({ status: 0 }))).toContain('could not be reached');
    expect(contactRoleRemoveError({ status: 400, error: { errors: { Role: ['Refused.'] } } })).toBe('Refused.');
  });
});
