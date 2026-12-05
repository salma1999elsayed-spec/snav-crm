import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AddToCampaignResult, CampaignApiService, CrmCampaignMember } from './campaign.service';

const CAMPAIGN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEAD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LEAD_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const MEMBER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('CampaignApiService', () => {
  let api: CampaignApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(CampaignApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const membersPage = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('CampaignMembers/v1/page'));

  describe('campaigns', () => {
    it('reads when each campaign was created, in the order the server lists them (newest first)', () => {
      let list: any[] = [];
      api.listCampaigns().subscribe(l => list = l);
      http.expectOne(r => r.url.endsWith('Campaigns/v1/all')).flush({ status: 200, data: { items: [
        { id: 'c2', name: 'Autumn', createdAt: '2026-10-14T08:00:00Z' },
        { id: 'c1', name: 'Spring', createdAt: '2026-03-01T08:00:00Z' },
        { id: 'c0', name: 'Undated' },
      ] } });
      expect(list.map(c => c.id)).toEqual(['c2', 'c1', 'c0']);
      expect(list[0].createdDate).toEqual(new Date('2026-10-14T08:00:00Z'));
      // Undated, not now: a campaign the server does not date is not made the newest.
      expect(list[2].createdDate).toBeNull();
    });

    it('fails a read the server refuses, rather than showing nothing as if there were no campaigns', () => {
      let error: any;
      api.listCampaigns().subscribe({ error: e => error = e });
      http.expectOne(r => r.url.endsWith('Campaigns/v1/all')).flush({ status: 500, title: 'Down' }, { status: 500, statusText: 'Error' });
      expect(error?.status).toBe(500);
    });

    it('reads one campaign, and says when the server has none', () => {
      let campaign: any;
      api.getCampaign(CAMPAIGN).subscribe(c => campaign = c);
      http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Campaigns/v1/${CAMPAIGN}`))
        .flush({ status: 200, data: { id: CAMPAIGN, name: 'Spring', campaignType: 'Email', numberOfLeads: 3 } });
      expect(campaign).toEqual(jasmine.objectContaining({ id: CAMPAIGN, name: 'Spring', type: 'Email', numberOfLeads: 3 }));

      let error: any;
      api.getCampaign('campaign-local-1').subscribe({ error: e => error = e });
      expect(error?.status).toBe(404);
    });

    it('updates with the parent campaign, and clears it with the empty Guid ("" keeps the stored one)', () => {
      const PARENT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      api.saveCampaign({ id: CAMPAIGN, name: 'Spring', status: 'Planned', parentCampaignId: PARENT }).subscribe();
      const req = http.expectOne(r => r.method === 'PUT');
      expect(req.request.body).toEqual(jasmine.objectContaining({ id: CAMPAIGN, name: 'Spring', parentCampaignId: PARENT, campaignType: '', description: '' }));
      req.flush({ status: 200, data: { id: CAMPAIGN, name: 'Spring' } });

      api.saveCampaign({ id: CAMPAIGN, name: 'Spring', status: 'Planned', parentCampaignId: null }).subscribe();
      const cleared = http.expectOne(r => r.method === 'PUT');
      expect(cleared.request.body.parentCampaignId).toBe('00000000-0000-0000-0000-000000000000');
      cleared.flush({ status: 200, data: { id: CAMPAIGN, name: 'Spring' } });
    });

    it('fails a create the server refuses inside its envelope, keeping nothing', () => {
      let saved: any = 'none';
      let error: any;
      api.createCampaign({ name: '', status: 'Planned' }).subscribe({ next: s => saved = s, error: e => error = e });
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('Campaigns/v1/'))
        .flush({ status: 400, data: null, errors: { Name: ['must not be empty'] } });
      expect(saved).toBe('none');
      expect(error?.error?.errors).toEqual({ Name: ['must not be empty'] });
    });

    it('fails a delete the server refuses inside a 200', () => {
      let error: any;
      api.removeCampaign(CAMPAIGN).subscribe({ error: e => error = e });
      http.expectOne(r => r.method === 'DELETE').flush({ status: 409, title: 'It has members.' });
      expect(error?.error?.title).toBe('It has members.');
    });
  });

  describe('members', () => {
    it('reads a lead\'s memberships by its id on the server, each named from its lead or contact', () => {
      let members: CrmCampaignMember[] = [];
      api.members({ leadIds: [LEAD] }).subscribe(m => members = m);
      const req = membersPage();
      expect(req.request.body.filters).toEqual({ LeadId: { value: LEAD, conOp: 3 } });
      req.flush({ status: 200, data: { items: [
        { id: 'm1', campaignId: CAMPAIGN, leadId: LEAD, lead: { firstName: 'Malak', lastName: 'Malik' }, createdAt: '2026-10-01T00:00:00Z' },
        { id: 'm2', campaignId: CAMPAIGN, contactId: LEAD, contact: { firstName: 'Sara', lastName: 'Ali' } },
      ], pageInfo: { totalItems: 2 } } });
      expect(members.map(m => [m.contactName, m.memberType])).toEqual([['Malak Malik', 'Lead'], ['Sara Ali', 'Contact']]);
      expect(members[0].addedDate).toEqual(new Date('2026-10-01T00:00:00Z'));
    });

    it('reads nothing for records the server does not hold', () => {
      let members: CrmCampaignMember[] | null = null;
      api.members({ leadIds: ['lead-local-1'] }).subscribe(m => members = m);
      expect(members!).toEqual([]);
      http.expectNone(() => true);
    });
  });

  describe('addMembers', () => {
    const campaign = { id: CAMPAIGN, name: 'Spring mailing', status: 'In Progress' };
    const add = (targets: any[], options = {}) => {
      let result: AddToCampaignResult | undefined;
      api.addMembers(campaign, targets, 'Sent', options).subscribe(r => result = r);
      return () => result;
    };

    it('adds a member on the server, after reading who is in the campaign already', () => {
      const result = add([{ id: LEAD, name: 'Mona', type: 'Lead' }]);
      const read = membersPage();
      expect(read.request.body.filters).toEqual({ CampaignId: { value: CAMPAIGN, conOp: 3 }, LeadId: { value: LEAD, conOp: 3 } });
      read.flush({ status: 200, data: { items: [] } });
      const create = http.expectOne(r => r.method === 'POST' && r.url.endsWith('CampaignMembers/v1/'));
      expect(create.request.body).toEqual({ campaignId: CAMPAIGN, leadId: LEAD, contactId: '', status: 'Sent' });
      create.flush({ status: 200, data: { id: MEMBER, campaignId: CAMPAIGN, leadId: LEAD, status: 'Sent' } });
      expect(result()?.added.map(m => [m.id, m.contactName, m.campaignName])).toEqual([[MEMBER, 'Mona', 'Spring mailing']]);
      expect(result()?.failed).toEqual([]);
    });

    it('adds nobody to an aborted or completed campaign, saying why, and sends nothing', () => {
      let result: AddToCampaignResult | undefined;
      api.addMembers({ ...campaign, status: 'Aborted' }, [{ id: LEAD, name: 'Mona', type: 'Lead' }], 'Sent').subscribe(r => result = r);
      expect(result?.failed).toEqual([{ name: 'Mona', reason: 'This campaign is Aborted, so it takes no new members.' }]);
      http.expectNone(() => true);
    });

    it('keeps an existing member\'s status, or overwrites it when asked', () => {
      const existing = { id: MEMBER, campaignId: CAMPAIGN, leadId: LEAD, status: 'Planned' };
      const kept = add([{ id: LEAD, name: 'Mona', type: 'Lead' }]);
      membersPage().flush({ status: 200, data: { items: [existing] } });
      expect(kept()).toEqual(jasmine.objectContaining({ kept: 1, updated: 0, added: [] }));

      const overwritten = add([{ id: LEAD, name: 'Mona', type: 'Lead' }], { overwriteStatus: true });
      membersPage().flush({ status: 200, data: { items: [existing] } });
      const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('CampaignMembers/v1/'));
      expect(put.request.body).toEqual({ id: MEMBER, status: 'Sent' });
      put.flush({ status: 200, data: { ...existing, status: 'Sent' } });
      expect(overwritten()).toEqual(jasmine.objectContaining({ kept: 0, updated: 1 }));
    });

    it('adds every record given, one membership each, and reports the server\'s reason for one it refuses', () => {
      const result = add([{ id: LEAD, name: 'Mona', type: 'Lead' }, { id: LEAD_2, name: 'Sara', type: 'Lead' }]);
      membersPage().flush({ status: 200, data: { items: [] } });
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('CampaignMembers/v1/'))
        .flush({ status: 400, data: null, errors: { LeadId: 'A converted lead cannot join a campaign.' } });
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('CampaignMembers/v1/'))
        .flush({ status: 200, data: { id: MEMBER, campaignId: CAMPAIGN, leadId: LEAD_2 } });
      expect(result()?.failed).toEqual([{ name: 'Mona', reason: 'A converted lead cannot join a campaign.' }]);
      expect(result()?.added.map(m => m.contactId)).toEqual([LEAD_2]);
    });

    it('sends nothing, and says why for each record, when the campaign\'s members cannot be read', () => {
      const result = add([{ id: LEAD, name: 'Mona', type: 'Lead' }]);
      membersPage().error(new ProgressEvent('error'), { status: 0 });
      expect(result()?.failed).toEqual([{ name: 'Mona', reason: 'The server could not be reached.' }]);
    });

    it('refuses a record the server does not hold, without sending it', () => {
      const result = add([{ id: 'lead-local-1', name: 'Mona', type: 'Lead' }]);
      expect(result()?.failed[0].reason).toContain('not on the server');
    });
  });
});
