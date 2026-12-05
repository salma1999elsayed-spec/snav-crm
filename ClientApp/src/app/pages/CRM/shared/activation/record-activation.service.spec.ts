import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { RecordActivationService, deactivationOf, deactivationReason } from './record-activation.service';

describe('RecordActivationService', () => {
  let service: RecordActivationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(RecordActivationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  // The gateway has no SetActive route for accounts; the state goes through Accounts PUT
  // (UpdateAccountRequest.Status / StatusReason), on top of the server's record.
  const ACCOUNT = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const serverAccount = { status: 200, data: { id: ACCOUNT, name: 'TMG', isActive: true }, errors: {} };

  it('deactivates an account with the reason, through Accounts PUT', () => {
    let row: any;
    service.setAccountActive(ACCOUNT, false, 'Out of business').subscribe(r => row = r);
    http.expectOne(r => r.method === 'GET' && r.url.includes(ACCOUNT)).flush(serverAccount);
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: ACCOUNT, name: 'TMG', status: 'Inactive', statusReason: 'Out of business' }));
    put.flush({ status: 200, data: { id: ACCOUNT, isActive: false }, errors: {} });
    expect(row).toEqual({ id: ACCOUNT, isActive: false });
  });

  it('sends no reason when reactivating', () => {
    service.setAccountActive(ACCOUNT, true, 'stale').subscribe();
    http.expectOne(r => r.method === 'GET').flush(serverAccount);
    const body = http.expectOne(r => r.method === 'PUT').request.body;
    expect(body.status).toBe('Active');
    expect(body.statusReason).toBeUndefined();
  });

  it('marks a contact as Left Company', () => {
    service.setContactActive('c1', false, 'Left the company', true).subscribe();
    const req = http.expectOne(r => r.url.endsWith('Contacts/v1/SetActive'));
    expect(req.request.body).toEqual({ id: 'c1', active: false, reason: 'Left the company', leftCompany: true });
  });

  it('fails with the server\'s message when it refuses', () => {
    let failed: any;
    service.setContactActive('c1', false, null).subscribe({ error: e => failed = e });
    http.expectOne(() => true).flush({ status: 400, data: null, title: 'Say why the contact is being deactivated.', errors: {} });
    expect(failed).toBeTruthy();
  });
});

describe('deactivation reasons', () => {
  it('uses the typed text for Other, and adds details to a chosen reason', () => {
    expect(deactivationReason('Other', '  Closed the plant ')).toBe('Closed the plant');
    expect(deactivationReason('Other', ' ')).toBeNull();
    expect(deactivationReason('Duplicate record', '')).toBe('Duplicate record');
    expect(deactivationReason('Duplicate record', 'of ACME Ltd')).toBe('Duplicate record: of ACME Ltd');
  });

  it('keeps to the server\'s 250 characters', () => {
    expect(deactivationReason('Other', 'x'.repeat(400))!.length).toBe(250);
  });

  it('reads a server row\'s deactivation, and none for an active record', () => {
    expect(deactivationOf({ deactivationReason: 'Duplicate record', deactivatedAt: '2030-01-02T03:04:05Z' }, false))
      .toEqual(jasmine.objectContaining({ reason: 'Duplicate record', at: '2030-01-02T03:04:05.000Z' }));
    expect(deactivationOf({ deactivationReason: 'x' }, true)).toBeNull();
  });
});
