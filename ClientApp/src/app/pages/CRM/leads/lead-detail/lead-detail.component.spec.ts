import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { LeadDetailComponent, leadServerActivities } from './lead-detail.component';
import { RecordTimelineService, meetingCarriesWho, TimelineItem } from '../../shared/record-timeline.service';
import { ActivityAttendeeService } from '../../activities/activity-attendees/activity-attendee.service';
import { EmailLogService } from '../../shared/email-log.service';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { ContactService } from '../../contacts/contact.service';
import { AccountsService } from '../../accounts/accounts.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { LeadsService } from '../leads.service';
import { DUPLICATE_CHECK_WARNING } from '../lead-account-match';
import { CrmPageApi } from '../../shared/server-paging';

describe('LeadDetailComponent', () => {
  let component: LeadDetailComponent;
  let fixture: ComponentFixture<LeadDetailComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeadDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LeadDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('has a toast of its own: the page has its own MessageService, so none of its messages showed without one', () => {
    expect(fixture.nativeElement.querySelector('p-toast')).not.toBeNull();
  });

  describe('Delete', () => {
    const LEAD = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0d';
    const leads = () => TestBed.inject(LeadsService);
    const toast = () => spyOn(fixture.debugElement.injector.get(MessageService), 'add');

    it('deletes the lead on the server and goes back to the list', () => {
      const del = spyOn(leads(), 'delete').and.returnValue(of({} as any));
      const nav = spyOn((component as any).router, 'navigate').and.resolveTo(true);
      const add = toast();
      component.leadId = LEAD;
      component.displayDeleteDialog = true;

      component.confirmDelete();

      expect(del).toHaveBeenCalledOnceWith(LEAD);
      expect(component.displayDeleteDialog).toBeFalse();
      expect(nav).toHaveBeenCalledWith(['/crm/leads']);
      expect(add.calls.mostRecent().args[0].severity).toBe('success');
    });

    it('says why and stays on the lead when the server refuses', () => {
      spyOn(leads(), 'delete').and.returnValue(throwError(() => ({ status: 409, error: { title: 'This lead has open activities.' } })));
      const nav = spyOn((component as any).router, 'navigate').and.resolveTo(true);
      const add = toast();
      component.leadId = LEAD;
      component.displayDeleteDialog = true;

      component.confirmDelete();

      expect(nav).not.toHaveBeenCalled();
      expect(component.displayDeleteDialog).withContext('the dialog stays open').toBeTrue();
      expect(component.deleting).toBeFalse();
      expect(add.calls.mostRecent().args[0].severity).toBe('error');
    });
  });

  // The lead is read from the server when the page opens; the list's row is never shown in its place.
  describe('the Description', () => {
    it('shows and saves the note, with the name line left as the server has it', () => {
      (component as any)._applyLeadData(TestBed.inject(LeadsService).fromLeadDto({
        id: 'l1', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', description: 'Mary Buyer', note: 'Met at the expo',
      }));
      expect(component.leadName).toBe('Mary Buyer');
      expect(component.leadData.desc).toBe('Met at the expo');

      component.leadData.desc = 'Wants a demo';
      expect(TestBed.inject(LeadsService).toLeadDto(component.leadData)).toEqual(jasmine.objectContaining({ note: 'Wants a demo', description: 'Mary Buyer' }));
    });
  });

  describe('loading the lead', () => {
    const LEAD = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0b';
    const text = () => (fixture.nativeElement as HTMLElement).textContent || '';

    it('shows a loader until the server answers, then the lead as the server holds it', () => {
      const lead = new Subject<any>();
      spyOn(TestBed.inject(LeadsService), 'getById').and.returnValue(lead);
      component.leadId = LEAD;
      component.loadLead();
      fixture.detectChanges();
      expect(component.loadState).toBe('loading');
      expect(text()).toContain('Loading lead');

      lead.next({ id: LEAD, firstName: 'Mona', lastName: 'Adel', isConverted: false, primaryCampaignId: null });
      lead.complete();
      expect(component.loadState).toBe('ready');
      expect(component.leadData.firstName).toBe('Mona');
    });

    it('says why the lead could not be read, and reads it again on Try again', () => {
      const getById = spyOn(TestBed.inject(LeadsService), 'getById')
        .and.returnValue(throwError(() => ({ status: 503, error: { title: 'The CRM is down.' } })));
      component.leadId = LEAD;
      component.loadLead();
      fixture.detectChanges();
      expect(component.loadState).toBe('error');
      expect(component.loadError).toBe('The CRM is down.');
      expect(text()).toContain('The CRM is down.');

      getById.and.returnValue(of({ id: LEAD, lastName: 'Adel' }));
      (fixture.nativeElement.querySelector('[data-test="lead-retry"]') as HTMLButtonElement).click();
      expect(getById).toHaveBeenCalledTimes(2);
      expect(component.loadState).toBe('ready');
    });

    it('says the lead is not there for an id the server does not know', () => {
      spyOn(TestBed.inject(LeadsService), 'getById').and.returnValue(throwError(() => ({ status: 404, error: { title: 'Not Found' } })));
      component.leadId = LEAD;
      component.loadLead();
      expect(component.loadState).toBe('notFound');
      component.leadId = 'lead-1';
      component.loadLead();
      expect(component.loadState).toBe('notFound');
    });

    it('names the Primary Campaign Source from the campaigns: the server sends its id only', () => {
      component.primaryCampaignOptions = [{ label: 'Spring Webinar', value: 'c1' }];
      component.leadData = { id: LEAD, primaryCampaignId: 'c1' };
      expect(component.primaryCampaignName).toBe('Spring Webinar');
      component.leadData = { id: LEAD, primaryCampaignId: null };
      expect(component.primaryCampaignName).toBe('');
    });
  });

  describe('Convert', () => {
    const LEAD = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0c';
    const ACCOUNT = '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a0a';
    const CONTACT = '0c0c0c0c-0c0c-40c0-80c0-0c0c0c0c0c0c';

    const ready = () => {
      component.leadId = LEAD;
      component.leadData = { id: LEAD, firstName: 'Mona', lastName: 'Adel', company: 'Veynor', phone: '0100', status: 'Contacted', amount: 10, expectedCloseDate: '2026-12-01' };
      component.leadOwnerId = 'u-1';
      component.newOpportunityName = 'Veynor';
      component.convertAmount = 10;
      component.convertCloseDate = new Date(2026, 11, 1);
    };

    it('keeps the dialog open on a refusal, and links what the attempt created when Convert is pressed again', () => {
      const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(throwError(() => ({
        error: { title: 'The lead was not converted: No.' }, created: { accountId: ACCOUNT, contactId: CONTACT },
      })));
      ready();
      component.displayConvertDialog = true;
      component.confirmConvert();
      expect(component.displayConvertDialog).toBeTrue();
      expect(component.isConverting).toBeFalse();

      convert.and.returnValue(of({ accountId: ACCOUNT, contactId: CONTACT, opportunityId: undefined }));
      component.confirmConvert();
      expect(convert.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        accountMode: 'existing', existingAccountId: ACCOUNT, contactMode: 'existing', existingContactId: CONTACT,
      }));
      expect(component.leadData.isConverted).toBeTrue();
      expect(component.displayConvertDialog).toBeFalse();
    });

    it('does not open for a lead the server says is converted', () => {
      ready();
      component.leadData = { ...component.leadData, isConverted: true };
      component.openConvertDialog();
      expect(component.displayConvertDialog).toBeFalse();
    });
  });

  // The status the list shows and the status this page shows used to disagree for every lead
  // whose status was not one of five hard-coded names: an unrecognised one became "New".
  // The tenant defines its own lead states, so that was most of them.
  describe('lead status', () => {
    const apply = (data: any) => (component as any)._applyLeadData(data);

    it('keeps a status the fixed workflow list does not name', () => {
      apply({ id: 'l1', firstName: 'Noah', lastName: 'Ibrahim', status: 'Open' });
      expect(component.leadData.status).toBe('Open');
    });

    it('keeps Converted instead of turning it into New', () => {
      apply({ id: 'l2', firstName: 'Sama', lastName: 'Nour', status: 'Converted' });
      expect(component.leadData.status).toBe('Converted');
    });

    it('still translates the opportunity stage names a converted lead came back with', () => {
      apply({ id: 'l3', firstName: 'A', lastName: 'B', status: 'Closed Won' });
      expect(component.leadData.status).toBe('Qualified');
    });

    it('falls back to New only when the lead carries no status at all', () => {
      apply({ id: 'l4', firstName: 'A', lastName: 'B' });
      expect(component.leadData.status).toBe('New');
    });

    it('treats the server flag as converted, whatever the status says', () => {
      apply({ id: 'l5', firstName: 'Sama', lastName: 'Nour', status: 'New', isConverted: true });
      expect(component.isConverted()).toBeTrue();
    });

    it('does not call a lead converted when it is merely in progress', () => {
      apply({ id: 'l6', firstName: 'A', lastName: 'B', status: 'Contacted', isConverted: false });
      expect(component.isConverted()).toBeFalse();
    });
  });

  // The path: the open statuses in lifecycle order, then closing the lead.
  describe('status path', () => {
    const apply = (data: any) => (component as any)._applyLeadData(data);
    const states = () => component.pathSteps.map((s, i) => component.stepState(s, i));
    const labels = () => component.pathSteps.map(s => s.label);
    const loadStatuses = (statuses: string[]) => {
      component.tenantStatuses = statuses;
      (component as any).refreshStatusChoices();
    };

    beforeEach(() => loadStatuses(['Unqualified', 'New', 'Nurturing', 'Qualified', 'Contacted']));

    it('lists New, Contacted, Nurturing, then the closing step', () => {
      apply({ id: 'p1', lastName: 'A', status: 'Contacted', isConverted: false });
      expect(labels()).toEqual(['New', 'Contacted', 'Nurturing', 'Converted']);
      expect(states()).toEqual(['done', 'current', 'todo', 'todo']);
    });

    it('offers the next status, and closing after the last open one', () => {
      apply({ id: 'p2', lastName: 'A', status: 'New', isConverted: false });
      expect(component.getButtonLabel()).toBe('Mark Status as Complete');
      expect(component.statusButtonDisabled).toBeFalse();
      apply({ id: 'p2', lastName: 'A', status: 'Nurturing', isConverted: false, amount: 10, expectedCloseDate: '2026-12-01' });
      expect(component.getButtonLabel()).toBe('Select Closed Status');
    });

    it('shows a converted lead with every step done and nothing to change', () => {
      apply({ id: 'p3', lastName: 'A', status: 'Qualified', isConverted: true });
      expect(states()).toEqual(['done', 'done', 'done', 'won']);
      expect(component.statusLabel).toBe('Converted');
      component.selectStep('New');
      expect(component.selectedStep).toBeNull();
    });

    it('shows an unqualified lead closed as lost, reopened by picking an open step', () => {
      apply({ id: 'p4', lastName: 'A', status: 'Unqualified', isConverted: false });
      expect(states()).toEqual(['todo', 'todo', 'todo', 'lost']);
      expect(labels()[3]).toBe('Unqualified');
      expect(component.statusButtonDisabled).toBeTrue();
      component.selectStep('Contacted');
      expect(component.statusButtonDisabled).toBeFalse();
      expect(component.getButtonLabel()).toBe('Mark as Current Status');
    });

    it('asks how to close when the closing step is applied', () => {
      apply({ id: 'p5', lastName: 'A', status: 'Contacted', isConverted: false });
      component.selectStep(component.CLOSED_STEP);
      component.handleStatusAction();
      expect(component.displayCloseDialog).toBeTrue();
    });

    it('asks for the amount and close date before Nurturing', () => {
      apply({ id: 'p6', lastName: 'A', status: 'Contacted', isConverted: false, amount: null });
      component.requestStageChange('Nurturing');
      expect(component.displayRequiredFieldsDialog).toBeTrue();
      expect(component.requiredFieldsMissing.map(m => m.key)).toEqual(['amount', 'expectedCloseDate']);
    });

    it('does not offer Converted or Unqualified in the inline Lead Status dropdown', () => {
      apply({ id: 'p7', lastName: 'A', status: 'New', isConverted: false });
      expect(component.statusOptions.map(o => o.value)).toEqual(['New', 'Contacted', 'Nurturing']);
    });
  });

  // The Convert Lead dialog: link to what exists instead of duplicating it.
  describe('the duplicate check on Convert', () => {
    const open = () => {
      component.leadData = { ...component.leadData, id: 'l1', firstName: 'Sama', lastName: 'Nour', company: 'Veynor', email: 'sama@veynor.example' };
      component.openConvertDialog();
    };
    const warnings = (toast: jasmine.Spy) => toast.calls.allArgs().filter(([message]) => message === DUPLICATE_CHECK_WARNING).length;

    beforeEach(() => spyOn(TestBed.inject(OpportnitiesService), 'getOpportunityStagesLookup').and.returnValue(of([])));

    it('warns once, however many searches failed, and leaves the dialog open to convert', () => {
      const toast = spyOn((component as any).messageService, 'add');
      spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(throwError(() => ({ status: 500 })));
      open();
      expect(warnings(toast)).toBe(1);
      expect(component.displayConvertDialog).toBeTrue();
      expect(component.convertChoicesLoading).toBeFalse();

      // Opened again, the check is tried again and the warning says so again.
      open();
      expect(warnings(toast)).toBe(2);
    });

    it('warns when the opportunities of the chosen account could not be read', () => {
      const toast = spyOn((component as any).messageService, 'add');
      spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string) =>
        (entity === 'Opportunitys' ? throwError(() => ({ status: 500 })) : of({ items: [], total: 0 })) as any);
      open();
      expect(warnings(toast)).toBe(0);
      component.accountMode = 'existing';
      component.selectedAccountId = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
      (component as any).loadAccountChoices(component.selectedAccountId);
      expect(warnings(toast)).toBe(1);
    });

    it('keeps the currency of a chosen account\'s deal', () => {
      const deal = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
      spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string) =>
        of({ items: entity === 'Opportunitys' ? [{ id: deal, description: 'Deal', amount: 10000, currencyCode: 'SAR' }] : [], total: 0 }) as any);
      open();
      component.accountMode = 'existing';
      component.selectedAccountId = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
      (component as any).loadAccountChoices(component.selectedAccountId);
      component.selectedOpportunityId = deal;
      expect(component.getSelectedOpportunityDetails()?.currencyCode).toBe('SAR');
    });
  });

  describe('convert dialog', () => {
    const ACME = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
    const OTHER = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
    const contact = (id: string, accountId: string, email: string, first = 'Sara', last = 'Adel') =>
      ({ id, firstName: first, lastName: last, email, phone: '', accountId });

    beforeEach(() => {
      component.leadData = {
        ...component.leadData, company: 'Acme', firstName: 'Sara', lastName: 'Adel', email: 'sara@acme.example',
        amount: 1200, expectedCloseDate: '2026-12-31',
      };
      component.accounts = [{ id: ACME, name: 'Acme' }, { id: OTHER, name: 'Other Co' }];
      component.convertContacts = [
        contact('c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1', ACME, 'sara@acme.example'),
        contact('c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2', OTHER, 'x@other.example', 'Omar', 'Zaki'),
      ];
      component.convertOpportunities = [
        { id: 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1', name: 'Acme deal', accountId: ACME, stage: 'Qualify', amount: 10, closeDate: null },
        { id: 'd2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2', name: 'Other deal', accountId: OTHER, stage: 'Qualify', amount: 10, closeDate: null },
      ];
      component.accountMode = 'new';
      component.contactMode = 'new';
      component.oppMode = 'new';
      component.dontCreateOpp = false;
      component.leadOwnerId = 'u-1';
      component.newOpportunityName = 'Acme';
      component.convertAmount = 1200;
      component.convertCloseDate = new Date(2026, 11, 31);
      // "Acme" is on file: a new one is only created once confirmed (tested below).
      component.confirmNewAccount = true;
    });

    it('asks to choose the matching account, or to confirm a new one, before creating a duplicate', () => {
      component.confirmNewAccount = false;
      component.leadData = { ...component.leadData, company: 'ACME Inc.' };
      expect(component.matchingAccounts.map(a => a.id)).toEqual([ACME]);
      expect(component.getConvertValidationError()).toContain('An account like this already exists');
      component.confirmNewAccount = true;
      expect(component.getConvertValidationError()).toBeNull();
      component.useMatchingAccount(component.matchingAccounts[0]);
      expect(component.accountMode).toBe('existing');
      expect(component.selectedAccountId).toBe(ACME);
      expect(component.confirmNewAccount).toBeFalse();
    });

    it('offers only the chosen account\'s contacts and opportunities, and none for a new account', () => {
      expect(component.contactOptions).toEqual([]);
      expect(component.opportunityOptions).toEqual([]);
      component.accountMode = 'existing';
      component.selectedAccountId = ACME;
      expect(component.contactOptions.map(o => o.value)).toEqual(['c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1']);
      expect(component.opportunityOptions.map(o => o.value)).toEqual(['d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1']);
    });

    it('drops a contact and opportunity picked for another account when the account changes', () => {
      component.accountMode = 'existing';
      component.selectedAccountId = ACME;
      component.selectedContactId = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
      component.selectedOpportunityId = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
      component.selectedAccountId = OTHER;
      component.onConvertAccountChange();
      expect(component.selectedContactId).toBeNull();
      expect(component.selectedOpportunityId).toBeNull();
    });

    it('points out the account and contact the lead already matches, and links to them', () => {
      expect(component.matchingAccounts.map(a => a.id)).toEqual([ACME]);
      expect(component.matchingContacts.map(c => c.id)).toEqual(['c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1']);
      component.useMatchingContact(component.matchingContacts[0]);
      expect(component.accountMode).toBe('existing');
      expect(component.selectedAccountId).toBe(ACME);
      expect(component.contactMode).toBe('existing');
      expect(component.selectedContactId).toBe('c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1');
      expect(component.getConvertValidationError()).toBeNull();
    });

    it('requires the amount and close date of a new opportunity', () => {
      expect(component.getConvertValidationError()).toBeNull();
      component.convertAmount = null;
      expect(component.getConvertValidationError()).toBe('Amount is required.');
      component.convertAmount = 0;
      component.convertCloseDate = null;
      expect(component.getConvertValidationError()).toBe('Close Date is required.');
    });

    it('needs an existing account for an existing contact', () => {
      component.contactMode = 'existing';
      expect(component.getConvertValidationError()).toBe('Choose an existing Account to link one of its Contacts.');
    });

    it('empties the opportunity when none is to be created, and fills it again from the lead', () => {
      component.oppMode = 'existing';
      component.dontCreateOpp = true;
      component.onDontCreateOppChange();
      expect([component.newOpportunityName, component.convertAmount, component.convertCloseDate, component.oppMode])
        .toEqual(['', null, null, 'new']);
      expect(component.getConvertValidationError()).toBeNull();

      component.dontCreateOpp = false;
      component.onDontCreateOppChange();
      expect(component.newOpportunityName).toBe('Acme');
      expect(component.convertAmount).toBe(1200);
      expect(component.convertCloseDate).toBeTruthy();
    });

    it('tidies the opportunity name the way it is saved', () => {
      component.newOpportunityName = ' -- Acme -- Renewal - ';
      component.tidyOpportunityName();
      expect(component.newOpportunityName).toBe('Acme - Renewal');
    });
  });
  // Calls, tasks and events are saved on the server first, as on the contact, account and
  // opportunity pages: the lead used to show them at once and sync them later.
  describe('activities, server first', () => {
    const LEAD = '00000000-0000-4000-8000-00000000000a';
    let dialogs: { fail: jasmine.Spy; close: jasmine.Spy };

    beforeEach(() => {
      component.leadId = LEAD;
      dialogs = { fail: jasmine.createSpy('fail'), close: jasmine.createSpy('close') };
      component.activityDialogs = dialogs as any;
      component.activities = [];
    });

    it('shows a call once the server has it, with its result and duration, and closes the dialog', () => {
      const logCall = spyOn(TestBed.inject(RecordTimelineService), 'logCall').and.returnValue(of('00000000-0000-4000-8000-0000000000c1'));
      component.onActivitySave({
        kind: 'call', assignedTo: 'user-1', subject: 'Intro call', parentId: null, comments: 'Wants a quote', when: new Date(),
        callResult: 'Connected', durationMinutes: 12, followUp: null, whoId: LEAD, related: null,
      });
      expect(logCall.calls.mostRecent().args[0]).toEqual({ leadId: LEAD });
      expect(logCall.calls.mostRecent().args[1].result).toBe('Connected · 12 min · Wants a quote');
      expect(component.activities[0].serverId).toBe('00000000-0000-4000-8000-0000000000c1');
      expect(dialogs.close).toHaveBeenCalled();
      expect(component.savingActivity).toBeFalse();
    });

    it('keeps nothing, and keeps the dialog open with the reason, when the server refuses a task', () => {
      const timeline = TestBed.inject(RecordTimelineService);
      spyOn(timeline, 'logTask').and.callFake(() => { timeline.lastFailure = 'Description is too short.'; return of(null); });
      component.onActivitySave({
        kind: 'task', subject: 'Follow up', parentId: null, dueDate: null, priority: 'Normal', status: 'Not Started', assignedTo: 'u1',
        comments: '', whoId: LEAD, related: null,
      });
      expect(component.activities).toEqual([]);
      expect(dialogs.fail).toHaveBeenCalledWith('Description is too short.');
      expect(dialogs.close).not.toHaveBeenCalled();
    });

    it('schedules an event on the server with the lead on it, its location and reminder, and shows it under the server id', () => {
      const timeline = TestBed.inject(RecordTimelineService);
      const log = spyOn(timeline, 'logMeeting').and.returnValue(of('00000000-0000-4000-8000-0000000000e1'));
      const invite = spyOn(TestBed.inject(ActivityAttendeeService), 'inviteAll');
      const start = new Date('2030-01-01T10:00:00');
      const end = new Date('2030-01-01T11:30:00');
      component.onActivitySave({
        kind: 'meeting', subject: 'Demo', parentId: null, description: 'Product demo', start, end,
        location: 'Head office', whoId: LEAD, related: null, attendees: [], reminderMinutes: 15,
      });
      const [ref, meeting] = log.calls.mostRecent().args;
      expect(ref).toEqual({ leadId: LEAD });
      expect(meeting).toEqual(jasmine.objectContaining({
        subject: 'Demo', start, end, agenda: 'Product demo', location: 'Head office',
        reminderMinutesBefore: 15, reminderAt: new Date('2030-01-01T09:45:00'),
      }));
      // No one else invited: no attendee is sent.
      expect(invite).not.toHaveBeenCalled();
      expect(component.activities[0].serverId).toBe('00000000-0000-4000-8000-0000000000e1');
      expect(dialogs.close).toHaveBeenCalled();
    });

    it('keeps nothing it saved on this device', () => {
      const setItem = spyOn(Storage.prototype, 'setItem').and.callThrough();
      spyOn(TestBed.inject(RecordTimelineService), 'logTask').and.returnValue(of('00000000-0000-4000-8000-0000000000e3'));
      component.onActivitySave({
        kind: 'task', subject: 'Send quote', parentId: null, dueDate: new Date('2030-01-02'), priority: 'High', status: 'Not Started',
        assignedTo: 'u1', comments: '', whoId: LEAD, related: null,
      });
      expect(component.activities[0].serverId).toBe('00000000-0000-4000-8000-0000000000e3');
      expect(setItem.calls.allArgs().filter(([key]) => /crm/i.test(String(key)))).toEqual([]);
    });

    it('records an email on the server before it opens, and keeps nothing when the server refuses it', () => {
      const emailLog = TestBed.inject(EmailLogService);
      const record = spyOn(emailLog, 'recordAndOpen').and.returnValue(of('00000000-0000-4000-8000-0000000000f1'));
      component.onActivitySave({ kind: 'email', subject: 'Quote', parentId: null, to: 'a@b.co', cc: '', bcc: '', body: '' });
      expect(record.calls.mostRecent().args[0].leadId).toBe(LEAD);
      expect(component.activities[0].serverId).toBe('00000000-0000-4000-8000-0000000000f1');
      expect(dialogs.close).toHaveBeenCalled();

      component.activities = [];
      record.and.callFake(() => { emailLog.lastFailure = 'No route.'; return of(null); });
      component.onActivitySave({ kind: 'email', subject: 'Quote', parentId: null, to: 'a@b.co', cc: '', bcc: '', body: '' });
      expect(component.activities).toEqual([]);
      expect(dialogs.fail).toHaveBeenCalledWith('No route.');
    });

    it('sends an event with what it is related to, a contract included', () => {
      const log = spyOn(TestBed.inject(RecordTimelineService), 'logMeeting').and.returnValue(of('00000000-0000-4000-8000-0000000000e2'));
      const start = new Date('2030-01-01T10:00:00');
      const related = { type: 'contract' as const, id: '00000000-0000-4000-8000-0000000000ac', name: 'CT-00001' };
      component.onActivitySave({
        kind: 'meeting', subject: 'Demo', parentId: null, description: '', start, end: new Date(start.getTime() + 3600000),
        location: '', whoId: LEAD, related, attendees: [],
      });
      expect(log.calls.mostRecent().args[1].related).toEqual(related);
    });

    it('completes an activity on the server first, and keeps it open with the reason when the server refuses', () => {
      const SERVER = '00000000-0000-4000-8000-0000000000d1';
      component.activities = [{ id: 'a1', serverId: SERVER, type: 'task', status: 'upcoming', subject: 'Send quote', date: new Date(), dueDate: new Date(), notes: '' } as any];
      const timeline = TestBed.inject(RecordTimelineService);
      const complete = spyOn(timeline, 'completeActivity').and.callFake(() => { timeline.lastFailure = 'Not allowed.'; return of(false); });
      const toast = spyOn((component as any).messageService, 'add');
      component.completeTask({ activity: { id: 'a1' } as any, outcome: '', notes: 'Done' });
      expect(complete).toHaveBeenCalledWith('task', SERVER);
      expect(component.activities[0].status).toBe('upcoming');
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'error', detail: 'Not allowed.' }));

      complete.and.returnValue(of(true));
      component.completeTask({ activity: { id: 'a1' } as any, outcome: '', notes: 'Done' });
      expect(component.activities[0].status).toBe('done');
    });

    it('offers Mark Complete only to the assignee, whoever logged it, or an administrator', () => {
      const OTHER = '00000000-0000-4000-8000-0000000000b2';
      component.activities = [{
        id: 'a1', serverId: '00000000-0000-4000-8000-0000000000d1', type: 'task', status: 'upcoming', subject: 'Send quote',
        date: new Date(Date.now() + 86400000), dueDate: new Date(Date.now() + 86400000), notes: '',
        assignedToId: OTHER, createdById: OTHER,
      } as any];
      // The test user is granted everything, so an administrator: not here.
      TestBed.inject(ActivityAccessService).isAdmin = false;
      expect(component.timelineUpcoming[0].canComplete).toBeFalse();
    });

    it('keeps no event the server did not schedule, and says why', () => {
      const timeline = TestBed.inject(RecordTimelineService);
      spyOn(timeline, 'logMeeting').and.callFake(() => { timeline.lastFailure = 'The lead could not be added to the meeting: 404'; return of(null); });
      const start = new Date('2030-01-01T10:00:00');
      component.onActivitySave({
        kind: 'meeting', subject: 'Demo', parentId: null, description: '', start, end: new Date(start.getTime() + 3600000),
        location: '', whoId: LEAD, related: null, attendees: [],
      });
      expect(component.activities).toEqual([]);
      expect(dialogs.fail).toHaveBeenCalledWith('The lead could not be added to the meeting: 404');
    });

    it('keeps the event and closes the dialog when the attendees could not be attached, saying so mildly', () => {
      spyOn(TestBed.inject(RecordTimelineService), 'logMeeting').and.returnValue(of('00000000-0000-4000-8000-0000000000e4'));
      const invite = spyOn(TestBed.inject(ActivityAttendeeService), 'inviteAll').and.returnValue(of(['Sara Ali']));
      const toast = spyOn((component as any).messageService, 'add');
      const start = new Date('2030-01-01T10:00:00');
      const sara = { kind: 'contact', id: '00000000-0000-4000-8000-0000000000c5', name: 'Sara Ali', detail: '' } as any;
      component.onActivitySave({
        kind: 'meeting', subject: 'Demo', parentId: null, description: '', start, end: new Date(start.getTime() + 3600000),
        location: '', whoId: LEAD, related: null, attendees: [sara],
      });
      expect(invite).toHaveBeenCalledWith('00000000-0000-4000-8000-0000000000e4', [sara], { kind: 'lead', id: LEAD });
      expect(component.activities[0].serverId).toBe('00000000-0000-4000-8000-0000000000e4');
      expect(dialogs.close).toHaveBeenCalled();
      expect(dialogs.fail).not.toHaveBeenCalled();
      expect(toast.calls.allArgs().map((a: any[]) => a[0].severity)).toEqual(['success', 'warn']);
      expect((toast.calls.mostRecent().args[0] as any).summary).toBe('Event created, but attendees could not be attached: Sara Ali');
    });
  });
});

