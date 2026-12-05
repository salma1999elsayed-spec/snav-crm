import { SimpleChange } from '@angular/core';
import { of, throwError } from 'rxjs';

import { CrmAddToCampaignDialogComponent } from './crm-add-to-campaign-dialog.component';
import { ALREADY_A_MEMBER } from '../../campaigns/campaign.service';
import { CampaignOption } from './crm-campaign-select.component';

describe('CrmAddToCampaignDialogComponent — Member Status', () => {
  let dialog: CrmAddToCampaignDialogComponent;
  let api: { members: jasmine.Spy; addMembers: jasmine.Spy };
  /** The campaigns the picker read from the server (it hands them over with campaignsLoaded). */
  const campaigns: CampaignOption[] = [
    { id: 'c-email', name: 'Spring mailing', type: 'Email', status: 'In Progress', closed: false },
    { id: 'c-call', name: 'Call blitz', type: 'Telemarketing', status: 'Planned', closed: false },
    { id: 'c-off', name: 'Banner test', type: 'Banner Ads', status: 'Aborted', closed: true },
  ];

  const open = () => {
    dialog.visible = true;
    dialog.ngOnChanges({ visible: new SimpleChange(false, true, false) });
    dialog.campaigns = campaigns;
  };
  const pick = (id: string | null) => { dialog.campaignId = id; dialog.onCampaignChange(); };

  beforeEach(() => {
    api = {
      members: jasmine.createSpy('members').and.returnValue(of([])),
      addMembers: jasmine.createSpy('addMembers').and.returnValue(of({ added: [], updated: 0, kept: 0, failed: [] })),
    };
    dialog = new CrmAddToCampaignDialogComponent(api as any, null);
    dialog.records = [{ id: 'k1', name: 'Mona' }];
    dialog.ngOnInit();
  });

  it('opens with no status and nothing to pick until a campaign is chosen, reading the record\'s memberships', () => {
    dialog.kind = 'contact';
    open();
    expect(api.members).toHaveBeenCalledWith({ contactIds: ['k1'] });
    expect(dialog.campaignId).toBeNull();
    expect(dialog.status).toBeNull();
    expect(dialog.statuses).toEqual([]);
  });

  it('takes the chosen campaign\'s statuses, starting at their first step', () => {
    open();
    pick('c-call');
    expect(dialog.statuses).toEqual(['Planned', 'Called', 'Reached', 'Not Interested', 'Responded']);
    expect(dialog.status).toBe('Planned');
    pick('c-email');
    expect(dialog.statuses).toContain('Bounced');
    expect(dialog.status).toBe('Planned');
  });

  it('empties the status again when the campaign is cleared, and saves nothing without one', () => {
    open();
    pick('c-email');
    pick(null);
    expect(dialog.status).toBeNull();
    expect(dialog.statuses).toEqual([]);
    dialog.save();
    expect(api.addMembers).not.toHaveBeenCalled();
  });

  it('will not add a lead or contact to a campaign it is already in on the server, and says so', () => {
    api.members.and.returnValue(of([{ id: 'm1', campaignId: 'c-email', contactId: 'k1' }]));
    open();
    expect(dialog.memberCampaignIds.has('c-email')).toBeTrue();
    expect(dialog.memberCampaignIds.has('c-call')).toBeFalse();

    pick('c-email');
    expect(dialog.alreadyMember).toBeTrue();
    expect(dialog.alreadyMemberText).toBe('This record is already a member of the selected campaign.');
    expect(ALREADY_A_MEMBER).toBe(dialog.alreadyMemberText);
    dialog.save();
    expect(api.addMembers).not.toHaveBeenCalled();

    pick('c-call');
    expect(dialog.alreadyMember).toBeFalse();
  });

  it('still offers several records to keep or change the status of those already in it', () => {
    api.members.and.returnValue(of([{ id: 'm1', campaignId: 'c-email', contactId: 'k1' }]));
    dialog.records = [{ id: 'k1', name: 'Mona' }, { id: 'k2', name: 'Sara' }];
    open();
    expect(api.members).toHaveBeenCalledWith({ leadIds: ['k1', 'k2'] });
    pick('c-email');
    expect(dialog.existingCount).toBe(1);
    expect(dialog.alreadyMember).toBeFalse();
  });

  it('says why the memberships could not be read, and reads them again on Try again', () => {
    api.members.and.returnValue(throwError(() => ({ status: 503, error: { title: 'Members service is down' } })));
    open();
    expect(dialog.membershipsError).toBe('Members service is down');
    api.members.and.returnValue(of([]));
    dialog.loadMemberships();
    expect(dialog.membershipsError).toBe('');
    expect(dialog.membershipsLoading).toBeFalse();
  });

  it('adds no one to an aborted or completed campaign', () => {
    open();
    pick('c-off');
    expect(dialog.chosenClosed).toBeTrue();
    expect(dialog.statuses).toEqual([]);
    expect(dialog.status).toBeNull();
    expect(dialog.closedReason(dialog.chosen?.status)).toBe('This campaign is Aborted, so it takes no new members.');
    dialog.status = 'Planned';
    dialog.save();
    expect(api.addMembers).not.toHaveBeenCalled();
  });

  it('adds the records on the server and closes; stays open when the server refuses one', () => {
    const shown: boolean[] = [];
    dialog.visibleChange.subscribe(v => shown.push(v));
    open();
    pick('c-email');
    api.addMembers.and.returnValue(of({ added: [], updated: 0, kept: 0, failed: [{ name: 'Mona', reason: 'Converted leads cannot join.' }] }));
    dialog.save();
    expect(api.addMembers).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'c-email' }), [{ id: 'k1', name: 'Mona', type: 'Lead' }], 'Planned',
      { overwriteStatus: false });
    expect(shown).toEqual([]);

    api.addMembers.and.returnValue(of({ added: [{ id: 'm2' }], updated: 0, kept: 0, failed: [] }));
    dialog.save();
    expect(shown).toEqual([false]);
  });

  it('starts empty again each time it opens', () => {
    open();
    pick('c-email');
    open();
    expect(dialog.campaignId).toBeNull();
    expect(dialog.status).toBeNull();
  });
});
