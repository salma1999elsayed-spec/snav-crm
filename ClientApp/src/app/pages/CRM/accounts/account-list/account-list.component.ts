import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { prependRecord } from '../../shared/newest-first.util';
import { DataImportWizardModule } from '../../shared/data-import-wizard/data-import-wizard.module';
import { ACCOUNT_IMPORT_SCHEMA, ImportResult, ImportAction, ImportRowMatch } from '../../shared/data-import-wizard/import-schema';
import { Component, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';
import { CheckboxModule } from 'primeng/checkbox';
import { AccordionModule } from 'primeng/accordion';
import { MenuModule, Menu } from 'primeng/menu';
import { CalendarModule } from 'primeng/calendar';
import { InputNumberModule } from 'primeng/inputnumber';
import { RadioButtonModule } from 'primeng/radiobutton';
import { TabViewModule } from 'primeng/tabview';
import { TableModule } from 'primeng/table';
import { PickListModule } from 'primeng/picklist';
import { EditorModule } from 'primeng/editor';
import { MenuItem, MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { saveAs } from 'file-saver';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { ListViewController } from '../../shared/list-view-controller';
import { ColumnLayout, ListColumn, ListLayout, listCellText } from '../../shared/list-columns';
import { ColumnPickerComponent } from '../../shared/column-picker/column-picker.component';
import { ListViewPinComponent } from '../../shared/column-picker/list-view-pin.component';
import { Observable, Subscription, firstValueFrom, throwError } from 'rxjs';
import { CrmBulkActionsComponent } from '../../shared/record-actions/crm-bulk-actions.component';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CrmRecordChangesService } from '../../api/crm-record-changes.service';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedToast } from '../../../../shared/assign-label-dialog/assign-label-dialog.component';
import { LabelApiService, ListRowLabels } from '../../../../shared/assign-label-dialog/label-api.service';
import { CrmLabelPillsComponent } from '../../../../shared/assign-label-dialog/label-pills.component';
import { AccountsService, extractApiErrorMessage, replyLost } from '../accounts.service';
import { AccountLookupsService, LookupSelectOption } from '../account-lookups.service';
import { CrmPageApi, ServerFilter, withListView } from '../../shared/server-paging';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';
import { toAccountDto, fromAccountDto, withLookupLabels, AccountLookupLists, cloneAccountFields, cloneDuplicates } from '../account.mapper';
import { ConvertAccountChoice, DUPLICATE_ACCOUNT_CONFIRMATION } from '../../leads/lead-account-match';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { GUID_PATTERN } from '../../crm-payload.util';
import { currentUserId } from '../../shared/user-display.util';
import { CRM_PAGE_SIZE_OPTIONS } from '../../shared/list-paging';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess, noPermissionHint } from '../../shared/record-access';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { DeactivateDialogComponent } from '../../shared/activation/deactivate-dialog.component';
import { ACCOUNT_DEACTIVATION_REASONS, RecordActivationService } from '../../shared/activation/record-activation.service';
import { ContactStatusBadgeComponent } from '../../contacts/contact-status/contact-status-badge.component';
import { accountTypeChoices, isCompetitorType } from '../account-types';
@Component({
  selector: 'app-accounts',
  standalone: true,
  templateUrl: './account-list.component.html',
  styleUrl: './account-list.component.scss',
  imports: [CrmBulkActionsComponent, CrmBulkStatusDialogComponent, CrmRecordPickerComponent, CrmChangeOwnerDialogComponent, CrmCommunicationActionsComponent, 
    DataImportWizardModule,
    CommonModule, FormsModule, DialogModule, ButtonModule, InputTextModule,
    OverlayPanelModule, DropdownModule, TooltipModule, CheckboxModule,
    AccordionModule, MenuModule, CalendarModule, InputNumberModule,
    RadioButtonModule, TabViewModule, TableModule, PickListModule,
    EditorModule, ToastModule, AssignLabelDialogComponent, CrmLabelPillsComponent, RouterModule,
    DeactivateDialogComponent, ContactStatusBadgeComponent, ColumnPickerComponent, ListViewPinComponent,
  ],
  providers: [MessageService],
})
export class AccountsListComponent implements OnInit {

  /**
   * The columns the Accounts list can show (Select Fields to Display). Account Name always shows; Phone, Industry,
   * Type, Billing State/Country, Status, Owner and Labels show by default as on a standard Accounts list.
   */
  static readonly COLUMNS: ListColumn[] = [
    { key: 'name', label: 'Account Name', locked: true, default: true, sortable: true },
    { key: 'phone', label: 'Phone', default: true, sortable: true },
    { key: 'industry', label: 'Industry', default: true, sortable: true },
    { key: 'type', label: 'Type', default: true, sortable: true },
    { key: 'billingRegion', label: 'Billing State/Country', default: true, sortable: true },
    { key: 'isActive', label: 'Status', default: true, sortable: true },
    { key: 'owner', label: 'Account Owner Alias', default: true, sortable: true },
    { key: 'labels', label: 'Labels', default: true, className: 'col-labels' },
    { key: 'website', label: 'Website', sortable: true },
    { key: 'billingCity', label: 'Billing City', sortable: true },
    { key: 'employees', label: 'Employees', sortable: true },
    { key: 'annualRevenue', label: 'Annual Revenue', sortable: true },
  ];

  /** The columns on screen, in order; a saved view keeps them. */
  readonly columns = new ColumnLayout(AccountsListComponent.COLUMNS);

  // ── Data Import Wizard ────────────────────────────────────────────────────
  displayImportWizard = false;
  importSchema = ACCOUNT_IMPORT_SCHEMA;

  /**
   * Arrow property, not a method: the wizard calls this through an @Input, so it has
   * to carry its own `this`.
   */
  importCommit = (rows: any[], action: ImportAction, matches?: ImportRowMatch[]) =>
    this.accountsService.importAccounts(rows, action, matches);
  importMatch = (rows: any[]) => this.accountsService.matchAccounts(rows);

  onImportFinished(result: ImportResult): void {
    this.loadAccountsFromApi();
    this.messageService.add({
      severity: result.failed ? 'warn' : 'success',
      summary: 'Import finished',
      detail: `${result.imported} imported`
        + (result.updated ? `, ${result.updated} updated` : '')
        + (result.skipped ? `, ${result.skipped} skipped` : '')
        + (result.failed ? `, ${result.failed} failed` : '') + '.',
      life: 6000,
    });
  }


  trackByAccountId(index: number, account: any): any {
    return account?.id ?? index;
  }

  // ── ViewChild ────────────
  @ViewChild('viewOp') viewOp!: any;
  @ViewChild('listSettings') listSettings!: Menu;
  @ViewChild('displayMenu') displayMenu!: Menu;
  @ViewChild('rowMenu') rowMenu!: Menu;
  @ViewChild('exportMenu') exportMenu!: Menu;

