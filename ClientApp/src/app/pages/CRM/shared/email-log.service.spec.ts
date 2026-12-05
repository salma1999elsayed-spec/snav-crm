import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { EMAIL_SERVICE_UNAVAILABLE, EmailLogService, LoggedEmail, mailtoLink, mergeServerEmails } from './email-log.service';

describe('EmailLogService', () => {
  let service: EmailLogService;
  let http: HttpTestingController;
  const CONTACT = '00000000-0000-4000-8000-0000000000c3';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(EmailLogService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('records an email on the server against the records that are there', () => {
    let recordedAs: string | null | undefined;
    service.log({ subject: 'Proposal', body: '<p>Hi</p>', to: 'sara@acme.test', contactId: CONTACT, accountId: 'acc-local-1' })
      .subscribe(id => recordedAs = id);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('EmailMessages/v1/'));
    expect(req.request.body).toEqual({
      subject: 'Proposal', body: '<p>Hi</p>', toAddress: 'sara@acme.test', ccAddress: '',
      leadId: '', contactId: CONTACT, accountId: '', opportunityId: '',
    });
    req.flush({ status: 200, data: { id: 'm1' } });
    // The server's id comes back, so a later follow-up can point at this email.
    expect(recordedAs).toBe('m1');
  });

  it('sends the activity the email follows up on', () => {
    const parent = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    service.log({ subject: 'Re: demo', to: 'sara@acme.test', contactId: CONTACT, parentTaskId: parent });
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('EmailMessages/v1/'));
    expect(req.request.body.parentTaskId).toBe(parent);
    req.flush({ status: 200, data: { id: 'm2' } });
  });

  it('sends nothing for a record without a server id', () => {
    service.log({ subject: 'Hello', to: 'a@b.test', leadId: 'lead-local-1' });
    http.expectNone(() => true);
  });

  it('lists the record\'s emails from the server', () => {
    let emails: LoggedEmail[] = [];
    service.forRecord({ contactId: CONTACT }).subscribe(e => emails = e);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('EmailMessages/v1/GetAll'));
    expect(req.request.body).toEqual({ contactId: CONTACT });
    req.flush({ status: 200, data: { items: [{
      id: 'm1', subject: 'Proposal', body: '<p>Hi</p>', fromAddress: 'rep@acme.test', toAddress: 'sara@acme.test',
      sentDateTime: '2026-10-11T09:00:00Z',
    }] } });
    expect(emails.map(e => [e.id, e.subject, e.from, e.to, e.sentAt])).toEqual([
      ['m1', 'Proposal', 'rep@acme.test', 'sara@acme.test', '2026-10-11T09:00:00.000Z'],
    ]);
  });

  it('lists nothing, without a call, for a record without a server id, and nothing when the server fails', () => {
    let emails: LoggedEmail[] | null = null;
    service.forRecord({ leadId: 'lead-local-1' }).subscribe(e => emails = e);
    http.expectNone(() => true);
    expect(emails!).toEqual([]);

    service.forRecord({ accountId: CONTACT }).subscribe(e => emails = e);
    http.expectOne(r => r.url.endsWith('EmailMessages/v1/GetAll')).flush({ status: 500, errors: {} });
    expect(emails!).toEqual([]);
  });

  it('adds only the server emails the page does not show already', () => {
    const page = [{ id: 'a1', type: 'email', subject: 'Proposal', date: new Date('2026-10-11T09:01:00Z') }];
    const server: LoggedEmail[] = [
      { id: 'm1', subject: 'proposal ', body: '', from: '', to: '', cc: '', sentAt: '2026-10-11T09:00:00.000Z', parentTaskId: null },
      { id: 'm2', subject: 'Follow-up', body: '', from: '', to: '', cc: '', sentAt: '2026-10-10T09:00:00.000Z', parentTaskId: null },
    ];
    const merged = mergeServerEmails(page, server, e => ({ id: e.id, type: 'email', subject: e.subject, date: new Date(e.sentAt) }));
    expect(merged.map(a => a.subject)).toEqual(['Proposal', 'Follow-up']);
  });

  it('builds a mailto link with the rich-text body as plain text', () => {
    const link = mailtoLink({ to: 'sara@acme.test', subject: 'Q3 plan', body: '<p>Line one</p><p>Line &amp; two</p>', cc: 'boss@acme.test' });
    expect(link).toBe('mailto:sara%40acme.test?subject=Q3%20plan&body=Line%20one%0ALine%20%26%20two&cc=boss%40acme.test');
  });
});

describe('EmailLogService, server first', () => {
  const LEAD = '00000000-0000-4000-8000-00000000000a';
  let service: EmailLogService;
  let http: HttpTestingController;
  let opened: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(EmailLogService);
    http = TestBed.inject(HttpTestingController);
    opened = [];
    service.openMailApp = url => opened.push(url);
  });

  it('opens the mail app only once the server has recorded the email', () => {
    let id: string | null | undefined;
    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe(v => id = v);
    expect(opened).toEqual([]);
    const req = http.expectOne(r => r.url.includes('EmailMessages'));
    expect(req.request.body.leadId).toBe(LEAD);
    req.flush({ status: 200, data: { id: '00000000-0000-4000-8000-0000000000e9' } });
    expect(id).toBe('00000000-0000-4000-8000-0000000000e9');
    expect(opened).toEqual(['mailto:a@b.co']);
  });

  it('opens nothing and says why when the server refuses it, inside the envelope or not', () => {
    let id: string | null | undefined;
    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe(v => id = v);
    http.expectOne(r => r.url.includes('EmailMessages'))
      .flush({ status: 400, data: null, title: 'Bad request', errors: { ToAddress: ['To is not valid.'] } });
    expect(id).toBeNull();
    expect(service.lastFailure).toBe('To is not valid.');
    expect(opened).toEqual([]);

    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe(v => id = v);
    http.expectOne(r => r.url.includes('EmailMessages')).flush('', { status: 404, statusText: 'Not Found' });
    expect(id).toBeNull();
    expect(opened).toEqual([]);
  });

  it('says the email service is unavailable, not "404: Not Found", when the gateway has no route to it', () => {
    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe();
    http.expectOne(r => r.url.includes('EmailMessages')).flush('', { status: 404, statusText: 'Not Found' });
    expect(service.lastFailure).toBe(EMAIL_SERVICE_UNAVAILABLE);
    expect(service.lastFailure).not.toContain('404');

    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe();
    http.expectOne(r => r.url.includes('EmailMessages')).flush({ status: 404, data: null, title: 'Not Found' });
    expect(service.lastFailure).toBe(EMAIL_SERVICE_UNAVAILABLE);

    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: LEAD }, 'mailto:a@b.co').subscribe();
    http.expectOne(r => r.url.includes('EmailMessages')).flush('', { status: 503, statusText: 'Service Unavailable' });
    expect(service.lastFailure).toBe(EMAIL_SERVICE_UNAVAILABLE);
    expect(opened).toEqual([]);
  });

  it('records nothing for a record that is not on the server', () => {
    let id: string | null | undefined;
    service.recordAndOpen({ subject: 'Quote', to: 'a@b.co', leadId: 'lead-1' }, 'mailto:a@b.co').subscribe(v => id = v);
    http.expectNone(r => r.url.includes('EmailMessages'));
    expect(id).toBeNull();
    expect(service.lastFailure).toContain('not on the server');
  });
});
