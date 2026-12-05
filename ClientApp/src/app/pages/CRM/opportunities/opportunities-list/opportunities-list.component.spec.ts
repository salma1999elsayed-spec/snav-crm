import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { OpportunitiesListComponent } from './opportunities-list.component';
import { OpportnitiesService } from '../opportnities.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { ListViewService, SavedListView } from '../../shared/list-view.service';

describe('OpportunitiesListComponent', () => {
  let component: OpportunitiesListComponent;
  let fixture: ComponentFixture<OpportunitiesListComponent>;
  // The tests grant every permission.
  /** What Opportunitys/page answers with, as the server sends the rows; and the query it was last asked. */
  let serverRows: any[] = [];
  /** What Accounts/page answers with. */
  let serverAccounts: any[] = [];
  let lastQuery: ServerPageQuery | undefined;
  const pageApi = {
    page: (entity: string, _index: number, _size: number, query: ServerPageQuery = {}) => {
      if (entity === 'Accounts') { return of({ items: serverAccounts, total: serverAccounts.length }); }
      if (entity !== 'Opportunitys') { return of({ items: [], total: 0 }); }
      lastQuery = query;
      return of({ items: serverRows.map(r => ({ ...r })), total: serverRows.length });
    },
    count: () => of(0),
  };
  /** Saved list views on the server (CRMListViews) and the user's pinned default. */
  let savedViews: SavedListView[] = [];
  let pinned: string | null = null;
  const listViews = {
    forType: () => of(savedViews),
    defaultView: () => of(pinned),
    setDefaultView: (_type: string, key: string | null) => { pinned = key; return of(key); },
    create: (entityType: string, name: string, visibility: any, filters: any, layout: any) => {
      const view: SavedListView = { id: 'v-new', name, entityType, visibility, filters, columns: layout.columns, sort: layout.sort, isMine: true };
      savedViews = [...savedViews, view];
      return of(view);
    },
    update: (view: SavedListView, change: any) => of({ ...view, ...change }),
    delete: () => of(undefined),
  };
  /** The server has these opportunities (name in description, as it sends them); the page is read again. */
  const serve = (rows: any[]) => { serverRows = rows; component.paging.load(); };

  beforeEach(async () => {
    serverRows = [];
    serverAccounts = [];
    lastQuery = undefined;
    savedViews = [];
    pinned = null;
    await TestBed.configureTestingModule({
      imports: [OpportunitiesListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
        { provide: CrmPageApi, useValue: pageApi },
        { provide: ListViewService, useValue: listViews },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OpportunitiesListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Clone (row menu)', () => {
    const deal: any = {
      id: 'o1', name: 'Big Deal', accountId: 'a1', accountName: 'Acme', stage: 'Propose', probability: 70, closeDate: '2026-12-31T00:00:00',
      ownerAlias: 'Mary', ownerId: 'u2', pricebookId: 'pb1', primaryCampaignId: 'c1', amount: 5000, leadSource: 'Web',
      description: 'Notes', createdDate: null,
    };

    it('is in the row menu, after the standard actions', () => {
      const labels = component.rowMenuFor(deal).map(i => i.label);
      expect(labels).toContain('Clone');
      expect(labels.indexOf('Clone')).toBeGreaterThan(labels.indexOf('Edit'));
    });

    it('opens New Opportunity filled from the deal, titled Clone Opportunity; saving creates a new one', () => {
      const service = TestBed.inject(OpportnitiesService);
      spyOn(service, 'getOpportunityTypesLookup').and.returnValue(of([]));
      const add = spyOn(service, 'add').and.returnValue(of({ data: { id: 'o2' } }) as any);
      component.rowMenuFor(deal).find(i => i.label === 'Clone')!.command!({} as any);
      fixture.detectChanges();

      expect(component.showNewModal).toBeTrue();
      expect(component.cloneSource).toBe(deal);
      expect((fixture.nativeElement as HTMLElement).querySelector('.sf-modal-header h2')?.textContent?.trim()).toBe('Clone Opportunity');
      expect(component.newOppForm.getRawValue()).toEqual(jasmine.objectContaining({
        name: 'Big Deal', accountId: 'a1', closeDate: '2026-12-31', amount: 5000, stage: 'Propose', probability: 70,
        pricebookId: 'pb1', ownerId: 'u2', primaryCampaignId: 'c1', leadSource: 'Web', description: 'Notes',
      }));

      component.saveOpportunity();
      expect(add).toHaveBeenCalledTimes(1);
      expect((add.calls.mostRecent().args[0] as any).id).toBeUndefined();
      expect(component.cloneSource).toBeNull();
    });

    it('starts a copy of a closed deal in the first stage', () => {
      spyOn(TestBed.inject(OpportnitiesService), 'getOpportunityTypesLookup').and.returnValue(of([]));
      component.cloneOpportunity({ ...deal, stage: 'Closed Won', probability: 100 });
      expect(component.newOppForm.controls.stage.value).not.toBe('Closed Won');
    });
  });

  describe('the amount and the price book', () => {
    const redraw = () => { component.paging.load(); fixture.detectChanges(); };

    it('shows a deal\'s amount in its main quotation\'s currency, and USD on one without', () => {
      serve([
        { id: 'a', description: 'With', amount: 1000, currencyCode: 'SAR' },
        { id: 'b', description: 'Without', amount: 2000 },
      ]);
      fixture.detectChanges();
      const cells = (Array.from(fixture.nativeElement.querySelectorAll('tbody tr')) as HTMLElement[]).map(r => r.textContent);
      expect(cells[0]).toContain('SAR1,000');
      expect(cells[1]).toContain('$2,000');
    });

    it('offers the price book on the New Opportunity form', () => {
      component.openNewModal();
      redraw();
      expect(fixture.nativeElement.querySelector('#new-opp-pricebook')).not.toBeNull();
    });
  });

  describe('the list views', () => {
    it('opens on All Opportunities, with no filter of its own', () => {
      expect(component.activeListView).toBe('all');
      expect(component.getListViewLabel()).toBe('All Opportunities');
      expect(component.selectedViewLabel).toBe('All Opportunities');
      component.paging.load();
      expect(Object.values(lastQuery?.filters ?? {}).filter(f => f !== null)).toEqual([]);
    });

    it('offers no Recently Viewed view: the server keeps no view history', () => {
      expect(component.listViewOptions.map(v => v.label)).toEqual([
        'All Opportunities', 'Closing Next Month', 'Closing This Month', 'My Opportunities', 'New This Week', 'Opportunity Pipeline', 'Won',
      ]);
    });

    it('still filters the other views on the server', () => {
      component.setListView('new_this_week');
      expect(lastQuery?.filters?.['CreatedAt']).toEqual(jasmine.objectContaining({ op: 'gte' }));
      component.setListView('closing_this_month');
      expect(lastQuery?.filters?.['ExpectedCloseDate']).toEqual(jasmine.objectContaining({ op: 'lte' }));
    });

    it('pins the view shown as the default on the server and takes the pin off again, All Opportunities included', () => {
      const pin = () => (fixture.nativeElement.querySelector('[data-test="list-view-pin"]') as HTMLButtonElement).click();
      expect(component.views.isPinned('all')).toBeFalse();
      pin();
      expect(pinned).toBe('builtin:all');
      expect(component.views.isPinned('all')).toBeTrue();

      component.setListView('won');
      expect(component.views.isPinned('won')).toBeFalse();
      pin();
      expect(pinned).toBe('builtin:won');

      pin();
      expect(pinned).toBeNull();
    });
  });

  it('shows the date the server created a deal, and a dash rather than today when it sent none', () => {
    const deal = { description: 'Beta deal', accountId: 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7', expectedCloseDate: '2026-10-01' };
    serve([
      { ...deal, id: 'd2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2', createdAt: '2026-03-04T09:30:00Z' },
      { ...deal, id: 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1' },
    ]);
    const [dated, undated] = component.filteredOpportunities;
    expect(dated.createdDate?.toISOString()).toBe('2026-03-04T09:30:00.000Z');
    expect(undated.createdDate).toBeNull();
  });

  it('shows the server\'s order (newest first) and reads the page again once a new opportunity is saved', () => {
    const service = TestBed.inject(OpportnitiesService);
    spyOn(service, 'add').and.returnValue(of({ data: { id: 'd9d9d9d9-d9d9-49d9-89d9-d9d9d9d9d9d9' } }) as any);
    const deal = (id: string, name: string) => ({ id, description: name, accountId: 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7', expectedCloseDate: '2026-10-01' });
    serve([deal('d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2', 'Beta deal'), deal('d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1', 'Alpha deal')]);
    expect(component.filteredOpportunities.map(o => o.name)).toEqual(['Beta deal', 'Alpha deal']);
    expect(lastQuery?.sort ?? null).toBeNull();

    // The server lists the new deal first from now on.
    serverRows = [deal('d9d9d9d9-d9d9-49d9-89d9-d9d9d9d9d9d9', 'Fresh deal'), ...serverRows];
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.openNewModal();
    component.newOppForm.patchValue({ name: 'Fresh deal', accountId: 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7', amount: 25000, closeDate: '2026-12-31' });
    component.saveOpportunity();

    expect(component.filteredOpportunities.map(o => o.name)).toEqual(['Fresh deal', 'Beta deal', 'Alpha deal']);
  });

  describe('the New Opportunity modal', () => {
    const ACCOUNT = 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7';
    const NEW_ID = 'e1e1e1e1-e1e1-41e1-81e1-e1e1e1e1e1e1';
    const fill = () => component.newOppForm.patchValue({
      name: 'Veynor renewal', accountId: ACCOUNT, closeDate: '2030-01-31', amount: 5000, stage: 'Propose', leadSource: 'Web',
    });

    it('opens on Qualify with its probability and the default close date; the stage sets the probability', () => {
      component.openNewModal();
      const v = component.newOppForm.getRawValue();
      expect([v.stage, v.probability, v.amount, v.accountId, v.name]).toEqual(['Qualify', 20, null, '', '']);
      expect(v.closeDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      component.newOppForm.controls.stage.setValue('Negotiate');
      expect(component.newOppForm.controls.probability.value).toBe(80);
    });

    it('needs only the name, account, close date and stage (no amount or price book)', () => {
      const add = spyOn(TestBed.inject(OpportnitiesService), 'add').and.returnValue(of({ data: { id: NEW_ID } }) as any);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      component.openNewModal();
      component.saveOpportunity();
      expect(add).not.toHaveBeenCalled();
      expect(component.newOppMissingFields).toEqual(['Opportunity Name', 'Account Name']);

      component.newOppForm.patchValue({ name: 'Veynor renewal', accountId: ACCOUNT });
      component.saveOpportunity();
      expect(add).toHaveBeenCalledTimes(1);
      expect(add.calls.mostRecent().args[0].amount).toBeUndefined();
    });

    it('Save creates the deal, closes the modal and opens the new deal', () => {
      spyOn(TestBed.inject(OpportnitiesService), 'add').and.returnValue(of({ data: { id: NEW_ID } }) as any);
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      component.openNewModal();
      fill();
      component.saveOpportunity();
      expect(component.showNewModal).toBeFalse();
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/opportunity-detail', NEW_ID]);
    });

    it('Save & New keeps the modal open and resets the form once the server created the deal', () => {
      const add = spyOn(TestBed.inject(OpportnitiesService), 'add').and.returnValue(of({ data: { id: NEW_ID } }) as any);
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      component.openNewModal();
      fill();
      component.saveOpportunityAndNew();

      expect(add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ description: 'Veynor renewal', accountId: ACCOUNT, amount: 5000 }), 'Propose');
      expect(component.showNewModal).toBeTrue();
      expect(navigate).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
      const v = component.newOppForm.getRawValue();
      expect([v.name, v.accountId, v.amount, v.stage, v.probability, v.leadSource]).toEqual(['', '', null, 'Qualify', 20, '']);
      expect(component.newOppSubmitted).toBeFalse();
    });

    it('Save & New keeps what was typed when the server refuses the deal', () => {
      spyOn(TestBed.inject(OpportnitiesService), 'add').and.returnValue(throwError(() => ({ error: { title: 'No.' } })) as any);
      component.openNewModal();
      fill();
      component.saveOpportunityAndNew();
      expect(component.showNewModal).toBeTrue();
      expect(component.newOppForm.controls.name.value).toBe('Veynor renewal');
      expect(component.savingOpportunity).toBeFalse();
    });

    it('Cancel closes without saving, and the next open starts clean', () => {
      const add = spyOn(TestBed.inject(OpportnitiesService), 'add');
      component.openNewModal();
      fill();
      component.closeNewModal();
      expect(component.showNewModal).toBeFalse();
      expect(add).not.toHaveBeenCalled();
      component.openNewModal();
      expect(component.newOppForm.controls.name.value).toBe('');
    });
  });

  it('names each row\'s account from a read of the page\'s accounts when the page came without the names', () => {
    const ACCOUNT = 'a7a7a7a7-a7a7-47a7-87a7-a7a7a7a7a7a7';
    serverAccounts = [{ id: ACCOUNT, name: 'anwar', email: 'sales@anwar.test' }];
    serve([
      { id: 'd6d6d6d6-d6d6-46d6-86d6-d6d6d6d6d6d6', description: 'Srour', accountId: ACCOUNT },
      { id: 'd7d7d7d7-d7d7-47d7-87d7-d7d7d7d7d7d7', description: 'No account' },
    ]);

    expect(component.filteredOpportunities.map((o: any) => [o.name, o.accountName])).toEqual([['Srour', 'anwar'], ['No account', '']]);
    expect(component.accountEmailFor(component.filteredOpportunities[0])).toBe('sales@anwar.test');
  });

  it('names each stage from the tenant lookup, and starts a deal with no stage in Qualify', () => {
    (component as any).stagesLookup = [{ id: 's-qualify', text: 'Qualification' }, { id: 's-won', text: 'Closed Won' }];
    serve([
      { id: 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3', description: 'Veynor-', opportunityStageId: 's-qualify' },
      { id: 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4', description: 'Won deal', opportunityStageId: 's-won' },
      { id: 'd5d5d5d5-d5d5-45d5-85d5-d5d5d5d5d5d5', description: 'No stage' },
    ]);

    expect(component.filteredOpportunities.map((o: any) => [o.name, o.stage])).toEqual([
      ['Veynor-', 'Qualify'], ['Won deal', 'Closed Won'], ['No stage', 'Qualify'],
    ]);
  });

  describe('the Probability column and the Total Amount row', () => {
    it('shows the server\'s probability, else the stage\'s', () => {
      expect(component.probabilityOf({ probability: 35, stage: 'Qualify' })).toBe(35);
      expect(component.probabilityOf({ stage: 'Negotiate' })).toBe(80);
    });

    it('sorts amounts and probabilities on the server, by the number columns', () => {
      component.sortBy('amount');
      expect(lastQuery?.sort).toEqual({ field: 'Amount', dir: 'asc' });
      component.sortBy('probability');
      component.sortBy('probability');
      expect(lastQuery?.sort).toEqual({ field: 'Probability', dir: 'desc' });
    });

    it('puts the Total Amount of the shown records under the Amount column, whichever columns are shown', () => {
      serve([
        { id: 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1', description: 'A', amount: 900 },
        { id: 'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', description: 'B', amount: 100 },
      ]);
      component.columns.toggle('stage');
      fixture.detectChanges();
      const total = fixture.nativeElement.querySelector('tfoot tr') as HTMLElement;
      const cells = Array.from(total.querySelectorAll('td')) as HTMLElement[];
      const span = (td: HTMLElement) => Number(td.getAttribute('colspan') || 1);
      const headerCells = (fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLElement>);
      const amountIndex = Array.from(headerCells).findIndex(th => th.textContent!.trim().startsWith('Amount'));
      expect(span(cells[0])).toBe(amountIndex);
      expect(cells[0].textContent).toContain('Total Amount');
      expect(cells[1].textContent!.trim()).toBe('$1,000');
      expect(cells.reduce((n, td) => n + span(td), 0)).toBe(headerCells.length);
      const headers = Array.from(headerCells).map(th => th.textContent!.trim());
      expect(headers.some(h => h.startsWith('Probability (%)'))).toBeTrue();
    });
  });

  describe('the row menu and Delete', () => {
    const opps = [
      { id: 'a', name: 'Alpha', amount: 900, stage: 'Qualify', selected: true },
      { id: 'b', name: 'Beta', amount: 100, stage: 'Negotiate', selected: true },
    ] as any[];

    it('offers View Details, Edit, Change Owner, Change Stage, Clone, Delete, closed without the permission', () => {
      component.access = { canUpdate: false, canDelete: false };
      const items = component.rowMenuFor(opps[0]).filter(i => !i.separator);
      expect(items.map(i => i.label)).toEqual(['View Details', 'Edit', 'Change Owner', 'Change Stage', 'Clone', 'Delete']);
      expect(items.filter(i => i.label !== 'View Details' && i.label !== 'Clone').every(i => i.disabled)).toBeTrue();
      expect(items[5].title).toContain('permission');
      component.access = { canUpdate: true, canDelete: true };
      expect(component.rowMenuFor(opps[0]).filter(i => !i.separator).slice(1).map(i => !!i.disabled)).toEqual([false, false, false, false, false]);
    });

    it('asks before deleting, one deal or the selected ones, and deletes only on confirm', async () => {
      const service = TestBed.inject(OpportnitiesService);
      const remove = spyOn(service, 'delete').and.returnValue(of(null as any));
      component.access = { canUpdate: true, canDelete: true };
      serve(opps.map(o => ({ id: o.id, description: o.name, amount: o.amount })));
      component.filteredOpportunities.forEach(o => o.selected = true);

      component.deleteSelected();
      expect(remove).not.toHaveBeenCalled();
      expect(component.showDeleteConfirm).toBeTrue();
      expect(component.deleteLabel).toBe('2 opportunities');

      component.rowMenuFor(opps[0]).find(i => i.label === 'Delete')!.command!({} as any);
      expect(component.deleteLabel).toBe('Opportunity "Alpha"');
      component.confirmDelete();
      await fixture.whenStable();
      expect(remove).toHaveBeenCalledOnceWith('a');
      expect(component.showDeleteConfirm).toBeFalse();
    });

    it('opens the deal with its edit form for Edit', () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      component.editOpportunity(opps[0]);
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/opportunity-detail', 'a'], { queryParams: { edit: 1 } });
    });
  });

  describe('saved list views: columns, sort, filters and the pinned default', () => {
    const headers = () => Array.from(fixture.nativeElement.querySelectorAll('thead th[data-column]') as NodeListOf<HTMLElement>)
      .map(th => th.getAttribute('data-column'));

    it('draws the columns from their definitions, in the order the picker leaves them', () => {
      expect(headers()).toEqual(['name', 'accountName', 'stage', 'closeDate', 'ownerAlias', 'amount', 'probability', 'labels']);
      component.columns.apply(['amount', 'name', 'leadSource']);
      fixture.detectChanges();
      expect(headers()).toEqual(['amount', 'name', 'leadSource']);
    });

    it('applies a saved view: its columns, its sort on the server, its filters and the built-in view it came from', () => {
      const view: SavedListView = {
        id: 'v1', name: 'Big won deals', entityType: 'opportunity', visibility: 'OnlyMe', isMine: true,
        filters: { filterAmountMin: 1000, listView: 'won', searchQuery: 'acme' },
        columns: ['name', 'amount'], sort: { field: 'amount', direction: 'desc' },
      };
      component.selectSavedView(view);
      fixture.detectChanges();
      expect(component.getListViewLabel()).toBe('Big won deals');
      expect(headers()).toEqual(['name', 'amount']);
      expect(lastQuery?.sort).toEqual({ field: 'Amount', dir: 'desc' });
      expect(lastQuery?.filters?.['Amount']).toEqual({ value: '1000', op: 'gte' });
      expect(lastQuery?.search).toBe('acme');
      expect(component.activeListView).toBe('won');

      // Back to a built-in view: its own filters, the default columns and order.
      component.setListView('all');
      fixture.detectChanges();
      expect(headers().length).toBe(8);
      expect(lastQuery?.sort ?? null).toBeNull();
      expect(lastQuery?.filters?.['Amount'] ?? null).toBeNull();
    });

    it('saves the columns and sort on screen with a new view', () => {
      component.columns.apply(['name', 'stage']);
      component.sortBy('stage');
      component.views.save(false, 'Stages', 'only-me');
      expect(savedViews[0].columns).toEqual(['name', 'stage']);
      expect(savedViews[0].sort).toEqual({ field: 'stage', direction: 'asc' });
    });

    it('opens the pinned saved view when the page opens', async () => {
      savedViews = [{
        id: 'v9', name: 'Pinned', entityType: 'opportunity', visibility: 'AllUsers', isMine: false,
        filters: { listView: 'my_opportunities' }, columns: ['name', 'closeDate'], sort: null,
      }];
      pinned = 'v9';
      fixture = TestBed.createComponent(OpportunitiesListComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      expect(component.views.selected?.id).toBe('v9');
      expect(headers()).toEqual(['name', 'closeDate']);
      expect(component.activeListView).toBe('my_opportunities');
    });
  });
});