  // ── Data ────────────
  /** The page of accounts the server sent (searched, filtered and sorted there), and how many match in all. */
  accounts: any[] = [];
  filteredAccounts: any[] = [];
  totalAccounts = 0;
  private readonly pageApi = inject(CrmPageApi);
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Inactive accounts are left out of the list unless asked for. */
  showInactive = false;
  searchTerm = '';
  selectedAccount: any = null;
  isEditMode = false;
  /** The account the open New Account form was cloned from (Clone on its page), or null. */
  cloneSource: { id: string; name: string } | null = null;
  /**
   * The accounts the clone matches, found on Save: a soft warning, not a refusal. Saving goes
   * ahead once the fields are changed so nothing matches, or once the user confirms it.
   */
  cloneMatches: ConvertAccountChoice[] = [];
  confirmCloneDuplicate = false;
  readonly duplicateConfirmation = DUPLICATE_ACCOUNT_CONFIRMATION;
  private readonly route = inject(ActivatedRoute);
  duplicateAccountId: string | null = null;
  newAccount: any = {
    name: '', phone: '', website: '', industry: '', type: '', accountTypeId: null,
    employees: null, annualRevenue: null,
    // Owned by whoever creates it unless another user is picked.
    ownerId: currentUserId() || null, owner: '',
    billingStreet: '', billingCity: '', billingState: '', billingZip: '', billingCountry: '',
    shippingStreet: '', shippingCity: '', shippingState: '', shippingZip: '', shippingCountry: '',
    description: '', rating: '', parentAccountId: null,
  };
  /** The account as it was when Edit opened, to log what the save changed. */
  private editBefore: any = null;

  /** The workspace's currencies, for the account's Currency (by code). */
  currencyOptions: { label: string; value: string }[] = [];
  /** Save is on its way to the server: a second click would make a second account. */
  savingAccount = false;

  /** The Type picklist: the standard types in order; Company and Individual only for an account that has one. */
  get typeChoices() {
    return accountTypeChoices(this.accountTypeLookups, this.isEditMode ? this.editBefore?.accountTypeId : null);
  }

  /** The users an account can be owned by (Account Owner). */
  users: CrmUser[] = [];
  loadingUsers = true;
  private readonly crmUsers = inject(CrmUsersService);

  displayBulkDeleteDialog: boolean = false;
  selectedAccountsCount: number = 0;
  sortField: string = '';
  sortDirection: 'asc' | 'desc' = 'asc';
  currentPage: number = 1;
  pageSize: number = 25;
  pageSizeOptions = CRM_PAGE_SIZE_OPTIONS;
  Math = Math;
  displayFilterDialog: boolean = false;
  filterIndustry: string | null = null;
  filterOwner: string | null = null;
  filterType: string | null = null;
  // ── Dialog flags ─────────────
  displayNewAccountDialog = false;
  displayDeleteDialog = false;
  displayChangeOwner = false;
  displayImportDialog = false;
  displayWizard = false;
  displayNewListDialog = false;
  displaySharingDialog = false;
  displayFieldsDialog = false;

  // ── Owner / users ────────────
  selectedOwner: any = null;
  sendNotification = false;
  transferNotes = true;
  transferActivities = true;

  importedAccountsPreview: any[] = [];
  csvHeaders: string[] = [];
  fieldMappings: { csvColumn: string; mappedTo: string }[] = [];
  isDragging = false;

  showAssignLabelModal = false;
  allSelected = false;
  /** The labels of the accounts on the page, read from the server after them. */
  readonly rowLabels = new ListRowLabels(inject(LabelApiService), 'account',
    reason => this.messageService.add({ severity: 'warn', summary: 'Labels not loaded', detail: reason, life: 6000 }));

  getSelectedIds(): string[] {
    return this.filteredAccounts.filter(a => a.selected).map(a => a.id);
  }

  /** The selected accounts' emails: who the Send Email, Outlook and Teams actions reach. */
  get selectedEmails(): string[] {
    return this.filteredAccounts.filter(a => a.selected).map(a => a.email);
  }

  sortBy(field: string): void {
    if (this.sortField === field) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = field;
      this.sortDirection = 'asc';
    }
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  getSortIcon(field: string): string {
    if (this.sortField !== field) return 'pi pi-chevron-down small';
    return this.sortDirection === 'asc' ? 'pi pi-arrow-up small text-primary' : 'pi pi-arrow-down small text-primary';
  }

