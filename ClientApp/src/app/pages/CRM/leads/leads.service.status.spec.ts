import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { DEFAULT_LEAD_STATUSES, LeadsService, findLeadState } from './leads.service';

const LEAD_ID = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const NEW_ID = '10000000-0000-4000-8000-000000000001';
const CONTACTED_ID = '10000000-0000-4000-8000-000000000002';
const QUALIFIED_ID = '10000000-0000-4000-8000-000000000003';
const UNQUALIFIED_ID = '10000000-0000-4000-8000-000000000004';

function settle<T>(source: Observable<T>): T {
  let value!: T;
  source.subscribe(v => value = v).unsubscribe();
  return value;
}

describe('LeadsService lead status', () => {
  let api: { command: jasmine.Spy };
  let http: { post: jasmine.Spy };
  let service: LeadsService;
  const states = [
    { id: NEW_ID, text: 'New' },
    { id: UNQUALIFIED_ID, text: 'Unqualified' },
    { id: CONTACTED_ID, text: 'Contacted' },
    { id: QUALIFIED_ID, text: 'Qualified' },
  ];

  beforeEach(() => {
    api = {
      command: jasmine.createSpy('command').and.returnValue(of({ data: {} })),
    };
    // getLeadStatesLookup() bypasses CrmApiClient.lookupAll() (it needs the full rows, code included,
    // not { id, text }) and POSTs LeadStates/v1/all on the BFF, unwrapping { items: [...] }.
    http = {
      post: jasmine.createSpy('post').and.returnValue(of({ items: states })),
    };
    service = new LeadsService(api as any, {} as any, {} as any, {} as any, http as any);
  });

  describe('status options', () => {
    // Offering the standard list regardless of the tenant meant picking a status the tenant does
    // not have saved nothing and answered "this tenant has no 'Contacted' lead state" — the
    // dropdown offered choices it then refused. Only a state that can be saved is offered, in the
    // order the tenant lists them, and "Nurturing" is gone because this tenant has no such state.
    it('are the tenant own states, each with the id the save sends', () => {
      expect(settle(service.getLeadStatusOptions()).map(o => [o.label, o.value, o.stateId])).toEqual([
        ['--None--', null, undefined],
        ['New', 'New', NEW_ID],
        ['Unqualified', 'Unqualified', UNQUALIFIED_ID],
        ['Contacted', 'Contacted', CONTACTED_ID],
        ['Qualified', 'Qualified', QUALIFIED_ID],
      ]);
      expect(http.post).toHaveBeenCalledWith(`${getUrl('LeadStates')}all`, {});
    });

    it('are read from the { data: { items } } envelope too', () => {
      http.post.and.returnValue(of({ status: 200, data: { items: [{ id: 's1', description: 'Qualified' }, { id: 's2', description: 'Unqualified' }] } }));
      const options = settle(service.getLeadStatusOptions());
      expect(options.map(o => o.label)).toEqual(['--None--', 'Qualified', 'Unqualified']);
      expect(options.find(o => o.value === 'Qualified')?.stateId).toBe('s1');
    });

    it('stay the standard list when the lookup fails or is empty', () => {
      const standard = [null, ...DEFAULT_LEAD_STATUSES];
      http.post.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      expect(settle(service.getLeadStatusOptions()).map(o => o.value)).toEqual(standard);
      http.post.and.returnValue(of({ items: [] }));
      expect(settle(service.getLeadStatusOptions()).map(o => o.value)).toEqual(standard);
    });
  });

  describe('setLeadStatus', () => {
    it('sends ChangeLeadState with the tenant state id for the chosen status', () => {
      expect(settle(service.setLeadStatus(LEAD_ID, 'Contacted'))).toEqual({ saved: 'server' });
      expect(api.command).toHaveBeenCalledOnceWith('Leads', 'ChangeLeadState', { id: LEAD_ID, leadStateId: CONTACTED_ID });
    });

    it('never takes Unqualified for Qualified', () => {
      expect(findLeadState(states, 'Qualified')!.id).toBe(QUALIFIED_ID);
      expect(findLeadState(states, 'Unqualified')!.id).toBe(UNQUALIFIED_ID);
    });

    // Converted comes with the records the lead becomes; choosing it as a status is refused here
    // as on the server, so no lead reads Converted without having become anything.
    it('refuses the converted status, which only Convert sets', () => {
      let error: Error | undefined;
      service.setLeadStatus(LEAD_ID, 'Qualified').subscribe({ error: e => error = e });
      expect(error?.message).toContain('only by converting');
      expect(api.command).not.toHaveBeenCalled();
    });

    it('closes a lead as Unqualified with the state alone: there is no server field for why', () => {
      expect(settle(service.changeLeadStatus({ id: LEAD_ID, status: 'Contacted' }, 'Unqualified'))).toEqual({ saved: 'server' });
      expect(api.command).toHaveBeenCalledOnceWith('Leads', 'ChangeLeadState', { id: LEAD_ID, leadStateId: UNQUALIFIED_ID });
    });

    it('refuses a change on a converted lead before sending anything', () => {
      let error: Error | undefined;
      service.changeLeadStatus({ id: LEAD_ID, isConverted: true }, 'Contacted').subscribe({ error: e => error = e });
      expect(error?.message).toBe('A converted lead is read-only.');
      expect(api.command).not.toHaveBeenCalled();
    });

    it('fails a change the server cannot be reached for, so nothing shows as saved', () => {
      api.command.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') })));
      let saved: unknown;
      let error: any;
      service.setLeadStatus(LEAD_ID, 'Contacted').subscribe({ next: v => saved = v, error: e => error = e });
      expect(saved).toBeUndefined();
      expect(error.status).toBe(0);
    });

    it('refuses a status the tenant has no state for, saying why, and keeps nothing', () => {
      let error: any;
      service.setLeadStatus(LEAD_ID, 'Nurturing').subscribe({ next: () => fail('saved'), error: e => error = e });
      expect(error.error.title).toBe('This tenant has no "Nurturing" lead state, so the status was not changed.');
      expect(api.command).not.toHaveBeenCalled();
      expect(service.leadStatusOf({ id: LEAD_ID })).toBe('New');
    });

    it('says why when the lead states cannot be read', () => {
      http.post.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503, statusText: 'Unavailable' })));
      let error: any;
      service.setLeadStatus(LEAD_ID, 'Contacted').subscribe({ error: e => error = e });
      expect(error.error.title).toContain('The lead states could not be read');
      expect(api.command).not.toHaveBeenCalled();
    });

    it('passes a server rejection on', () => {
      api.command.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
      let error: any;
      service.setLeadStatus(LEAD_ID, 'Contacted').subscribe({ error: e => error = e });
      expect(error.status).toBe(400);
      expect(service.leadStatusOf({ id: LEAD_ID })).toBe('New');
    });
  });

  describe('reading a status back', () => {
    it('uses the state the server returns, in any of its shapes', () => {
      settle(service.getLeadStatusOptions());
      expect(service.leadStatusOf({ id: LEAD_ID, leadState: { id: CONTACTED_ID, text: 'Contacted' } })).toBe('Contacted');
      expect(service.leadStatusOf({ id: LEAD_ID, leadState: 'Qualified' })).toBe('Qualified');
      expect(service.leadStatusOf({ id: LEAD_ID, leadStateId: UNQUALIFIED_ID })).toBe('Unqualified');
    });

    it('is New for a lead the server gives no state, whatever was chosen before', () => {
      expect(service.leadStatusOf({ id: LEAD_ID })).toBe('New');
      settle(service.setLeadStatus(LEAD_ID, 'Contacted'));
      expect(service.leadStatusOf({ id: LEAD_ID })).toBe('New');
      expect(service.leadStatusOf({ id: LEAD_ID, leadState: { text: 'New' } })).toBe('New');
    });
  });
});
