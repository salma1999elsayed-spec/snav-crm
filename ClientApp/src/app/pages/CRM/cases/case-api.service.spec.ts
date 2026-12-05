import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import {
  CaseApiService, CrmCase, caseActivityFromTask, caseDeleteError, caseFromServer, caseNumberOf, caseSaveError,
} from './case-api.service';
import { CaseServerStub } from './case-server.testing';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1';
const CASE_ID = 'ca5eca5e-ca5e-4ca5-8ca5-ca5eca5eca5e';
const OWNER_ID = 'b1a5e0c3-0003-4c0a-9a11-0000000000a3';

describe('CaseApiService', () => {
  let http: HttpTestingController;
  let service: CaseApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(CaseApiService);
  });

  afterEach(() => http.verify());

  const serverCase = (over: any = {}) => ({
    id: CASE_ID, subject: 'Printer down', description: 'Tray 2', priority: 'High', status: 'Working', origin: 'Web',
    accountId: ACCOUNT_ID, accountDescription: 'Veynor', contactId: CONTACT_ID, contactFirstName: 'Omar', contactLastName: 'Saleh',
    ownerId: OWNER_ID, createdAt: '2026-10-01T08:00:00Z', ...over,
  });

  it('numbers a case CS- and the first 8 characters of its id, for showing only', () => {
    expect(caseNumberOf(CASE_ID)).toBe('CS-CA5ECA5E');
    expect(caseFromServer(serverCase())).toEqual(jasmine.objectContaining({
      caseNumber: 'CS-CA5ECA5E', accountName: 'Veynor', contactName: 'Omar Saleh', ownerId: OWNER_ID, createdDate: '2026-10-01T08:00:00.000Z',
    }));
  });

  it('reads a case by id, and none when the server has none', () => {
    let found: CrmCase | null | undefined;
    service.get(CASE_ID).subscribe(c => found = c);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('Cases/v1/' + CASE_ID)).flush({ status: 200, data: serverCase() });
    expect(found?.subject).toBe('Printer down');

    service.get(CASE_ID).subscribe(c => found = c);
    http.expectOne(() => true).flush('', { status: 404, statusText: 'Not Found' });
    expect(found).toBeNull();

    let failed: any;
    service.get(CASE_ID).subscribe({ error: e => failed = e });
    http.expectOne(() => true).flush('', { status: 500, statusText: 'Server Error' });
    expect(failed).toBeTruthy();
  });

  it("reads an account's cases a page at a time, by the account", () => {
    let total = 0;
    service.forRecord({ accountId: ACCOUNT_ID }).subscribe(p => total = p.total);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Cases/v1/page'));
    expect(req.request.body.filters).toEqual({ AccountId: { value: ACCOUNT_ID, conOp: 0 } });
    req.flush({ status: 200, data: { items: [serverCase()], pageInfo: { totalItems: 7 } } });
    expect(total).toBe(7);
  });

  it("finds an account's newest open High-priority case on the server", () => {
    let found: CrmCase | null | undefined;
    service.openHighPriorityFor(ACCOUNT_ID).subscribe(c => found = c);
    const req = http.expectOne(r => r.url.endsWith('Cases/v1/page'));
    expect(req.request.body.filters).toEqual({
      AccountId: { value: ACCOUNT_ID, conOp: 0 }, Status: { value: 'Closed', conOp: 6 }, Priority: { value: 'High', conOp: 0 },
    });
    expect(req.request.body.pageSize).toBe(1);
    req.flush({ status: 200, data: { items: [serverCase({ priority: 'High' })], pageInfo: { totalItems: 1 } } });
    expect(found?.id).toBe(CASE_ID);
  });

  it('posts the case with its contact, account and owner, without empty fields, and shows what the server made', () => {
    let created: CrmCase | undefined;
    service.create({
      subject: ' Printer down ', description: '', priority: 'High', status: 'New', origin: 'Web', accountId: ACCOUNT_ID,
      contactId: CONTACT_ID, ownerId: 'not-a-guid', accountName: 'Veynor', contactName: 'Omar Saleh',
    }).subscribe(c => created = c);

    const req = http.expectOne(r => r.method === 'POST' && /\/Cases\/v1\/?$/.test(r.url));
    expect(req.request.body).toEqual({ subject: 'Printer down', priority: 'High', status: 'New', origin: 'Web', accountId: ACCOUNT_ID, contactId: CONTACT_ID });
    req.flush({ status: 200, data: { id: CASE_ID, subject: 'Printer down', priority: 'High', status: 'New', accountId: ACCOUNT_ID, contactId: CONTACT_ID } });
    expect(created).toEqual(jasmine.objectContaining({ id: CASE_ID, caseNumber: 'CS-CA5ECA5E', accountName: 'Veynor', contactName: 'Omar Saleh' }));
  });

  it('fails when the gateway refuses the case', () => {
    let error: any;
    service.create({ subject: 'Printer down', priority: 'High', status: 'New' }).subscribe({ error: e => error = e });
    http.expectOne(() => true).flush('', { status: 404, statusText: 'Not Found' });
    expect(caseSaveError(error)).toContain('no Cases route');
  });

  it('sends every field an update replaces, the owner too, and keeps the names its answer does not carry', () => {
    let saved: CrmCase | undefined;
    service.update(caseFromServer(serverCase()), { status: 'Closed' }).subscribe(c => saved = c);
    const req = http.expectOne(r => r.method === 'PUT' && /\/Cases\/v1\/?$/.test(r.url));
    expect(req.request.body).toEqual({
      id: CASE_ID, subject: 'Printer down', description: 'Tray 2', priority: 'High', status: 'Closed', origin: 'Web', ownerId: OWNER_ID,
      // The queue goes back as the case has it ('' = none).
      queueId: '',
    });
    req.flush({ status: 200, data: { ...req.request.body, accountId: ACCOUNT_ID } });
    expect(saved).toEqual(jasmine.objectContaining({ status: 'Closed', accountName: 'Veynor', contactName: 'Omar Saleh', contactId: CONTACT_ID }));
  });

  it("reports the server's refusal of an update", () => {
    let error: any;
    service.update(caseFromServer(serverCase()), { subject: 'x' }).subscribe({ error: e => error = e });
    http.expectOne(() => true).flush({ status: 400, title: 'Subject is too long.', errors: null, data: null });
    expect(error.error.title).toBe('Subject is too long.');
  });

  describe('delete', () => {
    it('deletes the case on the server', () => {
      let done = false;
      service.delete(CASE_ID).subscribe(() => done = true);
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('Cases/v1/' + CASE_ID)).flush({ status: 200, data: null });
      expect(done).toBeTrue();
    });

    it('errors when the server refuses, and says who may delete it', () => {
      let error: any;
      service.delete(CASE_ID).subscribe({ error: e => error = e });
      http.expectOne(() => true).flush({ status: 403, data: null, title: 'Forbidden' });
      expect(caseDeleteError(error)).toContain('case owner');
    });
  });

  it("reads a case's calls and tasks from Tasks by its id, newest first", () => {
    let feed: any[] = [];
    service.activities(CASE_ID).subscribe(f => feed = f);
    const req = http.expectOne(r => r.url.endsWith('Tasks/v1/page'));
    expect(req.request.body.filters).toEqual({ CaseId: { value: CASE_ID, conOp: 0 } });
    req.flush({ status: 200, data: { items: [
      { id: 't1', caseId: CASE_ID, description: 'Send the part', status: 'Not Started', deliveryDate: '2026-10-02T09:00:00Z', arabicDescription: 'Tray 2 roller' },
      { id: 't2', caseId: CASE_ID, description: 'Called back', status: 'Completed', callDisposition: 'Connected', deliveryDate: '2026-10-03T09:00:00Z' },
      { id: 't3', caseId: 'another', description: 'Not this case', deliveryDate: '2026-10-04T09:00:00Z' },
    ], pageInfo: { totalItems: 3 } } });
    expect(feed.map(a => [a.type, a.subject, a.body])).toEqual([['Call', 'Called back', 'Connected'], ['Task', 'Send the part', 'Tray 2 roller']]);
  });

  it('shows no result for a call logged without one', () => {
    expect(caseActivityFromTask({ id: 'x', callDisposition: 'Logged', description: 'Quick call' }, CASE_ID))
      .toEqual(jasmine.objectContaining({ type: 'Call', body: '' }));
  });

  it('says what went wrong, in words', () => {
    expect(caseSaveError(new HttpErrorResponse({ status: 0 }))).toContain('could not be reached');
    expect(caseSaveError(new HttpErrorResponse({ status: 405 }))).toContain('no Cases route');
  });
});

