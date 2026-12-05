import { TestBed } from '@angular/core/testing';
import { map, of, throwError } from 'rxjs';
import { CrmPageApi } from '../server-paging';

import { OwnerChangeService } from './owner-change.service';

const ACC = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ACC = 'abababab-abab-4bab-8bab-abababababab';
const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const COLLEAGUE = '33333333-3333-4333-8333-333333333333';
const opp = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const contact = (n: number) => `c000000${n}-0000-4000-8000-000000000000`;

describe('OwnerChangeService', () => {
  let api: { update: jasmine.Spy; getById: jasmine.Spy };
  let opportunities: { LoadDate: jasmine.Spy; getOpportunityStagesLookup: jasmine.Spy };
  let contacts: { LoadDate: jasmine.Spy; toView: (c: any) => any };
  let service: OwnerChangeService;
  const newOwner = { id: NEW, name: 'Sara Ali' };

  beforeEach(() => {
    // The record read back after the update: no owner field unless a test gives one.
    api = { update: jasmine.createSpy('update').and.returnValue(of({ data: {} })), getById: jasmine.createSpy('getById').and.returnValue(of({})) };
    opportunities = {
      LoadDate: jasmine.createSpy('opps').and.returnValue(of({ Data: [
        // As the list sends them: the stage's id, not its name.
        { id: opp(1), accountId: ACC, assignTo: OLD, opportunityStageId: 's-qualify' },
        { id: opp(2), accountId: ACC, assignTo: OLD, opportunityStageId: 's-won' },
        { id: opp(3), accountId: ACC, assignTo: COLLEAGUE, opportunityStageId: 's-propose' },
        { id: opp(4), accountId: ACC, assignTo: '', opportunityStageId: 's-negotiate' },
        { id: opp(5), accountId: OTHER_ACC, assignTo: OLD, opportunityStageId: 's-qualify' },
        { id: opp(6), accountId: ACC, assignTo: OLD, opportunityStageId: 's-unknown' },
        { id: opp(7), accountId: ACC, assignTo: { id: OLD, text: 'Old Owner' }, opportunityStageId: 's-lost' },
      ] })),
      getOpportunityStagesLookup: jasmine.createSpy('stages').and.returnValue(of([
        { id: 's-qualify', text: 'Qualification' }, { id: 's-propose', text: 'Propose' },
        { id: 's-negotiate', text: 'Negotiation' }, { id: 's-won', text: 'Closed Won' },
        { id: 's-lost', text: 'Closed Lost' },
      ])),
    };
    contacts = {
      LoadDate: jasmine.createSpy('contacts').and.returnValue(of({ Data: [
        { id: contact(1), accountId: ACC, owner: OLD },
        { id: contact(2), accountId: ACC, owner: COLLEAGUE },
        { id: contact(3), accountId: OTHER_ACC, owner: OLD },
      ] })),
      toView: (c: any) => c,
    };
    // The transfers read the accounts' opportunities and contacts as server pages (CrmPageApi);
    // the pages here answer with what the two services' spies hold.
    const asPage = (res: any) => ({ items: res?.Data || [], total: (res?.Data || []).length });
    const pageApi = {
      page: (entity: string) => (entity === 'Opportunitys' ? opportunities.LoadDate() : contacts.LoadDate()).pipe(map(asPage)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: CrmPageApi, useValue: pageApi }] });
    service = TestBed.runInInjectionContext(() => new OwnerChangeService(api as any, opportunities as any, contacts as any));
  });

  it('sends only the owner field of each record, the lead\'s being assignTo', () => {
    let result: any;
    service.changeOwner('lead', [{ id: 'l1', name: 'Malak', ownerId: OLD }], newOwner).subscribe(r => result = r);
    expect(api.update).toHaveBeenCalledOnceWith('Leads', 'l1', { assignTo: NEW });
    expect(result.changed).toEqual(['l1']);
  });

  it('uses each record\'s own owner field', () => {
    service.changeOwner('account', [{ id: ACC, name: 'M&M' }], newOwner).subscribe();
    service.changeOwner('contact', [{ id: contact(1), name: 'Sara' }], newOwner).subscribe();
    service.changeOwner('opportunity', [{ id: opp(1), name: 'Deal' }], newOwner).subscribe();
    expect(api.update.calls.allArgs()).toEqual([
      ['Accounts', ACC, { ownerName: NEW }],
      ['Contacts', contact(1), { owner: NEW }],
      ['Opportunitys', opp(1), { assignTo: NEW }],
    ]);
  });

  it('counts a contact changed only once the server, read back, has the new owner', () => {
    let result: any;
    api.getById.and.returnValue(of({ id: contact(1), owner: NEW.toUpperCase() }));
    service.changeOwner('contact', [{ id: contact(1), name: 'Sara', ownerId: OLD }], newOwner).subscribe(r => result = r);
    expect(api.getById).toHaveBeenCalledOnceWith('Contacts', contact(1));
    expect(result.changed).toEqual([contact(1)]);
    expect(result.failed).toEqual([]);
  });

  it('fails the change, saying so, when the server answers the update but still has the previous owner', () => {
    let result: any;
    api.getById.and.returnValue(of({ id: contact(1), owner: OLD }));
    service.changeOwner('contact', [{ id: contact(1), name: 'Sara', ownerId: OLD }], newOwner).subscribe(r => result = r);
    expect(result.changed).toEqual([]);
    expect(result.failed).toEqual([{ id: contact(1), name: 'Sara', reason: jasmine.stringContaining('still has the previous owner') }]);
  });

  it('fails a change the server never received', () => {
    let result: any;
    api.update.and.returnValue(throwError(() => ({ status: 0 })));
    service.changeOwner('contact', [{ id: contact(1), name: 'Sara', ownerId: OLD }], newOwner).subscribe(r => result = r);
    expect(api.getById).not.toHaveBeenCalled();
    expect(result.changed).toEqual([]);
    expect(result.failed).toEqual([{ id: contact(1), name: 'Sara', reason: 'The server did not take the change.' }]);
  });

  it('leaves a converted lead alone, and does not send what would not change', () => {
    let result: any;
    service.changeOwner('lead', [
      { id: 'l1', name: 'Converted', ownerId: OLD, readOnly: true },
      { id: 'l2', name: 'Already hers', ownerId: NEW },
    ], newOwner).subscribe(r => result = r);
    expect(api.update).not.toHaveBeenCalled();
    expect(result.skipped.map((r: any) => r.id)).toEqual(['l1']);
    expect(result.changed).toEqual(['l2']);
  });

  it('reports each failure with the server\'s reason and keeps going', () => {
    api.update.and.callFake((_e: string, id: string) => id === 'l1'
      ? throwError(() => ({ error: { errors: { Lead: ['This Lead has already been converted and is Read-Only.'] } } }))
      : of({ data: {} }));
    let result: any;
    service.changeOwner('lead', [{ id: 'l1', name: 'A' }, { id: 'l2', name: 'B' }], newOwner).subscribe(r => result = r);
    expect(result.changed).toEqual(['l2']);
    expect(result.failed).toEqual([{ id: 'l1', name: 'A', reason: 'This Lead has already been converted and is Read-Only.' }]);
  });

  it('moves an account\'s open opportunities and contacts that the old owner had or nobody had', () => {
    let result: any;
    service.changeOwner('account', [{ id: ACC, name: 'M&M', ownerId: OLD }], newOwner,
      { transferOpenOpportunities: true, transferContacts: true }).subscribe(r => result = r);

    const moved = api.update.calls.allArgs().slice(1).map(([entity, id]) => `${entity}:${id}`);
    // Not the closed deals, not the colleague's, not another account's, not one whose stage is unknown.
    expect(moved).toEqual([`Opportunitys:${opp(1)}`, `Opportunitys:${opp(4)}`, `Contacts:${contact(1)}`]);
    expect([result.opportunitiesMoved, result.contactsMoved]).toEqual([2, 1]);
  });

  it('moves nothing else when the transfers are not asked for', () => {
    service.changeOwner('account', [{ id: ACC, name: 'M&M', ownerId: OLD }], newOwner).subscribe();
    expect(opportunities.LoadDate).not.toHaveBeenCalled();
    expect(contacts.LoadDate).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledTimes(1);
  });
});