  /** The server already sent just this page. */
  get paginatedAccounts(): any[] {
    return this.filteredAccounts;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalAccounts / this.pageSize));
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.loadAccountsFromApi();
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  openFilters(): void {
    this.displayFilterDialog = true;
  }

  applyFilters(): void {
    this.displayFilterDialog = false;
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  clearFilters(): void {
    this.filterIndustry = null;
    this.filterOwner = null;
    this.filterType = null;
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.filterIndustry) count++;
    if (this.filterOwner) count++;
    if (this.filterType) count++;
    return count;
  }

  openBulkDelete(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one account first.'
      });
      return;
    }
    this.selectedAccountsCount = this.getSelectedIds().length;
    this.displayBulkDeleteDialog = true;
  }

  confirmBulkDelete(): void {
    const ids = this.getSelectedIds();
    if (ids.length === 0) return;

    Promise.all(ids.map(id => firstValueFrom(this.accountsService.deleteDataAcoount(id)))).then(() => {
      this.messageService.add({
        severity: 'success', summary: 'Accounts Deleted',
        detail: `${ids.length} account${ids.length > 1 ? 's' : ''} deleted successfully.`,
        life: 4000
      });
      this.loadAccountsFromApi();
    }).catch((err) => {
      this.messageService.add({
        severity: 'error', summary: 'Cannot Delete',
        detail: extractApiErrorMessage(err, 'Failed to delete one or more accounts.')
      });
    });

    this.filteredAccounts.forEach(a => a.selected = false);
    this.allSelected = false;
    this.displayBulkDeleteDialog = false;
  }

  openAssignLabel(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one account first.'
      });
      return;
    }
    this.showAssignLabelModal = true;
  }

  onLabelsSaved(event: LabelsSaved): void {
    this.messageService.add(labelsSavedToast(event));
    this.filteredAccounts.forEach(a => a.selected = false);
    this.allSelected = false;
    this.rowLabels.reload();
  }

  toggleSelectAllAccounts(): void {
    this.filteredAccounts.forEach(a => a.selected = this.allSelected);
  }

  onRowCheckboxChange(): void {
    this.allSelected = this.filteredAccounts.length > 0 && this.filteredAccounts.every(a => a.selected);
  }

  // ── View / list ────────────────────
  selectedViewLabel = 'All Accounts';
  currentDisplayMode = 'Table';

  listViews = [
    { label: 'All Accounts', value: 'all' },
    { label: 'New This Week', value: 'new' },
    { label: 'My Accounts', value: 'my-accounts' },
  ];
  /** The built-in list view picked, filtered on the server (listViewFilters). */
  activeListView = 'all';

  /**
   * What the built-in list view asks of the server. An account's owner is OwnerName: despite the name it holds the
   * owner's user id (Create defaults it to the user, Change Owner writes it). CreatedBy stays with whoever made it.
   */
  private listViewFilters(): Record<string, ServerFilter> {
    switch (this.activeListView) {
      case 'my-accounts': return { OwnerName: currentUserId() };
      case 'new': return { CreatedAt: { value: new Date(Date.now() - 7 * 86400000).toISOString(), op: 'gte' } };
      default: return {};
    }
  }

  rowActions: MenuItem[] = [];
  settingActions: MenuItem[] = [];
  displayModes: MenuItem[] = [];
  exportOptions: MenuItem[] = [];

  listName = '';
  visibility = 'only-me';
  isRenameMode = false;
  isCloneMode = false;
  dialogHeader = 'New List View';



  accountFields = [
    { label: 'Account Name', value: 'name' },
    { label: 'Phone', value: 'phone' },
    { label: 'Website', value: 'website' },
    { label: 'Industry', value: 'industry' },
    { label: 'Type', value: 'type' },
    { label: 'Billing Street', value: 'billingStreet' },
    { label: 'Billing City', value: 'billingCity' },
    { label: 'Billing Country', value: 'billingCountry' },
    { label: 'Employees', value: 'employees' },
    { label: 'Annual Revenue', value: 'annualRevenue' },
    { label: 'Description', value: 'description' },
    { label: 'Owner', value: 'owner' },
  ];

  // ── Import wizard ───────────
  wizardStep: number = 1;
  selectedImportFile: any = null;

  // ── Dropdown options ──────────
  industryOptions = [
    { label: '--None--', value: '' }, { label: 'Agriculture', value: 'Agriculture' },
    { label: 'Banking', value: 'Banking' }, { label: 'Construction', value: 'Construction' },
    { label: 'Education', value: 'Education' }, { label: 'Energy', value: 'Energy' },
    { label: 'Finance', value: 'Finance' }, { label: 'Healthcare', value: 'Healthcare' },
    { label: 'Hospitality', value: 'Hospitality' }, { label: 'Manufacturing', value: 'Manufacturing' },
    { label: 'Media', value: 'Media' }, { label: 'Retail', value: 'Retail' },
    { label: 'Technology', value: 'Technology' }, { label: 'Transportation', value: 'Transportation' },
    { label: 'Other', value: 'Other' },
  ];

  accountTypeOptions = [
    { label: '--None--', value: '' },
    { label: 'Prospect', value: 'Prospect' },
    { label: 'Customer - Direct', value: 'Customer - Direct' },
    { label: 'Customer - Channel', value: 'Customer - Channel' },
    { label: 'Channel Partner / Reseller', value: 'Channel Partner / Reseller' },
    { label: 'Installation Partner', value: 'Installation Partner' },
    { label: 'Technology Partner', value: 'Technology Partner' },
    { label: 'Other', value: 'Other' },
  ];

  ratingOptions = [
    { label: '--None--', value: '' },
  ];

  countries: any[] = [];

  accountTypeLookups: LookupSelectOption[] = [];
  sectorLookups: LookupSelectOption[] = [];
  /** Industry, Rating and Lifecycle Status. Empty until the gateway exposes those lookups. */
  accountLookupLists: AccountLookupLists = { industries: [], classifications: [], lifecycleStatuses: [] };

  /** The server's industries once they load; the built-in names until then, for the filter. */
  get industryFilterOptions(): { label: string; value: string }[] {
    const server = this.accountLookupLists.industries;
    return server.length
      ? [{ label: '--None--', value: '' }, ...server.map(o => ({ label: o.label, value: String(o.value) }))]
      : this.industryOptions;
  }

  // ── Constructor ───────────────────
  constructor(
    private router: Router,
    private messageService: MessageService,
    private accountsService: AccountsService,
    private accountLookupsService: AccountLookupsService,
    listViewService: ListViewService,
  ) {
    this.views = new ListViewController(listViewService, 'account', messageService, {
      readFilters: () => ({
        searchTerm: this.searchTerm || '', filterIndustry: this.filterIndustry,
        filterOwner: this.filterOwner, filterType: this.filterType,
        // The built-in view it was made from, so "Copy of My Accounts" keeps showing the user's accounts.
        listView: this.activeListView,
      }),
      applyFilters: f => this.applySavedFilters(f),
      readLayout: () => this.currentLayout(),
      applyLayout: layout => this.applyLayout(layout),
      selected: view => { this.selectedViewLabel = view.name; },
      openBuiltIn: name => {
        const view = this.listViews.find(v => v.value === name);
        if (view) { this.onViewChange(view); }
      },
    });
  }

  /** The columns and sort a saved view keeps. */
  private currentLayout(): ListLayout {
    return { columns: this.columns.keys(), sort: this.sortField ? { field: this.sortField, direction: this.sortDirection } : null };
  }

  /** A view's columns and sort; the list reloads with its filters right after. */
  private applyLayout(layout: ListLayout): void {
    this.columns.apply(layout.columns);
    this.sortField = layout.sort?.field ?? '';
    this.sortDirection = layout.sort?.direction ?? 'asc';
  }

  /** Puts a saved view's filters back on the page and reads the accounts they match. */
  private applySavedFilters(f: Record<string, unknown>): void {
    const text = (key: string) => typeof f[key] === 'string' ? f[key] as string : null;
    this.searchTerm = text('searchTerm') ?? '';
    this.filterIndustry = text('filterIndustry');
    this.filterOwner = text('filterOwner');
    this.filterType = text('filterType');
    // A view saved before the built-in views filtered kept none: it shows what its own filters match.
    this.activeListView = this.listViews.find(v => v.value === f['listView'])?.value ?? 'all';
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  /** Saved list views (CRMListViews) next to the built-in ones. */
  readonly views: ListViewController;

  /** The Type filter: the server's account types once they load, the built-in names until then. */
  get typeFilterOptions(): { label: string; value: string }[] {
    return this.accountTypeLookups.length
      ? this.accountTypeLookups.map(o => ({ label: o.label, value: String(o.value) }))
      : this.accountTypeOptions.filter(o => o.value);
  }

  private loadAccountLookups(): void {
    this.accountLookupsService.getAccountTypes().subscribe({
      next: (list) => {
        this.accountTypeLookups = list;
        // Each row's Type is named from these (withLookupLabels).
        this.accountLookupLists = { ...this.accountLookupLists, types: list };
        this.accounts = this.accounts.map(a => withLookupLabels(a, this.accountLookupLists));
        this.applyAllFilters();
      },
      error: () => this.accountTypeLookups = []
    });
    this.accountLookupsService.getSectors().subscribe({
      next: (list) => this.sectorLookups = list,
      error: () => this.sectorLookups = []
    });
    const load = (key: keyof AccountLookupLists, request: Observable<LookupSelectOption[]>) => request.subscribe({
      next: list => {
        this.accountLookupLists = { ...this.accountLookupLists, [key]: list };
        // Accounts loaded first show their labels as soon as the list arrives.
        this.accounts = this.accounts.map(a => withLookupLabels(a, this.accountLookupLists));
        this.applyAllFilters();
      },
      error: () => { /* the gateway does not have it yet: the field stays hidden */ },
    });
    load('industries', this.accountLookupsService.getIndustries());
    load('classifications', this.accountLookupsService.getAccountClassifications());
    load('lifecycleStatuses', this.accountLookupsService.getAccountLifecycleStatuses());
  }

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    name: 'Name', phone: 'Phone', isActive: 'IsActive', owner: 'OwnerName', employees: 'TotalEmployees',
    annualRevenue: 'AnnualRevenue', industry: 'IndustryId', type: 'AccountTypeId', website: 'Url',
  };

  /** One page of accounts from the server: the search, the filters, the sort and Show inactive applied there. */
  loadAccountsFromApi(): void {
    const filters = withListView({
      IsActive: this.showInactive ? null : 'true',
      IndustryId: this.filterIndustry || null,
      AccountTypeId: this.filterType || null,
      OwnerName: this.filterOwner || null,
    }, this.listViewFilters());
    const sort = this.sortField ? { field: AccountsListComponent.SORT_FIELDS[this.sortField] ?? (this.sortField.charAt(0).toUpperCase() + this.sortField.slice(1)), dir: this.sortDirection } : null;
    this.pageApi.page('Accounts', this.currentPage, this.pageSize, { search: this.searchTerm, filters, sort }).subscribe({
      next: (page) => {
        this.accounts = page.items.map((d: any) => withLookupLabels(fromAccountDto(d), this.accountLookupLists));
        this.totalAccounts = page.total;
        this.applyAllFilters();
        this.rowLabels.load(this.accounts.map(a => a.id));
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Accounts not loaded', detail: extractApiErrorMessage(err, 'Failed to load accounts from server.') });
      }
    });
  }

  /**
   * The page shown, after a change made here (a label, a lookup name, a saved row). The search, filters, sort
   * and paging are the server's (loadAccountsFromApi); nothing is filtered or sorted here any more.
   */
  applyAllFilters(): void {
    // An account deactivated here leaves the page at once while "Show inactive accounts" is off, as the server would.
    this.filteredAccounts = this.showInactive ? [...this.accounts] : this.accounts.filter(a => a.isActive !== false);
  }

  get accountKanbanGroups() {
    const types = ['Prospect', 'Customer - Direct', 'Customer - Channel',
                    'Channel Partner / Reseller', 'Installation Partner', 'Technology Partner', 'Other'];
    return types.map(type => ({
      type,
      accounts: this.filteredAccounts.filter(a => (a.type || 'Other') === type),
    })).filter(g => g.accounts.length > 0);
  }
  // Walks parentAccountId links to find every descendant of the given account, so it
  // (and its own descendants) can be excluded from the parent-account picker and blocked
  // at save time — otherwise a cycle (A -> B -> A) would infinite-loop any hierarchy walk.
  private getDescendantAccountIds(accountId: string): Set<string> {
    const descendants = new Set<string>();
    const stack: string[] = [accountId];
    while (stack.length) {
      const currentId = stack.pop()!;
      for (const acc of this.accounts) {
        if (acc.parentAccountId === currentId && !descendants.has(acc.id)) {
          descendants.add(acc.id);
          stack.push(acc.id);
        }
      }
    }
    return descendants;
  }

  /** The parent account picker's choices: --None-- first, so a parent can be taken off. */
  get parentAccountChoices(): any[] {
    return [{ id: null, name: '--None--' }, ...this.parentAccountOptions];
  }

  get parentAccountOptions(): any[] {
    if (!this.isEditMode || !this.selectedAccount) {
      return this.accounts;
    }
    const excluded = this.getDescendantAccountIds(this.selectedAccount.id);
    excluded.add(this.selectedAccount.id);
    return this.accounts.filter(a => !excluded.has(a.id));
  }
  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private recordChangesSub?: Subscription;

  /** Edit and Delete on a row follow the user's CRM.Accounts.Update / Delete keys. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private readonly permissions = inject(PermissionService);
  readonly editItem: MenuItem = { label: 'Edit', icon: 'pi pi-pencil', command: () => this.onEdit(this.selectedAccount) };
  readonly deleteItem: MenuItem = { label: 'Delete', icon: 'pi pi-trash', styleClass: 'crm-menu-danger', command: () => this.onDeleteRow(this.selectedAccount) };
  readonly ownerItem: MenuItem = { label: 'Change Owner', icon: 'pi pi-user-edit', command: () => this.onChangeOwner() };

  viewAccount(account: any): void {
    this.rowMenu?.hide();
    if (account?.id) { this.router.navigate(['/crm/leads/account-detail', account.id]); }
  }

  ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.ACCOUNTS).then(a => this.access = a);
    // An account changed on another page or tab: the list reads the server again.
    // Opportunities too: a deal won turns its account from Prospect into a customer (Type column).
    this.recordChangesSub = this.recordChanges.watch(['Accounts', 'Opportunitys']).subscribe(() => this.loadAccountsFromApi());
    this.loadAccountsFromApi();

    this.initMenus();
    this.initExportOptions();
    this.loadCountries();
    this.accountsService.currencies().subscribe(list => { this.currencyOptions = list; });
    this.loadAccountLookups();
    this.crmUsers.users().subscribe(list => { this.users = list; this.loadingUsers = false; });
    this.openCloneFromLink();
  }

  /**
   * Clone on an account's page opens this list with ?clone=<id>: New Account opens filled in with
   * that account's own fields (cloneAccountFields), read from the server. Its contacts,
   * opportunities, contracts, files and history stay with it.
   */
  private openCloneFromLink(): void {
    const id = this.route.snapshot.queryParamMap.get('clone');
    if (!id) { return; }
    // Once: a refresh or Back does not open the form again.
    this.router.navigate([], { relativeTo: this.route, replaceUrl: true, queryParams: { clone: null }, queryParamsHandling: 'merge' });
    this.accountsService.getById(id).subscribe({
      next: dto => this.openClone(fromAccountDto(dto)),
      error: err => this.messageService.add({
        severity: 'error', summary: 'Cannot clone', detail: extractApiErrorMessage(err, 'The account could not be read, so it was not cloned.'),
      }),
    });
  }

  /** New Account, filled in from `source`: a new record with nothing related to it. */
  openClone(source: any): void {
    if (!source?.id) { return; }
    this.isEditMode = false;
    this.resetForm();
    this.newAccount = { ...this.newAccount, ...cloneAccountFields(source) };
    this.cloneSource = { id: source.id, name: source.name || '' };
    // A new account takes no Company or Individual type (accountTypeChoices): the copy goes without it.
    const typeId = this.newAccount.accountTypeId;
    if (typeId && this.accountTypeLookups.length && !this.typeChoices.some(o => o.value === typeId)) {
      this.newAccount.accountTypeId = null;
      this.newAccount.type = '';
    }
    this.displayNewAccountDialog = true;
  }

  /**
   * Show inactive accounts: re-reads the list from the server, so an account deactivated on its
   * own page (or by someone else) shows, or leaves, straight away.
   */
  onShowInactiveChange(): void {
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }
  ngOnDestroy(): void {
    this.rowLabels.dispose();
    this.recordChangesSub?.unsubscribe();
    this.views.destroy();
  }
  // ── Menus ──────────
  initMenus(): void {
    // As on every CRM table: View Details, Edit, Change Owner, Change Status (here Deactivate / Activate), — Delete.
    this.rowActions = [
      { label: 'View Details', icon: 'pi pi-eye', command: () => this.viewAccount(this.selectedAccount) },
      this.editItem,
      this.ownerItem,
      this.activationItem,
      { separator: true },
      this.deleteItem,
    ];
    this.settingActions = [
      { label: 'New', icon: 'pi pi-plus', command: () => { this.dialogHeader = 'New List View'; this.isRenameMode = false; this.isCloneMode = false; this.displayNewListDialog = true; } },
      { label: 'Rename', icon: 'pi pi-pencil', command: () => {
          if (!this.views.canRename(this.selectedViewLabel)) { return; }
          this.dialogHeader = 'Rename List View'; this.isRenameMode = true; this.isCloneMode = false;
          this.listName = this.selectedViewLabel;
          this.displayNewListDialog = true;
        } },
      { label: 'Clone', icon: 'pi pi-copy', command: () => {
          this.dialogHeader = 'Clone List View'; this.isCloneMode = true; this.isRenameMode = false;
          this.listName = 'Copy of ' + this.selectedViewLabel;
          this.displayNewListDialog = true;
        } },
      { label: 'Save Filters, Columns & Sort', icon: 'pi pi-save', command: () => this.views.saveFilters() },
      { label: 'Sharing Settings', icon: 'pi pi-share-alt', command: () => this.openSharingDialog() },
      { label: 'Select Fields to Display', icon: 'pi pi-list', command: () => this.displayFieldsDialog = true },
      { separator: true },
      { label: 'Delete', icon: 'pi pi-trash', command: () => this.deleteCurrentListView() },
    ];
    this.displayModes = [
      { label: 'Table', icon: 'pi pi-table', command: () => this.currentDisplayMode = 'Table' },
      { label: 'Kanban', icon: 'pi pi-th-large', command: () => this.currentDisplayMode = 'Kanban' },
    ];
  }

  initExportOptions(): void {
    this.exportOptions = [
      { label: 'Export as Excel', icon: 'pi pi-file-excel', command: () => { this.ExportExcel(); this.displayImportDialog = false; } },
      { label: 'Export as PDF', icon: 'pi pi-file-pdf', command: () => { this.ExportPdf(); this.displayImportDialog = false; } },
    ];
  }


  /** Searches on the server once typing pauses. */
  onSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.currentPage = 1; this.loadAccountsFromApi(); }, 300);
  }

  refreshList(): void {
    this.searchTerm = '';
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }

  onViewChange(v: any): void {
    this.selectedViewLabel = v.label;
    // A saved view's filters go with it: "All Accounts" is every account, not what that view kept.
    const leavingSavedView = !!this.views.selected;
    this.views.clearSelection();
    if (leavingSavedView) { this.applySavedFilters({ listView: v.value }); return; }
    this.activeListView = v.value;
    this.currentPage = 1;
    this.loadAccountsFromApi();
  }
  onSavedViewChange(view: SavedListView): void { this.selectedViewLabel = view.name; this.views.select(view); }

  // ── CRUD ─────────────────────────────────
  openNewAccount(): void { this.isEditMode = false; this.resetForm(); this.displayNewAccountDialog = true; }
  saveAccount(isSaveAndNew = false): void {
    if (this.savingAccount) { return; }
    this.accountSubmitted = true;
    // Phone is optional: only its format is checked.
    if (!this.newAccount.name?.trim() || !this.isAccountPhoneValid || !this.isAccountWebsiteValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: 'Please fill Account Name, and check the Phone / Website format.', life: 5000
      });
      return;
    }
    if (!this.isEditMode && this.cloneSource) {
      const matches = cloneDuplicates(this.newAccount, this.cloneSource.id, this.accounts);
      // A different match from the one confirmed asks again.
      if (matches.map(x => x.id).join() !== this.cloneMatches.map(x => x.id).join()) { this.confirmCloneDuplicate = false; }
      this.cloneMatches = matches;
      if (matches.length && !this.confirmCloneDuplicate) {
        this.messageService.add({
          severity: 'warn', summary: 'Possible duplicate account',
          detail: 'Change the Account Name, or confirm below that this is a separate account.', life: 6000,
        });
        return;
      }
    } else {
      const duplicate = this.findDuplicateAccount(this.newAccount);
      if (duplicate) {
        this.highlightDuplicateAccount(this.newAccount, duplicate);
        return;
      }
    }

 // Account متقدرش تبقى Parent لنفسها
    if (this.isEditMode && this.newAccount.parentAccountId && this.selectedAccount) {
      if (this.newAccount.parentAccountId === this.selectedAccount.id) {
        this.messageService.add({
          severity: 'warn', summary: 'Invalid Parent Account',
          detail: 'An account cannot be its own parent.', life: 4000
        });
        return;
      }
      if (this.getDescendantAccountIds(this.selectedAccount.id).has(this.newAccount.parentAccountId)) {
        this.messageService.add({
          severity: 'warn', summary: 'Invalid Parent Account',
          detail: 'An account cannot be set as a child of one of its own descendants.', life: 4000
        });
        return;
      }
    }

    // A clone shares its source's phone and website, which the server counts as a duplicate; the
    // check above has already cleared it or the user has confirmed it.
    const dto = {
      ...toAccountDto(this.newAccount),
      ...(!this.isEditMode && this.cloneSource ? { allowDuplicate: true } : {}),
    };
    const save$ = this.isEditMode
      ? this.accountsService.edit(this.newAccount.id, dto)
      : this.accountsService.add(dto);

    const creating = !this.isEditMode;
    const cloned = creating && !!this.cloneSource;
    this.savingAccount = true;
    save$.subscribe({
      next: (res: any) => {
        this.savingAccount = false;
        if (creating && res?.data?.id) {
          // The new account is the first row straight away; the reload that follows keeps it there.
          this.accounts = prependRecord(this.accounts, withLookupLabels(fromAccountDto({ ...dto, ...res.data }), this.accountLookupLists));
          this.applyAllFilters();
        }
        this.editBefore = null;
        this.loadAccountsFromApi();
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: `Account "${this.newAccount.name}" saved.` });
        if (isSaveAndNew) { this.resetForm(); this.isEditMode = false; }
        else {
          this.displayNewAccountDialog = false; this.resetForm(); this.isEditMode = false;
          // A clone opens on its own page.
          if (cloned && res?.data?.id) { this.router.navigate(['/crm/leads/account-detail', res.data.id]); }
        }
      },
      error: (error: any) => {
        this.savingAccount = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to save account.') });
        // A clone goes past the server's duplicate check, so with its reply lost a second Save could make a second account.
        // The list is read again: the check above then finds the first one and asks.
        if (cloned && replyLost(error)) { this.loadAccountsFromApi(); }
      }
    });
  }

  deleteAccount(): void {
    if (!this.selectedAccount?.id) return;
    this.accountsService.deleteDataAcoount(this.selectedAccount.id).subscribe({
      next: () => {
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'info', summary: 'Deleted', detail: 'Account deleted.' });
        this.loadAccountsFromApi();
      },
      error: (err) => {
        this.messageService.add({
          severity: 'error', summary: 'Cannot Delete',
          detail: extractApiErrorMessage(err, 'Failed to delete account.')
        });
      }
    });
  }

  onEdit(account: any): void {
    if (this.rowMenu) this.rowMenu.hide();
    this.selectedAccount = account;
    this.newAccount = { ...account };
    this.editBefore = { ...account };
    this.accountSubmitted = false;
    this.shippingSameAsBilling = false;
    this.isEditMode = true;
    setTimeout(() => { this.displayNewAccountDialog = true; }, 50);
  }

  onDeleteRow(account: any): void { this.selectedAccount = account; this.displayDeleteDialog = true; }
  /** The accounts Change Owner applies to. */
  ownerTargets: OwnedRecord[] = [];

  /** From a row's menu: that row only, whatever else is ticked. */
  onChangeOwner(): void {
    if (this.rowMenu) this.rowMenu.hide();
    if (!this.selectedAccount) { return; }
    this.openOwnerFor([this.selectedAccount]);
  }

  /** From the list's button: the ticked rows. */
  openChangeOwnerDialog(): void {
    const ids = new Set(this.getSelectedIds());
    if (ids.size === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one account first.'
      });
      return;
    }
    this.openOwnerFor(this.accounts.filter(a => ids.has(a.id)));
  }

  private openOwnerFor(accounts: any[]): void {
    this.ownerTargets = accounts.map(a => ({ id: a.id, name: a.name || 'Account', ownerId: a.ownerId || null }));
    this.displayChangeOwner = true;
  }

  /** The rows show the new owner at once; the list reloads from the server. */
  onOwnerChanged(result: OwnerChangeResult): void {
    const moved = new Set(result.changed);
    const update = (a: any) => moved.has(a.id) ? { ...a, ownerId: result.owner.id, owner: result.owner.name } : a;
    this.accounts = this.accounts.map(update);
    this.filteredAccounts = this.filteredAccounts.map(update);
    this.filteredAccounts.forEach(a => a.selected = false);
    this.allSelected = false;
    this.selectedAccount = null;
    this.loadAccountsFromApi();
  }
    toggleRowMenu(event: any, account: any): void {
    this.selectedAccount = account;
    // Deactivate an active account, Reactivate an inactive one; only one the server holds.
    const active = account?.isActive !== false;
    this.activationItem.label = active ? 'Deactivate' : 'Activate';
    this.activationItem.icon = active ? 'pi pi-ban' : 'pi pi-check-circle';
    this.activationItem.disabled = !GUID_PATTERN.test(String(account?.id || '')) || !this.access.canUpdate;
    this.activationItem.title = this.access.canUpdate ? undefined : noPermissionHint('edit', 'accounts');
    this.editItem.disabled = !this.access.canUpdate;
    this.editItem.title = this.access.canUpdate ? undefined : noPermissionHint('edit', 'accounts');
    this.ownerItem.disabled = !this.access.canUpdate;
    this.ownerItem.title = this.editItem.title;
    this.deleteItem.disabled = !this.access.canDelete;
    this.deleteItem.title = this.access.canDelete ? undefined : noPermissionHint('delete', 'accounts');
    this.rowMenu?.toggle(event);
  }

  // ── Deactivate / Reactivate ──────────
  private readonly activation = inject(RecordActivationService);
  readonly deactivationReasons = ACCOUNT_DEACTIVATION_REASONS;
  /** The row menu's Deactivate / Reactivate item, named for the row it opened on. */
  readonly activationItem: MenuItem = { label: 'Deactivate', icon: 'pi pi-ban', command: () => this.onToggleActive() };
  showDeactivateDialog = false;
  activationSaving = false;
  activationError = '';
  /** The account being deactivated from its row. */
  activationTarget: any = null;

  /** An active account asks first (and why); an inactive one is reactivated at once. */
  onToggleActive(): void {
    this.rowMenu?.hide();
    const account = this.selectedAccount;
    if (!account?.id) { return; }
    this.activationTarget = account;
    if (account.isActive === false) { this.saveListActive(true, null); return; }
    this.activationError = '';
    this.showDeactivateDialog = true;
  }

  /**
   * Deactivates or reactivates on the server (Accounts PUT Status / StatusReason): the account and
   * everything on it stay, it is only marked inactive. The row shows the server's state at once.
   */
  saveListActive(active: boolean, reason: string | null): void {
    const account = this.activationTarget;
    if (!account?.id || this.activationSaving) { return; }
    this.activationSaving = true;
    this.activationError = '';
    this.activation.setAccountActive(account.id, active, reason).subscribe({
      next: row => {
        this.activationSaving = false;
        this.showDeactivateDialog = false;
        const changed = fromAccountDto({ ...row, isActive: active });
        const update = (a: any) => a.id === account.id ? { ...a, isActive: active, deactivation: changed.deactivation } : a;
        this.accounts = this.accounts.map(update);
        this.applyAllFilters();
        this.messageService.add({
          severity: 'success', summary: active ? 'Account activated' : 'Account deactivated',
          detail: active ? account.name : `${account.name}${this.showInactive ? '' : ' is hidden while "Show inactive accounts" is off.'}`, life: 4000,
        });
      },
      error: err => {
        this.activationSaving = false;
        const message = extractApiErrorMessage(err, 'The server did not save the change.');
        if (active) { this.messageService.add({ severity: 'error', summary: 'Could not activate', detail: message, life: 6000 }); }
        else { this.activationError = message; }
      },
    });
  }

  // ── Change Status for the selected accounts ────────────────────────────
  displayBulkStatus = false;
  bulkStatusIds: string[] = [];
  bulkStatusNames: Record<string, string> = {};
  /** Active, or Inactive with the reason a deactivation asks for. */
  readonly bulkStatusOptions: BulkStatusOption[] = [
    { label: 'Active', value: 'Active' },
    { label: 'Inactive', value: 'Inactive', needsReason: true },
  ];

  openBulkChangeStatus(): void {
    const ids = this.getSelectedIds();
    const selected = this.accounts.filter(a => ids.includes(a.id));
    if (!selected.length) { return; }
    this.bulkStatusIds = selected.map(a => a.id);
    this.bulkStatusNames = Object.fromEntries(selected.map(a => [a.id, a.name || 'Account']));
    this.displayBulkStatus = true;
  }

  /** One account's change, as its Deactivate / Activate saves it (Accounts PUT Status / StatusReason). */
  readonly applyAccountStatus = (id: string, status: string, reason: string | null): Observable<unknown> =>
    GUID_PATTERN.test(id)
      ? this.activation.setAccountActive(id, status === 'Active', status === 'Active' ? null : reason)
      : throwError(() => new Error('This account is not on the server yet.'));

  onBulkStatusDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    const n = outcome.saved.length;
    this.messageService.add({ severity: 'success', summary: 'Status updated',
      detail: `${n} account${n === 1 ? '' : 's'} ${outcome.status === 'Active' ? 'activated' : 'deactivated'}.`, life: 4000 });
    this.loadAccountsFromApi();
  }

  /** The Filter panel's owners: the CRM's users. */
  get ownerFilterOptions(): { label: string; value: string }[] {
    return this.users.map(u => ({ label: u.name, value: u.id }));
  }
  shippingSameAsBilling: boolean = false;

  onShippingSameAsBillingToggle(): void {
    if (this.shippingSameAsBilling) {
      this.newAccount.shippingStreet = this.newAccount.billingStreet;
      this.newAccount.shippingCity = this.newAccount.billingCity;
      this.newAccount.shippingState = this.newAccount.billingState;
      this.newAccount.shippingZip = this.newAccount.billingZip;
      this.newAccount.shippingCountry = this.newAccount.billingCountry;
    }
  }
  onBillingFieldChange(): void {
    if (this.shippingSameAsBilling) {
      this.onShippingSameAsBillingToggle();
    }
  }
  resetForm(): void {
    this.accountSubmitted = false;
    this.cloneSource = null;
    this.cloneMatches = [];
    this.confirmCloneDuplicate = false;
    this.shippingSameAsBilling = false;

    this.editBefore = null;
    this.newAccount = {
      name: '', phone: '', website: '', industry: '', type: '', accountTypeId: null,
      employees: null, annualRevenue: null,
      // Owned by whoever creates it unless another user is picked.
      ownerId: currentUserId() || null, owner: '',
      billingStreet: '', billingCity: '', billingState: '', billingZip: '', billingCountry: '',
      shippingStreet: '', shippingCity: '', shippingState: '', shippingZip: '', shippingCountry: '',
      description: '', rating: '', parentAccountId: null,
    };
  }
  findDuplicateAccount(account: any): any | null {
    const phone = (account.phone || '').replace(/\s+/g, '').trim();
    const name = (account.name || '').toLowerCase().trim();

    return this.accounts.find(existing => {
      if (this.isEditMode && this.selectedAccount && existing.id === this.selectedAccount.id) {
        return false;
      }
      // A clone shares its source's phone (another branch of the same company); its name must differ.
      if (this.cloneSource && existing.id === this.cloneSource.id) {
        return !!name && name === (existing.name || '').toLowerCase().trim();
      }

      const existingPhone = (existing.phone || '').replace(/\s+/g, '').trim();
      const existingName = (existing.name || '').toLowerCase().trim();

      const phoneMatch = !!phone && phone === existingPhone;
      const nameMatch = !!name && name === existingName;

      return phoneMatch || nameMatch;
    }) || null;
  }

  highlightDuplicateAccount(account: any, duplicate: any): void {
    const matchedOn: string[] = [];

    const phone = (account.phone || '').replace(/\s+/g, '').trim();
    const name = (account.name || '').toLowerCase().trim();

    if (phone && (duplicate.phone || '').replace(/\s+/g, '').trim() === phone) matchedOn.push('Phone');
    if (name && (duplicate.name || '').toLowerCase().trim() === name) matchedOn.push('Account Name');

    this.messageService.add({
      severity: 'error',
      summary: 'Duplicate Account Found',
      detail: `Already registered — matched on ${matchedOn.join(' / ')}: "${duplicate.name}". Check the highlighted row in the list.`,
      life: 8000
    });

    this.duplicateAccountId = duplicate.id;

    setTimeout(() => {
      const row = document.getElementById('account-row-' + duplicate.id);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 300);

    setTimeout(() => {
      this.duplicateAccountId = null;
    }, 4500);
  }


  // ── List view settings ───────────────
  // New and Clone save what the page is filtering on now, which is what the view shows.
  saveListView(): void {
    if (!this.listName.trim()) return;
    this.views.save(this.isRenameMode, this.listName, this.visibility, saved => {
      this.selectedViewLabel = saved.name;
      this.displayNewListDialog = false;
      this.listName = '';
    });
  }

  /** Deletes the selected saved view on the server; the built-in views stay. */
  deleteCurrentListView(): void {
    this.views.delete(this.selectedViewLabel, () => {
      this.clearFilters();
      this.onViewChange(this.listViews[0]);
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
  /** Value of a column without its own cell template. */
  cellValue(account: any, key: string): string {
    return listCellText(account?.[key]);
  }

  // ── Import wizard ───────
  openImportWizard(): void {
    // Opens the shared Data Import Wizard: matching rules, the three import actions and a real CSV parser.
    this.displayImportDialog = false;
    this.displayImportWizard = true;
  }

  onFileSelect(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;
    this.selectedImportFile = file;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'csv') {
      const reader = new FileReader();
      reader.onload = (e: any) => { this._processCSV(e.target.result); };
      reader.readAsText(file);
    } else if (ext === 'xlsx' || ext === 'xls') {
      import('xlsx').then(XLSX => {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          const wb = XLSX.read(e.target.result, { type: 'array' });
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
          this._processCSV(csv);
        };
        reader.readAsArrayBuffer(file);
      });
    } else {
      this.messageService.add({
        severity: 'warn', summary: 'Unsupported',
        detail: 'Please upload CSV or Excel.', life: 3000
      });
    }
  }

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    this.selectedImportFile = file;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'csv') {
      const reader = new FileReader();
      reader.onload = (e: any) => { this._processCSV(e.target.result); };
      reader.readAsText(file);
    } else if (ext === 'xlsx' || ext === 'xls') {
      import('xlsx').then(XLSX => {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          const wb = XLSX.read(e.target.result, { type: 'array' });
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
          this._processCSV(csv);
        };
        reader.readAsArrayBuffer(file);
      });
    }
  }

  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;
  private readonly websitePattern = /^(https?:\/\/)?([\w-]+\.)+[\w-]{2,}(\/\S*)?$/;
  accountSubmitted: boolean = false;

  get isAccountPhoneValid(): boolean {
    if (!this.newAccount.phone) return true;
    return this.phonePattern.test(this.newAccount.phone.trim());
  }
  get isAccountWebsiteValid(): boolean {
    if (!this.newAccount.website) return true;
    return this.websitePattern.test(this.newAccount.website.trim());
  }

  private _processCSV(text: string): void {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));

    const autoMap: Record<string, string> = {
      'account name': 'name',
      'name': 'name',
      'phone': 'phone',
      'telephone': 'phone',
      'mobile': 'phone',
      'website': 'website',
      'industry': 'industry',
      'type': 'type',
      'billing city': 'billingCity',
      'city': 'billingCity',
      'billing country': 'billingCountry',
      'country': 'billingCountry',
      'billing street': 'billingStreet',
      'street': 'billingStreet',
      'employees': 'employees',
      'number of employees': 'employees',
      'annual revenue': 'annualRevenue',
      'revenue': 'annualRevenue',
      'description': 'description',
      'notes': 'description',
      'owner': 'owner',
    };

    this.csvHeaders = headers;
    this.fieldMappings = headers.map(h => ({
      csvColumn: h,
      mappedTo: autoMap[h.toLowerCase()] ?? '',
    }));

    this.importedAccountsPreview = lines.slice(1).map(line => {
      const cols: string[] = [];
      let current = '';
      let inQuotes = false;
      for (const ch of line) {
        if (ch === '"') { inQuotes = !inQuotes; }
        else if (ch === ',' && !inQuotes) { cols.push(current.trim()); current = ''; }
        else { current += ch; }
      }
      cols.push(current.trim());
      const obj: any = {};
      headers.forEach((h, i) => obj[h] = cols[i] ?? '');
      return obj;
    });
  }

  goToNextStep(): void {
    if (this.wizardStep === 1) {
      if (!this.selectedImportFile) {
        this.messageService.add({ severity: 'warn', summary: 'No file', detail: 'Please select a file first.', life: 3000 });
        return;
      }
      if (this.importedAccountsPreview.length === 0) {
        this.messageService.add({ severity: 'warn', summary: 'File not ready', detail: 'Please wait for file to load.', life: 3000 });
        return;
      }
    }
    if (this.wizardStep < 3) { this.wizardStep++; return; }
    this._finishImport();
  }

  getDuplicateCount(): number {
    return this.importedAccountsPreview.filter((row: any) => {
      const mapped: any = {};
      this.fieldMappings.forEach(m => { if (m.mappedTo) mapped[m.mappedTo] = row[m.csvColumn]; });
      // Mirrors the actual skip condition in _finishImport(): a name match OR a phone match.
      return this.accounts.some((existing: any) =>
        (mapped.name && existing.name &&
          mapped.name.toLowerCase().trim() === existing.name.toLowerCase().trim()) ||
        (mapped.phone && existing.phone &&
          mapped.phone.replace(/\s/g, '') === existing.phone.replace(/\s/g, ''))
      );
    }).length;
  }
  private _finishImport(): void {
    let imported = 0;
    let duplicates = 0;
    let skipped = 0;

    this.importedAccountsPreview.forEach((row: any) => {
      const account: any = {};

      this.fieldMappings.forEach(m => {
        if (m.mappedTo && row[m.csvColumn] !== undefined)
          account[m.mappedTo] = row[m.csvColumn];
      });

      if (!account.name?.trim()) {
        const nameCol = Object.keys(row).find(k =>
          k.toLowerCase().includes('name') || k.toLowerCase().includes('account')
        );
        if (nameCol) account.name = row[nameCol];
      }

      if (!account.name?.trim()) { skipped++; return; }

      const isDuplicate = this.accounts.some((existing: any) =>
        existing.name?.toLowerCase().trim() === account.name.toLowerCase().trim() ||
        (account.phone && existing.phone &&
          account.phone.replace(/\s/g, '') === existing.phone.replace(/\s/g, ''))
      );

      if (isDuplicate) { duplicates++; return; }

      this.accountsService.add(toAccountDto({
        name: account.name ?? '',
        phone: account.phone ?? '',
        website: account.website ?? '',
        billingStreet: account.billingStreet ?? '',
        annualRevenue: account.annualRevenue ? Number(account.annualRevenue) : null,
        employees: account.employees ? Number(account.employees) : null,
        description: account.description ?? '',
        // A user id: the owner given in the file when it is one, else the signed-in user.
        ownerId: GUID_PATTERN.test(String(account.owner || '')) ? account.owner : currentUserId(),
      })).subscribe({
        error: (err: any) => {
          this.messageService.add({ severity: 'error', summary: 'Import Error', detail: `"${account.name}": ${extractApiErrorMessage(err, 'not imported.')}` });
        }
      });
      imported++;
    });

    this.loadAccountsFromApi();
    this.displayWizard = false;
    this.displayImportDialog = false;
    this.importedAccountsPreview = [];
    this.fieldMappings = [];
    this.wizardStep = 1;
    this.selectedImportFile = null;

    if (duplicates > 0 && imported > 0) {
      this.messageService.add({
        severity: 'success',
        summary: `✅ ${imported} Imported, ${duplicates} Skipped`,
        detail: `${imported} account${imported > 1 ? 's' : ''} added. ${duplicates} duplicate${duplicates > 1 ? 's' : ''} skipped.`,
        life: 6000
      });
    } else if (duplicates > 0 && imported === 0) {
      this.messageService.add({
        severity: 'error', summary: 'No New Records',
        detail: `All ${duplicates} records already exist.`, life: 6000
      });
    } else {
      this.messageService.add({
        severity: 'success', summary: 'Import Complete',
        detail: `${imported} account${imported > 1 ? 's' : ''} imported.`, life: 4000
      });
    }
  }

  goToPreviousStep(): void { if (this.wizardStep > 1) this.wizardStep--; }

  // ── Export ───────────────────────
  ExportExcel(): void {
    import('xlsx').then(xlsx => {
      const data = this.filteredAccounts.map(a => ({
        'Account Name': a.name,
        'Phone': a.phone,
        'Industry': a.industry,
        'Billing City': a.billingCity,
        'Owner': a.owner,
      }));
      const ws = xlsx.utils.json_to_sheet(data);
      const wb = { Sheets: { 'Accounts': ws }, SheetNames: ['Accounts'] };
      const buf: any = xlsx.write(wb, { bookType: 'xlsx', type: 'array' });
      saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Accounts_Export_${Date.now()}.xlsx`);
    });
  }

  ExportPdf(): void {
    try {
      const doc = new jsPDF('p', 'pt', 'a4');
      doc.setFontSize(18);
      doc.setTextColor(1, 118, 211);
      doc.text('Accounts Management Report', 40, 40);
      autoTable(doc, {
        head: [['Account Name', 'Phone', 'Industry', 'Billing City', 'Owner']],
        body: this.filteredAccounts.map(a => [a.name, a.phone, a.industry, a.billingCity, a.owner]),
        startY: 70, theme: 'grid',
        styles: { fontSize: 9 },
        headStyles: { fillColor: [1, 118, 211] },
        alternateRowStyles: { fillColor: [245, 247, 249] },
      });
      doc.save(`Accounts_Report_${Date.now()}.pdf`);
    } catch (e) {
      console.error('PDF error:', e);
    }
  }

  navigateTo(path: string): void {
    const base = '/crm/leads/';
    switch (path) {
      case 'accounts': this.router.navigateByUrl(base + 'accounts'); break;
      case 'contacts': this.router.navigateByUrl(base + 'contact-list'); break;
      case 'leads': this.router.navigateByUrl(base + 'list'); break;
      case 'opportunities': this.router.navigateByUrl(base + 'opportunities-list'); break;
      default: this.router.navigateByUrl('/crm/' + path); break;
    }
  }
  // ── Countries ────────────────────────
  loadCountries(): void {
    this.countries = [
      { name: '--None--', code: null }, { name: 'Afghanistan', code: 'AF' },
      { name: 'Albania', code: 'AL' }, { name: 'Algeria', code: 'DZ' },
      { name: 'Andorra', code: 'AD' }, { name: 'Angola', code: 'AO' },
      { name: 'Argentina', code: 'AR' }, { name: 'Armenia', code: 'AM' },
      { name: 'Australia', code: 'AU' }, { name: 'Austria', code: 'AT' },
      { name: 'Azerbaijan', code: 'AZ' }, { name: 'Bahamas', code: 'BS' },
      { name: 'Bahrain', code: 'BH' }, { name: 'Bangladesh', code: 'BD' },
      { name: 'Belgium', code: 'BE' }, { name: 'Brazil', code: 'BR' },
      { name: 'Canada', code: 'CA' }, { name: 'China', code: 'CN' },
      { name: 'Egypt', code: 'EG' }, { name: 'France', code: 'FR' },
      { name: 'Germany', code: 'DE' }, { name: 'India', code: 'IN' },
      { name: 'Italy', code: 'IT' }, { name: 'Japan', code: 'JP' },
      { name: 'Jordan', code: 'JO' }, { name: 'Kuwait', code: 'KW' },
      { name: 'Lebanon', code: 'LB' }, { name: 'Mexico', code: 'MX' },
      { name: 'Morocco', code: 'MA' }, { name: 'Netherlands', code: 'NL' },
      { name: 'Oman', code: 'OM' }, { name: 'Qatar', code: 'QA' },
      { name: 'Saudi Arabia', code: 'SA' }, { name: 'South Africa', code: 'ZA' },
      { name: 'Spain', code: 'ES' }, { name: 'Switzerland', code: 'CH' },
      { name: 'Tunisia', code: 'TN' }, { name: 'Turkey', code: 'TR' },
      { name: 'United Arab Emirates', code: 'AE' }, { name: 'United Kingdom', code: 'GB' },
      { name: 'United States', code: 'US' },
    ];
  }
}