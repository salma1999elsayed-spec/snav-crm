import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { CampaignsComponent } from './campaigns.component';
import { setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

describe('CampaignsComponent', () => {
  let component: CampaignsComponent;
  let fixture: ComponentFixture<CampaignsComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampaignsComponent],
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

    fixture = TestBed.createComponent(CampaignsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows a budget or revenue with two decimals', () => {
    spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({
      items: [{ id: 'c1', name: 'Expo', budgetedCost: 1000.25, expectedRevenue: 2500 }], total: 1,
    }) as any);
    component.paging.load();
    fixture.detectChanges();
    const cells = () => Array.from(fixture.nativeElement.querySelectorAll('td span') as NodeListOf<HTMLElement>).map(c => c.textContent!.trim());
    expect(cells()).toContain('$1,000.25');
    expect(cells()).toContain('$2,500.00');

    component.currentDisplayMode = 'Kanban';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('$1,000.25');
  });

  describe('list views', () => {
    const ME = '11111111-1111-4111-8111-111111111111';
    let page: jasmine.Spy;
    let listViews: ListViewService;
    const asked = (): ServerPageQuery => page.calls.mostRecent().args[3];
    const pick = (label: string) => component.onViewChange(component.listViews.find(v => v.label === label));
    const onFilters = () => component.quickFilters.filter(f => f.active).map(f => f.label);
    const item = (label: string) => component.listViewControlItems.find(i => i.label === label);
    const toast = () => spyOn(fixture.debugElement.injector.get(MessageService), 'add');
    const view = (filters: Record<string, unknown>, over: Partial<SavedListView> = {}): SavedListView => ({
      id: 'v1', name: 'Email Campaigns', entityType: 'campaign', visibility: 'OnlyMe', filters, isMine: true, ...over,
    });
    const reopen = () => {
      fixture = TestBed.createComponent(CampaignsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };
    const openViewPicker = () => {
      (fixture.nativeElement.querySelector('.list-view-selector') as HTMLElement).click();
      fixture.detectChanges();
    };
    const shown = (test: string) => fixture.nativeElement.querySelector(`[data-test="${test}"]`) as HTMLElement | null;

    beforeEach(() => {
      setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`);
      page = spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({ items: [], total: 0 }) as any);
      listViews = TestBed.inject(ListViewService);
    });
    afterEach(() => setAccessTokenForTesting(null));

    it('opens on All Active Campaigns, and has no view the server cannot answer', () => {
      expect(component.listViews.map(v => v.label)).toEqual(['All Active Campaigns', 'All Campaigns', 'My Campaigns']);
      expect(component.selectedViewLabel).toBe('All Active Campaigns');
      component.paging.load();
      expect(asked().filters!['Status']).toEqual({ value: 'Planned,In Progress', op: 'in' });
    });

    it('All Campaigns is every campaign, My Campaigns those the user created', () => {
      pick('All Campaigns');
      expect(asked().filters).toEqual({ Status: null, CampaignType: null, CreatedBy: null });
      pick('My Campaigns');
      expect(asked().filters).toEqual({ Status: null, CampaignType: null, CreatedBy: ME });
      expect(onFilters()).toEqual(['Owner: Me']);
    });

    it('reads the saved views of campaigns from the server when the page opens', () => {
      const read = spyOn(listViews, 'forType').and.returnValue(of([view({})]));
      reopen();
      expect(read).toHaveBeenCalledOnceWith('campaign');
      expect(component.views.savedViews.map(v => v.name)).toEqual(['Email Campaigns']);
    });

    it('New saves the quick filters and the search on the server, as what is on screen now', () => {
      const added = toast();
      const create = spyOn(listViews, 'create').and.returnValue(of(view({})));
      component.searchTerm = 'summit';
      component.toggleQuickFilter(component.quickFilters.find(f => f.label === 'Type: Email')!);
      item('New list view').command();
      expect(component.displayNewListDialog).toBeTrue();
      component.listName = 'Email Campaigns';
      component.visibility = 'all-users';
      component.saveListView();
      expect(create).toHaveBeenCalledOnceWith('campaign', 'Email Campaigns', 'AllUsers', { searchTerm: 'summit', quickFilters: ['Status: Active', 'Type: Email'] });
      expect(component.selectedViewLabel).toBe('Email Campaigns');
      expect(component.displayNewListDialog).toBeFalse();
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'List View Saved' }));
    });

    it('keeps the dialog open and claims nothing when the server refuses', () => {
      const added = toast();
      spyOn(listViews, 'create').and.returnValue(throwError(() => ({ status: 400, error: { title: 'The name is taken.' } })));
      item('New list view').command();
      component.listName = 'Email Campaigns';
      component.saveListView();
      expect(component.displayNewListDialog).toBeTrue();
      expect(component.selectedViewLabel).toBe('All Active Campaigns');
      expect(added).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'error', detail: 'The name is taken.' }));
    });

    it('a saved view brings back its quick filters and search, and they leave with it', () => {
      component.onSavedViewChange(view({ searchTerm: 'summit', quickFilters: ['Type: Email'] }));
      expect(component.selectedViewLabel).toBe('Email Campaigns');
      expect(component.searchTerm).toBe('summit');
      expect(onFilters()).toEqual(['Type: Email']);
      expect(asked()).toEqual(jasmine.objectContaining({ search: 'summit', filters: { Status: null, CampaignType: 'Email', CreatedBy: null } }));

      pick('All Active Campaigns');
      expect(component.views.selected).toBeNull();
      expect(component.searchTerm).toBe('');
      expect(onFilters()).toEqual(['Status: Active']);
      expect(asked().search).toBe('');
    });

    it('a view cloned from a built-in one keeps its filters', () => {
      const create = spyOn(listViews, 'create').and.returnValue(of(view({})));
      pick('My Campaigns');
      item('Clone list view').command();
      expect(component.listName).toBe('Copy of My Campaigns');
      component.saveListView();
      expect(create).toHaveBeenCalledOnceWith('campaign', 'Copy of My Campaigns', 'OnlyMe', { searchTerm: '', quickFilters: ['Owner: Me'] });
    });

    it('Save current filters, Rename, Sharing and Delete change the saved view on the server', () => {
      const mine = view({ quickFilters: ['Type: Email'] });
      const update = spyOn(listViews, 'update').and.callFake((v, change) => of({ ...v, ...change }));
      const remove = spyOn(listViews, 'delete').and.returnValue(of(void 0));
      component.onSavedViewChange(mine);

      component.searchTerm = 'summit';
      item('Save current filters').command();
      expect(update).toHaveBeenCalledWith(mine, { filters: { searchTerm: 'summit', quickFilters: ['Type: Email'] } });

      item('Rename list view').command();
      expect(component.listName).toBe('Email Campaigns');
      component.listName = 'Summit Emails';
      component.saveListView();
      expect(update.calls.mostRecent().args[1]).toEqual({ name: 'Summit Emails' });
      expect(component.selectedViewLabel).toBe('Summit Emails');

      item('Sharing settings').command();
      expect(component.displaySharingDialog).toBeTrue();
      expect(component.visibility).toBe('private');
      component.visibility = 'public';
      component.saveSharingSettings();
      expect(update.calls.mostRecent().args[1]).toEqual({ visibility: 'AllUsers' });
      expect(component.displaySharingDialog).toBeFalse();

      item('Delete list view').command();
      expect(remove).toHaveBeenCalledOnceWith('v1');
      expect(component.selectedViewLabel).toBe('All Active Campaigns');
      expect(component.searchTerm).toBe('');
      expect(onFilters()).toEqual(['Status: Active']);
    });

    it('says why a built-in view cannot be renamed, shared or deleted, and sends nothing', () => {
      const added = toast();
      const update = spyOn(listViews, 'update');
      const remove = spyOn(listViews, 'delete');
      item('Rename list view').command();
      item('Sharing settings').command();
      item('Delete list view').command();
      expect(component.displayNewListDialog).toBeFalse();
      expect(component.displaySharingDialog).toBeFalse();
      expect(update).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(added.calls.allArgs().map(([m]) => m.detail)).toEqual([
        '"All Active Campaigns" is built in and cannot be renamed. Clone it instead.',
        'Built-in views are visible to everyone.',
        '"All Active Campaigns" is built in and cannot be deleted.',
      ]);
    });

    it('shows a loader while the saved views are read, why they could not be, and reads them again on Try again', () => {
      const answer = new Subject<SavedListView[]>();
      const read = spyOn(listViews, 'forType').and.returnValue(answer);
      reopen();
      openViewPicker();
      expect(shown('saved-views-loading')).not.toBeNull();

      answer.error({ status: 503, error: { title: 'The server is down.' } });
      fixture.detectChanges();
      expect(shown('saved-views-loading')).toBeNull();
      expect(shown('saved-views-error')!.textContent).toContain('The server is down.');

      read.and.returnValue(of([view({})]));
      (shown('saved-views-error')!.querySelector('a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(shown('saved-views-error')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Email Campaigns');
    });
  });
});
