import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { postGetAll } from './crm-get-all';

describe('postGetAll', () => {
  let http: HttpClient;
  let mock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    mock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => mock.verify());

  it('asks {Entity}/v1/GetAll with the service\'s own request', () => {
    let answer: unknown;
    postGetAll(http, 'Notes', { leadId: 'l1' }).subscribe(a => answer = a);
    const req = mock.expectOne(r => r.url.endsWith('/Notes/v1/GetAll'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ leadId: 'l1' });
    req.flush({ data: [] });
    expect(answer).toEqual({ data: [] });
  });

  it('tries {Entity}/v1/all when the gateway has no GetAll path (405), and keeps asking there', () => {
    let answer: unknown;
    postGetAll(http, 'Notes', { leadId: 'l1' }).subscribe(a => answer = a);
    mock.expectOne(r => r.url.endsWith('/Notes/v1/GetAll')).flush(null, { status: 405, statusText: 'Method Not Allowed' });
    const retry = mock.expectOne(r => r.url.endsWith('/Notes/v1/all'));
    expect(retry.request.body).toEqual({ leadId: 'l1' });
    retry.flush({ data: [1] });
    expect(answer).toEqual({ data: [1] });

    postGetAll(http, 'Attachments', { leadId: 'l1' }).subscribe();
    mock.expectOne(r => r.url.endsWith('/Attachments/v1/all')).flush({ data: [] });
  });

  it('passes other failures on without a second request, and the first failure when neither path answers', () => {
    let status = 0;
    postGetAll(http, 'Notes', {}).subscribe({ error: e => status = e.status });
    mock.expectOne(r => r.url.endsWith('/Notes/v1/GetAll')).flush(null, { status: 500, statusText: 'Server Error' });
    expect(status).toBe(500);

    // A handler's own 404 (it names what it did not find) is a real answer, passed on.
    postGetAll(http, 'Notes', {}).subscribe({ error: e => status = e.status });
    mock.expectOne(r => r.url.endsWith('/Notes/v1/GetAll'))
      .flush({ title: 'NotFound', detail: 'No lead l1.' }, { status: 404, statusText: 'Not Found' });
    mock.expectOne(r => r.url.endsWith('/Notes/v1/all')).flush(null, { status: 405, statusText: 'Method Not Allowed' });
    expect(status).toBe(404);
  });

  it('answers no rows, without an error, when the server has neither route (the standalone backend)', () => {
    let answer: unknown;
    let failed = false;
    postGetAll(http, 'Notes', { leadId: 'l1' }).subscribe({ next: a => answer = a, error: () => failed = true });
    mock.expectOne(r => r.url.endsWith('/Notes/v1/GetAll'))
      .flush({ title: 'Not Found', status: 404, detail: 'Not Found' }, { status: 404, statusText: 'Not Found' });
    mock.expectOne(r => r.url.endsWith('/Notes/v1/all')).flush(null, { status: 404, statusText: 'Not Found' });
    expect(failed).toBeFalse();
    expect(answer).toEqual({ items: [] });
  });
});
