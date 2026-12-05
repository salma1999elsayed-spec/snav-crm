import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { postWithThread } from './post-with-thread';

describe('postWithThread', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  const PARENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    spyOn(console, 'warn');
  });

  afterEach(() => backend.verify());

  it('sends no link field when there is no link', () => {
    let saved: any;
    postWithThread(http, '/Tasks', { description: 'Call', parentTaskId: '' }).subscribe(s => saved = s);
    const req = backend.expectOne('/Tasks');
    expect(req.request.body).toEqual({ description: 'Call' });
    req.flush({ status: 200, data: { id: 't1' } });
    expect(saved.id).toBe('t1');
  });

  it('saves the activity without its link when the gateway does not know the field', () => {
    let saved: any;
    postWithThread(http, '/Tasks', { description: 'Follow up', parentTaskId: PARENT }).subscribe(s => saved = s);
    const first = backend.expectOne('/Tasks');
    expect(first.request.body.parentTaskId).toBe(PARENT);
    first.flush({ title: 'Could not find field "parentTaskId"' }, { status: 400, statusText: 'Bad Request' });

    const second = backend.expectOne('/Tasks');
    expect(second.request.body).toEqual({ description: 'Follow up' });
    second.flush({ status: 200, data: { id: 't2' } });
    expect(saved.id).toBe('t2');
  });

  it('retries a rejection inside the envelope too', () => {
    let saved: any;
    postWithThread(http, '/Tasks', { description: 'Follow up', parentTaskId: PARENT }).subscribe(s => saved = s);
    backend.expectOne('/Tasks').flush({ status: 400, data: null, errors: { body: ['bad'] } });
    backend.expectOne('/Tasks').flush({ status: 200, data: { id: 't3' } });
    expect(saved.id).toBe('t3');
  });

  it('does not retry a failure that is not about the request', () => {
    let failed: any;
    postWithThread(http, '/Tasks', { description: 'Follow up', parentTaskId: PARENT }).subscribe({ error: e => failed = e });
    backend.expectOne('/Tasks').flush('down', { status: 500, statusText: 'Server Error' });
    backend.expectNone('/Tasks');
    expect(failed.status).toBe(500);
  });
});