describe('LeadDetailComponent — activity timeline from the server', () => {
  const LEAD = '0b0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0d';
  let component: LeadDetailComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeadDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        MessageService, ConfirmationService, provideAllPermissions(),
      ],
    }).compileComponents();
    component = TestBed.createComponent(LeadDetailComponent).componentInstance;
    component.leadId = LEAD;
  });

  it('shows a loader while the activities are read, then the tasks, meetings and emails the server holds', () => {
    const items = new Subject<TimelineItem[]>();
    spyOn(TestBed.inject(RecordTimelineService), 'read').and.returnValue(items);
    spyOn(TestBed.inject(EmailLogService), 'forRecord').and.returnValue(of([
      { id: 'e1', subject: 'Quote', sentAt: '2030-01-01T09:00:00Z', to: 'a@b.co', from: 'Me' } as any,
    ]));
    component.loadActivities();
    expect(component.activitiesLoading).toBeTrue();
    expect(component.activities).toEqual([]);

    items.next([{ id: 't1', kind: 'task', subject: 'Call back', date: '2030-01-02T09:00:00Z', done: false } as TimelineItem]);
    items.complete();
    expect(component.activitiesLoading).toBeFalse();
    expect(component.activities.map(a => [a.type, a.serverId]).sort()).toEqual([['email', 'e1'], ['task', 't1']]);
  });

  it('says why the activities could not be read, shows none, and reads them again on Try again', () => {
    const read = spyOn(TestBed.inject(RecordTimelineService), 'read')
      .and.returnValue(throwError(() => ({ status: 503, error: { title: 'Tasks are down.' } })));
    spyOn(TestBed.inject(EmailLogService), 'forRecord').and.returnValue(of([]));
    component.loadActivities();
    expect(component.activitiesError).toBe('Tasks are down.');
    expect(component.activities).toEqual([]);

    read.and.returnValue(of([]));
    component.loadActivities();
    expect(read).toHaveBeenCalledTimes(2);
    expect(component.activitiesError).toBe('');
  });
});

