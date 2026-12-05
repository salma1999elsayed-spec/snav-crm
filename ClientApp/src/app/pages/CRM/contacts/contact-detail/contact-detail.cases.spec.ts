import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CrmDataService } from '../../leads/crm-data.service';
import { AccountsService } from '../../accounts/accounts.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { ContactDetailComponent } from './contact-detail.component';
import { RecordTimelineService } from '../../shared/record-timeline.service';
import { LeadNamesService } from '../../shared/lead-names.service';
import { HttpErrorResponse } from '@angular/common/http';
import { throwError } from 'rxjs';
import { CaseApiService, caseFromServer } from '../../cases/case-api.service';
import { ContactService } from '../contact.service';

const EMPTY_PAGE = { Data: [], TotalCount: 0 } as any;
const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1';

describe('ContactDetailComponent — Related Cases', () => {
  let component: ContactDetailComponent;
  let fixture: ComponentFixture<ContactDetailComponent>;
  let data: CrmDataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContactDetailComponent],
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

    fixture = TestBed.createComponent(ContactDetailComponent);
    component = fixture.componentInstance;
    spyOn(TestBed.inject(OpportnitiesService), 'LoadDate').and.returnValue(of(EMPTY_PAGE));
    spyOn(TestBed.inject(AccountsService), 'getLookup').and.returnValue(of([{ id: ACCOUNT_ID, description: 'Veynor' }] as any));
    fixture.detectChanges();
    data = TestBed.inject(CrmDataService);
  });


  /** Opens a contact directly, the way the route would once loaded. */
  const openContact = () => {
    component.contactId = CONTACT_ID;
    component.loadState = 'ready';
    component.contactData = {
      id: CONTACT_ID, firstName: 'Omar', lastName: 'Saleh', accountId: ACCOUNT_ID, accountName: 'Veynor',
    };
    component.loadRelatedData();
  };

  it('keeps New Opportunity and Edit in the header, the rest in its one ▾ in the standard order; the header wraps', () => {
    openContact();
    fixture.detectChanges();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('.header-right button') as NodeListOf<HTMLElement>)
      .map(b => b.textContent!.trim());
    expect(buttons).toEqual(['New Opportunity', 'Edit', '']);
    expect(component.moreActions.map(a => a.separator ? '—' : a.label))
      .toEqual(['Change Owner', 'Change Status', '—', 'Clone', 'New Task', 'Log a Call', 'New Event', '—', 'Delete']);
    const header = fixture.nativeElement.querySelector('.sf-unified-header .header-right') as HTMLElement;
    expect(getComputedStyle(header).flexWrap).toBe('wrap');
  });

  it('creates the opportunity with this contact as its primary contact role, in the role picked', () => {
    const add = spyOn(TestBed.inject(OpportnitiesService), 'add').and.returnValue(of({ data: { id: '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e' } } as any));
    openContact();
    component.openNewOpportunity();
    expect(component.newOpp.contactRole).toBe('Decision Maker');
    Object.assign(component.newOpp, { name: 'Veynor renewal', closeDate: new Date(2030, 0, 31), contactRole: 'Economic Buyer' });
    component.saveNewOpportunity();
    expect(add.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      accountId: ACCOUNT_ID, primaryContactId: CONTACT_ID, primaryContactRole: 'Economic Buyer',
    }));
  });

  it('paints an invalid mobile red, border and text, and marks it invalid', () => {
    openContact();
    component.openEdit();
    component.contactData.mobile = 'abc';
    fixture.detectChanges();
    const input = Array.from(document.querySelectorAll<HTMLInputElement>('input.field-error'))
      .find(i => i.value === 'abc' || (i as any).ngModel === 'abc') ?? document.querySelector<HTMLInputElement>('input.field-error');
    expect(input).withContext('the mobile input carries the error class').toBeTruthy();
    expect(input!.getAttribute('aria-invalid')).toBe('true');
    // The brand's danger red (--brand-danger, #B91C1C).
    expect(getComputedStyle(input!).color).toBe('rgb(185, 28, 28)');
    component.cancelEdit();
  });

  it('shows the history of the lead converted into it, tagged with that lead (the server\'s conversion links it)', () => {
    const LEAD = '11111111-1111-4111-8111-111111111111';
    spyOn(TestBed.inject(LeadNamesService), 'name').and.returnValue('Ammar Amir');
    const timelines = TestBed.inject(RecordTimelineService);
    const read = spyOn(timelines, 'read').and.callFake((ref: any) => of(ref.contactId ? [{
      id: 'srv-call-1', kind: 'call', subject: 'Intro call', date: '2026-10-20T10:00:00Z', done: true, callResult: 'Connected',
      parentId: null, createdBy: '', assignedTo: '', createdById: '', assignedToId: '', agenda: '', description: '',
      status: 'Completed', links: { leadId: LEAD, contactId: CONTACT_ID },
    }] : []) as any);

    openContact();

    // Only the contact's own timeline is read: nothing on the device says which lead it came from.
    expect(read.calls.allArgs()).toEqual([[{ contactId: CONTACT_ID }]]);
    const call = component.timelinePast.find(a => a.title === 'Intro call');
    expect(call?.origin).toBe('Converted Lead - Ammar Amir');
  });

  it('shows why the activity could not be read, and reads it again on Try again', () => {
    const timelines = TestBed.inject(RecordTimelineService);
    const read = spyOn(timelines, 'read').and.returnValue(throwError(() => ({ status: 500, error: { title: 'Server down' } })));

    openContact();

    expect(component.activitiesLoading).toBeFalse();
    expect(component.activitiesError).toBeTruthy();
    read.and.returnValue(of([]));
    component.loadServerTimeline();
    expect(read).toHaveBeenCalledTimes(2);
    expect(component.activitiesError).toBe('');
  });

  it('clones only with a phone or an email, either one', () => {
    const add = spyOn(TestBed.inject(ContactService), 'add').and.returnValue(of({ data: { id: 'c9' } } as any));
    const toast = spyOn((component as any).messageService, 'add');
    openContact();
    component.openCloneDialog();
    Object.assign(component.cloneData, { lastName: 'Saleh', accountId: ACCOUNT_ID, phone: '', email: '' });
    component.saveClone();
    expect(add).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Please provide at least a Phone number or an Email address.' }));

    component.cloneData.email = 'omar@veynor.example';
    component.saveClone();
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('shows the contact\'s notes in Notes & Feed from the same store as the side card', () => {
    openContact();
    fixture.detectChanges();
    expect((component as any).notesFeed).toBeUndefined();
    expect(fixture.nativeElement.querySelectorAll('crm-record-notes').length).toBe(2);
  });

  describe('New Case from the contact', () => {
    const field = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value;

    it('fills both the Contact Name and the Account Name', () => {
      openContact();
      component.openNewCase();
      fixture.detectChanges();
      expect(field('new-case-contact')).toBe('Omar Saleh');
      expect(field('new-case-account')).toBe('Veynor');
    });

    it('names the account, read by its id, when the contact carries only its id', () => {
      openContact();
      component.contactData = { ...component.contactData, accountName: '' };
      (component as any).loadAccountName(ACCOUNT_ID);
      const named = TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('Accounts/v1/lookup/getallbyids'));
      expect(named.request.body).toEqual({ ids: [ACCOUNT_ID] });
      named.flush({ status: 200, data: { items: [{ id: ACCOUNT_ID, text: 'Veynor' }] } });
      component.openNewCase();
      fixture.detectChanges();
      expect(field('new-case-account')).toBe('Veynor');
    });

    const SERVER_CASE_ID = 'ca5eca5e-ca5e-4ca5-8ca5-ca5eca5eca5e';

    it('sends the case to the server with the contact, its account and its owner, then reads the contact\'s cases again', () => {
      const create = spyOn(TestBed.inject(CaseApiService), 'create').and.returnValue(of(caseFromServer({
        id: SERVER_CASE_ID, subject: 'Invoice not received', status: 'New', priority: 'Medium', contactId: CONTACT_ID, accountId: ACCOUNT_ID,
      })));
      const forRecord = spyOn(TestBed.inject(CaseApiService), 'forRecord').and.returnValue(of({ items: [], total: 0 }));
      const toast = spyOn((component as any).messageService, 'add');
      openContact();
      forRecord.calls.reset();
      component.openNewCase();
      component.newQuickCase.subject = 'Invoice not received';
      component.saveNewCase();

      expect(create).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        subject: 'Invoice not received', contactId: CONTACT_ID, accountId: ACCOUNT_ID,
      }));
      expect(create.calls.mostRecent().args[0]).not.toEqual(jasmine.objectContaining({ ownerType: jasmine.anything() }));
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: jasmine.stringMatching('CS-CA5ECA5E') }));
      expect(forRecord).toHaveBeenCalledWith({ contactId: CONTACT_ID });
      expect(component.showNewCaseDialog).toBeFalse();
    });

    it('saves nothing and keeps the dialog open when the server does not take the case', () => {
      spyOn(TestBed.inject(CaseApiService), 'create').and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const toast = spyOn((component as any).messageService, 'add');
      openContact();
      component.openNewCase();
      component.newQuickCase.subject = 'Not on the server';
      component.saveNewCase();

      expect(component.showNewCaseDialog).toBeTrue();
      expect(component.savingCase).toBeFalse();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: jasmine.stringMatching('no Cases route') }));
    });

    it('links each case number to its own page', () => {
      expect(component.caseLink('case-1')).toEqual(['/crm/leads/service/cases', 'case-1']);
    });
  });

  describe('Related Cases', () => {
    const serverCase = (over: any) => caseFromServer({ id: '00000000-0000-4000-8000-0000000000c1', subject: 'Case', status: 'New', priority: 'Medium', contactId: CONTACT_ID, ...over });

    it("reads this contact's cases from the server by the contact, not every case on the account", () => {
      const forRecord = spyOn(TestBed.inject(CaseApiService), 'forRecord').and.returnValue(of({ items: [serverCase({ subject: 'This contact' })], total: 1 }));
      openContact();
      expect(forRecord).toHaveBeenCalledWith({ contactId: CONTACT_ID });
      expect(component.relatedCases.map(c => c.subject)).toEqual(['This contact']);
      expect(component.casesTotal).toBe(1);
    });

    it("rolls this contact's cases up into open/closed and open-High-priority counts", () => {
      spyOn(TestBed.inject(CaseApiService), 'forRecord').and.returnValue(of({ items: [
        serverCase({ subject: 'Open High', priority: 'High' }),
        serverCase({ subject: 'Closed', status: 'Closed', priority: 'High' }),
      ], total: 2 }));
      openContact();
      expect(component.caseRollup).toEqual(jasmine.objectContaining({ total: 2, open: 1, closed: 1, openHighPriority: 1 }));
    });

    it('shows a loader while the cases are read, and why when they cannot be, with Try again', () => {
      const answer = new Subject<any>();
      const forRecord = spyOn(TestBed.inject(CaseApiService), 'forRecord').and.returnValue(answer);
      openContact();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-test="cases-loading"]')).not.toBeNull();

      answer.error({ status: 500, error: { title: 'Cases are down.' } });
      fixture.detectChanges();
      expect(component.casesError).toBe('Cases are down.');
      expect(fixture.nativeElement.querySelector('[data-test="cases-error"]')).not.toBeNull();

      forRecord.and.returnValue(of({ items: [serverCase({ subject: 'Back' })], total: 1 }));
      component.loadRelatedCases();
      expect(component.relatedCases.map(c => c.subject)).toEqual(['Back']);
    });
  });
});
