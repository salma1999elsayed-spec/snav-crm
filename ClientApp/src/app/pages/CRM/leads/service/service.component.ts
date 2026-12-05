import { Component, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { AutoCompleteModule, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { CheckboxModule } from 'primeng/checkbox';
import { TooltipModule } from 'primeng/tooltip';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs/operators';
import { Observable, Subject, Subscription, catchError, concatMap, finalize, from, map, of, tap, throwError, toArray } from 'rxjs';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CrmBulkActionsComponent } from '../../shared/record-actions/crm-bulk-actions.component';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CrmDeleteConfirmDialogComponent } from '../../shared/delete-confirm-dialog/crm-delete-confirm-dialog.component';
import { MenuItem, MessageService } from 'primeng/api';
import { Menu, MenuModule } from 'primeng/menu';
import { ToastModule } from 'primeng/toast';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { CaseApiService, CrmCase, caseErrorText, caseOwnerName, caseSaveError } from '../../cases/case-api.service';
import { caseDetailLink } from '../../cases/case-routes';
import { CaseAccessService, CaseDeleteDialogComponent } from '../../cases/case-delete-dialog/case-delete-dialog.component';
import { CASE_LIST_VIEWS, CaseViewer, caseListView } from './case-list-views';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { ServerFilter, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { RecordLookupApi } from '../../shared/record-picker/crm-record-picker.component';
import { HttpClient } from '@angular/common/http';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { ListViewController } from '../../shared/list-view-controller';
import { ColumnLayout, ListColumn, ListLayout } from '../../shared/list-columns';
import { ColumnPickerComponent } from '../../shared/column-picker/column-picker.component';
import { ListViewMenuComponent } from '../../shared/column-picker/list-view-menu.component';
import { ListViewPinComponent } from '../../shared/column-picker/list-view-pin.component';

interface CrmCaseRow extends CrmCase {
  selected?: boolean;
}

/** A contact reduced to what the Contact Name lookup needs to search and display. */
interface ContactOption {
  id: string;
  name: string;
}

/** An account reduced to what the Account Name lookup needs to search and display. */
interface AccountOption {
  id: string;
  name: string;
}

/**
 * The Cases list at /crm/leads/service: one page of cases at a time from the server (Cases/v1/page), with the list
 * view, the filter panel and the search applied there. A loader shows while the page is read and the server's reason
 * with Try again when it cannot be; every change goes to the server first, and the page is read again after it.
 */
@Component({
  selector: 'app-service',
  standalone: true,
  providers: [MessageService],
  imports: [CrmBulkActionsComponent, CrmBulkStatusDialogComponent, CrmDeleteConfirmDialogComponent, CrmDatePipe,
    CommonModule, FormsModule, RouterModule, DialogModule, DropdownModule,
    InputTextModule, InputTextareaModule, AutoCompleteModule, CheckboxModule, TooltipModule,
    ToastModule, MenuModule, CaseDeleteDialogComponent, CrmListPaginatorComponent,
    ColumnPickerComponent, ListViewMenuComponent, ListViewPinComponent,
  ],
  templateUrl: './service.component.html',
  styleUrl: './service.component.scss'
})

export class ServiceComponent implements OnInit, OnDestroy {
  activeTab = 'cases';
  searchTerm = '';
  showNewCase = false;
  showChangeOwner = false;
  alertMessage = '';
  allSelected = false;
  showListViews = false;
  listViewSearch = '';
  activeListView = 'All Open Cases';
  allCasesSelected = false;
  private sub = new Subscription();

  /** Each view filters the cases it names (case-list-views.ts); they used to only change the title. */
  listViews = CASE_LIST_VIEWS.map(v => v.name);
  readonly caseLink = caseDetailLink;
  readonly ownerName = caseOwnerName;
  /** Whom "My Cases" means. */
  private readonly me: CaseViewer = { id: currentUserId() || '', name: currentUserName() || '' };

  /** The search the list applies: what was typed, a moment after the typing stops. */
  appliedSearch = '';
  private readonly searchInput$ = new Subject<string>();

  onSearchInput(term: string): void {
    this.searchInput$.next(term);
  }

  /** How the header describes the view's filter. */
  get viewFilterLabel(): string {
    return caseListView(this.activeListView).filterLabel;
  }

  /** The account page, for a case on an account that has a name to show. */
  accountLink(c: CrmCase): string[] | null {
    return c.accountName && c.accountId ? ['/crm/leads/account-detail', c.accountId] : null;
  }

  private readonly caseApi = inject(CaseApiService);

  /** One page of cases from the server: the view, the filter panel and the search applied there. */
  readonly paging = new ServerPaging<CrmCaseRow>(
    (pageIndex, pageSize, sort) => this.caseApi.page(pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      map(page => ({ items: page.items.map(c => ({ ...c, selected: false }) as CrmCaseRow), total: page.total }))),
  );
  private readonly lookups = new RecordLookupApi(inject(HttpClient));

  /** The list view, the status and priority filters and the search, as the server's query. */
  private serverQuery(): ServerPageQuery {
    const filters: Record<string, ServerFilter | null> = {
      Priority: this.activePriorityFilters.size ? { value: [...this.activePriorityFilters].join(','), op: 'in' } : null,
    };
    const statuses = [...this.activeStatusFilters];
    switch (this.activeListView) {
      case 'All Open Cases': filters['Status'] = { value: 'Closed', op: 'ne' }; break;
      case 'My Cases': filters['OwnerId'] = this.me.id || null; break;
      case 'My Open Cases': filters['OwnerId'] = this.me.id || null; filters['Status'] = { value: 'Closed', op: 'ne' }; break;
      case 'New Cases': filters['Status'] = 'New'; break;
      case 'Working Cases': filters['Status'] = 'Working'; break;
      case 'Escalated Cases': filters['Status'] = 'Escalated'; break;
      case 'Closed Cases': filters['Status'] = 'Closed'; break;
      case 'Recently Updated Cases': filters['LastModified'] = { value: new Date(Date.now() - 7 * 86400000).toISOString(), op: 'gte' }; break;
    }
    // The panel's statuses narrow the view's further (one Status filter: the panel's wins).
    if (statuses.length) { filters['Status'] = { value: statuses.join(','), op: 'in' }; }
    return { search: this.appliedSearch, filters };
  }

  /** The contact page, for a case linked to a contact. */
  contactLink(c: CrmCase): string[] | null {
    return c.contactId ? ['/crm/leads/contact-detail', c.contactId] : null;
  }
  statusOptions = [
    { label: 'New', value: 'New' },
    { label: 'Working', value: 'Working' },
    { label: 'Waiting on Customer', value: 'Waiting on Customer' },
    { label: 'Escalated', value: 'Escalated' },
    { label: 'Closed', value: 'Closed' }
  ];
  priorityOptions = [
    { label: 'High', value: 'High' },
    { label: 'Medium', value: 'Medium' },
    { label: 'Low', value: 'Low' }
  ];
  originOptions = [
    { label: '--None--', value: '' },
    { label: 'Email', value: 'Email' },
    { label: 'Phone', value: 'Phone' },
    { label: 'Web', value: 'Web' },
    // Cases opened from a conversation take its channel (Conversations/v1 create-case).
    { label: 'WhatsApp', value: 'WhatsApp' },
    { label: 'Facebook', value: 'Facebook' },
    { label: 'Instagram', value: 'Instagram' },
    { label: 'LinkedIn', value: 'LinkedIn' }
  ];
  tabs = [
    { key: 'cases',     label: 'Cases',     hasDropdown: true,  route: '/crm/leads/service' },
    { key: 'contacts',  label: 'Contacts',  hasDropdown: true,  route: '/crm/leads/contact-list' },
    { key: 'accounts',  label: 'Accounts',  hasDropdown: true,  route: '/crm/leads/accounts' },
    { key: 'analytics', label: 'Analytics', hasDropdown: false, route: '/crm/leads/analytics' },
    { key: 'knowledge', label: 'Knowledge', hasDropdown: true,  route: '/crm/leads/knowledge' },
  ];

  /** The cases of the page shown (the server sent them; selection and bulk actions work on these). */
  get cases(): CrmCaseRow[] { return this.paging.pageRows; }
  newCase: any = this.emptyCase();

  // ── Account / Contact lookups (New Case modal) ─────────────────────────────
  accountSuggestions: AccountOption[] = [];
  contactSuggestions: ContactOption[] = [];
  /** Holds either the picked record (once selected from the dropdown) or the raw typed text. */
  selectedAccount: AccountOption | string | null = null;
  selectedContact: ContactOption | string | null = null;

  searchAccounts(event: AutoCompleteCompleteEvent): void {
    this.lookups.search('Accounts', event.query || '', 10).subscribe(rows => {
      this.accountSuggestions = rows.map(r => ({ id: r.id, name: r.text || 'Unnamed Account' }));
    });
  }

  searchContacts(event: AutoCompleteCompleteEvent): void {
    this.lookups.search('Contacts', event.query || '', 10).subscribe(rows => {
      this.contactSuggestions = rows.map(r => ({ id: r.id, name: r.text || 'Contact' }));
    });
  }

  // ── Filter panel ─────────────────────────────────────────────────────────
  showFilterPanel = false;
  activeStatusFilters = new Set<string>();
  activePriorityFilters = new Set<string>();

  toggleFilterPanel(): void {
    this.showFilterPanel = !this.showFilterPanel;
  }

  toggleStatusFilter(status: string): void {
    this.activeStatusFilters.has(status) ? this.activeStatusFilters.delete(status) : this.activeStatusFilters.add(status);
    this.paging.reset();
  }

  togglePriorityFilter(priority: string): void {
    this.activePriorityFilters.has(priority) ? this.activePriorityFilters.delete(priority) : this.activePriorityFilters.add(priority);
    this.paging.reset();
  }

  get hasActiveFilters(): boolean {
    return this.activeStatusFilters.size > 0 || this.activePriorityFilters.size > 0;
  }

  clearFilters(): void {
    this.activeStatusFilters.clear();
    this.activePriorityFilters.clear();
    this.paging.reset();
  }

  // ── Fields to display, sort and saved views ───────────────────────────────
  /**
   * The columns the Cases list can show (Select Fields to Display). Case Number and Subject always show, since they
   * link to the case; Origin can be added.
   */
  static readonly COLUMNS: ListColumn[] = [
    { key: 'caseNumber', label: 'Case Number', locked: true, default: true },
    { key: 'contactName', label: 'Contact Name', default: true },
    { key: 'accountName', label: 'Account Name', default: true },
    { key: 'subject', label: 'Subject', locked: true, default: true, sortable: true },
    { key: 'status', label: 'Status', default: true, sortable: true },
    { key: 'priority', label: 'Priority', default: true, sortable: true },
    { key: 'createdDate', label: 'Date/Time Opened', default: true, sortable: true },
    { key: 'owner', label: 'Case Owner', default: true },
    { key: 'queue', label: 'Queue', default: true },
    { key: 'origin', label: 'Case Origin', sortable: true },
  ];

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    subject: 'Subject', status: 'Status', priority: 'Priority', createdDate: 'CreatedAt', origin: 'Origin',
  };

  /** The columns on screen, in order; a saved view keeps them. */
  readonly columns = new ColumnLayout(ServiceComponent.COLUMNS);

  isColumnVisible(key: string): boolean {
    return this.columns.has(key);
  }

  /** The column the list sorts by ('' for newest first) and which way. */
  sortField = '';
  sortDirection: 'asc' | 'desc' = 'asc';

  /** Sorts on the server by the column: ascending, then descending. */
  sortBy(field: string): void {
    if (this.sortField === field) { this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc'; }
    else { this.sortField = field; this.sortDirection = 'asc'; }
    this.applySort();
    this.paging.reset();
  }

  sortIcon(field: string): string {
    if (this.sortField !== field) { return 'pi pi-sort-alt svc-sort--idle'; }
    return this.sortDirection === 'asc' ? 'pi pi-sort-amount-up-alt' : 'pi pi-sort-amount-down';
  }

  /** How the header names the sort. */
  get sortLabel(): string {
    const label = this.columns.all.find(c => c.key === this.sortField)?.label ?? this.sortField;
    return label + (this.sortDirection === 'asc' ? ' (ascending)' : ' (descending)');
  }

  private applySort(): void {
    const field = ServiceComponent.SORT_FIELDS[this.sortField];
    this.paging.sort = field ? { field, dir: this.sortDirection } : null;
  }

  /** Saved list views (CRMListViews) next to the built-in ones: filters, columns, sort and the user's pinned default. */
  readonly views = new ListViewController(inject(ListViewService), 'case', inject(MessageService), {
    readFilters: () => ({
      searchTerm: this.appliedSearch || '',
      statuses: [...this.activeStatusFilters], priorities: [...this.activePriorityFilters],
      // The built-in view it was made from, so "Copy of My Open Cases" keeps showing the user's open cases.
      listView: this.activeListView,
    }),
    applyFilters: f => this.applySavedFilters(f),
    readLayout: () => ({ columns: this.columns.keys(), sort: this.sortField ? { field: this.sortField, direction: this.sortDirection } : null }),
    applyLayout: layout => this.applyLayout(layout),
    openBuiltIn: name => { if (this.listViews.includes(name)) { this.selectListView(name); } },
  });

  /** A saved view's filters on the page; the list reads page 1 again. */
  private applySavedFilters(f: Record<string, unknown>): void {
    const texts = (key: string) => Array.isArray(f[key]) ? (f[key] as unknown[]).filter((v): v is string => typeof v === 'string') : [];
    this.searchTerm = this.appliedSearch = typeof f['searchTerm'] === 'string' ? f['searchTerm'] as string : '';
    this.activeStatusFilters = new Set(texts('statuses'));
    this.activePriorityFilters = new Set(texts('priorities'));
    this.activeListView = this.listViews.find(v => v === f['listView']) ?? CASE_LIST_VIEWS[0].name;
    this.showListViews = false;
    this.clearSelection();
    this.paging.reset();
  }

  /** A view's columns and sort; its filters follow and reload the list. */
  private applyLayout(layout: ListLayout): void {
    this.columns.apply(layout.columns);
    this.sortField = layout.sort?.field ?? '';
    this.sortDirection = layout.sort?.direction ?? 'asc';
    this.applySort();
  }

  /** The saved views matching the picker's search. */
  get filteredSavedViews(): SavedListView[] {
    const q = this.listViewSearch.toLowerCase();
    return this.views.savedViews.filter(v => v.name.toLowerCase().includes(q));
  }

  /** The view's name in the header: the saved view's, else the built-in one's. */
  get viewTitle(): string {
    return this.views.selected?.name ?? this.activeListView;
  }

  selectSavedView(view: SavedListView): void {
    this.listViewSearch = '';
    this.views.select(view);
  }

  /** The selected saved view was deleted: back to the first built-in view. */
  onSavedViewDeleted(): void {
    this.selectListView(this.listViews[0]);
  }

  // ── Merge Cases ──────────────────────────────────────────────────────────
  /** Up to three cases merge at once. */
  readonly maxMergeCases = 3;
  showMergeDialog = false;
  mergeMasterId: string | null = null;
  merging = false;

  get casesToMerge(): CrmCaseRow[] {
    return this.cases.filter(c => c.selected);
  }

  /** Merges on the server (CaseApiService.merge), then reads the page again; a refusal says why. */
  confirmMerge(): void {
    const master = this.casesToMerge.find(c => c.id === this.mergeMasterId);
    if (!master || this.merging) { return; }
    const others = this.casesToMerge.filter(c => c.id !== master.id);
    if (!others.length) { this.showMergeDialog = false; return; }
    this.merging = true;
    this.caseApi.merge(master, others).pipe(finalize(() => { this.merging = false; })).subscribe({
      next: merged => {
        this.messageService.add({
          severity: 'success', summary: 'Cases merged',
          detail: `${others.length} case${others.length > 1 ? 's' : ''} merged into ${merged.caseNumber}. Their calls, tasks and articles moved with them.`, life: 4000,
        });
        this.showMergeDialog = false;
        this.mergeMasterId = null;
        this.allSelected = false;
        this.paging.load();
      },
      error: err => {
        this.messageService.add({ severity: 'error', summary: 'Cases not merged', detail: caseErrorText(err), life: 7000 });
        // Part of it may have been done: the page shows what the server holds now.
        this.paging.load();
      },
    });
  }

  cancelMerge(): void {
    if (this.merging) { return; }
    this.showMergeDialog = false;
    this.mergeMasterId = null;
  }

  // ── Inline edit (pencil icon) ───────────────────────────────────────────
  /** The case whose inline change is on its way to the server. */
  savingRowId: string | null = null;

  onInlineStatusChange(c: CrmCaseRow, newStatus: string): void {
    this.saveRow(c, { status: newStatus });
  }

  onInlinePriorityChange(c: CrmCaseRow, newPriority: string): void {
    this.saveRow(c, { priority: newPriority });
  }

  /**
   * Saves a row's change on the server; the row shows the server's answer, or goes back with its reason. The row is
   * not changed before (the dropdowns bind one way), so going back is showing it again.
   */
  private saveRow(c: CrmCaseRow, change: { status?: string; priority?: string }): void {
    this.savingRowId = c.id;
    this.caseApi.update(c, change).pipe(finalize(() => { this.savingRowId = null; })).subscribe({
      next: saved => this.paging.replaceRow(r => r.id === saved.id, { ...saved, selected: c.selected }),
      error: err => {
        // The dropdown shows the value picked: the row is drawn again with what the server holds.
        this.paging.replaceRow(r => r.id === c.id, { ...c });
        this.messageService.add({ severity: 'error', summary: 'Cannot update', detail: caseErrorText(err), life: 5000 });
      },
    });
  }

  getSelectedCaseIds(): string[] {
    return this.cases.filter((c: any) => c.selected).map(c => c.id);
  }


  get filteredListViews() {
    if (!this.listViewSearch) return this.listViews;
    return this.listViews.filter(v =>
      v.toLowerCase().includes(this.listViewSearch.toLowerCase())
    );
  }

  toggleListViews() {
    this.showListViews = !this.showListViews;
    this.listViewSearch = '';
  }
  selectListView(view: string) {
    // A saved view's filters, columns and sort go with it: "All Cases" is every case.
    const leavingSavedView = !!this.views.selected;
    this.views.clearSelection();
    if (leavingSavedView) {
      this.searchTerm = this.appliedSearch = '';
      this.activeStatusFilters.clear();
      this.activePriorityFilters.clear();
    }
    this.activeListView = view;
    this.showListViews = false;
    // A selection the new view hides would still be changed by Change Owner or Merge.
    this.clearSelection();
    this.paging.reset();
  }

  private clearSelection(): void {
    this.cases.forEach(c => c.selected = false);
    this.allSelected = false;
  }

  showListSettingsMenu = false;
  compactView = false;
  showFieldsDialog = false;
  isEditMode = false;

  toggleListSettingsMenu(): void {
    this.showListSettingsMenu = !this.showListSettingsMenu;
  }

  toggleTableView(): void {
    this.compactView = !this.compactView;
  }

  /** Reads the list from the server again, without the search. */
  refreshCases(): void {
    this.searchTerm = '';
    this.appliedSearch = '';
    this.paging.reset();
  }

  openFieldsDialog(): void {
    this.showFieldsDialog = true;
  }

  toggleEditMode(): void {
    this.isEditMode = !this.isEditMode;
  }

  constructor(
    private router: Router,
    private messageService: MessageService,
    private crmUsers: CrmUsersService,
  ) {
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe((e: any) => this.setActiveTab(e.url));
    this.setActiveTab(this.router.url);
  }

  setActiveTab(url: string) {
    if (url.includes('contact-list'))  this.activeTab = 'contacts';
    else if (url.includes('accounts')) this.activeTab = 'accounts';
    else if (url.includes('analytics'))this.activeTab = 'analytics';
    else                               this.activeTab = 'cases';
  }
  navigate(tab: any) {
    if (!tab.route) return;
    this.router.navigateByUrl(tab.route);
  }

  /** The view's cases on the page shown. */
  get filteredCases(): CrmCaseRow[] {
    // Unassigned (no owner) has no server filter: it is taken from the page.
    const rows = this.paging.items;
    return this.activeListView === 'Unassigned Cases' ? rows.filter(c => caseListView(this.activeListView).includes(c, this.me)) : rows;
  }
  get selectedCount() {
    return this.paging.items.filter((c: any) => c.selected).length;
  }

  ngOnInit() {
    this.sub.add(this.searchInput$.pipe(debounceTime(250), distinctUntilChanged())
      .subscribe(term => { this.appliedSearch = term; this.paging.reset(); }));
    this.sub.add(this.crmUsers.users().subscribe(list => { this.users = list; this.loadingUsers = false; }));
    this.paging.load();
    // The New Case form's account and contact are searched on the server as the user types (searchAccounts).
  }

  ngOnDestroy() {
    this.sub.unsubscribe();
    this.paging.dispose();
    this.views.destroy();
    if (this.alertTimer) { clearTimeout(this.alertTimer); }
  }

  openNewCase() {
    this.newCase = this.emptyCase();
    this.selectedAccount = null;
    this.selectedContact = null;
    this.loadQueueOptions();
    this.showNewCase = true;
  }

  /** The New Case form's queues: active ones that take cases ("None" first). Read each time the form opens. */
  queueOptions: { label: string; value: string }[] = [{ label: 'None', value: '' }];

  private loadQueueOptions(): void {
    this.sub.add(this.caseApi.caseQueues().subscribe({
      next: queues => { this.queueOptions = [{ label: 'None', value: '' }, ...queues.map(q => ({ label: q.name, value: q.id }))]; },
      error: () => { this.queueOptions = [{ label: 'None', value: '' }]; },
    }));
  }

  // ── Row menu: Close Case, Delete ───────────────────────────────────────────
  @ViewChild('caseRowMenu') caseRowMenu?: Menu;
  caseRowMenuItems: MenuItem[] = [];
  caseToDelete: CrmCase | null = null;
  showDeleteCase = false;
  private readonly caseAccess = inject(CaseAccessService);

  openCaseRowMenu(event: Event, c: CrmCase): void {
    // As on every CRM table: View Details, Edit, Change Owner, Change Status, — Close Case, — Delete.
    this.caseRowMenuItems = crmRowMenu({
      records: 'cases',
      dangerClass: 'svc-menu-danger',
      view: () => this.router.navigate(this.caseLink(c.id)),
      edit: { run: () => this.router.navigate(this.caseLink(c.id), { queryParams: { edit: 1 } }) },
      changeOwner: { run: () => this.changeOwnerOf([c]) },
      changeStatus: { run: () => this.openBulkChangeStatus([c]), allowed: c.status !== 'Closed', hint: 'A closed case is reopened from the case.' },
      delete: {
        run: () => this.askDeleteCase(c), allowed: this.caseAccess.canDelete(c),
        hint: 'Only the case owner or an administrator can delete this case.',
      },
      more: [{ label: 'Close Case', icon: 'pi pi-check-circle', disabled: c.status === 'Closed' || this.savingRowId === c.id,
        command: () => this.closeCase(c) }],
    });
    this.caseRowMenu?.toggle(event);
  }

  /** Change Owner for these cases: selects them, then the owner dialog the toolbar opens. */
  changeOwnerOf(cases: CrmCase[]): void {
    const ids = new Set(cases.map(c => c.id));
    this.cases.forEach((row: any) => { row.selected = ids.has(row.id); });
    this.onChangeOwner();
  }

  // ── Change Status for the selected cases ───────────────────────────────
  displayBulkStatus = false;
  bulkStatusIds: string[] = [];
  bulkStatusNames: Record<string, string> = {};

  get bulkStatusOptions(): BulkStatusOption[] {
    return this.statusOptions.map(o => ({ label: o.label, value: o.value }));
  }

  openBulkChangeStatus(cases: CrmCase[] = this.cases.filter((c: any) => c.selected)): void {
    if (!cases.length) { return; }
    this.bulkStatusIds = cases.map(c => c.id);
    this.bulkStatusNames = Object.fromEntries(cases.map(c => [c.id, c.caseNumber || c.subject || 'Case']));
    this.displayBulkStatus = true;
  }

  /** One case's status, saved on the server; the row shows the server's answer. */
  readonly applyCaseStatus = (id: string, status: string): Observable<unknown> => {
    const kase = this.paging.pageRows.find(c => c.id === id);
    if (!kase) { return throwError(() => new Error('The case is no longer on this page.')); }
    if (kase.status === 'Closed') { return throwError(() => new Error('A closed case is reopened from the case.')); }
    return this.caseApi.update(kase, { status }).pipe(tap(saved => this.paging.replaceRow(r => r.id === id, { ...saved, selected: kase.selected })));
  };

  onBulkStatusDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    const n = outcome.saved.length;
    this.messageService.add({ severity: 'success', summary: 'Status updated',
      detail: `${n} case${n === 1 ? '' : 's'} moved to "${outcome.status}".`, life: 4000 });
    this.paging.load();
  }

  // ── Delete for the selected cases ──────────────────────────────────────
  showBulkDeleteCases = false;
  deletingCases = false;
  get bulkDeleteLabel(): string {
    const n = this.getSelectedCaseIds().length;
    return `${n} case${n === 1 ? '' : 's'}`;
  }

  openBulkDeleteCases(): void {
    if (this.getSelectedCaseIds().length) { this.showBulkDeleteCases = true; }
  }

  /** Each case the user may delete (owner, creator or admin) on the server; those not allowed are left and said. */
  confirmBulkDeleteCases(): void {
    const selected = this.cases.filter(c => c.selected);
    const allowed = selected.filter(c => this.caseAccess.canDelete(c));
    const skipped = selected.length - allowed.length;
    this.deletingCases = true;
    from(allowed).pipe(
      concatMap(c => this.caseApi.delete(c.id).pipe(map(() => ({ id: c.id, ok: true })), catchError(() => of({ id: c.id, ok: false })))),
      toArray(),
      finalize(() => { this.deletingCases = false; }),
    ).subscribe(results => {
      this.showBulkDeleteCases = false;
      const deleted = results.filter(r => r.ok).length;
      const failed = results.length - deleted;
      this.messageService.add({
        severity: failed || skipped ? 'warn' : 'success', summary: `${deleted} case${deleted === 1 ? '' : 's'} deleted`,
        detail: [failed ? `${failed} could not be deleted.` : '', skipped ? `${skipped} can be deleted only by the owner or an administrator.` : '']
          .filter(Boolean).join(' ') || undefined,
        life: 5000,
      });
      this.allSelected = false;
      this.paging.load();
    });
  }

  /** Delete asks first (crm-case-delete-dialog), then deletes the case on the server. */
  askDeleteCase(c: CrmCase): void {
    this.caseToDelete = c;
    this.showDeleteCase = true;
  }

  onCaseDeleted(): void {
    this.caseToDelete = null;
    this.allSelected = false;
    this.paging.load();
  }

  /** Close Case: the case's status becomes Closed on the server. */
  closeCase(c: CrmCaseRow): void {
    if (c.status === 'Closed' || this.savingRowId) { return; }
    this.savingRowId = c.id;
    this.caseApi.update(c, { status: 'Closed' }).pipe(finalize(() => { this.savingRowId = null; })).subscribe({
      next: saved => {
        this.messageService.add({ severity: 'success', summary: 'Case Closed', detail: saved.caseNumber, life: 2500 });
        this.paging.load();
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Case not closed', detail: caseErrorText(err), life: 5000 }),
    });
  }

  /** New Case is on its way to the server: Save waits for it. */
  savingCase = false;

  /** Server first: the case is listed once the server has it; Save & New then starts another. */
  saveCase(andNew = false) {
    if (this.savingCase) { return; }
    if (!this.newCase.subject?.trim()) {
      this.messageService.add({
        severity: 'warn', summary: 'Subject required',
        detail: 'Please enter a subject before saving the case.', life: 3500
      });
      return;
    }
    const account = this.selectedAccount;
    const contact = this.selectedContact;
    const kase = {
      subject: this.newCase.subject.trim(),
      accountId: account && typeof account === 'object' ? account.id : undefined,
      accountName: account && typeof account === 'object' ? account.name : undefined,
      contactId: contact && typeof contact === 'object' ? contact.id : undefined,
      contactName: contact && typeof contact === 'object' ? contact.name : undefined,
      status: this.newCase.status,
      priority: this.newCase.priority,
      origin: this.newCase.origin,
      description: this.newCase.description,
      // Whoever opens the case owns it.
      ownerId: this.me.id || undefined,
      queueId: this.newCase.queueId || undefined,
    };
    this.savingCase = true;
    this.caseApi.create(kase).pipe(finalize(() => { this.savingCase = false; })).subscribe({
      next: server => {
        this.messageService.add({ severity: 'success', summary: 'Case created', detail: server.caseNumber, life: 2500 });
        if (andNew) {
          this.newCase = this.emptyCase();
          this.selectedAccount = null;
          this.selectedContact = null;
        } else {
          this.showNewCase = false;
        }
        this.paging.reset();
      },
      error: err => {
        // Nothing was saved: the form stays open with what was typed.
        this.messageService.add({ severity: 'error', summary: 'Case not created', detail: caseSaveError(err), life: 8000 });
      },
    });
  }

  saveAndNew() {
    this.saveCase(true);
  }

  emptyCase() {
    // Owned by whoever creates it.
    return {
      status: 'New', priority: 'Medium', origin: '',
      subject: '', description: '', owner: this.me.name || 'Me', sendEmail: false, queueId: ''
    };
  }
  /** Selects every case the list shows, not the ones the view or search hides. */
  toggleSelectAll(event: any) {
    const shown = new Set(this.filteredCases.map(c => c.id));
    this.cases.forEach(c => c.selected = event.target.checked && shown.has(c.id));
    this.allSelected = event.target.checked;
    this.clearSelectionAlert();
  }
  onRowSelect() {
    const shown = this.filteredCases;
    this.allSelected = shown.length > 0 && shown.every(c => c.selected);
    this.clearSelectionAlert();
  }

  /**
   * The "select a record first" banner goes once a record is picked. It stayed up from an earlier
   * click, so Change Owner opened over a banner saying nothing was selected.
   */
  private clearSelectionAlert(): void {
    if (this.selectedCount > 0) { this.setAlert(''); }
  }

  private alertTimer: ReturnType<typeof setTimeout> | null = null;

  /** Shows the banner for a few seconds, like a toast; '' hides it. */
  private setAlert(message: string): void {
    if (this.alertTimer) { clearTimeout(this.alertTimer); this.alertTimer = null; }
    this.alertMessage = message;
    if (message) { this.alertTimer = setTimeout(() => { this.alertMessage = ''; this.alertTimer = null; }, 5000); }
  }

  onChangeOwner() {
    if (this.selectedCount === 0) {
      this.setAlert('Select at least one record and try again.');
      return;
    }
    this.setAlert('');
    this.newOwnerId = null;
    this.showChangeOwner = true;
  }
  onMergeCases() {
    if (this.selectedCount < 2) {
      this.setAlert('Select at least two cases to merge.');
      return;
    }
    if (this.selectedCount > this.maxMergeCases) {
      this.setAlert(`Select up to ${this.maxMergeCases} cases to merge at once.`);
      return;
    }
    this.setAlert('');
    this.mergeMasterId = this.getSelectedCaseIds()[0];
    this.showMergeDialog = true;
  }
  onPrintableView() {
    window.print();
  }
  // ── Change Owner: a user, picked from the real list ─────────────────────
  users: CrmUser[] = [];
  loadingUsers = true;
  newOwnerId: string | null = null;
  changingOwner = false;

  /** Each selected case's owner, changed on the server one after another; those refused are said with the reason. */
  submitChangeOwner() {
    const owner = this.users.find(o => o.id === this.newOwnerId);
    if (!owner) {
      this.messageService.add({ severity: 'warn', summary: 'New owner required', detail: 'Pick a user first.', life: 3500 });
      return;
    }
    if (this.changingOwner) { return; }
    const selected = this.cases.filter(c => c.selected);
    this.changingOwner = true;
    from(selected).pipe(
      concatMap(c => this.caseApi.update(c, { ownerId: owner.id }).pipe(
        map(() => ({ ok: true, reason: '' })),
        catchError(err => of({ ok: false, reason: caseErrorText(err) })),
      )),
      toArray(),
      finalize(() => { this.changingOwner = false; }),
    ).subscribe(results => {
      const changed = results.filter(r => r.ok).length;
      const refused = results.filter(r => !r.ok);
      this.messageService.add({
        severity: refused.length ? 'warn' : 'success', summary: 'Owner changed',
        detail: `${changed} case${changed === 1 ? '' : 's'} now owned by ${owner.name}.`
          + (refused.length ? ` ${refused.length} not changed: ${refused[0].reason}` : ''),
        life: refused.length ? 7000 : 3000,
      });
      this.showChangeOwner = false;
      this.newOwnerId = null;
      this.clearSelection();
      this.paging.load();
    });
  }
}
