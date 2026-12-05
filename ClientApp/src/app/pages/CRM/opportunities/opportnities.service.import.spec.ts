import { of } from 'rxjs';

import { toContractPayload } from '../api/crm-api.contract';
import { ImportResult, OPPORTUNITY_IMPORT_SCHEMA } from '../shared/data-import-wizard/import-schema';
import { OpportnitiesService } from './opportnities.service';

describe('OpportnitiesService.importOpportunities', () => {
  const STAGE = 'f5f5f5f5-f5f5-45f5-85f5-f5f5f5f5f5f5';
  const ACCOUNT = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
  const DEAL = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
  let api: any;
  let service: OpportnitiesService;

  /** A row as the wizard hands it over: every value is the file's text. */
  const row = (over: any = {}) => ({
    opportunityName: 'Veynor Renewal', accountName: 'Veynor', stageName: 'Qualification', closeDate: '2026-12-31', ...over,
  });
  const created = () => toContractPayload('POST Opportunitys', api.create.calls.mostRecent().args[1]) as any;

  beforeEach(() => {
    api = {
      create: jasmine.createSpy('create').and.returnValue(of({ data: { id: DEAL } })),
      update: jasmine.createSpy('update').and.returnValue(of({ data: { id: DEAL } })),
    };
    const accounts = { getLookup: () => of([{ id: ACCOUNT, description: 'Veynor' }]) };
    service = new OpportnitiesService(api, accounts as any, {} as any);
    spyOn(service, 'getOpportunityStagesLookup').and.returnValue(of([{ id: STAGE, text: 'Qualification' }]));
  });

  it('maps Amount, Probability and Lead Source: none of them is marked as not saved', () => {
    const notSaved = OPPORTUNITY_IMPORT_SCHEMA.fields.filter(f => f.notPersisted).map(f => f.key);
    expect(notSaved).toEqual([]);
    expect(OPPORTUNITY_IMPORT_SCHEMA.fields.map(f => f.key)).toEqual(jasmine.arrayContaining(['amount', 'probability', 'leadSource']));
  });

  it('sends the amount, probability and lead source of a new deal, under the names the contract gives them', () => {
    let result: ImportResult | undefined;
    service.importOpportunities([row({ amount: '1,200.50', probability: '35%', leadSource: ' Web ' })], 'add', [{ existingId: null }])
      .subscribe(r => result = r);
    expect(result?.imported).toBe(1);
    expect(created()).toEqual(jasmine.objectContaining({
      description: 'Veynor Renewal', accountId: ACCOUNT, opportunityStageId: STAGE, amount: 1200.5, probability: 35, leadSource: 'Web',
    }));
  });

  it('sends a whole number as the probability, which the contract takes as an int32', () => {
    service.importOpportunities([row({ probability: '35.6' })], 'add', [{ existingId: null }]).subscribe();
    expect(created().probability).toBe(36);
  });

  it('sends them when a row updates a deal too', () => {
    service.importOpportunities([row({ amount: '900', probability: '80', leadSource: 'Partner Referral' })], 'update', [{ existingId: DEAL }]).subscribe();
    expect(api.update).toHaveBeenCalledWith('Opportunitys', DEAL, jasmine.objectContaining({ amount: 900, probability: 80, leadSource: 'Partner Referral' }));
  });

  it('leaves a blank one out, so an updated deal keeps what it has', () => {
    service.importOpportunities([row({ amount: '', probability: ' ', leadSource: '' })], 'update', [{ existingId: DEAL }]).subscribe();
    const dto = api.update.calls.mostRecent().args[2];
    expect(Object.keys(dto)).not.toContain('amount');
    expect(Object.keys(dto)).not.toContain('probability');
    expect(Object.keys(dto)).not.toContain('leadSource');
  });

  it('keeps an amount of 0', () => {
    service.importOpportunities([row({ amount: '0' })], 'add', [{ existingId: null }]).subscribe();
    expect(created().amount).toBe(0);
  });
});
