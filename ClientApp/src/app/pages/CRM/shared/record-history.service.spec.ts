import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { RecordHistoryService, ServerHistoryRow, accountHistoryFromServer, stageHistoryFromServer, unionHistory } from './record-history.service';

const OPP = '11111111-1111-1111-1111-111111111111';
const row = (field: string, oldValue: string | null, newValue: string, at: string): ServerHistoryRow =>
  ({ id: at, field, oldValue, newValue, changedBy: 'Salma', changedAt: new Date(at) });

describe('RecordHistoryService', () => {
  let service: RecordHistoryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(RecordHistoryService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads a record\'s history, newest first', () => {
    let rows: ServerHistoryRow[] = [];
    service.forRecord('Opportunity', OPP).subscribe(r => rows = r);
    const req = http.expectOne(r => r.url.endsWith('RecordHistories/v1/GetAll'));
    expect(req.request.body).toEqual({ entityName: 'Opportunity', recordId: OPP });
    req.flush({ status: 200, errors: {}, data: { items: [
      { id: 'a', field: 'Stage', newValue: 'Prospecting', changedAt: '2030-01-01T00:00:00Z' },
      { id: 'b', field: 'Stage', oldValue: 'Prospecting', newValue: 'Propose', changedAt: '2030-01-05T00:00:00Z' },
    ] } });
    expect(rows.map(r => r.id)).toEqual(['b', 'a']);
  });

  it('fails with the server\'s answer, and refuses a record the server does not hold without a call', () => {
    let error: any;
    service.forRecord('Account', 'local-1').subscribe({ error: e => error = e });
    expect(error?.message).toMatch(/not on the server/);

    error = undefined;
    service.forRecord('Account', OPP).subscribe({ error: e => error = e });
    http.expectOne(() => true).flush('down', { status: 503, statusText: 'Unavailable' });
    expect(error?.status).toBe(503);
  });
});

describe('history from the server', () => {
  it('counts the days in each previous stage, newest first', () => {
    const history = stageHistoryFromServer(OPP, [
      row('Amount', '1', '2', '2030-01-05T00:00:00Z'),
      row('Stage', null, 'Prospecting', '2030-01-01T00:00:00Z'),
      row('Stage', 'Prospecting', 'Propose', '2030-01-11T00:00:00Z'),
    ]);
    expect(history.map(h => h.toStage)).toEqual(['Propose', 'Qualify']);
    expect(history[0].daysInPreviousStage).toBe(10);
    expect(history[1].daysInPreviousStage).toBeNull();
    expect(history[0].id).toBe('srv-2030-01-11T00:00:00Z');
  });

  it('names the stages as the stage path does, whatever the tenant calls them', () => {
    const history = stageHistoryFromServer(OPP, [
      row('Stage', null, 'Prospecting', '2030-01-01T00:00:00Z'),
      row('Stage', 'Prospecting', 'Value Proposition', '2030-01-02T00:00:00Z'),
      row('Stage', 'Value Proposition', 'Proposal/Price Quote', '2030-01-03T00:00:00Z'),
      row('Stage', 'Proposal/Price Quote', 'Negotiation/Review', '2030-01-04T00:00:00Z'),
      row('Stage', 'Negotiation/Review', 'Closed Won', '2030-01-05T00:00:00Z'),
    ]);
    expect(history.map(h => [h.fromStage, h.toStage])).toEqual([
      ['Negotiate', 'Closed Won'],
      ['Propose', 'Negotiate'],
      ['Meet & Present', 'Propose'],
      ['Qualify', 'Meet & Present'],
      [null, 'Qualify'],
    ]);
  });

  it('shows an account\'s field changes with who made them, newest first', () => {
    const history = accountHistoryFromServer(OPP, [
      row('Phone', null, '0100', '2030-03-01T00:00:00Z'),
      row('Type', 'Prospect', 'Customer', '2030-04-01T00:00:00Z'),
    ]);
    expect(history.map(h => h.field)).toEqual(['Type', 'Phone']);
    expect(history[0]).toEqual(jasmine.objectContaining({ action: 'Type changed', detail: 'Prospect → Customer · by Salma' }));
  });

  it('lists a change both sources carry once', () => {
    const a = [row('Phone', null, '0100', '2030-03-01T00:00:00Z')];
    expect(unionHistory(a, [...a, row('Fax', null, '1', '2030-03-02T00:00:00Z')]).map(r => r.field)).toEqual(['Fax', 'Phone']);
  });
});
