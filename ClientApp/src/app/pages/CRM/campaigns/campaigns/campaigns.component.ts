import { inject, Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CrmPageApi, ServerFilter, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { CampaignApiService, campaignFailureText } from '../campaign.service';
import { currentUserId } from '../../shared/user-display.util';
import { map as mapRows } from 'rxjs/operators';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';
import { MenuModule, Menu } from 'primeng/menu';
import { CalendarModule } from 'primeng/calendar';
import { InputNumberModule } from 'primeng/inputnumber';
import { CheckboxModule } from 'primeng/checkbox';
import { CAMPAIGN_TYPE_OPTIONS } from '../../shared/campaigns/campaign-member-status';
import { campaignAndDescendants } from '../../shared/campaign-attribution';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { RadioButtonModule } from 'primeng/radiobutton';
import { PickListModule } from 'primeng/picklist';
import { ToastModule } from 'primeng/toast';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { MenuItem, MessageService } from 'primeng/api';
import { RouterModule } from '@angular/router';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { ListViewController } from '../../shared/list-view-controller';
import { ListViewService, SavedListView } from '../../shared/list-view.service';

@Component({
  selector: 'app-campaigns',
  standalone: true,
  templateUrl: './campaigns.component.html',
  styleUrl: './campaigns.component.scss',
  imports: [CrmDatePipe, 
    CommonModule, FormsModule, DialogModule, ButtonModule, InputTextModule,
    DropdownModule, TooltipModule, MenuModule, CalendarModule, InputNumberModule,
    CheckboxModule, ToastModule, OverlayPanelModule, RouterModule, PickListModule,
    RadioButtonModule, CrmListPaginatorComponent
  ],
  providers: [MessageService]
})
export class CampaignsComponent implements OnInit, OnDestroy {

  @ViewChild('rowMenu') rowMenu!: Menu;
  @ViewChild('viewOp') viewOp!: any;
  @ViewChild('listViewControlsOp') listViewControlsOp!: any;

  /** Pages the table's rows; the record count above it still reports every match. */
  /** One page of campaigns from the server: the quick filters, the search and the sort applied there. */
  readonly paging = new ServerPaging<any>(
    (pageIndex, pageSize, sort) => this.pageApi.page('Campaigns', pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      mapRows(page => ({ items: page.items.map(row => ({ ...this.campaignApi.fromServer(row), members: [] })), total: page.total }))),
  );
  private readonly pageApi = inject(CrmPageApi);
  private readonly campaignApi = inject(CampaignApiService);
  searchTerm = '';
  selectedViewLabel = 'All Active Campaigns';
  pinnedListView: string | null = null;

  togglePinListView(): void {
    this.pinnedListView = this.pinnedListView === this.selectedViewLabel ? null : this.selectedViewLabel;
  }

  isCurrentViewPinned(): boolean {
    return this.pinnedListView === this.selectedViewLabel;
  }
  selectedCampaign: any = null;
  allSelected = false;
  displayBulkDeleteDialog = false;
  currentDisplayMode = 'Table';
  isEditMode = false;
  displayNewCampaignDialog = false;
  displayDeleteDialog = false;
  displayFieldsDialog = false;
  availableFields: any[] = [
    { label: 'Start Date', value: 'startDate' },
    { label: 'End Date', value: 'endDate' },
    { label: 'Budgeted Cost', value: 'budgetedCost' },
    { label: 'Expected Revenue', value: 'expectedRevenue' },
  ];
  visibleFields: any[] = [
    { label: 'Type', value: 'type' },
    { label: 'Status', value: 'status' },
    { label: 'Start Date', value: 'startDate' },
    { label: 'End Date', value: 'endDate' },
    { label: 'Budgeted Cost', value: 'budgetedCost' },
    { label: 'Expected Revenue', value: 'expectedRevenue' },
  ];
  saveFields(): void {
    this.displayFieldsDialog = false;
    this.messageService.add({ severity: 'success', summary: 'Columns Updated', life: 2000 });
  }
  rowActions: MenuItem[] = [];
  availableCampaigns: any[] = [];
  displayNewListDialog = false;
  displaySharingDialog = false;
  listName = '';
  visibility = 'only-me';
  dialogHeader = 'New List View';
  isRenameMode = false;
  isCloneMode = false;
  showQuickFilters = false;
  quickFilters = [
    { label: 'Status: Active', active: true },
    { label: 'Type: Email', active: false },
    { label: 'Owner: Me', active: false },
  ];
  toggleQuickFilters(): void {
    this.showQuickFilters = !this.showQuickFilters;
  }
  toggleQuickFilter(filter: { label: string; active: boolean }): void {
    filter.active = !filter.active;
    this.applyQuickFilters();
  }
  /** The quick filters and the search are the server's: page 1 again. */
  applyQuickFilters(): void {
    this.paging.reset();
  }

  /** The quick filters and the search, as the server's query. */
  private serverQuery(): ServerPageQuery {
    const on = (label: string) => this.quickFilters.some(f => f.label === label && f.active);
    const filters: Record<string, ServerFilter | null> = {
      Status: on('Status: Active') ? { value: 'Planned,In Progress', op: 'in' } : null,
      CampaignType: on('Type: Email') ? 'Email' : null,
      CreatedBy: on('Owner: Me') ? (currentUserId() || null) : null,
    };
    return { search: this.searchTerm, filters };
  }

  addQuickFilter(): void {
    this.messageService.add({
      severity: 'info', summary: 'Filters',
      detail: 'Advanced filter panel coming soon.', life: 2000
    });
  }
  listViewControlItems: any[] = [];

  private buildListViewControlItems(): void {
    this.listViewControlItems = [
      {
        label: 'New list view',
        icon: 'pi-plus',
        command: () => {
          this.dialogHeader = 'New List View'; this.isRenameMode = false; this.isCloneMode = false;
          this.listName = '';
          this.visibility = 'only-me';
          this.displayNewListDialog = true;
        }
      },
      {
        label: 'Rename list view',
        icon: 'pi-pencil',
        command: () => {
          if (!this.views.canRename(this.selectedViewLabel)) { return; }
          this.dialogHeader = 'Rename List View'; this.isRenameMode = true; this.isCloneMode = false;
          this.listName = this.selectedViewLabel;
          this.displayNewListDialog = true;
        }
      },
      {
        label: 'Clone list view',
        icon: 'pi-copy',
        command: () => {
          this.dialogHeader = 'Clone List View'; this.isCloneMode = true; this.isRenameMode = false;
          this.listName = 'Copy of ' + this.selectedViewLabel;
          this.visibility = 'only-me';
          this.displayNewListDialog = true;
        }
      },
      {
        label: 'Save current filters',
        icon: 'pi-save',
        command: () => this.views.saveFilters()
      },
      {
        label: 'Sharing settings',
        icon: 'pi-share-alt',
        command: () => this.openSharingDialog()
      },
      {
        label: 'Select fields to display',
        icon: 'pi-list',
        command: () => this.displayFieldsDialog = true
      },
      { separator: true },
      {
        label: 'Filter by owner',
        icon: 'pi-user',
        command: () => {
          const ownerFilter = this.quickFilters.find(f => f.label === 'Owner: Me');
          if (ownerFilter) {
            ownerFilter.active = true;
            this.showQuickFilters = true;
            this.applyQuickFilters();
          }
        }
      },
      { separator: true },
      {
        label: 'Delete list view',
        icon: 'pi-trash',
        danger: true,
        command: () => this.deleteCurrentListView()
      },
    ];
  }

  /** Deletes the selected saved view on the server; the built-in views stay. */
  deleteCurrentListView(): void {
    this.views.delete(this.selectedViewLabel, () => {
      this.searchTerm = '';
      this.onViewChange(this.listViews[0]);
    });
  }

  // New and Clone save what the page is filtering on now, which is what the view shows.
  saveListView(): void {
    if (!this.listName.trim()) { return; }
    this.views.save(this.isRenameMode, this.listName, this.visibility, saved => {
      this.selectedViewLabel = saved.name;
      this.displayNewListDialog = false;
      this.listName = '';
    });
  }

  openSharingDialog(): void {
    const value = this.views.sharingValue();
    if (value === null) { return; }
    this.visibility = value;
    this.displaySharingDialog = true;
  }

  saveSharingSettings(): void {
    this.views.setVisibility(this.visibility, () => { this.displaySharingDialog = false; });
  }

  newCampaign: any = {
    name: '', type: '', status: 'Planned', description: '',
    startDate: null, endDate: null,
    parentCampaignId: null,
    numSent: 0,
    expectedRevenue: 0, budgetedCost: 0, actualCost: 0, isActive: true,
  };
  /** A create, edit or delete is on its way to the server. */
  saving = false;
  /** The campaigns a parent can be picked from are being read (New and Edit). */
  parentsLoading = false;
  /** Why they could not be read. */
  parentsError = '';
  /** Every campaign, as last read for the parent picker. */
  private allCampaigns: any[] = [];

  /** The built-in views, each a set of quick filters: what the list asks of the server is always what the pills show. */
  listViews = [
    { label: 'All Active Campaigns', value: 'active', quickFilters: ['Status: Active'] },
    { label: 'All Campaigns', value: 'all', quickFilters: [] as string[] },
    { label: 'My Campaigns', value: 'mine', quickFilters: ['Owner: Me'] },
  ];

  campaignStatuses = [
    { label: 'Planned', value: 'Planned' },
    { label: 'In Progress', value: 'In Progress' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Aborted', value: 'Aborted' },
  ];

  campaignTypes = CAMPAIGN_TYPE_OPTIONS;

  /**
   * Sends a change to the server; once it has it the list is read again and the toast says so. A refusal says why;
   * `done` runs only on success (closing the dialog), so a refused form stays open with what was typed.
   */
  private report(save$: Observable<unknown>, success: { summary: string; detail: string }, failure: string, done: () => void = () => undefined): void {
    this.saving = true;
    save$.subscribe({
      next: () => undefined,
      complete: () => {
        this.saving = false;
        done();
        this.messageService.add({ severity: 'success', ...success, life: 3000 });
        this.paging.load();
      },
      error: err => {
        this.saving = false;
        this.messageService.add({ severity: 'error', summary: failure, detail: campaignFailureText(err, 'The server did not take the change.'), life: 6000 });
      },
    });
  }

  constructor(
    private messageService: MessageService,
    private router: Router,
    listViewService: ListViewService,
  ) {
    this.views = new ListViewController(listViewService, 'campaign', messageService, {
      readFilters: () => ({
        searchTerm: this.searchTerm || '',
        quickFilters: this.quickFilters.filter(f => f.active).map(f => f.label),
      }),
      applyFilters: f => this.applySavedFilters(f),
    });
  }

  /** Saved list views (CRMListViews) next to the built-in ones. */
  readonly views: ListViewController;

  /** Puts a view's search and quick filters back on the page and reads the campaigns they match. */
  private applySavedFilters(f: Record<string, unknown>): void {
    this.searchTerm = typeof f['searchTerm'] === 'string' ? f['searchTerm'] : '';
    const on = Array.isArray(f['quickFilters']) ? f['quickFilters'] : [];
    this.quickFilters.forEach(q => { q.active = on.includes(q.label); });
    this.applyQuickFilters();
  }

  ngOnInit(): void {
    this.paging.load();
    this.buildRowActions();
    this.buildListViewControlItems();
  }

  ngOnDestroy(): void {
    this.views.destroy();
  }

  /** The campaigns a parent can be picked from, read from the server when the form opens; `except` and its sub-campaigns are left out. */
  private loadParents(except: string | null): void {
    this.parentsLoading = true;
    this.parentsError = '';
    this.availableCampaigns = [];
    this.campaignApi.listCampaigns().subscribe({
      next: list => {
        this.parentsLoading = false;
        this.allCampaigns = list;
        // Not itself, and not one of its own sub-campaigns: the hierarchy cannot loop.
        const below = new Set(except ? campaignAndDescendants(list, except).map(c => c.id) : []);
        this.availableCampaigns = list.filter(c => !below.has(c.id)).map(c => ({ label: c.name, value: c.id }));
      },
      error: err => {
        this.parentsLoading = false;
        this.parentsError = campaignFailureText(err, 'The campaigns could not be read.');
      },
    });
  }

  /** Try again, after the campaigns for the parent picker could not be read. */
  retryParents(): void {
    this.loadParents(this.isEditMode ? this.selectedCampaign?.id ?? null : null);
  }
  private buildRowActions(): void {
    this.rowActions = [
      {
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => this.onEdit(this.selectedCampaign)
      },
      {
        label: 'View Members',
        icon: 'pi pi-users',
        command: () => this.onViewMembers(this.selectedCampaign)
      },
      {
        label: 'Clone',
        icon: 'pi pi-copy',
        command: () => this.onClone(this.selectedCampaign)
      },
      { separator: true },
      {
        label: 'Delete',
        icon: 'pi pi-trash',
        styleClass: 'sf-danger-item',
        command: () => this.onDelete(this.selectedCampaign)
      },
    ];
  }

  /** The campaign's members as the server counts them (its leads and contacts roll-ups). */
  onViewMembers(campaign: any): void {
    const count = (Number(campaign?.numberOfLeads) || 0) + (Number(campaign?.numberOfContacts) || 0);
    this.messageService.add({
      severity: 'info', summary: 'Campaign Members',
      detail: `"${campaign?.name}" has ${count} member${count !== 1 ? 's' : ''}.`, life: 3000
    });
  }
  /** A copy of the campaign, created on the server (it is listed once the server has it). */
  onClone(campaign: any): void {
    if (this.saving) { return; }
    const cloned = { ...campaign, name: `Copy of ${campaign.name}`, status: 'Planned' };
    delete cloned.id;
    delete cloned.createdDate;
    this.report(this.campaignApi.createCampaign(cloned),
      { summary: 'Cloned', detail: `"Copy of ${campaign.name}" created.` }, 'Campaign not cloned');
  }
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Searches on the server once typing pauses. */
  onSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyQuickFilters(), 300);
  }
  onViewChange(view: any): void {
    // A saved view's search goes with it: "All Campaigns" is every campaign, not what that view kept.
    const searchTerm = this.views.selected ? '' : this.searchTerm;
    this.selectedViewLabel = view.label;
    this.views.clearSelection();
    this.applySavedFilters({ searchTerm, quickFilters: view.quickFilters });
  }
  onSavedViewChange(view: SavedListView): void { this.selectedViewLabel = view.name; this.views.select(view); }
  openNew(): void {
    this.isEditMode = false;
    this.resetForm();
    this.loadParents(null);
    this.displayNewCampaignDialog = true;
  }
  onEdit(campaign: any): void {
    this.isEditMode = true;
    this.selectedCampaign = campaign;
    this.newCampaign = { ...campaign, isActive: campaign.isActive !== false };
    this.loadParents(campaign.id);
    this.displayNewCampaignDialog = true;
  }
  onDelete(campaign: any): void {
    this.selectedCampaign = campaign;
    this.displayDeleteDialog = true;
  }
  saveCampaign(): void {
    if (!this.newCampaign.name?.trim()) {
      this.messageService.add({
        severity: 'error', summary: 'Required',
        detail: 'Campaign Name is required.', life: 3000
      });
      return;
    }
    if (this.isEditMode && this.newCampaign.parentCampaignId && (this.newCampaign.parentCampaignId === this.selectedCampaign?.id
      || campaignAndDescendants(this.allCampaigns, this.selectedCampaign?.id).some(c => c.id === this.newCampaign.parentCampaignId))) {
      this.messageService.add({
        severity: 'warn', summary: 'Invalid Parent Campaign',
        detail: 'A campaign cannot be its own parent, or sit under one of its own sub-campaigns.', life: 4000
      });
      return;
    }
    const start = this.newCampaign.startDate ? new Date(this.newCampaign.startDate) : null;
    const end = this.newCampaign.endDate ? new Date(this.newCampaign.endDate) : null;
    if (start && end && end < start) {
      this.messageService.add({ severity: 'warn', summary: 'Check the dates', detail: 'The End Date cannot be before the Start Date.', life: 4000 });
      return;
    }
    if (Number(this.newCampaign.budgetedCost) < 0 || Number(this.newCampaign.actualCost) < 0) {
      this.messageService.add({ severity: 'warn', summary: 'Check the costs', detail: 'Costs cannot be negative.', life: 4000 });
      return;
    }
    if (this.saving) { return; }
    // Saved on the server first: the dialog closes once it has it, and stays open with the reason when it refuses.
    const name = this.newCampaign.name.trim();
    const close = () => { this.displayNewCampaignDialog = false; this.resetForm(); };
    if (this.isEditMode) {
      this.report(this.campaignApi.saveCampaign({ ...this.newCampaign }),
        { summary: 'Updated', detail: `"${name}" updated.` }, 'Campaign not saved', close);
    } else {
      this.report(this.campaignApi.createCampaign({ ...this.newCampaign }),
        { summary: 'Campaign Created', detail: `"${name}" has been saved.` }, 'Campaign not created', close);
    }
  }
  confirmDelete(): void {
    const campaign = this.selectedCampaign;
    if (!campaign?.id || this.saving) { return; }
    this.report(this.campaignApi.removeCampaign(campaign.id),
      { summary: 'Deleted', detail: `"${campaign.name}" deleted.` }, 'Campaign not deleted',
      () => { this.displayDeleteDialog = false; this.selectedCampaign = null; });
  }
  toggleRowMenu(event: any, campaign: any): void {
    this.selectedCampaign = campaign;
    this.rowMenu?.toggle(event);
  }
  get campaignKanbanGroups() {
    const statuses = ['Planned', 'In Progress', 'Completed', 'Aborted'];
    return statuses.map(status => ({
      status,
      campaigns: this.paging.items.filter(c => (c.status || 'Planned') === status),
    })).filter(g => g.campaigns.length > 0);
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'Planned': return 'badge-early';
      case 'In Progress': return 'badge-mid';
      case 'Completed': return 'badge-won';
      case 'Aborted': return 'badge-lost';
      default: return '';
    }
  }
  resetForm(): void {
    this.newCampaign = {
      name: '', type: '', status: 'Planned', description: '',
      startDate: null, endDate: null, parentCampaignId: null,
      numSent: 0,
      expectedRevenue: 0, budgetedCost: 0, actualCost: 0, isActive: true,
    };
  }
  toggleSelectAll(): void {
    this.paging.items.forEach(c => c.selected = this.allSelected);
  }
  onRowCheckboxChange(): void {
    this.allSelected = this.paging.items.length > 0 && this.paging.items.every(c => c.selected);
  }
  getSelectedIds(): string[] {
    return this.paging.items.filter(c => c.selected).map(c => c.id);
  }
  openBulkDelete(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one campaign first.'
      });
      return;
    }
    this.displayBulkDeleteDialog = true;
  }
  /** Deletes each ticked campaign on the server, one after another; the toast says which the server refused, and why. */
  confirmBulkDelete(): void {
    const rows = this.paging.items.filter(c => c.selected);
    if (!rows.length || this.saving) { return; }
    this.saving = true;
    forkJoin(rows.map(c => this.campaignApi.removeCampaign(c.id).pipe(
      mapRows(() => null as string | null),
      catchError(err => of(`"${c.name}": ${campaignFailureText(err, 'The server did not delete it.')}`)),
    ))).subscribe(results => {
      this.saving = false;
      const failed = results.filter((r): r is string => !!r);
      const deleted = rows.length - failed.length;
      if (deleted) { this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `${deleted} campaign${deleted > 1 ? 's' : ''} deleted.`, life: 3000 }); }
      if (failed.length) { this.messageService.add({ severity: 'error', summary: 'Not deleted', detail: failed.join(' · '), life: 8000 }); }
      this.allSelected = false;
      this.displayBulkDeleteDialog = false;
      this.paging.load();
    });
  }
  /** Reads the list from the server again. */
  refreshList(): void {
    this.searchTerm = '';
    this.paging.reset();
  }
  goToDetail(campaign: any): void {
    this.router.navigate(['/crm/leads/campaigns', campaign.id]);
  }
}
