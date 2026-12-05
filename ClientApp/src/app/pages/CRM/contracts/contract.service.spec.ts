import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';

import { Contract } from './contract.models';
import { ContractService, contractEndDate, contractReadError, contractTermMonths, isExpiringSoon } from './contract.service';

describe('Expiring Soon', () => {
  it('is an activated contract ending within 30 days, today included', () => {
    expect(isExpiringSoon({ displayStatus: 'Activated', daysToEnd: 0 })).toBeTrue();
    expect(isExpiringSoon({ displayStatus: 'Activated', daysToEnd: 30 })).toBeTrue();
    expect(isExpiringSoon({ displayStatus: 'Activated', daysToEnd: 31 })).toBeFalse();
    expect(isExpiringSoon({ displayStatus: 'Expired', daysToEnd: -1 })).toBeFalse();
    expect(isExpiringSoon({ displayStatus: 'Draft', daysToEnd: 5 })).toBeFalse();
  });
});

describe('why contracts could not be read', () => {
  it('says the gateway has no Contracts route only for a real 404 or 405', () => {
    expect(contractReadError(new HttpErrorResponse({ status: 404 }))).toBe('Contracts are not available yet: the API gateway has no Contracts route.');
    expect(contractReadError(new HttpErrorResponse({ status: 405 }))).toContain('no Contracts route');
  });

  it("gives the server's reason otherwise, a 404 inside its answer included", () => {
    expect(contractReadError({ status: 404, error: { errors: { ex: ['Not Found Record with id(1) !'] } } })).toBe('Not Found Record with id(1) !');
    expect(contractReadError(new HttpErrorResponse({ status: 500, error: { title: 'The CRM database is down.' } }))).toBe('The CRM database is down.');
    expect(contractReadError(new HttpErrorResponse({ status: 0 }))).toBe('The server could not be reached. Try again.');
  });
});

