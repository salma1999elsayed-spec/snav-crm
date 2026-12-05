import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import {
  CrmLabel, CrmLabelAssignment, LABEL_PALETTE, LabelApiService, LabelChangeOutcome, ListRowLabels, assignmentFromServer, labelsByRecord,
} from './label-api.service';

const LEAD_1 = '00000000-0000-4000-8000-0000000000a1';
const LEAD_2 = '00000000-0000-4000-8000-0000000000a2';
const HOT = '00000000-0000-4000-8000-0000000001b1';
const VIP = '00000000-0000-4000-8000-0000000001b2';

describe('LabelApiService', () => {
  let service: LabelApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(LabelApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const envelope = (data: unknown) => ({ status: 200, title: null, errors: null, data });
  const labelsRead = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('Labels/v1/all'));
  const pageRead = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('LabelAssignments/v1/page'));

  it('reads every label from the server, by name, in the colour it was made with', () => {
    let labels: CrmLabel[] = [];
    service.labels().subscribe(l => labels = l);
    labelsRead().flush(envelope({ items: [{ id: VIP, name: 'VIP', color: '#7C3AED' }, { id: HOT, name: 'Hot', color: null }] }));
    expect(labels).toEqual([
      { id: HOT, name: 'Hot', color: '#64748B' },
      { id: VIP, name: 'VIP', color: '#7C3AED' },
    ]);
  });

  it("reads a page's assignments in one request, filtered by the records' ids, and leaves out ids the server cannot read", () => {
    let rows: CrmLabelAssignment[] = [];
    service.assignmentsOf('lead', [LEAD_1, 'lead-on-device', LEAD_2]).subscribe(r => rows = r);
    const req = pageRead();
    expect(req.request.body.filters).toEqual({ LeadId: { value: `${LEAD_1},${LEAD_2}`, conOp: 3 } });
    req.flush(envelope({
      items: [
        { id: 'a1', labelId: HOT, leadId: LEAD_1 },
        // Not one of the page's: the server ignored the filter, so it is not shown.
        { id: 'a2', labelId: HOT, leadId: '00000000-0000-4000-8000-0000000000ff' },
      ],
      pageInfo: { totalItems: 2 },
    }));
    expect(rows).toEqual([{ id: 'a1', labelId: HOT, recordType: 'lead', recordId: LEAD_1, label: undefined }]);
  });

  it('answers no labels when the server has no Labels or LabelAssignments endpoint (404), but still fails on other errors', () => {
    const notFound = { status: 404, statusText: 'Not Found' };
    let labels: CrmLabel[] | undefined;
    service.labels().subscribe(l => labels = l);
    labelsRead().flush({ title: 'Not Found', status: 404 }, notFound);
    expect(labels).toEqual([]);

    let byRecord: Record<string, CrmLabel[]> | undefined;
    let failed: unknown;
    service.labelsOf('account', [LEAD_1]).subscribe({ next: r => byRecord = r, error: e => failed = e });
    labelsRead().flush({ title: 'Not Found', status: 404 }, notFound);
    pageRead().flush({ title: 'Not Found', status: 404 }, notFound);
    expect(failed).toBeUndefined();
    expect(byRecord).toEqual({ [LEAD_1]: [] });

    let error: unknown;
    service.labels().subscribe({ error: e => error = e });
    labelsRead().flush({ title: 'Labels are down' }, { status: 500, statusText: 'Server Error' });
    expect(error).toBeTruthy();
  });

  it('sends nothing for records with no server id', () => {
    let rows: CrmLabelAssignment[] | undefined;
    service.assignmentsOf('contact', ['local-1']).subscribe(r => rows = r);
    expect(rows).toEqual([]);
  });

  it("gives each record its labels, in the order they were given, from the labels and the records' assignments", () => {
    const labels = [{ id: HOT, name: 'Hot', color: '#DC2626' }, { id: VIP, name: 'VIP', color: '#7C3AED' }];
    const assignments = [
      assignmentFromServer({ id: 'a1', labelId: VIP, accountId: LEAD_1 }, 'account')!,
      assignmentFromServer({ id: 'a2', labelId: HOT, accountId: LEAD_1 }, 'account')!,
      // A label deleted since: skipped.
      assignmentFromServer({ id: 'a3', labelId: '00000000-0000-4000-8000-0000000001ff', accountId: LEAD_2 }, 'account')!,
    ];
    expect(labelsByRecord([LEAD_1, LEAD_2], labels, assignments)).toEqual({
      [LEAD_1]: [labels[1], labels[0]],
      [LEAD_2]: [],
    });
  });

  it('finds a label by name in any case, and only makes one, in the next colour, when the server has none', () => {
    let found: CrmLabel | undefined;
    service.findOrCreate(' hot ').subscribe(l => found = l);
    labelsRead().flush(envelope({ items: [{ id: HOT, name: 'Hot', color: '#DC2626' }] }));
    expect(found?.id).toBe(HOT);

    let made: CrmLabel | undefined;
    service.findOrCreate('Bundle').subscribe(l => made = l);
    labelsRead().flush(envelope({ items: [{ id: HOT, name: 'Hot', color: '#DC2626' }] }));
    const create = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Labels/v1/'));
    expect(create.request.body).toEqual({ name: 'Bundle', color: LABEL_PALETTE[1], isActive: true });
    create.flush(envelope({ id: VIP, name: 'Bundle', color: LABEL_PALETTE[1], isActive: true }));
    expect(made).toEqual({ id: VIP, name: 'Bundle', color: LABEL_PALETTE[1] });
  });

  it('assigns what a record lacks and deletes what was taken off, and reports a refusal without stopping the rest', () => {
    const current: CrmLabelAssignment[] = [
      { id: 'a-hot-1', labelId: HOT, recordType: 'opportunity', recordId: LEAD_1 },
      { id: 'a-vip-1', labelId: VIP, recordType: 'opportunity', recordId: LEAD_1 },
    ];
    let outcome: LabelChangeOutcome | undefined;
    service.saveChanges('opportunity', [LEAD_1, LEAD_2], current, [HOT], [VIP]).subscribe(o => outcome = o);

    const del = http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('LabelAssignments/v1/a-vip-1'));
    const add = http.expectOne(r => r.method === 'POST' && r.url.endsWith('LabelAssignments/v1/'));
    // LEAD_1 carries Hot already: only LEAD_2 is given it.
    expect(add.request.body).toEqual({ labelId: HOT, opportunityId: LEAD_2 });
    del.flush(envelope(null));
    add.flush({ status: 400, title: 'Converted', errors: { LeadId: ['A converted lead is read-only.'] }, data: null });

    expect(outcome).toEqual({ added: [], removed: [VIP], failures: ['A converted lead is read-only.'] });
  });

  describe('a list page\'s row labels', () => {
    it('shows a loader until the labels come, then each row\'s, and drops the last page\'s at once', () => {
      const rows = new ListRowLabels(service, 'lead');
      rows.load([LEAD_1]);
      expect(rows.loading).toBeTrue();
      labelsRead().flush(envelope({ items: [{ id: HOT, name: 'Hot', color: '#DC2626' }] }));
      pageRead().flush(envelope({ items: [{ id: 'a1', labelId: HOT, leadId: LEAD_1 }], pageInfo: { totalItems: 1 } }));
      expect(rows.loading).toBeFalse();
      expect(rows.byRecord[LEAD_1].map(l => l.name)).toEqual(['Hot']);

      rows.load([LEAD_2]);
      expect(rows.byRecord).toEqual({});
      labelsRead().flush(envelope({ items: [] }));
      pageRead().flush(envelope({ items: [], pageInfo: { totalItems: 0 } }));
      expect(rows.byRecord).toEqual({ [LEAD_2]: [] });
    });

    it('says once why the labels did not come, and shows none', () => {
      const reasons: string[] = [];
      const rows = new ListRowLabels(service, 'contact', r => reasons.push(r));
      rows.load([LEAD_1, LEAD_2]);
      labelsRead().flush({ title: 'Labels are down' }, { status: 500, statusText: 'Server Error' });
      // The assignments read is dropped with it.
      expect(pageRead().cancelled).toBeTrue();
      expect(reasons).toEqual(['Labels are down']);
      expect(rows.error).toBe('Labels are down');
      expect(rows.byRecord).toEqual({});
      expect(rows.loading).toBeFalse();
    });
  });
});