describe('CaseApiService merge', () => {
  let server: CaseServerStub;
  let service: CaseApiService;

  beforeEach(() => {
    server = new CaseServerStub();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: server.http }] });
    service = TestBed.inject(CaseApiService);
  });

  it('merges the duplicates into the case kept on the server: description, origin, tasks, articles, then deletes them', () => {
    const shared = server.seedArticle({ title: 'Jams' });
    const extra = server.seedArticle({ title: 'Rollers' });
    const master = server.seedCase({ subject: 'Printer jam', description: 'Jams daily', ownerId: OWNER_ID });
    const dup = server.seedCase({ subject: 'Printer jammed again', description: 'Same printer', origin: 'Phone' });
    server.seed('CaseArticles', { caseId: master.id, knowledgeArticleId: shared.id });
    server.seed('CaseArticles', { caseId: dup.id, knowledgeArticleId: shared.id });
    server.seed('CaseArticles', { caseId: dup.id, knowledgeArticleId: extra.id });
    const task = server.seed('Tasks', { caseId: dup.id, description: 'Called back', status: 'Completed', callDisposition: 'Connected' });

    let merged: CrmCase | undefined;
    service.merge(caseFromServer(master), [caseFromServer(dup)]).subscribe(c => merged = c);

    expect(merged).toEqual(jasmine.objectContaining({ id: master.id, origin: 'Phone' }));
    expect(server.row('Cases', master.id)).toEqual(jasmine.objectContaining({
      origin: 'Phone', ownerId: OWNER_ID,
      description: `Jams daily\n\nMerged from case ${caseNumberOf(dup.id)} (Printer jammed again): Same printer`,
    }));
    expect(server.row('Cases', dup.id)).toBeUndefined();
    expect(server.row('Tasks', task.id).caseId).toBe(master.id);
    expect(server.table('CaseArticles').filter(l => l.caseId === master.id).map(l => l.knowledgeArticleId).sort())
      .toEqual([shared.id, extra.id].sort());
  });

  it('stops at the first step the server refuses, with its reason', () => {
    const master = server.seedCase();
    const dup = server.seedCase();
    server.refusals['DELETE Cases'] = 'Only the case owner can delete this case.';
    let error: any;
    service.merge(caseFromServer(master), [caseFromServer(dup)]).subscribe({ error: e => error = e });
    expect(error.error.title).toContain('case owner');
    expect(server.row('Cases', dup.id)).toBeDefined();
  });
});

