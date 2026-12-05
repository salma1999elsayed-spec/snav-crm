import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CrmPageApi, ServerPage } from '../../shared/server-paging';
import { CaseApiService, CrmCase, caseFromServer } from '../../cases/case-api.service';
import { ContactService } from '../../contacts/contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { AccountDetailComponent } from './account-detail.component';
import { LeadNamesService } from '../../shared/lead-names.service';

const EMPTY_PAGE = { Data: [], TotalCount: 0 } as any;

describe('AccountDetailComponent — Related Cases', () => {
  let component: AccountDetailComponent;
  let fixture: ComponentFixture<AccountDetailComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AccountDetailComponent],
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

    fixture = TestBed.createComponent(AccountDetailComponent);
    component = fixture.componentInstance;
    // Bypasses route navigation and its HTTP calls — the page is driven directly, the
    // same way the Opportunity Detail specs open a seeded record.
    spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({ items: [], total: 0 }));
    fixture.detectChanges();
  });


  /** Opens a server account directly, the way the route does once Accounts GET answers. */
  const openAccount = () => {
    component.accountId = '7c9e6679-7425-40de-944b-e07fc1f90ae6';
    component.accountData = { id: component.accountId, name: 'SNavCRM' };
    component.loadState = 'ready';
    component.loadRelatedData();
  };

  describe('Related Cases', () => {
    const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const serverCase = (over: any) => caseFromServer({ id: '00000000-0000-4000-8000-0000000000c1', subject: 'Case', status: 'New', priority: 'Medium', accountId: ACCOUNT_ID, ...over });
    let cases: Subject<ServerPage<CrmCase>>;
    let forRecord: jasmine.Spy;

    const openServerAccount = () => {
      component.accountId = ACCOUNT_ID;
      component.accountData = { id: ACCOUNT_ID, name: 'Veynor' };
      component.loadRelatedData();
    };

    beforeEach(() => {
      cases = new Subject();
      forRecord = spyOn(TestBed.inject(CaseApiService), 'forRecord').and.callFake(() => cases);
    });

    it("reads the account's cases from the server by the account, with a loader until they come", () => {
      openServerAccount();
      expect(forRecord).toHaveBeenCalledWith({ accountId: ACCOUNT_ID });
      expect(component.casesLoading).toBeTrue();
      expect(component.relatedCases).toEqual([]);

      cases.next({ items: [serverCase({ subject: 'Login issue' })], total: 1 });
      cases.complete();
      expect(component.casesLoading).toBeFalse();
      expect(component.relatedCases.map(c => c.subject)).toEqual(['Login issue']);
    });

    it('rolls the related cases up into open/closed counts and an open-High-priority count', () => {
      openServerAccount();
      cases.next({ items: [
        serverCase({ subject: 'A', status: 'New', priority: 'High' }),
        serverCase({ subject: 'B', status: 'Working', priority: 'Low' }),
        serverCase({ subject: 'C', status: 'Closed', priority: 'High' }),
      ], total: 3 });
      cases.complete();
      expect(component.caseRollup).toEqual(jasmine.objectContaining({ total: 3, open: 2, closed: 1, openHighPriority: 1 }));
    });

    it('says why the cases could not be read, and reads them again on Try again', () => {
      openServerAccount();
      cases.error({ status: 500, error: { title: 'Cases are down.' } });
      expect(component.casesError).toBe('Cases are down.');
      expect(component.casesLoading).toBeFalse();
      expect(component.relatedCases).toEqual([]);

      forRecord.and.returnValue(of({ items: [serverCase({ subject: 'Back' })], total: 1 }));
      component.loadRelatedCases();
      expect(component.casesError).toBe('');
      expect(component.relatedCases.map(c => c.subject)).toEqual(['Back']);
    });

    it('creates a case on the server for this account, then reads the cases again', () => {
      const create = spyOn(TestBed.inject(CaseApiService), 'create').and.returnValue(of(serverCase({ subject: 'Cannot access dashboard' })));
      openServerAccount();
      cases.next({ items: [], total: 0 });
      component.openNewCase();
      component.newQuickCase.subject = 'Cannot access dashboard';
      forRecord.calls.reset();

      component.saveNewCase();

      expect(create).toHaveBeenCalledOnceWith(jasmine.objectContaining({ subject: 'Cannot access dashboard', accountId: ACCOUNT_ID }));
      expect(component.showNewCaseDialog).toBeFalse();
      expect(forRecord).toHaveBeenCalledWith({ accountId: ACCOUNT_ID });
    });

    it('keeps the dialog open, saving nothing, when the server refuses the case', () => {
      spyOn(TestBed.inject(CaseApiService), 'create').and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      openServerAccount();
      component.openNewCase();
      component.newQuickCase.subject = 'Not on the server';
      component.saveNewCase();
      expect(component.showNewCaseDialog).toBeTrue();
      expect(component.savingCase).toBeFalse();
    });

    it('refuses to create a case with no subject', () => {
      const create = spyOn(TestBed.inject(CaseApiService), 'create');
      openServerAccount();
      component.openNewCase();
      component.saveNewCase();
      expect(component.showNewCaseDialog).toBeTrue();
      expect(create).not.toHaveBeenCalled();
    });
  });

  it('says which converted lead an activity came from', () => {
    const LEAD = '11111111-1111-4111-8111-111111111111';
    spyOn(TestBed.inject(LeadNamesService), 'name').and.callFake((id: string) => (id === LEAD ? 'Mona Adel' : ''));
    openAccount();
    const toTimeline = (a: any) => (component as any).toTimelineActivity(a);
    const base = { id: 'a1', type: 'call', subject: 'Intro call', status: 'done', date: new Date(), dueDate: new Date(), notes: '' };
    expect(toTimeline({ ...base, originLinks: { leadId: LEAD, accountId: 'x' } }).origin).toBe('Converted Lead - Mona Adel');
    expect(toTimeline({ ...base, originLinks: { opportunityId: 'o', accountId: 'x' } }).origin).toBe('Opportunity Activity');
    expect(toTimeline(base).origin).toBe('Account');
  });

  it('names the contact or opportunity an activity rolled up from', () => {
    openAccount();
    component.relatedContacts = [{ id: 'C1', firstName: 'Omar', lastName: 'Said' }];
    component.relatedOpportunities = [{ id: 'o1', name: 'Expansion deal' }];
    const toTimeline = (a: any) => (component as any).toTimelineActivity(a);
    const base = { id: 'a1', type: 'task', subject: 'Follow up', status: 'upcoming', date: new Date(), dueDate: new Date(), notes: '' };
    expect(toTimeline({ ...base, originLinks: { contactId: 'c1', accountId: 'x' } }).origin).toBe('Contact Activity - Omar Said');
    expect(toTimeline({ ...base, originLinks: { opportunityId: 'o1', contactId: 'c1' } }).origin).toBe('Opportunity Activity - Expansion deal');
  });
});
