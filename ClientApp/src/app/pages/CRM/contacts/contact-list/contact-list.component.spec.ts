import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { ContactsListComponent } from './contact-list.component';
import { ContactService } from '../contact.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { MAIL_APP_NOTE } from '../../shared/communication/communication-links';
import { setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

describe('ContactsListComponent', () => {
  let component: ContactsListComponent;
  let fixture: ComponentFixture<ContactsListComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContactsListComponent],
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

    fixture = TestBed.createComponent(ContactsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('list views', () => {
    const ME = '11111111-1111-4111-8111-111111111111';
    const OTHER = '22222222-2222-4222-8222-222222222222';
    let page: jasmine.Spy;
    const asked = (): ServerPageQuery => page.calls.mostRecent().args[3];
    const pick = (label: string) => component.onViewChange(component.listViews.find(v => v.label === label));
    const saved = (filters: Record<string, unknown>) => ({ id: 'v1', name: 'Mine', entityType: 'contact', visibility: 'OnlyMe' as const, filters, isMine: true });

    beforeEach(() => {
      setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`);
      page = spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({ items: [], total: 0 }) as any);
    });
    afterEach(() => setAccessTokenForTesting(null));

    it('opens on All Contacts, and has no view the server cannot answer', () => {
      expect(component.listViews.map(v => v.label)).toEqual(['All Contacts', 'My Contacts', 'New This Week']);
      expect(component.selectedViewLabel).toBe('All Contacts');
      component.loadContactsFromApi();
      expect(asked().filters).toEqual({ Status: 'Active' });
    });

    it('My Contacts is the contacts the user owns, read again from page 1', () => {
      component.currentPage = 2;
      pick('My Contacts');
      expect(page.calls.mostRecent().args[1]).toBe(1);
      expect(asked().filters).toEqual({ Status: 'Active', Owner: ME });
    });

    it('New This Week is what was created in the last 7 days', () => {
      const before = Date.now() - 7 * 86400000;
      pick('New This Week');
      const created = asked().filters!['CreatedAt'] as { value: string; op: string };
      expect(created.op).toBe('gte');
      expect(new Date(created.value).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(created.value).getTime()).toBeLessThanOrEqual(Date.now() - 7 * 86400000);
    });

    it('the filter panel\'s owner stands over My Contacts: one filter per column', () => {
      component.filterOwner = OTHER;
      pick('My Contacts');
      expect(asked().filters!['Owner']).toBe(OTHER);
    });

    it('a saved view shows what it kept, and its filters leave with it', () => {
      pick('My Contacts');
      component.onSavedViewChange(saved({ filterTitle: 'CEO' }));
      expect(asked().filters).toEqual({ Status: 'Active', Title: { value: 'CEO', op: 'like' } });

      pick('All Contacts');
      expect(component.views.selected).toBeNull();
      expect(component.filterTitle).toBe('');
      expect(asked().filters).toEqual({ Status: 'Active' });
    });

    it('a view cloned from a built-in one keeps that view', () => {
      pick('My Contacts');
      const cloned = (component as any).views.page.readFilters();
      pick('All Contacts');
      component.onSavedViewChange(saved(cloned));
      expect(asked().filters!['Owner']).toBe(ME);
    });

    const headerKeys = () => { fixture.detectChanges(); return Array.from(fixture.nativeElement.querySelectorAll('thead th[data-column]') as NodeListOf<HTMLElement>).map(th => th.getAttribute('data-column')); };

    it('a saved view brings back its columns in order and its sort; All Contacts the defaults', () => {
      expect(headerKeys()).toEqual(['name', 'accountName', 'phone', 'email', 'title', 'department', 'status', 'lastModified', 'owner', 'labels']);
      component.onSavedViewChange({ ...saved({}), columns: ['email', 'mailingCity'], sort: { field: 'email', direction: 'desc' } });
      expect(headerKeys()).toEqual(['name', 'email', 'mailingCity']);
      expect(asked().sort).toEqual({ field: 'Email', dir: 'desc' });
      pick('All Contacts');
      expect(headerKeys().length).toBe(10);
    });

    it("shows the signed-in user as a new contact's owner, never a made-up name", () => {
      component.resetForm();
      expect(component.newContact.owner).not.toBe('SAli');
      expect((component as any).users).toBeUndefined();
    });
  });

  describe('Send Email', () => {
    const mail = () => fixture.debugElement.queryAll(By.directive(CrmCommunicationActionsComponent))
      .find(d => d.componentInstance.label === 'Send Email')!;

    it('opens the ticked contacts in the mail app and says nothing was sent', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      component.filteredContacts = [{ id: 'c1', email: 'mary@veynor.example', selected: true }];
      fixture.detectChanges();
      const open = spyOn(mail().componentInstance, 'openUrl');

      (mail().nativeElement.querySelector('.cca-main') as HTMLButtonElement).click();

      expect(open).toHaveBeenCalledOnceWith('mailto:mary@veynor.example');
      expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'info', detail: MAIL_APP_NOTE }));
    });

    it('is closed until a ticked contact has an address, and has no composer that could claim to send', () => {
      fixture.detectChanges();
      expect((mail().nativeElement.querySelector('.cca-main') as HTMLButtonElement).disabled).toBeTrue();
      expect((component as any).sendRealEmail).toBeUndefined();
    });
  });

  describe('the contact form', () => {
    it('asks only for what the server keeps: Department, not Salutation, Description or Email Opt Out', () => {
      component.openNewContact();
      fixture.detectChanges();
      const form = (document.querySelector('#new-contact-department') as HTMLElement).closest('.p-dialog') as HTMLElement;
      for (const gone of ['Salutation', 'Description', 'Email Opt Out']) {
        expect(form.textContent).withContext(gone).not.toContain(gone);
      }
    });

    it('sends the department typed, on a create and on an edit', () => {
      const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
      const service = TestBed.inject(ContactService);
      const add = spyOn(service, 'add').and.returnValue(of({ data: { id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c9' } } as any));
      component.openNewContact();
      Object.assign(component.newContact, { lastName: 'Nabil', email: 'sara@acme.example', department: 'Finance', accountId: ACCOUNT });
      component.saveContact();
      expect(add.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ department: 'Finance' }));

      const edit = spyOn(service, 'edit').and.returnValue(of({} as any));
      component.onEdit({ id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c9', lastName: 'Nabil', email: 'sara@acme.example', accountId: ACCOUNT, department: 'Finance' });
      component.newContact.department = 'Sales';
      component.saveContact();
      expect(edit.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ department: 'Sales' }));
    });

    it('asks no List API Name in the list view dialog: it was never sent', () => {
      component.displayNewListDialog = true;
      fixture.detectChanges();
      expect(document.body.textContent).toContain('List Name');
      expect(document.body.textContent).not.toContain('List API Name');
    });
  });

  describe('Reports To', () => {
    const ACME = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const OTHER = '9b2f5a0e-1111-4c2d-8e3f-000000000001';
    const BOSS = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1';
    const MARY = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c2';
    const ELSEWHERE = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c3';
    const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';
    let service: ContactService;

    beforeEach(() => {
      service = TestBed.inject(ContactService);
      component.contacts = [
        { id: BOSS, firstName: 'Omar', lastName: 'Saleh', title: 'CEO', accountId: ACME, email: 'omar@acme.example' },
        { id: MARY, firstName: 'Mary', lastName: 'Buyer', accountId: ACME, reportsToId: BOSS, email: 'mary@acme.example' },
        { id: ELSEWHERE, firstName: 'Ali', lastName: 'Hassan', accountId: OTHER, email: 'ali@other.example' },
      ];
      (component as any).allAccounts = [{ id: ACME, name: 'Acme' }, { id: OTHER, name: 'Other' }] as any;
    });

    it('offers the contacts of the account picked, as a lookup', () => {
      component.openNewContact();
      component.onContactAccountChange(ACME);
      expect(component.reportsToOptions.map(o => o.id).sort()).toEqual([BOSS, MARY].sort());
      component.newContact.reportsToId = BOSS;
      component.onContactAccountChange(OTHER);
      expect(component.reportsToOptions.map(o => o.id)).toEqual([ELSEWHERE]);
      expect(component.newContact.reportsToId).toBeNull();
    });

    it('sends the manager picked as reportsToId when the contact is created', () => {
      const add = spyOn(service, 'add').and.returnValue(of({ data: { id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c9' } } as any));
      component.openNewContact();
      Object.assign(component.newContact, { firstName: 'Sara', lastName: 'Nabil', email: 'sara@acme.example' });
      component.onContactAccountChange(ACME);
      component.newContact.reportsToId = BOSS;
      component.saveContact();
      expect(add).toHaveBeenCalled();
      expect(add.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ reportsToId: BOSS }));
    });

    it('on an edit sends only a changed manager, the empty id removing it', () => {
      const edit = spyOn(service, 'edit').and.returnValue(of({} as any));
      component.onEdit(component.contacts[1]);
      expect(component.reportsToOptions.map(o => o.id)).not.toContain(MARY);
      component.saveContact();
      expect(edit.calls.mostRecent().args[1]).not.toEqual(jasmine.objectContaining({ reportsToId: jasmine.anything() }));

      component.onEdit(component.contacts[1]);
      component.newContact.reportsToId = null;
      component.saveContact();
      expect(edit.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ reportsToId: EMPTY_GUID }));
    });
  });
});
