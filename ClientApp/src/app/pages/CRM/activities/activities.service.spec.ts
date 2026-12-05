import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ActivitiesService } from './activities.service';

describe('ActivitiesService tasks', () => {
  let service: ActivitiesService;
  let http: HttpTestingController;
  const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ActivitiesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('logs a call as a completed task on the account, with the comments as its result', () => {
    let id: string | null | undefined;
    service.createTask({
      subject: 'Call', status: 'Completed', deliveryDate: new Date('2026-10-13T10:00:00Z'),
      callDisposition: 'Asked for a quote', accountId: ACCOUNT,
    }).subscribe(v => id = v);

    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Tasks/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      description: 'Call', arabicDescription: '', status: 'Completed', callDisposition: 'Asked for a quote',
      accountId: ACCOUNT, leadId: '', taskPriorityId: '', deliveryDate: '2026-10-13T10:00:00.000Z',
    }));
    req.flush({ status: 200, data: { id: 't1' } });
    expect(id).toBe('t1');
  });

  it('keeps the subject within what the server takes (3–50 characters)', () => {
    service.createTask({ subject: 'Hi', status: 'Not Started', deliveryDate: null }).subscribe();
    const req = http.expectOne(r => r.url.endsWith('Tasks/v1/'));
    expect(req.request.body.description).toBe('Hi task');
    expect(req.request.body.deliveryDate).toBeUndefined();
    req.flush({ status: 200, data: { id: 't2' } });
  });

  it('fails a save the server rejects inside the envelope', () => {
    let failed: any;
    service.createTask({ subject: 'Follow up', status: 'Not Started', deliveryDate: null })
      .subscribe({ next: () => fail('read as saved'), error: e => failed = e });
    http.expectOne(r => r.url.endsWith('Tasks/v1/'))
      .flush({ status: 400, title: 'Validation', data: null, errors: { Description: ['Too short'] } });
    expect(failed.error.errors).toEqual({ Description: ['Too short'] });
  });

  it('lists the tasks, and nothing when the server cannot answer', () => {
    let tasks: any[] = [];
    service.loadTasks().subscribe(t => tasks = t);
    http.expectOne(r => r.url.endsWith('Tasks/v1/page')).flush({ items: [{ id: 't1' }], pageInfo: { totalItems: 1 } });
    expect(tasks.map(t => t.id)).toEqual(['t1']);

    service.loadTasks().subscribe(t => tasks = t);
    http.expectOne(r => r.url.endsWith('Tasks/v1/page')).flush('down', { status: 500, statusText: 'Server Error' });
    expect(tasks).toEqual([]);
  });

  it('reads every page of tasks, not only the first 200', () => {
    let tasks: any[] = [];
    service.loadTasks().subscribe(t => tasks = t);
    const first = http.expectOne(r => r.url.endsWith('Tasks/v1/page'));
    expect(first.request.body.pageIndex).toBe(1);
    first.flush({ items: Array.from({ length: 200 }, (_, i) => ({ id: `a${i}` })), pageInfo: { totalItems: 201 } });
    const second = http.expectOne(r => r.url.endsWith('Tasks/v1/page'));
    expect(second.request.body.pageIndex).toBe(2);
    second.flush({ items: [{ id: 'last' }], pageInfo: { totalItems: 201 } });
    expect(tasks.length).toBe(201);
    expect(tasks[200].id).toBe('last');
  });

  it('completes a task keeping what it holds', () => {
    service.setTaskDone('t1', true).subscribe();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('Tasks/v1/t1'))
      .flush({ status: 200, data: { id: 't1', description: 'Send proposal', accountId: ACCOUNT, status: 'Not Started' } });
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: 't1', description: 'Send proposal', accountId: ACCOUNT, status: 'Completed' }));
    put.flush({ status: 200, data: {} });
  });
});
