import { of } from 'rxjs';

import { toContractPayload } from '../api/crm-api.contract';
import { OpportnitiesService } from './opportnities.service';

describe('OpportnitiesService.add', () => {
  const QUALIFY = 'f5f5f5f5-f5f5-45f5-85f5-f5f5f5f5f5f5';
  const PROPOSE = 'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4';
  const OWNER = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const ACCOUNT = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
  let api: any;
  let service: OpportnitiesService;

  beforeEach(() => {
    api = { create: jasmine.createSpy('create').and.returnValue(of({ data: { id: 'o-1' } })) };
    service = new OpportnitiesService(api, {} as any, {} as any);
    spyOn(service, 'getOpportunityStagesLookup').and.returnValue(of([
      { id: QUALIFY, text: 'Qualification' }, { id: PROPOSE, text: 'Proposal/Price Quote' },
    ]));
  });

  it('sends the stage the form names as its id, with its probability: the server refuses an opportunity without one', () => {
    service.add({ description: 'TMG', accountId: 'acc', expectedCloseDate: '2026-10-31', assignTo: OWNER }, 'Propose').subscribe();
    expect(api.create).toHaveBeenCalledWith('Opportunitys', jasmine.objectContaining({
      opportunityStageId: PROPOSE, probability: 60, assignTo: OWNER,
    }));
  });

  it('starts in Qualify when no stage is named', () => {
    service.add({ description: 'TMG', accountId: 'acc', expectedCloseDate: '2026-10-31', assignTo: OWNER }).subscribe();
    expect(api.create).toHaveBeenCalledWith('Opportunitys', jasmine.objectContaining({ opportunityStageId: QUALIFY, probability: 20 }));
  });

  it('never sends a display name as the owner', () => {
    service.add({ description: 'TMG', accountId: 'acc', expectedCloseDate: '2026-10-31', assignTo: 'SAli' }).subscribe();
    expect(api.create.calls.mostRecent().args[1].assignTo).not.toBe('SAli');
  });

  it('keeps a stage id it was given, without reading the stages', () => {
    service.add({ description: 'TMG', accountId: 'acc', expectedCloseDate: '2026-10-31', opportunityStageId: PROPOSE, assignTo: OWNER }).subscribe();
    expect(service.getOpportunityStagesLookup).not.toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledWith('Opportunitys', jasmine.objectContaining({ opportunityStageId: PROPOSE }));
  });

  it('refuses an opportunity without an account before sending it (the server stored an empty id and failed with a 500)', () => {
    let error: any;
    service.add({ description: 'Rehab', accountId: undefined, expectedCloseDate: '2026-10-31' }, 'Qualify').subscribe({ error: e => error = e });
    expect(error?.error?.title).toContain('account');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('sends what survives the BFF contract: account, stage, probability, amount and owner all reach CreateOpportunityRequest', () => {
    service.add({ description: 'Rehab', accountId: ACCOUNT, expectedCloseDate: '2026-10-31', amount: 2000000, assignTo: OWNER }, 'Qualify').subscribe();
    const sent = toContractPayload('POST Opportunitys', api.create.calls.mostRecent().args[1]) as any;
    expect(sent).toEqual(jasmine.objectContaining({
      description: 'Rehab', accountId: ACCOUNT, opportunityStageId: QUALIFY, probability: 20, amount: 2000000, assignTo: OWNER,
    }));
  });
});