describe('CaseApiService queues (Case ↔ Queue)', () => {
  let http: HttpTestingController;
  let service: CaseApiService;
  const QUEUE_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(CaseApiService);
  });
  afterEach(() => http.verify());

  it('reads the queue a case waits in, and none when it has none', () => {
    expect(caseFromServer({ id: CASE_ID, queueId: QUEUE_ID, queueName: 'Support' })).toEqual(jasmine.objectContaining({ queueId: QUEUE_ID, queueName: 'Support' }));
    expect(caseFromServer({ id: CASE_ID, queueId: null, queueName: 'stale' })).toEqual(jasmine.objectContaining({ queueId: '', queueName: '' }));
  });

  it('offers only active queues that take cases, by name', () => {
    let names: string[] = [];
    service.caseQueues().subscribe(q => names = q.map(x => x.name));
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('Queues/v1/all')).flush({ items: [
      { id: '1', name: 'Zeta cases', isActive: true, supportedObjects: ['case'] },
      { id: '2', name: 'Leads only', isActive: true, supportedObjects: ['lead'] },
      { id: '3', name: 'Old cases', isActive: false, supportedObjects: ['case'] },
      { id: '4', name: 'Alpha mixed', isActive: true, supportedObjects: ['lead', 'Case'] },
    ] });
    expect(names).toEqual(['Alpha mixed', 'Zeta cases']);
  });

  it('sends the queue on create, and "" on an edit to take the case out of its queue', () => {
    service.create({ subject: 'Jam', priority: 'High', status: 'New', queueId: QUEUE_ID }).subscribe();
    const created = http.expectOne(r => r.method === 'POST' && /Cases\/v1\/?$/.test(r.url));
    expect(created.request.body.queueId).toBe(QUEUE_ID);
    created.flush({ id: CASE_ID, subject: 'Jam', queueId: QUEUE_ID, queueName: 'Support' });

    const current = caseFromServer({ id: CASE_ID, subject: 'Jam', queueId: QUEUE_ID, queueName: 'Support' });
    service.update(current, { queueId: '' }).subscribe();
    const edited = http.expectOne(r => r.method === 'PUT' && /Cases\/v1\/?$/.test(r.url));
    expect(edited.request.body.queueId).toBe('');
    edited.flush({ id: CASE_ID, subject: 'Jam', queueId: null });
  });
});
