import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CaseServerStub } from '../../cases/case-server.testing';
import { caseNumberOf } from '../../cases/case-api.service';
import { CrmUsersService } from '../../shared/crm-users.service';
import { ServiceComponent } from './service.component';
import { ListViewService } from '../../shared/list-view.service';

const USER_ID = 'b1a5e0c3-0003-4c0a-9a11-0000000000a3';

describe('ServiceComponent', () => {
  let component: ServiceComponent;
  let fixture: ComponentFixture<ServiceComponent>;
  let server: CaseServerStub;
  // The tests grant every permission.

  beforeEach(async () => {
    server = new CaseServerStub();
    await TestBed.configureTestingModule({
      imports: [ServiceComponent],
      providers: [
        { provide: HttpClient, useValue: server.http },
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();
    spyOn(TestBed.inject(CrmUsersService), 'users').and.returnValue(of([{ id: USER_ID, name: 'Mona Adel', email: '' }] as any));
  });

  const open = () => {
    fixture = TestBed.createComponent(ServiceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const toast = () => spyOn((component as any).messageService, 'add');

  it('lists the open cases a page at a time from the server, numbered CS- and their id', () => {
    const open1 = server.seedCase({ subject: 'Printer jam' });
    server.seedCase({ subject: 'Done already', status: 'Closed' });
    open();
    const page = server.calls.find(c => c.entity === 'Cases' && c.suffix === 'page')!;
    expect(page.body.filters).toEqual({ Status: { value: 'Closed', conOp: 6 } });
    expect(component.filteredCases.map(c => [c.caseNumber, c.subject])).toEqual([[caseNumberOf(open1.id), 'Printer jam']]);
  });

  it('says why the cases could not be read, and reads them again on Try again', () => {
    server.failingReads.add('Cases');
    open();
    expect(fixture.nativeElement.querySelector('[data-test="cases-error"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Track customer support in one place');

    server.failingReads.delete('Cases');
    server.seedCase({ subject: 'Printer jam' });
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="cases-error"]')).toBeNull();
    expect(component.filteredCases.length).toBe(1);
  });

  it('creates a case on the server, owned by whoever opens it, and reads the list again', () => {
    open();
    component.openNewCase();
    component.newCase.subject = 'Cannot log in';
    component.saveCase();
    const post = server.writes().find(w => w.method === 'POST' && w.entity === 'Cases')!;
    expect(post.body).toEqual(jasmine.objectContaining({ subject: 'Cannot log in', status: 'New', priority: 'Medium' }));
    expect(component.showNewCase).toBeFalse();
    expect(component.filteredCases.map(c => c.subject)).toEqual(['Cannot log in']);
  });

  it("keeps New Case open with the server's reason when it refuses", () => {
    open();
    const added = toast();
    server.refusals['POST Cases'] = 'Subject is required.';
    component.openNewCase();
    component.newCase.subject = 'x';
    component.saveCase();
    expect(component.showNewCase).toBeTrue();
    expect(component.savingCase).toBeFalse();
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Subject is required.' }));
  });

  it('changes a row\'s status on the server, and shows the row as it was when the server refuses', () => {
    const row = server.seedCase({ subject: 'Printer jam' });
    open();
    component.onInlineStatusChange(component.cases[0], 'Working');
    expect(server.row('Cases', row.id).status).toBe('Working');
    expect(component.cases[0].status).toBe('Working');

    const added = toast();
    server.refusals['PUT Cases'] = 'Not allowed.';
    component.onInlinePriorityChange(component.cases[0], 'Low');
    expect(component.cases[0].priority).toBe('Medium');
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Not allowed.' }));
  });

  it('closes a case on the server with Close Case: no resolution is asked for', () => {
    const row = server.seedCase({ subject: 'Printer jam' });
    open();
    component.closeCase(component.cases[0]);
    expect(server.row('Cases', row.id).status).toBe('Closed');
    // All Open Cases no longer lists it.
    expect(component.filteredCases).toEqual([]);
  });

  it('gives the selected cases a new owner on the server', () => {
    const a = server.seedCase({ subject: 'A' });
    const b = server.seedCase({ subject: 'B' });
    open();
    component.cases.forEach(c => c.selected = true);
    component.onChangeOwner();
    component.newOwnerId = USER_ID;
    component.submitChangeOwner();
    expect([server.row('Cases', a.id).ownerId, server.row('Cases', b.id).ownerId]).toEqual([USER_ID, USER_ID]);
    expect(component.showChangeOwner).toBeFalse();
  });

  it('merges the selected cases on the server', () => {
    const master = server.seedCase({ subject: 'Printer jam' });
    const dup = server.seedCase({ subject: 'Printer jam again', description: 'Same printer' });
    open();
    component.cases.forEach(c => c.selected = true);
    component.onMergeCases();
    component.mergeMasterId = master.id;
    component.confirmMerge();
    expect(server.row('Cases', dup.id)).toBeUndefined();
    expect(server.row('Cases', master.id).description).toContain('Same printer');
    expect(component.filteredCases.map(c => c.id)).toEqual([master.id]);
  });

  describe('saved list views, columns and sort', () => {
    const headerKeys = () => { fixture.detectChanges(); return Array.from(fixture.nativeElement.querySelectorAll('.svc-table thead th[data-column]') as NodeListOf<HTMLElement>).map(th => th.getAttribute('data-column')); };
    let listViews: ListViewService;

    beforeEach(() => {
      listViews = TestBed.inject(ListViewService);
      spyOn(listViews, 'forType').and.returnValue(of([]));
      spyOn(listViews, 'defaultView').and.returnValue(of(null));
    });

    it('draws its columns from the definitions, Case Number and Subject always shown', () => {
      open();
      expect(headerKeys()).toEqual(['caseNumber', 'contactName', 'accountName', 'subject', 'status', 'priority', 'createdDate', 'owner', 'queue']);
      component.columns.apply(['origin', 'status']);
      expect(headerKeys()).toEqual(['caseNumber', 'subject', 'origin', 'status']);
    });

    it('sorts on the server by a column header, ascending then descending', () => {
      open();
      (fixture.nativeElement.querySelector('th[data-column="subject"]') as HTMLElement).click();
      expect(component.paging.sort).toEqual({ field: 'Subject', dir: 'asc' });
      component.sortBy('subject');
      expect(component.paging.sort).toEqual({ field: 'Subject', dir: 'desc' });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.svc-list-header__meta').textContent).toContain('Sorted by Subject (descending)');
    });

    it('applies a saved view: its columns, sort, filters and built-in view; a built-in view puts the defaults back', () => {
      open();
      component.selectSavedView({
        id: 'v1', name: 'Hot escalations', entityType: 'case', visibility: 'OnlyMe', isMine: true,
        filters: { listView: 'Escalated Cases', priorities: ['High'], searchTerm: 'printer' },
        columns: ['caseNumber', 'subject', 'priority'], sort: { field: 'priority', direction: 'desc' },
      });
      expect(component.viewTitle).toBe('Hot escalations');
      expect(component.activeListView).toBe('Escalated Cases');
      expect([...component.activePriorityFilters]).toEqual(['High']);
      expect(component.appliedSearch).toBe('printer');
      expect(component.paging.sort).toEqual({ field: 'Priority', dir: 'desc' });
      expect(headerKeys()).toEqual(['caseNumber', 'subject', 'priority']);

      component.selectListView('All Cases');
      expect(component.views.selected).toBeNull();
      expect(component.activePriorityFilters.size).toBe(0);
      expect(component.paging.sort).toBeNull();
      expect(headerKeys().length).toBe(9);
    });

    it('saves the filter panel, columns and sort with a new view', () => {
      const create = spyOn(listViews, 'create').and.callFake((type, name, visibility, filters, layout) =>
        of({ id: 'v2', name, entityType: type, visibility, filters, columns: layout!.columns, sort: layout!.sort, isMine: true }));
      open();
      component.activeStatusFilters.add('Working');
      component.columns.apply(['caseNumber', 'subject', 'status']);
      component.sortBy('status');
      component.views.save(false, 'Working cases', 'only-me');
      expect(create).toHaveBeenCalledWith('case', 'Working cases', 'OnlyMe',
        jasmine.objectContaining({ statuses: ['Working'], listView: 'All Open Cases' }),
        { columns: ['caseNumber', 'subject', 'status'], sort: { field: 'status', direction: 'asc' } });
    });

    it('opens the pinned built-in view when the page opens', async () => {
      (listViews.defaultView as jasmine.Spy).and.returnValue(of('builtin:Closed Cases'));
      open();
      await Promise.resolve();
      expect(component.activeListView).toBe('Closed Cases');
    });
  });
});
