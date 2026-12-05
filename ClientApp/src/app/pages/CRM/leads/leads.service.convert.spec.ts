import { Observable, Subject, of, throwError } from 'rxjs';
import { ContactService } from '../contacts/contact.service';
import {
  LeadConversionParams, LeadsService, cleanOpportunityName, conversionCreated, conversionDataFromLead, defaultOpportunityName,
  reuseCreatedRecords,
} from './leads.service';

const LEAD_ID = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const EXISTING_ACCOUNT_ID = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
const CONTACT_ID = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
const EXISTING_CONTACT_ID = 'c4c4c4c4-c4c4-44c4-84c4-c4c4c4c4c4c4';
const OPP_ID = 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';
const EXISTING_OPP_ID = 'e4e4e4e4-e4e4-44e4-84e4-e4e4e4e4e4e4';
const QUALIFY_STAGE_ID = 'f5f5f5f5-f5f5-45f5-85f5-f5f5f5f5f5f5';
const CAMPAIGN = 'f1f1f1f1-f1f1-41f1-81f1-f1f1f1f1f1f1';

function settle<T>(source: Observable<T>): { value?: T; error?: any } {
  const out: { value?: T; error?: any } = {};
  source.subscribe({ next: v => out.value = v, error: e => out.error = e }).unsubscribe();
  return out;
}

