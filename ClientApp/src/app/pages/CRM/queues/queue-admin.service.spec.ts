import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { AdminQueue, AssignmentRuleRow, AssignmentRuleService, QueueAdminService } from './queue-admin.service';

describe('QueueAdminService', () => {
  let service: QueueAdminService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(QueueAdminService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists every queue, inactive ones too, with its members, by name', () => {
    let list: AdminQueue[] | null = null;
    service.list().subscribe(l => list = l);
    http.expectOne(r => r.url.endsWith('Queues/v1/all')).flush({ status: 200, data: { items: [
      { id: 'q2', name: 'Support', isActive: false, supportedObjects: ['case'] },
      { id: 'q1', name: 'Inbound Leads', isActive: true, supportedObjects: ['lead'] },
    ] } });
    const members = http.match(r => r.url.endsWith('QueueMembers/v1/GetAll'));
    expect(members.map(m => m.request.body.queueId)).toEqual(['q2', 'q1']);
    members[0].flush({ status: 200, data: { items: [] } });
    members[1].flush({ status: 200, data: { items: [{ id: 'm1', queueId: 'q1', userId: 'u1' }] } });

    expect(list!.map(q => [q.name, q.isActive, q.members.length])).toEqual([['Inbound Leads', true, 1], ['Support', false, 0]]);
  });

  it('fails with the reason when the queues cannot be read, rather than showing none', () => {
    let message = '';
    service.list().subscribe({ error: (e: Error) => message = e.message });
    http.expectOne(r => r.url.endsWith('Queues/v1/all')).flush('', { status: 404, statusText: 'Not Found' });
    expect(message).toContain('404');
  });

  it("fails when a queue's members cannot be read", () => {
    let failed = false;
    service.list().subscribe({ error: () => failed = true });
    http.expectOne(r => r.url.endsWith('Queues/v1/all')).flush({ status: 200, data: { items: [{ id: 'q1', name: 'Support' }] } });
    http.expectOne(r => r.url.endsWith('QueueMembers/v1/GetAll')).flush('', { status: 500, statusText: 'Server Error' });
    expect(failed).toBeTrue();
  });

  it('updates a queue on the server', () => {
    let saved: AdminQueue | undefined;
    service.update('q1', { name: ' Inbound ', description: '', isActive: false, supportedObjects: ['lead', 'case'] }).subscribe(q => saved = q);
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Queues/v1/'));
    expect(req.request.body).toEqual({ id: 'q1', name: 'Inbound', description: '', isActive: false, supportedObjects: ['lead', 'case'] });
    req.flush({ status: 200, data: { id: 'q1', name: 'Inbound', isActive: false, supportedObjects: ['lead', 'case'] } });
    expect(saved).toEqual(jasmine.objectContaining({ name: 'Inbound', isActive: false }));
  });

  it("reports the server's reason when it refuses a delete, though the answer is HTTP 200", () => {
    let message = '';
    service.delete('q1').subscribe({ error: (e: Error) => message = e.message });
    http.expectOne(r => r.method === 'DELETE').flush({
      status: 400, title: 'This queue still owns leads. Move them or deactivate the queue instead.', errors: null,
    });
    expect(message).toContain('still owns leads');
  });
});

describe('AssignmentRuleService', () => {
  let service: AssignmentRuleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(AssignmentRuleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists the rules by priority', () => {
    let rules: AssignmentRuleRow[] | null = null;
    service.list().subscribe(r => rules = r);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('AssignmentRules/v1/all')).flush({ status: 200, data: { items: [
      { id: 'r2', name: 'Egypt', fieldName: 'Country', fieldValue: 'Egypt', targetQueueId: 'q2', targetQueueName: 'MEA', priority: 2, isActive: true },
      { id: 'r1', name: 'Banks', fieldName: 'Industry', fieldValue: 'Banking', targetQueueId: 'q1', targetQueueName: 'Finance', priority: 1, isActive: false },
    ] } });
    expect(rules!.map(r => [r.id, r.targetQueueName, r.isActive])).toEqual([['r1', 'Finance', false], ['r2', 'MEA', true]]);
  });

  it('saves a lead rule that compares with Equals, and reports the server\'s reason when refused', () => {
    service.create({ name: ' Banks ', fieldName: 'Industry', fieldValue: ' Banking ', targetQueueId: 'q1', priority: 1.6, isActive: true }).subscribe();
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('AssignmentRules/v1/'));
    expect(req.request.body).toEqual({
      name: 'Banks', entityType: 'Lead', fieldName: 'Industry', operator: 'Equals', fieldValue: 'Banking',
      targetQueueId: 'q1', priority: 2, isActive: true,
    });
    req.flush({ status: 200, data: { id: 'r1' } });

    let error = '';
    service.update('r1', { name: 'Banks', fieldName: 'Industry', fieldValue: '', targetQueueId: 'q1', priority: 1, isActive: true })
      .subscribe({ error: (e: Error) => error = e.message });
    http.expectOne(r => r.method === 'PUT').flush({ status: 400, data: null, errors: { FieldValue: ['\'Field Value\' must not be empty.'] } });
    expect(error).toContain('must not be empty');
  });

  it('reads no rules, without failing, when the gateway has no route yet', () => {
    let rules: AssignmentRuleRow[] | null | undefined;
    service.list().subscribe(r => rules = r);
    http.expectOne(r => r.url.endsWith('AssignmentRules/v1/all')).flush('', { status: 404, statusText: 'Not Found' });
    expect(rules).toBeNull();
  });
});