describe('leadServerActivities', () => {
  it('keeps the lead\'s meetings on every read of its timeline, also the read after a save', () => {
    const item = (id: string, kind: TimelineItem['kind']) => ({ id, kind } as TimelineItem);
    const kept = leadServerActivities([item('t1', 'task'), item('m1', 'meeting')]).map(i => i.id);
    // The gateway takes LeadId on a meeting: a meeting scheduled here stays after the page reads again.
    expect(meetingCarriesWho('leadId')).toBeTrue();
    expect(kept).toEqual(['t1', 'm1']);
  });

});

describe('LeadDetailComponent — a converted lead', () => {
  let component: LeadDetailComponent;
  let fixture: ComponentFixture<LeadDetailComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeadDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        MessageService, ConfirmationService, provideAllPermissions(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LeadDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

    beforeEach(() => {
      component.leadData = { ...component.leadData, id: 'l1', firstName: 'Mona', lastName: 'Adel', status: 'Converted', isConverted: true,
        convertedContactId: '22222222-2222-4222-8222-222222222222', convertedOpportunityId: '44444444-4444-4444-8444-444444444444' };
      // As once the server's lead is read.
      component.loadState = 'ready';
      fixture.detectChanges();
    });

    it('takes no new activity and says where to log one', () => {
      const open = spyOn(component.activityDialogs!, 'open');
      const toast = spyOn((component as any).messageService, 'add');
      component.openTaskModal();
      component.openLogCallDialog();
      component.openEventDialog();
      component.openQuickEmailDialog();
      expect(open).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'This lead is converted' }));
    });

    it('links the account, contact and opportunity it became in the top banner, also after a reload', () => {
      const ACCOUNT = '33333333-3333-4333-8333-333333333333';
      component.leadData = { ...component.leadData, accountId: ACCOUNT };
      spyOn(TestBed.inject(ContactService), 'getContactById').and.returnValue(of({ fullName: 'Mona Adel' } as any));
      spyOn(TestBed.inject(AccountsService), 'getById').and.returnValue(of({ name: 'Veynor' } as any));
      spyOn(TestBed.inject(OpportnitiesService), 'getById').and.returnValue(of({ description: 'Veynor renewal' } as any));
      (component as any).nameConvertedRecords();
      fixture.detectChanges();
      const banner = fixture.nativeElement.querySelector('.lead-converted-banner') as HTMLElement;
      const links = Array.from(banner.querySelectorAll('a')).map(a => [a.getAttribute('href'), a.textContent!.trim()]);
      expect(links).toEqual([
        [`/crm/leads/account-detail/${ACCOUNT}`, 'Veynor'],
        ['/crm/leads/contact-detail/22222222-2222-4222-8222-222222222222', 'Mona Adel'],
        ['/crm/leads/opportunity-detail/44444444-4444-4444-8444-444444444444', 'Veynor renewal'],
      ]);
    });

    it('leaves the opportunity out of the banner when the conversion made none', () => {
      component.leadData = { ...component.leadData, convertedOpportunityId: null };
      fixture.detectChanges();
      const banner = fixture.nativeElement.querySelector('.lead-converted-banner') as HTMLElement;
      expect(banner.textContent).not.toContain('Opportunity:');
      expect(component.noOpportunityLabel).toBe('Do not create a new Opportunity upon conversion');
    });

    it('offers nothing the server refuses: no Edit, no pencils, and the menu\'s write actions closed', () => {
      component.access = { canUpdate: true, canDelete: true };
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('[data-test="lead-edit"]')).toBeNull();
      expect(page.querySelector('.edit-icon-small')).toBeNull();
      const closed = component.moreActions.filter(i => !i.separator && i.label !== 'Delete');
      expect(closed.map(i => i.label)).toEqual(['Change Owner', 'Change Status', 'New Task', 'Log a Call', 'New Event']);
      expect(closed.every(i => i.disabled && i.title === 'A converted lead is read-only.')).toBeTrue();
    });

    it('keeps Edit and the pencils for a lead that is still open', () => {
      component.leadData = { ...component.leadData, status: 'New', isConverted: false };
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('[data-test="lead-edit"]')).not.toBeNull();
      expect(page.querySelector('.edit-icon-small')).not.toBeNull();
    });

    it('hides the activity buttons, shows where activities go, and keeps its history view-only', () => {
      fixture.detectChanges();
      const page = fixture.nativeElement as HTMLElement;
      expect(page.querySelector('crm-activity-toolbar')).toBeNull();
      const note = page.querySelector('.lead-converted-activity-note') as HTMLElement;
      expect(note.textContent).toContain('no activity can be added here');
      const links = Array.from(note.querySelectorAll('a')).map(a => a.getAttribute('href'));
      expect(links).toContain('/crm/leads/contact-detail/22222222-2222-4222-8222-222222222222');
      expect(links).toContain('/crm/leads/opportunity-detail/44444444-4444-4444-8444-444444444444');
    });

  describe('the header', () => {
    const labels = (items: any[]) => items.map(i => i.separator ? '—' : i.label);
    beforeEach(() => { component.access = { canUpdate: true, canDelete: true }; });

    it('closes Edit, Change Owner, Change Status and Delete for a user without the leads permissions, and says why', () => {
      component.access = { canUpdate: false, canDelete: false };
      component.leadData = { id: 'l1', firstName: 'Sara', lastName: 'Ali', status: 'New' };
      fixture.detectChanges();
      const edit = fixture.nativeElement.querySelector('[data-test="lead-edit"]') as HTMLButtonElement;
      expect(edit.disabled).toBeTrue();
      expect(edit.title).toBe('You do not have permission to edit leads.');
      const byLabel = (label: string) => component.moreActions.find(i => i.label === label)!;
      expect(['Change Owner', 'Change Status', 'Delete'].map(l => byLabel(l).disabled)).toEqual([true, true, true]);
      expect(byLabel('Change Owner').title).toBe('You do not have permission to edit leads.');
      expect(byLabel('Delete').title).toBe('You do not have permission to delete leads.');
    });

    it('keeps Convert and Edit as buttons; Change Owner, Change Status, Delete and the quick actions are in its ▾', () => {
      component.leadData = { id: 'l1', firstName: 'Sara', lastName: 'Ali', status: 'New' };
      expect(labels(component.moreActions))
        .toEqual(['Change Owner', 'Change Status', '—', 'New Task', 'Log a Call', 'New Event', '—', 'Delete']);
      expect(component.moreActions.some(i => i.disabled)).toBeFalse();
    });

    it('keeps a converted lead\'s owner and status, and says why', () => {
      component.leadData = { id: 'l1', lastName: 'Ali', status: 'Converted', isConverted: true };
      const [owner, status] = component.moreActions;
      const del = component.moreActions.find(i => i.label === 'Delete')!;
      expect([owner.disabled, status.disabled, del.disabled]).toEqual([true, true, false]);
      expect(owner.title).toBe('A converted lead is read-only.');
    });

    it('offers the open statuses and Unqualified, not Converted, and asks no reason (the server has no field for it)', () => {
      const options = component.statusDialogOptions;
      expect(options.map(o => o.value)).not.toContain('Converted');
      expect(options.map(o => o.value)).toContain('Unqualified');
      expect(options.some(o => o.needsReason)).toBeFalse();
    });

    it('closes the lead as Unqualified on the server, and keeps the dialog open with the reason when refused', () => {
      const leads = TestBed.inject(LeadsService);
      const set = spyOn(leads, 'setLeadStatus').and.returnValue(throwError(() => ({ error: { title: 'No Unqualified state.' } })));
      spyOn(leads, 'getById').and.returnValue(of({ id: 'l1', lastName: 'Ali', leadState: 'Unqualified' }));
      component.leadId = 'l1';
      component.leadData = { id: 'l1', lastName: 'Ali', status: 'Contacted' };
      component.displayUnqualifyDialog = true;
      component.confirmUnqualify();
      expect(component.displayUnqualifyDialog).toBeTrue();
      expect(component.leadData.status).toBe('Contacted');

      set.and.returnValue(of({ saved: 'server' as const }));
      component.confirmUnqualify();
      expect(set).toHaveBeenCalledWith('l1', 'Unqualified');
      expect(component.displayUnqualifyDialog).toBeFalse();
      expect(component.leadData.status).toBe('Unqualified');
    });
  });
});