describe('LeadsService.convertLeadFull', () => {
  let calls: string[];
  /** The lead as the server holds it: read before anything is created. */
  let serverLead: any;
  let api: { command: jasmine.Spy; create: jasmine.Spy; getById: jasmine.Spy; update: jasmine.Spy };
  let accounts: { add: jasmine.Spy };
  let opportunities: { add: jasmine.Spy; edit: jasmine.Spy; getOpportunityStagesLookup: jasmine.Spy };
  let service: LeadsService;

  const base: LeadConversionParams = {
    leadId: LEAD_ID,
    accountMode: 'new',
    accountData: { description: 'Veynor', phone: '555', email: 'buyer@veynor.example' },
    contactMode: 'new',
    contactData: { firstName: 'Mary Ann', lastName: 'Buyer', email: 'buyer@veynor.example', phone: '555', title: 'Head of IT' },
    createOpp: true,
    oppMode: 'new',
    opportunityData: { description: 'Veynor-', expectedCloseDate: '2026-12-31', amount: 5000 },
  };

  const contactBody = () => api.create.calls.allArgs().find(([entity]) => entity === 'Contacts')?.[1];

  beforeEach(() => {
    calls = [];
    serverLead = { id: LEAD_ID, isConverted: false };
    api = {
      command: jasmine.createSpy('command').and.callFake((_e: string, action: string) => {
        calls.push(action);
        return of({ data: {} });
      }),
      create: jasmine.createSpy('create').and.callFake((entity: string, body: any) => {
        calls.push(entity);
        return of({ data: { ...body, id: CONTACT_ID } });
      }),
      getById: jasmine.createSpy('getById').and.callFake((entity: string) => entity === 'Leads'
        ? of(serverLead)
        : of({ id: EXISTING_CONTACT_ID, accountId: EXISTING_ACCOUNT_ID })),
      update: jasmine.createSpy('update').and.callFake((entity: string) => { calls.push(`PUT ${entity}`); return of({ data: {} }); }),
    };
    accounts = {
      add: jasmine.createSpy('accounts.add').and.callFake(() => { calls.push('Account'); return of({ data: { id: ACCOUNT_ID } }); }),
    };
    opportunities = {
      add: jasmine.createSpy('opportunities.add').and.callFake(() => { calls.push('Opportunity'); return of({ data: { id: OPP_ID } }); }),
      edit: jasmine.createSpy('opportunities.edit').and.returnValue(of({ data: {} })),
      getOpportunityStagesLookup: jasmine.createSpy('stages').and.returnValue(of([
        { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', text: 'Prospecting' },
        { id: QUALIFY_STAGE_ID, text: 'Qualification' },
        { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', text: 'Closed Won' },
      ])),
    };
    const contacts = new ContactService(api as any, {} as any);
    const http = { post: jasmine.createSpy('post').and.returnValue(of({ items: [] })) };
    service = new LeadsService(api as any, accounts as any, opportunities as any, contacts, http as any);
  });

  it('creates the account, a contact linked to it, and an opportunity on it in Qualify', () => {
    const { value } = settle(service.convertLeadFull(base));

    expect(value).toEqual({ accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: OPP_ID });
    // ConvLeadToOpport runs last: it records the conversion against records that already exist.
    expect(calls).toEqual(['Account', 'Contacts', 'Opportunity', 'ConvLeadToOpport']);
    expect(accounts.add).toHaveBeenCalledOnceWith(base.accountData);
    // fullName is what CreateContactRequest declares; the server keeps that one name.
    expect(contactBody()).toEqual({
      accountId: ACCOUNT_ID, firstName: 'Mary Ann', lastName: 'Buyer', fullName: 'Mary Ann Buyer',
      email: 'buyer@veynor.example', phone: '555', title: 'Head of IT', position: 'Head of IT',
    });
    expect(opportunities.add).toHaveBeenCalledOnceWith({
      // 'Veynor-' is sent as 'Veynor': a deal name never ends in a hyphen. Qualify starts at 20%.
      accountId: ACCOUNT_ID, name: 'Veynor', description: 'Veynor', expectedCloseDate: '2026-12-31', amount: 5000,
      opportunityStageId: QUALIFY_STAGE_ID, probability: 20,
    });
    // The server marks the lead Converted, so no separate status change is sent.
    expect(api.command).not.toHaveBeenCalledWith('Leads', 'ChangeLeadState', jasmine.anything());
  });

  it('records the conversion on the server with the records it became, without a second contact or opportunity', () => {
    settle(service.convertLeadFull(base));
    expect(api.command).toHaveBeenCalledWith(
      'Leads', 'ConvLeadToOpport', {
        id: LEAD_ID, addContact: false, skipOpportunity: true,
        // The records it became, so the server copies the lead onto them and moves its activities there.
        accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: OPP_ID,
      });
  });

  it('keeps nothing of the conversion on the device', () => {
    const before = localStorage.length;
    settle(service.convertLeadFull(base));
    expect(localStorage.length).toBe(before);
  });

  it('leaves the deal\'s Primary Campaign Source and lead source to the server\'s conversion', () => {
    serverLead = { ...serverLead, primaryCampaignId: CAMPAIGN, leadSourceId: EXISTING_ACCOUNT_ID };
    settle(service.convertLeadFull(base));
    // ConvLeadToOpport copies them onto the opportunity and the contact; nothing is sent for them here.
    expect(opportunities.edit).not.toHaveBeenCalled();
    expect(contactBody().leadSource).toBeUndefined();
  });

  describe('reading a lead', () => {
    it('reads the conversion from the server: converted, and the account it became', () => {
      expect(service.fromLeadDto({ id: LEAD_ID, isConverted: true, accountId: ACCOUNT_ID })).toEqual(jasmine.objectContaining({
        isConverted: true, accountId: ACCOUNT_ID, convertedAccountId: ACCOUNT_ID,
      }));
      expect(service.fromLeadDto({ id: LEAD_ID, isConverted: false, accountId: ACCOUNT_ID })).toEqual(jasmine.objectContaining({
        isConverted: false, convertedAccountId: null,
      }));
    });

    it('reads the Primary Campaign Source id the server returns; its name comes from the campaigns', () => {
      const lead = service.fromLeadDto({ id: LEAD_ID, primaryCampaignId: CAMPAIGN });
      expect(lead.primaryCampaignId).toBe(CAMPAIGN);
      expect('primaryCampaignName' in lead).toBeFalse();
      expect(service.fromLeadDto({ id: LEAD_ID }).primaryCampaignId).toBeNull();
    });

    it('sends the Primary Campaign Source with the lead, and the empty Guid to remove it', () => {
      expect(service.toLeadDto({ id: LEAD_ID, primaryCampaignId: CAMPAIGN }).primaryCampaignId).toBe(CAMPAIGN);
      expect(service.toLeadDto({ id: LEAD_ID, primaryCampaignId: null }).primaryCampaignId).toBe('00000000-0000-0000-0000-000000000000');
      // A lead that never read the field leaves the stored one alone.
      expect('primaryCampaignId' in service.toLeadDto({ id: LEAD_ID })).toBeFalse();
    });

    it('reads the source name the server returns, as text or as a lookup', () => {
      expect(service.fromLeadDto({ id: LEAD_ID, leadSource: 'Web' }).source).toBe('Web');
      expect(service.fromLeadDto({ id: LEAD_ID, leadSource: { description: 'Trade Show' } }).source).toBe('Trade Show');
      expect(service.fromLeadDto({ id: LEAD_ID }).source).toBe('');
    });

    it('shows the server\'s fields only: nothing kept on a device fills them in or covers them', () => {
      const lead = service.fromLeadDto({ id: LEAD_ID, firstName: 'Mary', company: 'Veynor' });
      expect([lead.firstName, lead.company, lead.phone]).toEqual(['Mary', 'Veynor', undefined]);
      ['hasLocalEdit', 'localEditReason', 'unqualifyReason', 'reEngageDate', 'convertedContactId', 'convertedOpportunityId']
        .forEach(field => expect(field in lead).withContext(field).toBeFalse());
    });
  });

  it('splits a full name when first and last name are not given', () => {
    settle(service.convertLeadFull({ ...base, contactData: { fullName: 'Dana Lee Buyer' } }));
    expect(contactBody()).toEqual(jasmine.objectContaining({ firstName: 'Dana Lee', lastName: 'Buyer', fullName: 'Dana Lee Buyer' }));
  });

  it('links an existing account and opportunity, and still creates the contact on that account', () => {
    const { value } = settle(service.convertLeadFull({
      ...base, accountMode: 'existing', existingAccountId: EXISTING_ACCOUNT_ID,
      oppMode: 'existing', existingOpportunityId: EXISTING_OPP_ID,
    }));

    expect(value).toEqual({ accountId: EXISTING_ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: EXISTING_OPP_ID });
    expect(accounts.add).not.toHaveBeenCalled();
    expect(opportunities.add).not.toHaveBeenCalled();
    expect(contactBody().accountId).toBe(EXISTING_ACCOUNT_ID);
  });

  it('moves an existing contact onto the account', () => {
    const { value } = settle(service.convertLeadFull({ ...base, contactMode: 'existing', existingContactId: EXISTING_CONTACT_ID }));

    expect(value!.contactId).toBe(EXISTING_CONTACT_ID);
    expect(contactBody()).toBeUndefined();
    expect(api.update).toHaveBeenCalledOnceWith('Contacts', EXISTING_CONTACT_ID, { accountId: ACCOUNT_ID });
  });

  it('leaves an existing contact alone when it is already on the account', () => {
    settle(service.convertLeadFull({
      ...base, accountMode: 'existing', existingAccountId: EXISTING_ACCOUNT_ID,
      contactMode: 'existing', existingContactId: EXISTING_CONTACT_ID,
    }));
    expect(api.update).not.toHaveBeenCalled();
  });

  it('makes the Record Owner the owner of every record it creates', () => {
    const OWNER = '99999999-9999-4999-8999-999999999999';
    settle(service.convertLeadFull({ ...base, ownerId: OWNER }));

    expect(accounts.add.calls.mostRecent().args[0].ownerName).toBe(OWNER);
    expect(contactBody().owner).toBe(OWNER);
    expect(opportunities.add.calls.mostRecent().args[0].assignTo).toBe(OWNER);
  });

  it('leaves the records it links to with their own owner', () => {
    settle(service.convertLeadFull({
      ...base, ownerId: '99999999-9999-4999-8999-999999999999',
      accountMode: 'existing', existingAccountId: EXISTING_ACCOUNT_ID,
      contactMode: 'existing', existingContactId: EXISTING_CONTACT_ID,
      oppMode: 'existing', existingOpportunityId: EXISTING_OPP_ID,
    }));
    expect(accounts.add).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    expect(opportunities.add).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('refuses a new opportunity without an amount before creating it', () => {
    const { error } = settle(service.convertLeadFull({ ...base, opportunityData: { ...base.opportunityData, amount: undefined } }));
    expect(error.error.title).toContain('Amount is required to create the Opportunity.');
    expect(opportunities.add).not.toHaveBeenCalled();
    // An amount of 0 is an amount.
    expect(settle(service.convertLeadFull({ ...base, opportunityData: { ...base.opportunityData, amount: 0 } })).error).toBeUndefined();
  });

  it('skips the opportunity when asked to', () => {
    expect(settle(service.convertLeadFull({ ...base, createOpp: false })).value)
      .toEqual({ accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: undefined });
    expect(opportunities.add).not.toHaveBeenCalled();
  });

  it('falls back to the tenant\'s first stage when none of them match Qualify, since OpportunityStageId is required', () => {
    opportunities.getOpportunityStagesLookup.and.returnValue(of([{ id: 'x', text: 'Prospecting' }, { id: 'y', text: 'Negotiation/Review' }]));
    settle(service.convertLeadFull(base));
    expect(opportunities.add.calls.mostRecent().args[0].opportunityStageId).toBe('x');
  });

  it('fails the conversion rather than create an opportunity with no stage at all', () => {
    opportunities.getOpportunityStagesLookup.and.returnValue(of([]));
    const { error } = settle(service.convertLeadFull(base));
    expect(error.error.title).toContain('no Opportunity Stage');
    expect(opportunities.add).not.toHaveBeenCalled();
  });

  it('runs one conversion when Convert is submitted twice while it is in progress', () => {
    const account = new Subject<{ data: { id: string } }>();
    accounts.add.and.returnValue(account);

    const first: any[] = [];
    const second: any[] = [];
    service.convertLeadFull(base).subscribe(v => first.push(v));
    service.convertLeadFull(base).subscribe(v => second.push(v));
    account.next({ data: { id: ACCOUNT_ID } });
    account.complete();

    expect(accounts.add).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(opportunities.add).toHaveBeenCalledTimes(1);
    expect(first).toEqual([{ accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: OPP_ID }]);
    expect(second).toEqual(first);
  });

  it('refuses, before creating anything, a lead the server says is converted', () => {
    serverLead = { ...serverLead, isConverted: true };
    const { error } = settle(service.convertLeadFull(base));

    expect(error?.error?.title).toBe('This lead has already been converted.');
    expect(accounts.add).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    expect(opportunities.add).not.toHaveBeenCalled();
  });

  it('says why when the lead cannot be read, creating nothing', () => {
    api.getById.and.returnValue(throwError(() => ({ status: 503, error: { title: 'Down' } })));
    expect(settle(service.convertLeadFull(base)).error.error.title).toBe('Down');
    expect(accounts.add).not.toHaveBeenCalled();
  });

  it('names what a failed step already created, and converting again links it instead of creating it twice', () => {
    opportunities.add.and.returnValue(throwError(() => ({ status: 500, error: { title: 'Opportunity refused' } })));
    const { error } = settle(service.convertLeadFull(base));          // fails at the opportunity step

    expect(conversionCreated(error)).toEqual({ accountId: ACCOUNT_ID, contactId: CONTACT_ID });
    expect(error.error.title).toContain('Opportunity refused');
    expect(error.error.title).toContain('an account, a contact');
    expect(api.command).not.toHaveBeenCalledWith('Leads', 'ConvLeadToOpport', jasmine.anything());

    opportunities.add.and.returnValue(of({ data: { id: OPP_ID } }));
    const { value } = settle(service.convertLeadFull(reuseCreatedRecords(base, conversionCreated(error))));

    expect(value).toEqual({ accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: OPP_ID });
    // The account and contact are linked, not created a second time.
    expect(accounts.add).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(opportunities.add).toHaveBeenCalledTimes(2);
  });

  it('fails, leaving the lead open, when the server refuses to record the conversion', () => {
    api.command.and.callFake((_e: string, action: string) =>
      action === 'ConvLeadToOpport' ? throwError(() => ({ status: 409, error: { detail: 'The lead is read-only.' } })) : of({ data: {} }));
    const { value, error } = settle(service.convertLeadFull(base));

    expect(value).toBeUndefined();
    expect(error.error.title).toContain('The lead was not converted: The lead is read-only.');
    expect(conversionCreated(error)).toEqual({ accountId: ACCOUNT_ID, contactId: CONTACT_ID, opportunityId: OPP_ID });
    // Converting again links all three.
    expect(reuseCreatedRecords(base, conversionCreated(error))).toEqual(jasmine.objectContaining({
      accountMode: 'existing', existingAccountId: ACCOUNT_ID,
      contactMode: 'existing', existingContactId: CONTACT_ID,
      oppMode: 'existing', existingOpportunityId: OPP_ID,
    }));
  });

  it('passes a failure on as it is when nothing was created yet', () => {
    accounts.add.and.returnValue(throwError(() => ({ status: 400, error: { title: 'Phone is required' } })));
    const { error } = settle(service.convertLeadFull(base));
    expect(error).toEqual({ status: 400, error: { title: 'Phone is required' } });
    expect(conversionCreated(error)).toBeNull();
  });

  it('refuses a new opportunity without a close date before creating it', () => {
    const { error } = settle(service.convertLeadFull({ ...base, opportunityData: { description: 'Veynor', amount: 5000 } }));
    expect(error?.error?.title).toContain('Expected Close Date is required');
    expect(opportunities.add).not.toHaveBeenCalled();
    expect(api.command).not.toHaveBeenCalledWith('Leads', 'ConvLeadToOpport', jasmine.anything());
  });

  it('stops before the contact when the account comes back without an id', () => {
    accounts.add.and.returnValue(of({ data: {} }));
    expect(settle(service.convertLeadFull(base)).error?.error?.title).toContain('account was not created');
    expect(api.create).not.toHaveBeenCalled();
    expect(opportunities.add).not.toHaveBeenCalled();
  });
});

describe('opportunity names from a conversion', () => {
  it('never end in a hyphen or other separator', () => {
    expect(cleanOpportunityName('Acme -')).toBe('Acme');
    expect(cleanOpportunityName('Acme – ')).toBe('Acme');
    expect(cleanOpportunityName('Acme-Corp')).toBe('Acme-Corp');
    expect(cleanOpportunityName('-- Acme  --  Renewal --')).toBe('Acme - Renewal');
    expect(cleanOpportunityName('  ')).toBe('');
    expect(defaultOpportunityName({ company: ' Veynor- ' })).toBe('Veynor');
    expect(defaultOpportunityName({})).toBe('New Opportunity');
  });
});

describe('conversionDataFromLead', () => {
  it('carries the lead company details, address and amount onto the records it becomes', () => {
    const data = conversionDataFromLead({
      company: 'ABC Logistics QA', firstName: 'Khalid', lastName: 'Hassan', title: 'IT Manager', phone: '0500000000',
      email: 'khalid@abc.example', website: 'abc.example', street: '1 Nile St', city: 'Cairo', country: 'Egypt',
      noOfEmployees: '150', annualRevenue: 2000000, amount: 50000, assignTo: 'u-1',
    });
    expect(data.accountData).toEqual(jasmine.objectContaining({
      name: 'ABC Logistics QA', totalEmployees: 150, annualRevenue: 2000000, url: 'abc.example', address: '1 Nile St, Cairo, Egypt',
    }));
    expect(data.contactData).toEqual(jasmine.objectContaining({ firstName: 'Khalid', lastName: 'Hassan', mailingCity: 'Cairo', mailingCountry: 'Egypt' }));
    expect(data.opportunityData).toEqual(jasmine.objectContaining({ amount: 50000, assignTo: 'u-1' }));
  });

  it('leaves out what the lead does not have', () => {
    const data = conversionDataFromLead({ lastName: 'Lee' });
    expect(data.accountData.name).toBe('Lee');
    expect(data.accountData.totalEmployees).toBeUndefined();
    expect(data.contactData.mailingCity).toBeUndefined();
    expect(data.opportunityData.amount).toBeUndefined();
  });
});
