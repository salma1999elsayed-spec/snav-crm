import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { CrmApiClient } from './crm-api-client.service';
import { describeApiError } from './crm-api.contract';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OPP_ID = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const LEAD_ID = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const STATE_ID = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';

const DOWN = { status: 503, statusText: 'Service Unavailable' };
const SERVER_ERROR = { status: 500, statusText: 'Internal Server Error' };
const BAD_REQUEST = { status: 400, statusText: 'Bad Request' };
const NOT_FOUND = { status: 404, statusText: 'Not Found' };
// The BFF returns every record/page flat — never wrapped in { data: ... } — confirmed live
// against the actual backend. These mocks flush what the wire actually sends; CrmApiClient
// itself is what wraps writes into { data: ... } for its own callers.
const emptyPage = { items: [], pageInfo: { totalItems: 0 } };

describe('CrmApiClient', () => {
  let api: CrmApiClient;
  let http: HttpTestingController;

  const url = (entity: string, suffix = '') => getUrl(entity) + suffix;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(CrmApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('requests', () => {
    it('posts a create body built from the contract to the bare entity URL', () => {
      let response: any;
      api.create('Leads', { lastName: 'Lee', city: null, numberOfEmployees: '7', salutation: 'Mr.', status: 'New' })
        .subscribe(r => response = r);

      const request = http.expectOne(url('Leads'));
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ lastName: 'Lee', numberOfEmployees: 7, salutation: 'Mr.' });
      request.flush({ id: LEAD_ID });
      expect(response).toEqual({ data: { id: LEAD_ID } });
    });

    it('sends the page request the contract declares', () => {
      api.page('Contacts', { first: 20, rows: 10, sortField: 'fullName', sortOrder: 1 }).subscribe();
      const request = http.expectOne(url('Contacts', 'page'));
      // Ascending (PrimeNG 1) is the server's 0 (ASEC).
      expect(request.request.body).toEqual({ pageIndex: 3, pageSize: 10, orders: { fullName: 0 } });
      request.flush(emptyPage);
    });

    it('sends a descending sort as the server value 1', () => {
      api.page('Contacts', { first: 0, rows: 10, sortField: 'fullName', sortOrder: -1 }).subscribe();
      const request = http.expectOne(url('Contacts', 'page'));
      expect(request.request.body).toEqual({ pageIndex: 1, pageSize: 10, orders: { fullName: 1 } });
      request.flush(emptyPage);
    });

    it('asks again from page 0 when the server counts pages from zero', () => {
      let page: any;
      api.page('Accounts', { first: 0, rows: 1000 }).subscribe(p => page = p);
      http.expectOne(r => r.url === url('Accounts', 'page') && r.body.pageIndex === 1)
        .flush({ items: [], pageInfo: { totalItems: 1 } });
      http.expectOne(r => r.url === url('Accounts', 'page') && r.body.pageIndex === 0)
        .flush({ items: [{ id: ACCOUNT_ID }], pageInfo: { totalItems: 1 } });
      expect(page.items).toEqual([{ id: ACCOUNT_ID }]);
    });

    it('merges an update into the server record instead of wiping the fields it leaves out', () => {
      api.update('Opportunitys', OPP_ID, { closedDate: '2026-09-13' }).subscribe();

      http.expectOne({ method: 'GET', url: url('Opportunitys', OPP_ID) }).flush({
        id: OPP_ID, description: 'Deal', accountId: ACCOUNT_ID, note: 'Keep', assignTo: { id: LEAD_ID, text: 'Dana' }, createdDate: 'x',
      });
      const put = http.expectOne({ method: 'PUT', url: url('Opportunitys') });
      expect(put.request.body).toEqual({
        id: OPP_ID, description: 'Deal', accountId: ACCOUNT_ID, note: 'Keep', assignTo: LEAD_ID,
        closedDate: new Date('2026-09-13').toISOString(),
      });
      put.flush({});
    });

    it('clears a blanked field in the update', () => {
      api.update('Contacts', ACCOUNT_ID, { phone: '', fullName: 'New' }).subscribe();
      http.expectOne({ method: 'GET', url: url('Contacts', ACCOUNT_ID) })
        .flush({ id: ACCOUNT_ID, fullName: 'Old', phone: '1', email: 'kept@example.com' });
      const put = http.expectOne({ method: 'PUT', url: url('Contacts') });
      expect(put.request.body).toEqual({ id: ACCOUNT_ID, fullName: 'New', email: 'kept@example.com' });
      put.flush({});
    });

    it('refuses to update a record whose id is not a Guid, without a call', () => {
      let error: any;
      api.update('Leads', 'lead-42', { lastName: 'Lee' }).subscribe({ error: e => error = e });
      expect(error.message).toBe('Cannot update lead: "lead-42" is not a valid lead id.');
    });

    it('sends a command body built from its own contract', () => {
      api.command('Leads', 'ChangeLeadState', { id: LEAD_ID, leadStateId: STATE_ID, status: 'Contacted' }).subscribe();
      const command = http.expectOne(url('Leads', 'ChangeLeadState'));
      expect(command.request.body).toEqual({ id: LEAD_ID, leadStateId: STATE_ID });
      command.flush({});
    });

    it('deletes by id', () => {
      let response: any;
      api.remove('Contacts', ACCOUNT_ID).subscribe(r => response = r);
      http.expectOne({ method: 'DELETE', url: url('Contacts', ACCOUNT_ID) }).flush(null);
      expect(response).toEqual({ data: null });
    });
  });

  /** Nothing is kept on the device: a call the server does not take fails, and the page says why. */
  describe('when the server cannot take a call', () => {
    /** Subscribes to the call, has the server answer, and returns the error the caller got. */
    const failure = (call: Observable<unknown>, answer: () => void): any => {
      let error: any;
      let answered = false;
      call.subscribe({ next: () => answered = true, error: e => error = e });
      answer();
      expect(answered).withContext('answered as if saved').toBeFalse();
      expect(error).withContext('failed').toBeDefined();
      return error;
    };

    it('fails a read when the server cannot be reached', () => {
      const error = failure(
        api.page('Leads', { first: 0, rows: 10 }),
        () => http.expectOne(url('Leads', 'page')).error(new ProgressEvent('error')),
      );
      expect(error.status).toBe(0);
      expect(describeApiError(error)).toBe('The server could not be reached.');
    });

    it('fails a record read and a lookup when the server is down', () => {
      const record = failure(
        api.getById('Accounts', ACCOUNT_ID),
        () => http.expectOne(url('Accounts', ACCOUNT_ID)).flush(null, DOWN),
      );
      const lookup = failure(
        api.lookupAll('Sectors'),
        () => http.expectOne(url('Sectors', 'lookup/all')).flush(null, DOWN),
      );
      expect(record.status).toBe(503);
      expect(lookup.status).toBe(503);
    });

    it('fails a create with the server error, and does not send it again later', () => {
      const error = failure(
        api.create('Leads', { lastName: 'Lee' }),
        () => http.expectOne(url('Leads')).flush({ title: 'boom' }, SERVER_ERROR),
      );
      expect(error.status).toBe(500);

      // The next call the server answers sends only itself.
      api.page('Leads', {}).subscribe();
      http.expectOne(url('Leads', 'page')).flush(emptyPage);
      http.expectNone(url('Leads'));
    });

    it('fails an update when the current record cannot be read, and sends no PUT', () => {
      const error = failure(
        api.update('Contacts', ACCOUNT_ID, { fullName: 'New' }),
        () => http.expectOne({ method: 'GET', url: url('Contacts', ACCOUNT_ID) }).error(new ProgressEvent('error')),
      );
      expect(error.status).toBe(0);
      http.expectNone({ method: 'PUT', url: url('Contacts') });
    });

    it('fails an update the server refuses, and a delete or a command it cannot take', () => {
      const update = failure(
        api.update('Contacts', ACCOUNT_ID, { fullName: 'New' }),
        () => {
          http.expectOne({ method: 'GET', url: url('Contacts', ACCOUNT_ID) }).flush({ id: ACCOUNT_ID, fullName: 'Old' });
          http.expectOne({ method: 'PUT', url: url('Contacts') }).flush({ errors: { Email: ['invalid'] } }, BAD_REQUEST);
        },
      );
      const remove = failure(
        api.remove('Contacts', ACCOUNT_ID),
        () => http.expectOne({ method: 'DELETE', url: url('Contacts', ACCOUNT_ID) }).flush(null, DOWN),
      );
      const command = failure(
        api.command('Leads', 'ChangeLeadState', { id: LEAD_ID, leadStateId: STATE_ID }),
        () => http.expectOne(url('Leads', 'ChangeLeadState')).flush(null, NOT_FOUND),
      );
      expect(describeApiError(update)).toBe('400: invalid');
      expect(remove.status).toBe(503);
      expect(command.status).toBe(404);
    });

    it('fails an update of a record the server no longer has', () => {
      const error = failure(
        api.update('Leads', LEAD_ID, { lastName: 'Lee' }),
        () => http.expectOne({ method: 'GET', url: url('Leads', LEAD_ID) }).flush(null),
      );
      expect(error.status).toBe(404);
      expect(error.error.title).toBe(`No lead with id "${LEAD_ID}" exists.`);
    });

    it('passes a validation failure or an auth failure to the caller', () => {
      let validation: any;
      let auth: any;
      api.create('Contacts', { fullName: 'Dana' }).subscribe({ error: e => validation = e });
      http.expectOne(url('Contacts')).flush({ errors: { Email: ['invalid'] } }, BAD_REQUEST);
      api.update('Contacts', ACCOUNT_ID, { fullName: 'Dana' }).subscribe({ error: e => auth = e });
      http.expectOne(url('Contacts', ACCOUNT_ID)).flush(null, { status: 401, statusText: 'Unauthorized' });

      expect(validation.status).toBe(400);
      expect(auth.status).toBe(401);
    });

    it('answers a read again from the server, never from an earlier answer', () => {
      api.getById('Leads', LEAD_ID).subscribe();
      http.expectOne(url('Leads', LEAD_ID)).flush({ id: LEAD_ID, lastName: 'Lee' });

      const error = failure(
        api.getById('Leads', LEAD_ID),
        () => http.expectOne(url('Leads', LEAD_ID)).flush(null, DOWN),
      );
      expect(error.status).toBe(503);
    });
  });
});
