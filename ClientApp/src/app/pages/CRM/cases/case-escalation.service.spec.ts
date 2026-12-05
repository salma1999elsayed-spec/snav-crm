import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { CaseEscalationRow, CaseEscalationService } from './case-escalation.service';

describe('CaseEscalationService', () => {
  let service: CaseEscalationService;
  let http: HttpTestingController;
  const CASE = '00000000-0000-4000-8000-0000000000ce';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(CaseEscalationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('escalates a case on the server and reports its refusal', () => {
    let row: CaseEscalationRow | null = null;
    service.escalate(CASE, 'Support Manager', 'Customer waiting 3 days').subscribe(r => row = r);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('CaseEscalations/v1/'));
    expect(req.request.body).toEqual({ caseId: CASE, escalatedTo: 'Support Manager', reason: 'Customer waiting 3 days' });
    req.flush({ status: 200, data: { id: 'e1', caseId: CASE, escalatedTo: 'Support Manager', reason: 'Customer waiting 3 days', escalatedAt: '2026-10-10T10:00:00Z' } });
    expect(row!.escalatedTo).toBe('Support Manager');

    let error: any;
    service.escalate(CASE, 'Manager', 'Again').subscribe({ error: e => error = e });
    http.expectOne(r => r.method === 'POST').flush({
      status: 400, title: 'A closed case cannot be escalated. Reopen it first.', errors: null, data: null,
    });
    expect(error.error.title).toContain('closed case');
  });

  it("reads a case's escalations from the server, newest first", () => {
    let rows: CaseEscalationRow[] = [];
    service.forCase(CASE).subscribe(r => rows = r);
    const req = http.expectOne(r => r.url.endsWith('CaseEscalations/v1/GetAll'));
    expect(req.request.body).toEqual({ caseId: CASE });
    req.flush({ status: 200, data: { items: [
      { id: 'e1', caseId: CASE, escalatedTo: 'Lead', reason: 'First', escalatedAt: '2026-10-01T10:00:00Z' },
      { id: 'e2', caseId: CASE, escalatedTo: 'Manager', reason: 'Second', escalatedAt: '2026-10-05T10:00:00Z' },
    ] } });
    expect(rows.map(r => r.escalatedTo)).toEqual(['Manager', 'Lead']);
  });

  it('fails when the escalations cannot be read, rather than showing an old copy', () => {
    let failed = false;
    service.forCase(CASE).subscribe({ error: () => failed = true });
    http.expectOne(() => true).flush('', { status: 500, statusText: 'Server Error' });
    expect(failed).toBeTrue();
  });
});
