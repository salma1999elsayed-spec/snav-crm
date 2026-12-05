import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { RecordTimelineService } from '../../shared/record-timeline.service';
import { CrmRecordChangesService } from '../../api/crm-record-changes.service';
import { ContactService } from '../contact.service';
import { AccountsService } from '../../accounts/accounts.service';

import { ContactDetailComponent } from './contact-detail.component';

describe('ContactDetailComponent', () => {
  let component: ContactDetailComponent;
  let fixture: ComponentFixture<ContactDetailComponent>;
  // The tests grant every permission.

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
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('the fields the server keeps', () => {
    beforeEach(() => {
      component.contactId = '00000000-0000-4000-8000-0000000000ca';
      component.contactData = { id: component.contactId, firstName: 'Mary', lastName: 'Buyer', department: 'Finance', accountId: null };
      component.loadState = 'ready';
      fixture.detectChanges();
    });

    it('shows no Description row, and the department', () => {
      const page = (fixture.nativeElement as HTMLElement).textContent || '';
      expect(page).not.toContain('Description');
      expect(page).toContain('Department');
      expect(page).toContain('Finance');
    });

    it('edits Department, with no Salutation or Description to lose', () => {
      component.openEdit();
      fixture.detectChanges();
      const department = document.querySelector('#edit-contact-department') as HTMLInputElement;
      expect(department).not.toBeNull();
      const form = department.closest('.p-dialog') as HTMLElement;
      expect(form.textContent).not.toContain('Salutation');
      expect(form.textContent).not.toContain('Description');
      expect((component as any).toContactDto({ ...component.contactData, department: 'Sales' }).department).toBe('Sales');
    });

    it('asks no Next Step on a new opportunity: the request has no such field', () => {
      component.showNewOpportunityDialog = true;
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Close Date');
      expect(document.body.textContent).not.toContain('Next Step');
      expect('nextStep' in component.newOpp).toBeFalse();
    });
  });

  // The contact is read from the server when the page opens: a loader, then the contact, or why not.
  describe('loading the contact', () => {
    const ID = '00000000-0000-4000-8000-0000000000ca';
    const text = () => (fixture.nativeElement as HTMLElement).textContent || '';

    it('shows a loader until the server answers, then the contact as the server holds it', () => {
      const found = new Subject<any>();
      spyOn(TestBed.inject(ContactService), 'getContactById').and.returnValue(found);
      component.contactId = ID;
      component.loadContact();
      fixture.detectChanges();
      expect(component.loadState).toBe('loading');
      expect(text()).toContain('Loading contact');

      found.next({ id: ID, fullName: 'Mary Ann Buyer', status: 'Left Company', deactivationReason: 'Changed role' });
      found.complete();
      expect(component.loadState).toBe('ready');
      // The server's one name, split for the two fields; the status as the server holds it.
      expect([component.contactData.firstName, component.contactData.lastName]).toEqual(['Mary Ann', 'Buyer']);
      expect(component.contactData.status).toBe('Left Company');
      expect(component.contactData.deactivation.reason).toBe('Changed role');
      expect('leadSource' in component.contactData).toBeFalse();
    });

    it('says why the contact could not be read, and reads it again on Try again', () => {
      const get = spyOn(TestBed.inject(ContactService), 'getContactById')
        .and.returnValue(throwError(() => ({ status: 500, error: { title: 'Contacts are down.' } })));
      component.contactId = ID;
      component.loadContact();
      fixture.detectChanges();
      expect(component.loadState).toBe('error');
      expect(text()).toContain('Contacts are down.');

      get.and.returnValue(of({ id: ID, fullName: 'Sara Ali' } as any));
      (fixture.nativeElement.querySelector('[data-test="contact-retry"]') as HTMLButtonElement).click();
      expect(get).toHaveBeenCalledTimes(2);
      expect(component.loadState).toBe('ready');
    });

    it('is not there for an id the server does not know', () => {
      component.contactId = 'con-1';
      component.loadContact();
      expect(component.loadState).toBe('notFound');
    });
  });

  describe('primary contact', () => {
    const ID = '00000000-0000-4000-8000-0000000000cb';
    const ACCOUNT = '00000000-0000-4000-8000-0000000000ab';

    beforeEach(() => {
      component.contactId = ID;
      component.contactData = { id: ID, accountId: ACCOUNT, accountName: 'Veynor' };
    });

    it('shows what the server holds after the save', () => {
      const accounts = TestBed.inject(AccountsService);
      spyOn(accounts, 'edit').and.returnValue(of({ data: {} } as any));
      spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT, primaryContactId: ID } as any));
      component.togglePrimaryContact();
      expect(accounts.edit).toHaveBeenCalledWith(ACCOUNT, jasmine.objectContaining({ primaryContactId: ID }));
      expect(component.isPrimaryContact).toBeTrue();
    });

    it('says so when the server keeps the key contact a clear asked to remove', () => {
      const accounts = TestBed.inject(AccountsService);
      spyOn(accounts, 'edit').and.returnValue(of({ data: {} } as any));
      spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT, primaryContactId: ID } as any));
      const toast = spyOn((component as any).messageService, 'add');
      component.isPrimaryContact = true;
      component.togglePrimaryContact();
      expect(component.isPrimaryContact).toBeTrue();
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'warn', summary: 'Primary contact not cleared' }));
    });
  });

  it('shows a phone changed on another page, read again from the server', async () => {
    const ID = '00000000-0000-4000-8000-0000000000c9';
    component.contactId = ID;
    component.contactData = { ...component.contactData, id: ID, phone: '0500000000' };
    spyOn(TestBed.inject(ContactService), 'getContactById').and.returnValue(of({ id: ID, fullName: 'Sara Ali', phone: '0599999999' } as any));
    TestBed.inject(CrmRecordChangesService).notify('Contacts', ID, 'update');
    for (let i = 0; i < 60 && component.contactData.phone !== '0599999999'; i++) { await new Promise(r => setTimeout(r, 10)); }
    expect(component.contactData.phone).toBe('0599999999');
  });

  it('shows the owner by name once the users list arrives, not as "User <id>"', () => {
    const OWNER = 'a6a2d520-0000-4000-8000-0000000000f1';
    component.contactData = { ...component.contactData, ownerId: OWNER, owner: `User ${OWNER.slice(0, 8)}` };
    TestBed.inject(HttpTestingController).match(r => r.url.endsWith('/Users/v1/all')).forEach(req => req.flush({
      items: [{ id: OWNER, userId: OWNER, name: 'Fahad Mohammed Almohamdi', isActive: true }],
    }));
    expect(component.contactData.owner).toBe('Fahad Mohammed Almohamdi');
    expect(component.contactData.ownerId).toBe(OWNER);
  });
  // Mark Complete used to complete a meeting on this device only (the server still had it open).
  describe('Mark Complete', () => {
    const TASK = '00000000-0000-4000-8000-0000000000d1';
    const MEETING = '00000000-0000-4000-8000-0000000000d2';
    const later = () => new Date(Date.now() + 86400000);

    beforeEach(() => {
      component.activities = [
        { id: 'srv-task-1', serverId: TASK, type: 'task', status: 'upcoming', subject: 'Send quote', date: later(), dueDate: later(), notes: '' } as any,
        { id: 'srv-meeting-1', serverId: MEETING, type: 'meeting', status: 'upcoming', subject: 'Demo', date: later(), dueDate: later(), notes: '' } as any,
      ];
    });

    it('completes a contact task and a meeting on the server, each through its own route', () => {
      const complete = spyOn(TestBed.inject(RecordTimelineService), 'completeActivity').and.returnValue(of(true));
      component.completeTask({ activity: { id: 'srv-task-1' } as any, outcome: '', notes: '' });
      component.completeTask({ activity: { id: 'srv-meeting-1' } as any, outcome: '', notes: 'Went well' });
      expect(complete.calls.allArgs()).toEqual([['task', TASK], ['meeting', MEETING]]);
      expect(component.activities.map(a => a.status)).toEqual(['done', 'done']);
      expect(component.activities[1].notes).toBe('Went well');
    });

    it('keeps the meeting open, and says why, when the server does not complete it', () => {
      const timeline = TestBed.inject(RecordTimelineService);
      spyOn(timeline, 'completeActivity').and.callFake(() => { timeline.lastFailure = 'No Completed state.'; return of(false); });
      const toast = spyOn((component as any).messageService, 'add');
      component.completeTask({ activity: { id: 'srv-meeting-1' } as any, outcome: '', notes: '' });
      expect(component.activities[1].status).toBe('upcoming');
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'error', detail: 'No Completed state.' }));
    });

    it('offers Mark Complete on open tasks and meetings', () => {
      expect(component.timelineUpcoming.map(a => [a.kind, a.canComplete])).toEqual([['task', true], ['meeting', true]]);
    });
  });
});
