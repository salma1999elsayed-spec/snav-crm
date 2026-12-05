import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LeadEditOutcome, LeadsService } from './leads.service';

const LEAD_ID = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const OWNER_ID = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const CURRENCY_ID = 'e15a1e12-865a-42a6-ca0d-08dd46a65363';

/** The lead as GET Leads/v1/{id} returns it: an unset source as Guid.Empty, the owner as a lookup. */
const serverLead = {
  id: LEAD_ID, code: 'L-0001', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor',
  email: 'mary@veynor.example', phone: '0501234567',
  leadSourceId: '00000000-0000-0000-0000-000000000000', assignTo: { id: OWNER_ID, text: 'Admin' },
};

/** The Edit Lead form after the user's changes, with the list-only fields it carries. */
const editedForm = {
  id: LEAD_ID, status: 'Contacted', firstName: 'Mary Ann', lastName: 'Buyer', company: 'Veynor Ltd',
  email: 'mary@veynor.example', phone: '0509999999', owner: 'Admin', createdBy: 'Admin', createdDate: '2026-05-03',
  currency: CURRENCY_ID,
};

describe('A lead\'s Description', () => {
  let service: LeadsService;
  let http: HttpTestingController;
  /** The name line the server built when the lead was made, and the Description the user wrote. */
  const onServer = { ...serverLead, description: 'Mary Buyer', note: 'Met at the expo' };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LeadsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** The PUT of an edit made on the lead as the page read it. */
  const edited = (change: Record<string, unknown>) => {
    service.saveLeadEdit(LEAD_ID, { ...service.fromLeadDto(onServer), ...change }).subscribe();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/Leads/v1/${LEAD_ID}`)).flush(onServer);
    const req = http.expectOne(r => r.method === 'PUT');
    const body = req.request.body;
    req.flush({});
    return body;
  };

  it('reads the note as the Description, and keeps the name line apart from it', () => {
    expect(service.fromLeadDto(onServer)).toEqual(jasmine.objectContaining({ desc: 'Met at the expo', description: 'Mary Buyer' }));
    expect(service.fromLeadDto({ ...onServer, note: null }).desc).toBe('');
  });

  it('sends what a new lead\'s form holds as the note, with its name as the description', () => {
    service.add(service.toLeadDto({ firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', desc: 'Met at the expo', note: '' })).subscribe();
    const req = http.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual(jasmine.objectContaining({ note: 'Met at the expo', description: 'Mary Buyer' }));
    req.flush({});
  });

  it('sends an edited Description as the note, and leaves the name line alone', () => {
    const body = edited({ desc: 'Wants a demo' });
    expect(body.note).toBe('Wants a demo');
    expect(body.description).toBe('Mary Buyer');
  });

  it('clears the note when the box is cleared', () => {
    const body = edited({ desc: '' });
    expect('note' in body).toBeFalse();
    expect(body.clearedFields).toEqual(['note']);
    expect(body.description).toBe('Mary Buyer');
  });

  it('keeps the note when an edit does not touch the Description', () => {
    const body = edited({ phone: '0509999999' });
    expect(body.note).toBe('Met at the expo');
    expect(body.clearedFields).toBeUndefined();
    expect(body.description).toBe('Mary Buyer');
  });

  it('keeps the note when a caller has no Description box at all', () => {
    service.saveLeadEdit(LEAD_ID, { firstName: 'Mary', lastName: 'Buyer', company: 'Veynor' }).subscribe();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/Leads/v1/${LEAD_ID}`)).flush(onServer);
    const req = http.expectOne(r => r.method === 'PUT');
    expect(req.request.body.note).toBe('Met at the expo');
    req.flush({});
  });
});

describe('LeadsService.saveLeadEdit', () => {
  let service: LeadsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LeadsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const save = () => {
    const out: { outcome?: LeadEditOutcome; error?: any } = {};
    service.saveLeadEdit(LEAD_ID, editedForm).subscribe({ next: o => out.outcome = o, error: e => out.error = e });
    // Flat, not wrapped in { data: ... } — confirmed live against the BFF.
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/Leads/v1/${LEAD_ID}`))
      .flush(serverLead);
    return out;
  };
  const put = () => http.expectOne(r => r.method === 'PUT');

  it('PUTs to Leads/v1 with the id in the body and exactly the UpdateLeadRequest fields', () => {
    const out = save();
    const request = put();

    expect(request.request.url).toMatch(/\/CRM\/Leads\/v1\/?$/);
    expect(request.request.body).toEqual({
      id: LEAD_ID,
      code: 'L-0001',
      description: 'Mary Ann Buyer',
      firstName: 'Mary Ann',
      lastName: 'Buyer',
      company: 'Veynor Ltd',
      email: 'mary@veynor.example',
      phone: '0509999999',
      currencyId: CURRENCY_ID,
      // The form holds the owner's name; the server's owner id is kept.
      assignTo: OWNER_ID,
    });
    request.flush({});

    expect(out.outcome).toEqual({ saved: 'server' });
  });

  it("passes the server's refusal on with its reason, and keeps nothing of the edit", () => {
    const out = save();
    put().flush(
      { title: 'One or more validation errors occurred.', errors: { currencyId: [`Currency '${CURRENCY_ID}' does not exist.`] } },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(out.outcome).toBeUndefined();
    expect(out.error?.status).toBe(400);
    expect(JSON.stringify(out.error.error)).toContain('does not exist');
    // The list shows the server's lead, not the refused edit.
    expect(service.fromLeadDto(serverLead)).toEqual(jasmine.objectContaining({ firstName: 'Mary', company: 'Veynor', phone: '0501234567' }));
    expect('hasLocalEdit' in service.fromLeadDto(serverLead)).toBeFalse();
  });

  it('fails the edit when the server fails with a 500, and sends nothing later', () => {
    const out = save();
    put().flush({ title: 'Internal Server Error' }, { status: 500, statusText: 'Internal Server Error' });

    expect(out.outcome).toBeUndefined();
    expect(out.error?.status).toBe(500);
    // Nothing waits on the device to be sent again.
    service.getById(LEAD_ID).subscribe();
    http.expectOne(r => r.method === 'GET').flush(serverLead);
    http.expectNone(r => r.method === 'PUT');
  });

  it('fails the edit when the server cannot be reached', () => {
    const out: { outcome?: LeadEditOutcome; error?: any } = {};
    service.saveLeadEdit(LEAD_ID, editedForm).subscribe({ next: o => out.outcome = o, error: e => out.error = e });
    http.expectOne(r => r.method === 'GET').error(new ProgressEvent('error'));

    expect(out.outcome).toBeUndefined();
    expect(out.error?.status).toBe(0);
    http.expectNone(r => r.method === 'PUT');
  });

  it('passes on an error the device cannot fix, such as a lead that no longer exists', () => {
    const out: { outcome?: LeadEditOutcome; error?: any } = {};
    service.saveLeadEdit(LEAD_ID, editedForm).subscribe({ next: o => out.outcome = o, error: e => out.error = e });
    http.expectOne(r => r.method === 'GET').flush({ title: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    expect(out.outcome).toBeUndefined();
    expect(out.error?.status).toBe(404);
  });
});
