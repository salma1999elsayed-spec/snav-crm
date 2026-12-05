import { SimpleChange } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';

import { CrmCampaignHistoryComponent } from './crm-campaign-history.component';

describe('CrmCampaignHistoryComponent', () => {
  const LEAD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  const member = { id: 'm1', campaignId: 'c1', campaignName: 'Spring mailing', contactId: LEAD, contactName: 'Mona',
    memberType: 'Lead', status: 'Planned', addedDate: new Date('2026-10-01') } as any;
  let api: { members: jasmine.Spy; campaignsByIds: jasmine.Spy; updateMemberStatus: jasmine.Spy; deleteMember: jasmine.Spy };
  let messages: { add: jasmine.Spy };
  let history: CrmCampaignHistoryComponent;

  beforeEach(() => {
    api = {
      members: jasmine.createSpy('members').and.returnValue(of([member])),
      campaignsByIds: jasmine.createSpy('campaignsByIds').and.returnValue(of([{ id: 'c1', name: 'Spring mailing', type: 'Email', status: 'In Progress' }])),
      updateMemberStatus: jasmine.createSpy('update'),
      deleteMember: jasmine.createSpy('delete'),
    };
    messages = { add: jasmine.createSpy('toast') };
    history = new CrmCampaignHistoryComponent(api as any, messages as any);
    history.recordId = LEAD;
    history.ngOnChanges({ recordId: new SimpleChange('', LEAD, true) });
  });

  afterEach(() => history.ngOnDestroy());

  it('reads the record\'s campaigns from the server, with their name, campaign status and type', () => {
    expect(api.members).toHaveBeenCalledWith({ leadIds: [LEAD] });
    expect(api.campaignsByIds).toHaveBeenCalledWith(['c1']);
    expect(history.members.map(m => m.id)).toEqual(['m1']);
    expect(history.campaignStatus(member)).toBe('In Progress');
    expect(history.chipTone('In Progress')).toBe('open');
    expect(history.chipTone('Completed')).toBe('done');
    expect(history.campaignType(member)).toBe('Email');
    expect(history.loading).toBeFalse();
  });

  it('says why it could not be read, shows nothing older, and reads it again on Try again', () => {
    api.members.and.returnValue(throwError(() => ({ status: 0 })));
    history.load();
    expect(history.members).toEqual([]);
    expect(history.error).toBe('The server could not be reached.');

    api.members.and.returnValue(of([member]));
    history.load();
    expect(history.error).toBe('');
    expect(history.members.map(m => m.id)).toEqual(['m1']);
  });

  it('shows the status picked while the server takes it, then the server\'s status and "Saved"', () => {
    const answer = new Subject<any>();
    api.updateMemberStatus.and.returnValue(answer);
    history.changeStatus(member, 'Sent');
    expect(history.shownStatus(member)).toBe('Sent');
    expect(history.busy.has('m1')).toBeTrue();

    answer.next({ ...member, status: 'Sent' });
    answer.complete();
    expect(history.busy.has('m1')).toBeFalse();
    expect(history.saved.has('m1')).toBeTrue();
    expect(history.members[0].status).toBe('Sent');
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Member status updated' }));
  });

  it('goes back to the server\'s status, with the reason, when the change is refused', () => {
    api.updateMemberStatus.and.returnValue(throwError(() => ({ status: 400, error: { title: 'The campaign is closed.' } })));
    history.changeStatus(member, 'Sent');
    expect(history.shownStatus(member)).toBe('Planned');
    expect(history.busy.has('m1')).toBeFalse();
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'The campaign is closed.' }));
  });

  it('removes a campaign on the server once asked and confirmed, then reads the list again', () => {
    api.deleteMember.and.returnValue(of(undefined));
    api.members.calls.reset();
    api.members.and.returnValue(of([]));
    history.confirming = 'm1';
    history.remove(member);
    expect(api.deleteMember).toHaveBeenCalledWith('m1');
    expect(history.confirming).toBeNull();
    expect(api.members).toHaveBeenCalledTimes(1);
    expect(history.members).toEqual([]);
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Removed from campaign' }));
  });
});
