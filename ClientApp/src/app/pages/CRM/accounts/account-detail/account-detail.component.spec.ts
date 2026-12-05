import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { RecordTimelineService } from '../../shared/record-timeline.service';
import { AccountsService } from '../accounts.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';

import { AccountDetailComponent } from './account-detail.component';

describe('AccountDetailComponent', () => {
  let component: AccountDetailComponent;
  let fixture: ComponentFixture<AccountDetailComponent>;
  // The tests grant every permission.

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
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('the hierarchy', () => {
    const TOP = 'a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a0a0';
    const PARENT = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
    const ME = 'a2a2a2a2-a2a2-42a2-82a2-a2a2a2a2a2a2';
    const CHILD = 'a3a3a3a3-a3a3-43a3-83a3-a3a3a3a3a3a3';
    const GRANDCHILD = 'a4a4a4a4-a4a4-44a4-84a4-a4a4a4a4a4a4';
    const rows = [
      { id: TOP, name: 'Top' },
      { id: PARENT, name: 'Parent', parentAccountId: TOP },
      { id: ME, name: 'Me', parentAccountId: PARENT },
      { id: CHILD, name: 'Child', parentAccountId: ME },
      { id: GRANDCHILD, name: 'Grandchild', parentAccountId: CHILD },
    ];
    let getById: jasmine.Spy;
    let page: jasmine.Spy;
    const parentsAsked = (q: ServerPageQuery) => (q.filters?.['ParentAccountId'] as { value: string }).value.split(',');

    beforeEach(() => {
      const accounts = TestBed.inject(AccountsService);
      getById = spyOn(accounts, 'getById').and.callFake((id: string) => of(rows.find(r => r.id === id) as any));
      page = spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string, _i: number, _s: number, q: ServerPageQuery = {}) =>
        of(entity === 'Accounts'
          ? (() => { const items = rows.filter(r => parentsAsked(q).includes(r.parentAccountId as string)); return { items, total: items.length }; })()
          : { items: [], total: 0 }) as any);
      component.accountId = ME;
    });

    it('reads the accounts around this one by their ids and parents, never the whole table', () => {
      const whole = spyOn(TestBed.inject(AccountsService), 'getLookup');
      component.loadAccount();

      expect(component.hierarchyAncestors.map(a => a.name)).toEqual(['Top', 'Parent']);
      expect(component.hierarchyChildren).toEqual([{ id: CHILD, name: 'Child', below: 1 }]);
      expect(component.parentAccountName).toBe('Parent');
      expect(whole).not.toHaveBeenCalled();
      expect(page.calls.allArgs().filter(a => a[0] === 'Accounts').map(a => parentsAsked(a[3]))).toEqual([[ME], [CHILD], [GRANDCHILD]]);
    });

    it('never offers the account, or one under it, as its parent, and the picker searches the server', () => {
      component.loadAccount();
      expect(component.parentExcludedIds.sort()).toEqual([ME, CHILD, GRANDCHILD].sort());

      component.openEditDialog();
      fixture.detectChanges();
      const picker = fixture.debugElement.queryAll(By.directive(CrmRecordPickerComponent))
        .map(d => d.componentInstance as CrmRecordPickerComponent).find(c => c.excludeIds.length)!;
      expect(picker.entity).toBe('Accounts');
      expect(picker.excludeIds).toEqual(component.parentExcludedIds);
    });

    it('still refuses a descendant as the parent when saving', () => {
      component.loadAccount();
      const edit = spyOn(TestBed.inject(AccountsService), 'edit');
      const toast = spyOn((component as any).messageService, 'add');
      component.accountData = { ...component.accountData, parentAccountId: GRANDCHILD };
      component.saveAccount();
      expect(edit).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'Invalid Parent Account' }));
    });

    it('stops on a loop in the data', () => {
      getById.and.callFake((id: string) => of(id === PARENT ? { id: PARENT, name: 'Parent', parentAccountId: ME } : { id: ME, name: 'Me', parentAccountId: PARENT }));
      component.loadAccount();
      expect(component.hierarchyAncestors.map(a => a.name)).toEqual(['Parent']);
    });

    it('takes only the children it asked for, should a server skip the filter', () => {
      page.and.callFake((entity: string) => of(entity === 'Accounts' ? { items: rows, total: rows.length } : { items: [], total: 0 }) as any);
      component.loadAccount();
      expect(component.hierarchyChildren.map(c => c.id)).toEqual([CHILD]);
    });

    it('says so when the accounts around this one could not be read', () => {
      const toast = spyOn((component as any).messageService, 'add');
      page.and.callFake((entity: string) => (entity === 'Accounts' ? throwError(() => ({ status: 500 })) : of({ items: [], total: 0 })) as any);
      component.loadAccount();
      expect(component.hierarchyAccounts).toEqual([]);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'warn', summary: 'Account hierarchy not loaded' }));
    });

    it('reads it again after a save, as the parent may have changed', () => {
      component.loadAccount();
      spyOn(TestBed.inject(AccountsService), 'edit').and.returnValue(of({} as any));
      const before = page.calls.count();
      component.saveAccount();
      expect(page.calls.allArgs().slice(before).some(a => a[0] === 'Accounts')).toBeTrue();
    });
  });

  it('View All Cases opens the Cases list, which is under /crm/leads', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.viewAllCases();
    expect(navigate).toHaveBeenCalledOnceWith(['/crm/leads/service']);
  });

  it('asks no Next Step on a new opportunity: the request has no such field', () => {
    component.accountData = { id: 'a1', name: 'Veynor' };
    component.loadState = 'ready';
    component.showNewOpportunityDialog = true;
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Close Date');
    expect(document.body.textContent).not.toContain('Next Step');
    expect('nextStep' in component.newOpp).toBeFalse();
  });

  // The account is read from the server when the page opens: a loader, then the account, or why not.
  describe('loading the account', () => {
    const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae9';
    const CONTACT = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
    const text = () => (fixture.nativeElement as HTMLElement).textContent || '';

    it('shows a loader until the server answers, then the account with its addresses and key contact', () => {
      const found = new Subject<any>();
      spyOn(TestBed.inject(AccountsService), 'getById').and.returnValue(found);
      component.accountId = ID;
      component.loadAccount();
      fixture.detectChanges();
      expect(component.loadState).toBe('loading');
      expect(text()).toContain('Loading account');

      found.next({ id: ID, name: 'Veynor', billingCity: 'Cairo', shippingCity: 'Giza', primaryContactId: CONTACT });
      found.complete();
      expect(component.loadState).toBe('ready');
      expect([component.accountData.billingCity, component.accountData.shippingCity, component.accountData.primaryContactId])
        .toEqual(['Cairo', 'Giza', CONTACT]);
    });

    it('says why the account could not be read, and reads it again on Try again', () => {
      const get = spyOn(TestBed.inject(AccountsService), 'getById')
        .and.returnValue(throwError(() => ({ status: 500, error: { title: 'Accounts are down.' } })));
      component.accountId = ID;
      component.loadAccount();
      fixture.detectChanges();
      expect(component.loadState).toBe('error');
      expect(text()).toContain('Accounts are down.');

      get.and.returnValue(of({ id: ID, name: 'Veynor' } as any));
      (fixture.nativeElement.querySelector('[data-test="account-retry"]') as HTMLButtonElement).click();
      expect(get).toHaveBeenCalledTimes(2);
      expect(component.loadState).toBe('ready');
    });

    it('is not there for an id the server does not hold, a seeded "acc-1" included', () => {
      const get = spyOn(TestBed.inject(AccountsService), 'getById');
      component.accountId = 'acc-1';
      component.loadAccount();
      expect(component.loadState).toBe('notFound');
      expect(get).not.toHaveBeenCalled();
    });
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

    it('completes a account task and a meeting on the server, each through its own route', () => {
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