describe('ContractService (server first)', () => {
  let http: HttpTestingController;
  let service: ContractService;
  const ACCOUNT = '00000000-0000-4000-8000-0000000000c1';
  const ID = '00000000-0000-4000-8000-0000000000d1';
  const OTHER = '00000000-0000-4000-8000-0000000000d2';
  const OPP = '00000000-0000-4000-8000-0000000000e1';
  const input = (over: any = {}) => ({
    accountId: ACCOUNT, accountName: 'Acme', startDate: '2026-01-15', termMonths: 12, contractValue: 5000, ...over,
  });
  const serverRow = (over: any = {}) => ({
    id: ID, contractNumber: 'CT-00007', accountId: ACCOUNT, accountName: 'Acme', status: 'Draft',
    startDate: '2026-01-15T00:00:00Z', endDate: '2027-01-14T00:00:00Z', contractValue: 5000, renewalTerms: '',
    description: 'Support', createdAt: '2026-01-10T09:00:00Z', ...over,
  });
  const pageRequest = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Contracts/v1/page'));
  /** Contracts/page answers with these rows. */
  const answerPage = (rows: any[], total = rows.length) => {
    const req = pageRequest();
    req.flush({ status: 200, data: { items: rows, pageInfo: { totalItems: total } } });
    return req;
  };
  /** Reads an account's contracts, the server answering with these rows. */
  const loadAccount = (rows: any[]) => {
    let list: Contract[] = [];
    service.listForAccount(ACCOUNT).subscribe(l => list = l);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Contracts/v1/GetAll')).flush({ status: 200, data: { items: rows } });
    return list;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ContractService);
  });

  afterEach(() => { http.verify(); });

  it('ends a contract the day before its term is up, and reads the term back from the dates', () => {
    expect(contractEndDate('2026-01-15', 12)).toBe('2027-01-14');
    expect(contractEndDate('2026-01-31', 1)).toBe('2026-03-02');
    expect(contractTermMonths('2026-01-15', '2027-01-14')).toBe(12);
    expect(contractTermMonths('2026-01-31', '2026-03-02')).toBe(1);
    expect(contractTermMonths('2026-01-15', '2026-02-14')).toBe(1);
  });

  it('asks the server for one page, with its search and filters, and shows what it sent', () => {
    let page: { items: Contract[]; total: number } | undefined;
    service.page(2, 25, { search: ' acme ', filters: { Status: 'Draft', AccountId: ACCOUNT } }).subscribe(p => page = p);
    const req = answerPage([serverRow()], 31);
    expect(req.request.body).toEqual({
      pageIndex: 2, pageSize: 25, search: 'acme', orders: {},
      filters: { Status: { value: 'Draft', conOp: 0 }, AccountId: { value: ACCOUNT, conOp: 0 } },
    });
    expect(page!.total).toBe(31);
    expect(page!.items.map(c => [c.contractNumber, c.accountName, c.status, c.startDate, c.endDate, c.termMonths, c.description]))
      .toEqual([['CT-00007', 'Acme', 'Draft', '2026-01-15', '2027-01-14', 12, 'Support']]);
  });

  it('counts on the server, without reading the rows', () => {
    let count = -1;
    service.count({ filters: { Status: 'Draft' } }).subscribe(n => count = n);
    answerPage([], 12);
    expect(count).toBe(12);
  });

  it('reads one contract as a page filtered by its id, from the server every time', () => {
    const statuses: string[] = [];
    service.getById(ID).subscribe(c => statuses.push(c!.status));
    const req = answerPage([serverRow()]);
    expect(req.request.body.filters).toEqual({ Id: { value: ID, conOp: 3 } });

    // Nothing older stands in for what the server holds now.
    service.getById(ID).subscribe(c => statuses.push(c!.status));
    expect(statuses).toEqual(['Draft']);
    answerPage([serverRow({ status: 'Activated' })]);
    expect(statuses).toEqual(['Draft', 'Activated']);
  });

  it('finds the contract whatever the case of the id, and answers null when the server has none', () => {
    let contract: Contract | null | undefined;
    service.getById(ID.toUpperCase()).subscribe(c => contract = c);
    answerPage([serverRow()]);
    expect(contract?.id).toBe(ID);

    service.getById(ID).subscribe(c => contract = c);
    answerPage([]);
    expect(contract).toBeNull();

    contract = undefined;
    service.getById('not-a-record').subscribe(c => contract = c);
    expect(contract).toBeNull();
  });

  it('passes a failed read on, for the page to say why, instead of saying there is no such contract', () => {
    let failed: any;
    let found: unknown = 'none yet';
    service.getById(ID).subscribe({ next: c => found = c, error: e => failed = e });
    pageRequest().flush({ title: 'The CRM database is down.' }, { status: 500, statusText: 'Server Error' });
    expect(found).toBe('none yet');
    expect(contractReadError(failed)).toBe('The CRM database is down.');
  });

  it('reads an account\'s contracts for that account only, newest first', () => {
    let list: Contract[] = [];
    service.listForAccount(ACCOUNT).subscribe(l => list = l);
    const req = http.expectOne(r => r.url.endsWith('/Contracts/v1/GetAll'));
    expect(req.request.body).toEqual({ accountId: ACCOUNT });
    req.flush({ status: 200, data: { items: [serverRow(), serverRow({ id: OTHER, createdAt: '2026-03-10T09:00:00Z' })] } });
    expect(list.map(c => c.id)).toEqual([OTHER, ID]);
  });

  it('passes a failed read of an account\'s contracts on: it is never an empty list', () => {
    let list: Contract[] | undefined;
    let failed: any;
    service.listForAccount(ACCOUNT).subscribe({ next: l => list = l, error: e => failed = e });
    http.expectOne(r => r.url.endsWith('/Contracts/v1/GetAll')).flush({ title: 'The CRM database is down.' }, { status: 500, statusText: 'Server Error' });
    expect(list).toBeUndefined();
    expect(contractReadError(failed)).toBe('The CRM database is down.');
  });

  it('offers an order only the contracts the server still lists for the account', () => {
    const today = new Date().toISOString().slice(0, 10);
    const inForce = (id: string) => serverRow({ id, status: 'Activated', startDate: '2020-01-01T00:00:00Z', endDate: '2099-01-01T00:00:00Z' });
    loadAccount([inForce(ID), inForce(OTHER)]);
    expect(service.contractsForOrder(ACCOUNT, today).map(c => c.id).sort()).toEqual([ID, OTHER]);
    loadAccount([inForce(OTHER)]);
    expect(service.contractsForOrder(ACCOUNT, today).map(c => c.id)).toEqual([OTHER]);
    expect(service.getSnapshot(ID)).toBeNull();
  });

  it('names a contract\'s deal by reading it by id', () => {
    let name = '';
    service.opportunityName(OPP).subscribe(n => name = n);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Opportunitys/v1/page'));
    expect(req.request.body.filters).toEqual({ Id: { value: OPP, conOp: 3 } });
    req.flush({ status: 200, data: { items: [{ id: OPP, description: 'Veynor Renewal' }], pageInfo: { totalItems: 1 } } });
    expect(name).toBe('Veynor Renewal');
  });

  it('creates a Draft on the server, numbered by it', () => {
    let created: Contract | null = null;
    service.create(input({ description: ' Support ' })).subscribe(c => created = c);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Contracts/v1/'));
    expect(req.request.body).toEqual({
      accountId: ACCOUNT, startDate: '2026-01-15T00:00:00.000Z', endDate: '2027-01-14T00:00:00.000Z',
      status: 'Draft', renewalTerms: '', contractValue: 5000, description: 'Support',
    });
    expect(service.getSnapshot(ID)).toBeNull();
    req.flush({ status: 200, data: serverRow() });
    expect(created!.contractNumber).toBe('CT-00007');
    expect(service.getSnapshot(ID)?.contractNumber).toBe('CT-00007');
  });

  it('says the contract was not saved when the server answers without one', () => {
    let message = '';
    service.create(input()).subscribe({ error: e => message = e.message });
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Contracts/v1/')).flush({ status: 200, data: null });
    expect(message).toContain('did not save the contract');
    expect(service.getSnapshot(ID)).toBeNull();
  });

  it('refuses a contract without an account, a server account or a sensible term, before asking the server', () => {
    const refused = (over: any) => { let message = ''; service.create(input(over)).subscribe({ error: e => message = e.message }); return message; };
    expect(refused({ accountId: '' })).toContain('Choose the account');
    expect(refused({ accountId: 'acc-1' })).toContain('not on the server');
    expect(refused({ termMonths: 0 })).toContain('whole number of months');
    expect(refused({ termMonths: 1.5 })).toContain('whole number of months');
  });

  it('changes the status from what the server holds now, and answers with what it saved', () => {
    let saved: Contract | null = null;
    service.changeStatus(ID, 'Activated').subscribe(c => saved = c);
    answerPage([serverRow({ description: 'Changed elsewhere' })]);
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/Contracts/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({ id: ID, status: 'Activated', description: 'Changed elsewhere' }));
    req.flush({ status: 200, data: serverRow({ status: 'Activated', activatedDate: '2026-01-16T08:00:00Z' }) });
    expect(saved!.status).toBe('Activated');
    expect(saved!.history.map(h => h.action)).toEqual(['Created', 'Activated']);
  });

  it('refuses a move the contract cannot make as the server holds it, without saving', () => {
    let message = '';
    service.changeStatus(ID, 'Terminated').subscribe({ error: e => message = e.message });
    answerPage([serverRow()]);
    expect(message).toContain('can only move to');

    service.changeStatus(ID, 'Activated').subscribe({ error: e => message = e.message });
    answerPage([serverRow({ status: 'Terminated' })]);
    expect(message).toContain('is final');
  });

  it('says a contract that is gone no longer exists, for a status change, an edit and a delete', () => {
    const messages: string[] = [];
    const writes: Observable<unknown>[] = [service.changeStatus(ID, 'Activated'), service.update(ID, input()), service.delete(ID)];
    writes.forEach(write$ => {
      write$.subscribe({ error: e => messages.push(e.message) });
      answerPage([]);
    });
    expect(messages).toEqual(Array(3).fill('That contract no longer exists.'));
  });

  it('passes a failed read before a write on, and writes nothing', () => {
    let failed: any;
    service.changeStatus(ID, 'Activated').subscribe({ error: e => failed = e });
    pageRequest().flush({ title: 'The CRM database is down.' }, { status: 500, statusText: 'Server Error' });
    expect(contractReadError(failed)).toBe('The CRM database is down.');
  });

  it('shows the server\'s reason when it refuses a change', () => {
    let failed: any;
    service.changeStatus(ID, 'Activated').subscribe({ error: e => failed = e });
    answerPage([serverRow()]);
    http.expectOne(r => r.method === 'PUT').flush({ status: 409, title: 'Conflict', errors: { ex: ['A Terminated contract is final.'] }, data: null });
    expect(contractReadError(failed)).toBe('A Terminated contract is final.');
  });

  it('saves an edit over what the server holds now, and refuses one once activated', () => {
    let saved: Contract | null = null;
    service.update(ID, input({ termMonths: 6, description: ' New ' })).subscribe(c => saved = c);
    answerPage([serverRow({ status: 'In Approval Process' })]);
    const req = http.expectOne(r => r.method === 'PUT');
    expect(req.request.body).toEqual(jasmine.objectContaining({
      id: ID, status: 'In Approval Process', endDate: '2026-07-14T00:00:00.000Z', description: 'New',
    }));
    req.flush({ status: 200, data: serverRow({ status: 'In Approval Process', description: 'New' }) });
    expect(saved!.description).toBe('New');

    let message = '';
    service.update(ID, input()).subscribe({ error: e => message = e.message });
    answerPage([serverRow({ status: 'Activated' })]);
    expect(message).toContain('cannot be edited');
  });

  it('deletes only a Draft, on the server', () => {
    let message = '';
    service.delete(OTHER).subscribe({ error: e => message = e.message });
    answerPage([serverRow({ id: OTHER, status: 'Activated' })]);
    expect(message).toContain('Only a Draft');

    let done = false;
    service.delete(ID).subscribe(() => done = true);
    answerPage([serverRow()]);
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('/Contracts/v1/' + ID)).flush({ status: 200 });
    expect(done).toBeTrue();
    expect(service.getSnapshot(ID)).toBeNull();
  });

  it('shows an activated contract past its end date as Expired', () => {
    const [contract] = loadAccount([serverRow({ status: 'Activated', startDate: '2020-01-01T00:00:00Z', endDate: '2020-12-31T00:00:00Z' })]);
    expect(contract.displayStatus).toBe('Expired');
    expect(contract.status).toBe('Activated');
  });
});
