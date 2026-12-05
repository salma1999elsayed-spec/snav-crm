import { CampaignTargetRecord, CrmAddToCampaignDialogComponent } from '../../shared/campaigns/crm-add-to-campaign-dialog.component';
import { AddToCampaignResult } from '../../campaigns/campaign.service';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { currentUserId, currentUserName, userDisplayName } from '../../shared/user-display.util';
import { ColumnLayout, ListColumn, ListLayout, listCellText } from '../../shared/list-columns';
import { ColumnPickerComponent } from '../../shared/column-picker/column-picker.component';
import { ListViewPinComponent } from '../../shared/column-picker/list-view-pin.component';
import { CRM_PAGE_SIZE_OPTIONS } from '../../shared/list-paging';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CrmBulkActionsComponent } from '../../shared/record-actions/crm-bulk-actions.component';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { CrmUsersService } from '../../shared/crm-users.service';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { MAIL_APP_NOTE } from '../../shared/communication/communication-links';
import { prependRecord } from '../../shared/newest-first.util';
import { contractDeclares } from '../../api/crm-api.contract';
import { ReportsToOption, reportsToChoices } from '../contact-reports-to';

import { DataImportWizardModule } from '../../shared/data-import-wizard/data-import-wizard.module';
import { CONTACT_IMPORT_SCHEMA, ImportResult, ImportAction, ImportRowMatch } from '../../shared/data-import-wizard/import-schema';
import { Component, OnInit, ViewChild, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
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
import { MenuItem, MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { saveAs } from 'file-saver';
import { CrmDataService } from '../../leads/crm-data.service';
import { Observable, Subscription, firstValueFrom, forkJoin } from 'rxjs';
import { CrmRecordChangesService } from '../../api/crm-record-changes.service';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedToast } from '../../../../shared/assign-label-dialog/assign-label-dialog.component';
import { LabelApiService, ListRowLabels } from '../../../../shared/assign-label-dialog/label-api.service';
import { CrmLabelPillsComponent } from '../../../../shared/assign-label-dialog/label-pills.component';
import { ContactService } from '../contact.service';
import { AccountsService } from '../../accounts/accounts.service';
import { ContactDto } from '../../crm-api.models';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { ListViewController } from '../../shared/list-view-controller';
import { GUID_PATTERN, serverTimestamp } from '../../crm-payload.util';
import { CONTACT_STATUSES, CONTACT_STATUS_FILTER_OPTIONS, ContactStatus, ContactStatusFilter, contactStatusFields, contactStatusOf, matchesStatusFilter } from '../contact-status/contact-status';
import { ContactStatusBadgeComponent } from '../contact-status/contact-status-badge.component';
import { ContactStatusDialogComponent, ContactStatusTarget } from '../contact-status/contact-status-dialog.component';
import { ContactStatusResult, ContactStatusService } from '../contact-status/contact-status.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { CrmPageApi, ServerFilter, withListView } from '../../shared/server-paging';
import { CrmRecordPickerComponent, PickedRecord } from '../../shared/record-picker/crm-record-picker.component';
import { PHONE_OR_EMAIL_HINT, PHONE_OR_EMAIL_MESSAGE, hasPhoneOrEmail } from '../contact-reachability';
@Component({
  selector: 'app-contact-list',
  templateUrl: './contact-list.component.html',
  styleUrls: ['./contact-list.component.scss'],
  standalone: true,
  imports: [CrmBulkActionsComponent, CrmBulkStatusDialogComponent, CrmRecordPickerComponent, CrmDatePipe, CrmAddToCampaignDialogComponent, CrmChangeOwnerDialogComponent, CrmCommunicationActionsComponent, ContactStatusBadgeComponent, ContactStatusDialogComponent,
    DataImportWizardModule,
    CommonModule, FormsModule, DialogModule, ButtonModule, InputTextModule,
    OverlayPanelModule, DropdownModule, TooltipModule, CheckboxModule,
    AccordionModule, MenuModule, CalendarModule, InputNumberModule,
    RadioButtonModule, TabViewModule, TableModule, PickListModule,
    ToastModule, AssignLabelDialogComponent, CrmLabelPillsComponent, RouterModule,
    ColumnPickerComponent, ListViewPinComponent,
  ],
  providers: [MessageService],
})
export class ContactsListComponent implements OnInit, OnDestroy {

  /**
   * The columns the Contacts list can show (Select Fields to Display). Name always shows; the rest show by default
   * as on a standard Contacts list, except Mailing City and Mobile, which can be added.
   */
  static readonly COLUMNS: ListColumn[] = [
    { key: 'name', label: 'Name', locked: true, default: true, sortable: true },
    { key: 'accountName', label: 'Account Name', default: true, sortable: true },
    { key: 'phone', label: 'Phone', default: true, sortable: true },
    { key: 'email', label: 'Email', default: true, sortable: true },
    { key: 'title', label: 'Title', default: true, sortable: true },
    { key: 'department', label: 'Department', default: true, sortable: true },
    { key: 'status', label: 'Contact Status', default: true, sortable: true },
    { key: 'lastModified', label: 'Last Modified', default: true, sortable: true },
    { key: 'owner', label: 'Owner', default: true, sortable: true },
    { key: 'labels', label: 'Labels', default: true, className: 'col-labels' },
    { key: 'mobile', label: 'Mobile', sortable: true },
    { key: 'mailingCity', label: 'Mailing City', sortable: true },
  ];

  /** The columns on screen, in order; a saved view keeps them. */
  readonly columns = new ColumnLayout(ContactsListComponent.COLUMNS);

  // ── Data Import Wizard ────────────────────────────────────────────────────
  displayImportWizard = false;
  importSchema = CONTACT_IMPORT_SCHEMA;

  /**
   * Arrow property, not a method: the wizard calls this through an @Input, so it has
   * to carry its own `this`.
   */
  importCommit = (rows: any[], action: ImportAction, matches?: ImportRowMatch[]) =>
    this.contactService.importContacts(rows, action, matches);
  importMatch = (rows: any[]) => this.contactService.matchContacts(rows);

  onImportFinished(result: ImportResult): void {
    this.loadContactsFromApi();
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


  trackByContactId(index: number, contact: any): any {
    return contact?.id ?? index;
  }

  // ── ViewChild ──────────────────────────
  @ViewChild('importMenu') importMenu!: Menu;
  @ViewChild('viewOp') viewOp!: any;
  @ViewChild('listSettings') listSettings!: Menu;
  @ViewChild('displayMenu') displayMenu!: Menu;
  @ViewChild('rowMenu') rowMenu!: Menu;
  @ViewChild('menu') menu!: Menu;

  // ── Data ────────────────────────────────────
  contacts: any[] = [];
  /** Who the contact in the form can report to: its account's contacts, not itself nor its own reports. */
  reportsToOptions: ReportsToOption[] = [];
  filteredContacts: any[] = [];
  searchTerm: string = '';
  // Bulk Delete
  displayBulkDeleteDialog: boolean = false;
  /** The accounts a new contact can be put under, picked by id. */
  accountOptions: { id: string; name: string }[] = [];
  // Sort
  sortField: string = '';
  sortDirection: 'asc' | 'desc' = 'asc';

  // Pagination
  currentPage: number = 1;
  pageSize: number = 25;
  pageSizeOptions = CRM_PAGE_SIZE_OPTIONS;
  Math = Math;

  // Filters
  displayFilterDialog: boolean = false;
  filterAccountName: string = '';
  /** The account the list is filtered to (an id, chosen with the account picker). */
  filterAccountId: string | null = null;
  filterOwner: string | null = null;
  filterTitle: string = '';
  /** How many contacts match on the server; the list holds only the page shown. */
  totalContacts = 0;
  private readonly pageApi = inject(CrmPageApi);
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Owner filter choices: every user, by id (the server keeps the owner's user id). */
  ownerFilterOptions: { label: string; value: string }[] = [];
  // ── Import CSV ───────────────────────────────
  importedContactsPreview: any[] = [];
  csvHeaders: string[] = [];
  fieldMappings: { csvColumn: string; mappedTo: string }[] = [];
  isDragging = false;

  /**
   * The page shown, after a change made here (a label, a status, a saved row). The search, filters, sort and
   * paging are the server's (loadContactsFromApi); nothing is filtered or sorted here any more.
   */
  applyAllFilters(): void {
    this.filteredContacts = [...this.contacts];
  }

  // ── Status ─────────────────────────────────────────────────────────────────
  readonly statusFilterOptions = CONTACT_STATUS_FILTER_OPTIONS;
  statusFilter: ContactStatusFilter = 'Active';
  displayStatusDialog = false;
  statusTarget: ContactStatusTarget | null = null;

  onStatusFilterChange(): void {
    this.currentPage = 1;
    this.loadContactsFromApi();
  }

  /** Change Status, from a row's menu: the one way a contact becomes Inactive, Left Company or Active again. */
  openChangeStatus(contact: any): void {
    if (this.rowMenu) this.rowMenu.hide();
    if (!contact?.id) { return; }
    this.statusTarget = {
      id: contact.id, name: `${contact.firstName || ''} ${contact.lastName || ''}`.trim(),
      account: contact.accountName || null, status: contact.status,
    };
    this.displayStatusDialog = true;
  }

  /** Edit, Change Owner, Change Status and Delete follow the user's CRM.Contacts.Update / Delete keys. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private readonly permissions = inject(PermissionService);
  private readonly contactStatus = inject(ContactStatusService);

  /** A row's ⋯ menu, as on every CRM table: View Details, Edit, Change Owner, Change Status, — Add to Campaign, — Delete. */
  private rowMenuItems(): MenuItem[] {
    const contact = this.selectedContact;
    const { canUpdate, canDelete } = this.access;
    return crmRowMenu({
      records: 'contacts',
      view: () => this.viewContact(contact),
      edit: { run: () => this.onEdit(contact), allowed: canUpdate },
      changeOwner: { run: () => this.onChangeOwner(contact), allowed: canUpdate },
      changeStatus: { run: () => this.openChangeStatus(contact), allowed: canUpdate },
      delete: { run: () => this.onDeleteRow(contact), allowed: canDelete },
      more: [{ label: 'Add to Campaign', icon: 'pi pi-megaphone', command: () => this.onAddToCampaign(contact) }],
    });
  }

  // ── Change Status for the selected contacts ────────────────────────────
  displayBulkStatus = false;
  bulkStatusIds: string[] = [];
  bulkStatusNames: Record<string, string> = {};
  /** Active, or Inactive / Left Company with the reason a contact's Change Status asks for. */
  readonly bulkStatusOptions: BulkStatusOption[] = CONTACT_STATUSES.map(s => ({ label: s, value: s, needsReason: s !== 'Active' }));

  openBulkChangeStatus(): void {
    const ids = this.getSelectedIds();
    const selected = this.contacts.filter(c => ids.includes(c.id));
    if (!selected.length) { return; }
    this.bulkStatusIds = selected.map(c => c.id);
    this.bulkStatusNames = Object.fromEntries(selected.map(c => [c.id, `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Contact']));
    this.displayBulkStatus = true;
  }

  /** One contact's change, as its Change Status saves it. */
  readonly applyContactStatus = (id: string, status: string, reason: string | null): Observable<unknown> =>
    this.contactStatus.change(id, status as ContactStatus, reason);

  onBulkStatusDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    const n = outcome.saved.length;
    this.messageService.add({ severity: 'success', summary: 'Status updated',
      detail: `${n} contact${n === 1 ? '' : 's'} moved to "${outcome.status}".`, life: 4000 });
    this.loadContactsFromApi();
  }

  viewContact(contact: any): void {
    if (this.rowMenu) this.rowMenu.hide();
    if (contact?.id) { this.router.navigate(['/crm/leads/contact-detail', contact.id], { state: { data: contact } }); }
  }

  /** The row shows its new status and change time at once, without reloading the list. */
  onStatusChanged(result: ContactStatusResult): void {
    const id = this.statusTarget?.id;
    if (!id) { return; }
    this.contacts = this.contacts.map(c => c.id === id
      ? { ...c, status: result.status, deactivation: result.deactivation, lastModified: result.lastModified }
      : c);
    this.applyAllFilters();
  }

  get uniqueContactOwners(): string[] {
    const owners = this.contacts.map(c => c.owner).filter(o => !!o);
    return [...new Set(owners)];
  }
  showAssignLabelModal = false;
  allSelected = false;
  /** The labels of the contacts on the page, read from the server after them. */
  readonly rowLabels = new ListRowLabels(inject(LabelApiService), 'contact',
    reason => this.messageService.add({ severity: 'warn', summary: 'Labels not loaded', detail: reason, life: 6000 }));
  // ── Dialog flags ─────────────────────────────────────────────
  displayNewContactDialog = false;
  displayDeleteDialog = false;
  displayChangeOwner = false;
  displayNewListDialog = false;
  displayFieldsDialog = false;
  displaySharingDialog = false;
  displayImportDialog = false;
  displayAddCampaign = false;
  displayNewCampaign = false;
  displayWizard = false;
  isEditMode = false;
  duplicateContactId: string | null = null;
  // ── Selected / owner ──────────────────────────────────────────────────────
  selectedContact: any = null;
  selectedOwner: any = null;
  selectedContactForAction: any = null;

  sendNotification = false;
  transferNotes = true;
  transferActivities = true;
  // ── View / list ───────────────────────────────────────────────────────────
  selectedViewLabel = 'All Contacts';
  currentView = 'table';
  currentDisplayMode: string = 'Table';
  viewIcon: string = 'pi pi-table';
  selectedSplitContact: any = null;

  rowActions: MenuItem[] = [];
  importOptions: MenuItem[] = [];
  settingActions: MenuItem[] = [];
  displayModes: MenuItem[] = [];
  exportOptions: MenuItem[] = [];

  listName = '';
  visibility = 'only-me';
  dialogHeader = 'New List View';
  isRenameMode = false;
  isCloneMode = false;

  listViews = [
    { label: 'All Contacts', value: 'all-contacts' },
    { label: 'My Contacts', value: 'my-contacts' },
    { label: 'New This Week', value: 'new-this-week' },
  ];
  /** The built-in list view picked, filtered on the server (listViewFilters). */
  activeListView = 'all-contacts';

  /** What the built-in list view asks of the server: Owner holds the owner's user id. */
  private listViewFilters(): Record<string, ServerFilter> {
    switch (this.activeListView) {
      case 'my-contacts': return { Owner: currentUserId() };
      case 'new-this-week': return { CreatedAt: { value: new Date(Date.now() - 7 * 86400000).toISOString(), op: 'gte' } };
      default: return {};
    }
  }

  contactFields = [
    { label: 'First Name', value: 'firstName' },
    { label: 'Last Name', value: 'lastName' },
    { label: 'Account Name', value: 'accountName' },
    { label: 'Phone', value: 'phone' },
    { label: 'Email', value: 'email' },
    { label: 'Title', value: 'title' },
    { label: 'Department', value: 'department' },
    { label: 'Mailing Street', value: 'mailingStreet' },
    { label: 'Mailing City', value: 'mailingCity' },
    { label: 'Mailing Country', value: 'mailingCountry' },
  ];


  countries: any[] = [];
  availableCampaigns: any[] = [];
  selectedCampaignForAssignment: any = null;
  campaignSearchTerm = '';

  get filteredCampaignsForAssignment(): any[] {
    if (!this.campaignSearchTerm?.trim()) return this.availableCampaigns;
    const term = this.campaignSearchTerm.toLowerCase();
    return this.availableCampaigns.filter(c => (c.name || '').toLowerCase().includes(term));
  }

  selectCampaignForAssignment(c: any): void {
    this.selectedCampaignForAssignment = c;
    this.showCampaignResults = false;
  }
  // ── New contact form ──────────────────────────────────────────────────────
  newContact: any = {
    firstName: '', lastName: '', accountId: null, accountName: '',
    phone: '', mobile: '', email: '', title: '', department: '',
    mailingStreet: '', mailingCity: '', mailingState: '',
    mailingZip: '', mailingCountry: '', reportsTo: '', owner: currentUserName(),
  };

  // ── Import wizard ─────────────────────────────────────────────────────────
  wizardStep: number = 1;
  selectedImportFile: any = null;

  // ── Campaign ──────────────────────────────────────────────────────────────
  showCampaignResults = false;
  selectedContactsCount = 0;
  updateMode = 'keep';
  campaignStatuses = [
    { label: 'Planned', value: 'Planned' },
    { label: 'In Progress', value: 'In Progress' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Aborted', value: 'Aborted' },
  ];
  campaignTypes = [
    { label: 'Email', value: 'Email' },
    { label: 'Webinar', value: 'Webinar' },
    { label: 'Conference', value: 'Conference' },
    { label: 'Direct Mail', value: 'Direct Mail' },
    { label: 'Advertisement', value: 'Advertisement' },
    { label: 'Other', value: 'Other' },
  ];

  newCampaign: any = {
    name: '', status: '', type: '', parentCampaign: '', description: '',
    startDate: null, endDate: null, numSent: null,
    expectedResponse: null, expectedRevenue: null, budgetedCost: null, actualCost: null,
  };

  openDisplayMenu(event: Event): void {
    this.displayModes = [
      { label: 'Table', icon: this.currentDisplayMode === 'Table' ? 'pi pi-check' : 'pi pi-table', command: () => this.setDisplayMode('Table') },
      { label: 'Kanban', icon: this.currentDisplayMode === 'Kanban' ? 'pi pi-check' : 'pi pi-th-large', command: () => this.setDisplayMode('Kanban') },
      { label: 'Split View', icon: this.currentDisplayMode === 'Split' ? 'pi pi-check' : 'pi pi-window-maximize', command: () => this.setDisplayMode('Split') }
    ];
    this.displayMenu.toggle(event);
  }

  setDisplayMode(mode: 'Table' | 'Kanban' | 'Split'): void {
    this.currentDisplayMode = mode;
    const iconMap: any = { Table: 'pi-table', Kanban: 'pi-th-large', Split: 'pi-window-maximize' };
    this.viewIcon = 'pi ' + iconMap[mode];
    if (mode !== 'Split') {
      this.selectedSplitContact = null;
    }
  }

  selectSplitContact(contact: any): void {
    this.selectedSplitContact = contact;
  }

  getContactKanbanColumns(): { account: string; contacts: any[] }[] {
    const groups: { [key: string]: any[] } = {};
    this.filteredContacts.forEach(c => {
      const key = (c.accountName && c.accountName.trim()) || 'No Account';
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    });
    return Object.keys(groups).sort().map(account => ({ account, contacts: groups[account] }));
  }
  // ── Constructor ─────────────
  private allAccounts: { id: string; name: string }[] = [];

  private crmUsers = inject(CrmUsersService);
  private usersSub?: Subscription;

  constructor(
    private router: Router,
    private messageService: MessageService,
    private crmData: CrmDataService,
    private contactService: ContactService,
    private accountsService: AccountsService,
    listViewService: ListViewService,
  ) {
    this.views = new ListViewController(listViewService, 'contact', messageService, {
      readFilters: () => ({
        searchTerm: this.searchTerm || '', filterAccountId: this.filterAccountId || '',
        filterOwner: this.filterOwner, filterTitle: this.filterTitle || '', statusFilter: this.statusFilter,
        // The built-in view it was made from, so "Copy of My Contacts" keeps showing the user's contacts.
        listView: this.activeListView,
      }),
      applyFilters: f => this.applySavedFilters(f),
      readLayout: () => ({ columns: this.columns.keys(), sort: this.sortField ? { field: this.sortField, direction: this.sortDirection } : null }),
      applyLayout: layout => {
        this.columns.apply(layout.columns);
        this.sortField = layout.sort?.field ?? '';
        this.sortDirection = layout.sort?.direction ?? 'asc';
      },
      selected: view => { this.selectedViewLabel = view.name; },
      openBuiltIn: name => {
        const view = this.listViews.find(v => v.value === name);
        if (view) { this.onViewChange(view); }
      },
    });
  }

  /** Puts a saved view's filters back on the page and reads the contacts they match. */
  private applySavedFilters(f: Record<string, unknown>): void {
    this.searchTerm = typeof f['searchTerm'] === 'string' ? f['searchTerm'] : '';
    this.filterAccountId = typeof f['filterAccountId'] === 'string' && f['filterAccountId'] ? f['filterAccountId'] : null;
    this.filterOwner = typeof f['filterOwner'] === 'string' ? f['filterOwner'] : null;
    this.filterTitle = typeof f['filterTitle'] === 'string' ? f['filterTitle'] : '';
    // Views saved before the quick filter: "show inactive" meant every status.
    const saved = f['statusFilter'];
    this.statusFilter = this.statusFilterOptions.some(o => o.value === saved) ? saved as ContactStatusFilter
      : f['showLeftCompany'] === true ? 'All' : 'Active';
    // A view saved before the built-in views filtered kept none: it shows what its own filters match.
    this.activeListView = this.listViews.find(v => v.value === f['listView'])?.value ?? 'all-contacts';
    this.currentPage = 1;
    this.loadContactsFromApi();
  }

  /** Saved list views (CRMListViews) next to the built-in ones. */
  readonly views: ListViewController;

  // Moved to ContactService so the CRM home page's New Contact form builds the identical
  // request. The account lookup this page already holds is what it needs from here.
  private toContactDto(c: any): ContactDto {
    return this.contactService.toContactDto(c, this.allAccounts);
  }

  private fromContactDto(dto: any): any {
    // A page can return the account as a lookup ({ id, text }); toView reads the plain id, and splits
    // the server's FullName for the two name fields as the server splits it.
    const view = this.contactService.toView(dto);
    const accountId = view.accountId;
    const account = this.allAccounts.find(a => a.id === accountId);
    return {
      // The account's name as the gateway resolved it for the page ($names), else as known here.
      id: dto.id,
      // code, phoneExtension, fax, mobile and position are all sent by toContactDto.
      // Not reading them back here meant every edit round-tripped them as undefined
      // and blanked them server-side — the same bug c163b91 fixed for leads.
      code: dto.code,
      firstName: view.firstName,
      lastName: view.lastName,
      accountName: account?.name || dto.$names?.account || '',
      accountId,
      phone: dto.phone,
      phoneExtension: dto.phoneExtension,
      fax: dto.fax,
      mobile: dto.mobile,
      position: dto.position,
      email: dto.email,
      title: dto.title || dto.position,
      department: dto.department || '',
      reportsTo: dto.reportsTo || '',
      reportsToId: dto.reportsToId || null,
      reportsToName: dto.reportsToName || '',
      mailingStreet: dto.mailingStreet || '',
      mailingCity: dto.mailingCity || '',
      mailingState: dto.mailingState || '',
      mailingZip: dto.mailingZip || '',
      mailingCountry: dto.mailingCountry || '',
      ...contactStatusFields(dto),
      // The owner's user id (ContactResponse.Owner), shown as a name.
      ownerId: view.owner || null,
      owner: userDisplayName(view.owner),
      // When it was created (the server's), never "now": a list ordered by it came out in no order.
      createdDate: serverTimestamp(dto.createdAt) ?? dto.createdDate ?? null,
    };
  }

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    name: 'FullName', email: 'Email', phone: 'Phone', title: 'Title', accountName: 'AccountId', owner: 'Owner',
    status: 'Status', lastModified: 'LastModified', createdDate: 'CreatedAt', mobile: 'Mobile', department: 'Department',
  };

  /** One page of contacts from the server: the search, status, filters and sort applied there. */
  loadContactsFromApi(): void {
    const filters = withListView({
      Status: this.statusFilter === 'All' ? null : this.statusFilter,
      AccountId: this.filterAccountId,
      Owner: this.filterOwner,
      Title: this.filterTitle?.trim() ? { value: this.filterTitle.trim(), op: 'like' as const } : null,
    }, this.listViewFilters());
    const sort = this.sortField ? { field: ContactsListComponent.SORT_FIELDS[this.sortField] ?? (this.sortField.charAt(0).toUpperCase() + this.sortField.slice(1)), dir: this.sortDirection } : null;
    this.pageApi.page('Contacts', this.currentPage, this.pageSize, { search: this.searchTerm, filters, sort }).subscribe({
      next: (page) => {
        this.contacts = page.items.map((d: any) => this.fromContactDto(d));
        this.totalContacts = page.total;
        this.applyAllFilters();
        this.rowLabels.load(this.contacts.map(c => c.id));
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Contacts not loaded', detail: extractApiErrorMessage(err, 'Failed to load contacts from server.'), life: 6000 });
      }
    });
  }
  private readonly namePattern = /^[\p{L}\p{N}\s.\-'&,]*$/u;
  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;

  contactSubmitted: boolean = false;

  get isContactEmailValid(): boolean {
    if (!this.newContact.email) return true;
    return this.emailPattern.test(this.newContact.email.trim());
  }

  get isContactPhoneValid(): boolean {
    if (!this.newContact.phone) return true;
    return this.phonePattern.test(this.newContact.phone.trim());
  }
  get isContactMobileValid(): boolean {
    if (!this.newContact.mobile) return true;
    return this.phonePattern.test(this.newContact.mobile.trim());
  }

  get isContactFirstNameValid(): boolean {
    if (!this.newContact.firstName) return true;
    return this.namePattern.test(this.newContact.firstName) && this.newContact.firstName.length <= 40;
  }

  get isContactLastNameValid(): boolean {
    if (!this.newContact.lastName) return true;
    return this.namePattern.test(this.newContact.lastName) && this.newContact.lastName.length <= 40;
  }

  get isContactAccountNameValid(): boolean {
    if (!this.newContact.accountName) return true;
    return this.namePattern.test(this.newContact.accountName) && this.newContact.accountName.length <= 100;
  }

  get isContactTitleValid(): boolean {
    if (!this.newContact.title) return true;
    return this.newContact.title.length <= 100;
  }

  /** Every contact belongs to an account: the server refuses one without it. */
  get isContactAccountPicked(): boolean {
    return typeof this.newContact.accountId === 'string' && GUID_PATTERN.test(this.newContact.accountId);
  }

  /** The account picker set the id; the name follows it, for the list and the duplicate check. */
  onContactAccountChange(accountId: string | null): void {
    this.newContact.accountId = accountId || null;
    this.newContact.accountName = this.allAccounts.find(a => a.id === accountId)?.name || '';
    this.refreshReportsToOptions();
  }

  /** The account picker (a server search) chose an account: its id and name, for the list and the duplicate check. */
  onContactAccountPicked(account: PickedRecord | null): void {
    this.newContact.accountId = account?.id || null;
    this.newContact.accountName = account?.text || '';
    this.refreshReportsToOptions();
  }

  /** The Reports To choices for the form's account; a manager of another account no longer is one. */
  refreshReportsToOptions(): void {
    this.reportsToOptions = reportsToChoices(this.contacts, this.newContact?.id || '', this.newContact?.accountId || null);
    if (this.newContact?.reportsToId && !this.reportsToOptions.some(o => o.id === this.newContact.reportsToId)) {
      this.newContact.reportsToId = null;
    }
  }

  /**
   * reportsToId to send: on a create the one picked; on an edit only a change, the empty Guid
   * removing the one the contact had (UpdateContact keeps it when none is sent).
   */
  private reportsToChange(row: any, before: string | null | undefined, isEdit: boolean): { reportsToId?: string } {
    const now = row?.reportsToId || null;
    if (!isEdit) { return now ? { reportsToId: now } : {}; }
    if (now === (before || null)) { return {}; }
    return { reportsToId: now || '00000000-0000-0000-0000-000000000000' };
  }

  readonly phoneOrEmailHint = PHONE_OR_EMAIL_HINT;
  /** Department is asked for once the gateway takes it on a new contact; until then it would be dropped. */
  readonly departmentOnServer = contractDeclares('POST Contacts', 'department');
  readonly phoneOrEmailMessage = PHONE_OR_EMAIL_MESSAGE;

  /** A contact needs a way to reach them: a phone or an email, either one. */
  get hasContactPhoneOrEmail(): boolean {
    return hasPhoneOrEmail(this.newContact.phone, this.newContact.email);
  }

  get isContactFormValid(): boolean {
    // Exactly what the legend at the form's top names: Last Name, Account, and a Phone or an Email.
    return !!this.newContact.lastName?.trim() &&
      this.isContactAccountPicked &&
      this.hasContactPhoneOrEmail &&
      this.isContactPhoneValid &&
      this.isContactMobileValid &&
      this.isContactEmailValid &&
      this.isContactFirstNameValid &&
      this.isContactLastNameValid &&
      this.isContactAccountNameValid;
  }

  // ── Multiple contact people under one Account (create mode only) ───────────
  // Row 1 stays `newContact` (reuses all the validity getters above unchanged,
  // and is also what Edit mode uses — untouched). Rows 2+ live here.
  extraContacts: { firstName: string; lastName: string; title: string; phone: string; email: string }[] = [];

  private blankContactPerson() {
    return { firstName: '', lastName: '', title: '', phone: '', email: '' };
  }

  addAnotherContactPerson(): void {
    this.extraContacts.push(this.blankContactPerson());
  }

  removeContactPerson(index: number): void {
    this.extraContacts.splice(index, 1);
  }

  isExtraContactValid(row: { firstName: string; lastName: string; title: string; phone: string; email: string }): boolean {
    const nameOk = (v: string) => !v || (this.namePattern.test(v) && v.length <= 40);
    return !!row.lastName?.trim() && hasPhoneOrEmail(row.phone, row.email) &&
      nameOk(row.firstName) && nameOk(row.lastName) &&
      (!row.phone?.trim() || this.phonePattern.test(row.phone.trim())) &&
      (!row.email || this.emailPattern.test(row.email.trim()));
  }

  get isMultiContactFormValid(): boolean {
    return this.isContactFormValid && this.extraContacts.every(r => this.isExtraContactValid(r));
  }

  private accountsSub!: Subscription;

  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private recordChangesSub?: Subscription;

  ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.CONTACTS).then(a => this.access = a);
    // A contact, or an account named in the list, changed on another page or tab: read the server again.
    this.recordChangesSub = this.recordChanges.watch(['Contacts', 'Accounts']).subscribe(() => this.loadContactsFromApi());
    // The page comes with its accounts' names ($names): no read of every account first.
    this.loadContactsFromApi();
    this.crmUsers.users().subscribe(users => {
      this.ownerFilterOptions = users.map(u => ({ label: u.name, value: u.id }));
    });
    // Owners are user ids on the server; their names come with the users list (HR's employees),
    // which may arrive after the contacts: the names are filled in then.
    this.usersSub = this.crmUsers.users().subscribe(() => {
      this.contacts = this.contacts.map(c => c.ownerId ? { ...c, owner: userDisplayName(c.ownerId) } : c);
    });

    this.initMenus();
    this.initDisplayModes();
    this.initExportOptions();
    this.loadCountries();
  }

  ngOnDestroy(): void {
    this.rowLabels.dispose();
    this.accountsSub?.unsubscribe();
    this.recordChangesSub?.unsubscribe();
    this.usersSub?.unsubscribe();
    this.views.destroy();
  }
  //  ── Menus ─────────────────────────────────────────────────────────────────
  initMenus(): void {
    this.rowActions = [
      ...this.rowMenuItems(),
    ];
    this.importOptions = [{ label: 'Import Contacts', icon: 'pi pi-upload', command: () => this.displayImportWizard = true }];
    this.settingActions = [
      {
        label: 'New', icon: 'pi pi-plus', command: () => {
          this.dialogHeader = 'New List View'; this.isRenameMode = false; this.isCloneMode = false;
          this.listName = '';
          this.displayNewListDialog = true;
        }
      },
      {
        label: 'Rename', icon: 'pi pi-pencil', command: () => {
          if (!this.views.canRename(this.selectedViewLabel)) { return; }
          this.dialogHeader = 'Rename List View'; this.isRenameMode = true; this.isCloneMode = false;
          this.listName = this.selectedViewLabel;
          this.displayNewListDialog = true;
        }
      },
      {
        label: 'Clone', icon: 'pi pi-copy', command: () => {
          this.dialogHeader = 'Clone List View'; this.isCloneMode = true; this.isRenameMode = false;
          this.listName = 'Copy of ' + this.selectedViewLabel;
          this.displayNewListDialog = true;
        }
      },
      { label: 'Save Filters, Columns & Sort', icon: 'pi pi-save', command: () => this.views.saveFilters() },
      { label: 'Sharing Settings', icon: 'pi pi-share-alt', command: () => this.openSharingDialog() },
      { label: 'Select Fields to Display', icon: 'pi pi-list', command: () => this.displayFieldsDialog = true },
      { separator: true },
      { label: 'Delete', icon: 'pi pi-trash', command: () => this.deleteCurrentListView() },
    ];
  }

  initDisplayModes(): void {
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

  // ── Search / filter ───────────────────────────────────────────────────────
  /** Searches on the server once typing pauses. */
  onSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.currentPage = 1; this.loadContactsFromApi(); }, 300);
  }

  refreshList(): void {
    this.searchTerm = '';
    this.currentPage = 1;
    this.loadContactsFromApi();
  }
  sortBy(field: string): void {
    if (this.sortField === field) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = field;
      this.sortDirection = 'asc';
    }
    this.currentPage = 1;
    this.loadContactsFromApi();
  }

  getSortIcon(field: string): string {
    if (this.sortField !== field) return 'pi pi-chevron-down small';
    return this.sortDirection === 'asc' ? 'pi pi-arrow-up small text-primary' : 'pi pi-arrow-down small text-primary';
  }
  /** The server already sent just this page. */
  get paginatedContacts(): any[] {
    return this.filteredContacts;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalContacts / this.pageSize));
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.loadContactsFromApi();
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.loadContactsFromApi();
  }
  get activeFilterCount(): number {
    let count = 0;
    if (this.filterAccountId) count++;
    if (this.filterOwner) count++;
    if (this.filterTitle?.trim()) count++;
    return count;
  }

  openFilters(): void {
    this.displayFilterDialog = true;
  }

  applyFilters(): void {
    this.displayFilterDialog = false;
    this.currentPage = 1;
    this.loadContactsFromApi();
  }

  clearFilters(): void {
    this.filterAccountName = '';
    this.filterAccountId = null;
    this.filterOwner = null;
    this.filterTitle = '';
    this.currentPage = 1;
    this.loadContactsFromApi();
  }
  openBulkDelete(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one contact first.'
      });
      return;
    }
    this.selectedContactsCount = this.getSelectedIds().length;
    this.displayBulkDeleteDialog = true;
  }

  confirmBulkDelete(): void {
    const ids = this.getSelectedIds();
    if (ids.length === 0) return;

    Promise.all(ids.map(id => firstValueFrom(this.contactService.deleteDataContact(id)))).then(() => {
      this.messageService.add({
        severity: 'success', summary: 'Contacts Deleted',
        detail: `${ids.length} contact${ids.length > 1 ? 's' : ''} deleted successfully.`,
        life: 4000
      });
      this.loadContactsFromApi();
    }).catch((err: any) => {
      this.messageService.add({ severity: 'error', summary: 'Not deleted', detail: extractApiErrorMessage(err, 'Failed to delete one or more contacts.'), life: 6000 });
      this.loadContactsFromApi();
    });

    this.filteredContacts.forEach(c => c.selected = false);
    this.allSelected = false;
    this.displayBulkDeleteDialog = false;
  }
  onViewChange(view: any): void {
    this.selectedViewLabel = view.label;
    // A saved view's filters go with it: "All Contacts" is every contact, not what that view kept.
    const leavingSavedView = !!this.views.selected;
    this.views.clearSelection();
    if (leavingSavedView) { this.applySavedFilters({ listView: view.value }); return; }
    this.activeListView = view.value;
    this.currentPage = 1;
    this.loadContactsFromApi();
  }
  onSavedViewChange(view: SavedListView): void { this.selectedViewLabel = view.name; this.views.select(view); }
  switchView(view: string, icon: string): void { this.currentView = view; this.viewIcon = icon; }

  // ── CRUD ──────────────────────────────────────────────────────────────────
  openNewContact(): void {
    this.isEditMode = false;
    this.resetForm();
    this.refreshReportsToOptions();
    this.displayNewContactDialog = true;
  }
  saveContact(isSaveAndNew: boolean = false) {
    this.contactSubmitted = true;

    if (this.isEditMode) {
      this.saveSingleContact(isSaveAndNew);
      return;
    }

    if (!this.isMultiContactFormValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: this.hasContactPhoneOrEmail && this.extraContacts.every(r => hasPhoneOrEmail(r.phone, r.email))
          ? 'Please fill Last Name and Account for every contact person, and check the format of Email/Phone/Names.'
          : PHONE_OR_EMAIL_MESSAGE,
        life: 5000
      });
      return;
    }

    const duplicate = this.findDuplicateContact(this.newContact);
    if (duplicate) {
      this.highlightDuplicateContact(this.newContact, duplicate);
      return;
    }

    // All rows share the one Account picked at the top of the form.
    const rows = [this.newContact, ...this.extraContacts.map(r => ({ ...r, accountId: this.newContact.accountId, accountName: this.newContact.accountName }))];
    // Reports To is the main row's; the extra rows are other people.
    const creates$ = rows.map((row, i) => this.contactService.add({
      ...this.toContactDto(row), ...(i === 0 ? this.reportsToChange(row, null, false) : {}),
    }));

    forkJoin(creates$).subscribe({
      next: (results: any[]) => {
        // The new contacts are the first rows straight away, in the order they were entered.
        const created = results
          .map((res, i) => res?.data?.id ? this.fromContactDto({ ...this.toContactDto(rows[i]), ...res.data }) : null)
          .filter((c): c is any => !!c);
        if (created.length) {
          this.contacts = created.reduceRight((list, contact) => prependRecord(list, contact), this.contacts);
          this.applyAllFilters();
        }
        this.loadContactsFromApi();
        this.messageService.add({
          severity: 'success', summary: 'Contacts Added',
          detail: rows.length > 1
            ? `${rows.length} contacts added to ${this.newContact.accountName || 'the account'}.`
            : `${this.newContact.firstName} ${this.newContact.lastName} added.`,
          life: 4000
        });
        if (isSaveAndNew) {
          this.resetForm();
        } else {
          this.displayNewContactDialog = false;
          this.resetForm();
        }
      },
      error: (error: any) => {
        this.messageService.add({
          severity: 'error', summary: 'Error',
          detail: extractApiErrorMessage(error, 'Failed to save one or more contacts.')
        });
      }
    });
  }

  private saveSingleContact(isSaveAndNew: boolean): void {
    if (!this.isContactFormValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: this.hasContactPhoneOrEmail
          ? 'Please fill Last Name and Account, and check the format of Email/Phone/Names.'
          : PHONE_OR_EMAIL_MESSAGE,
        life: 5000
      });
      return;
    }

    const duplicate = this.findDuplicateContact(this.newContact);
    if (duplicate) {
      this.highlightDuplicateContact(this.newContact, duplicate);
      return;
    }

    const dto = { ...this.toContactDto(this.newContact), ...this.reportsToChange(this.newContact, this.selectedContact?.reportsToId, true) };
    this.contactService.edit(this.newContact.id, dto).subscribe({
      next: () => {
        this.loadContactsFromApi();
        if (isSaveAndNew) {
          this.resetForm();
          this.isEditMode = false;
        } else {
          this.displayNewContactDialog = false;
          this.resetForm();
          this.isEditMode = false;
        }
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to save contact.') });
      }
    });
  }
  findDuplicateContact(contact: any): any | null {
    const phone = (contact.phone || '').replace(/\s+/g, '').trim();
    const account = (contact.accountName || '').toLowerCase().trim();
    const email = (contact.email || '').toLowerCase().trim();
    const fullName = `${(contact.firstName || '').toLowerCase().trim()} ${(contact.lastName || '').toLowerCase().trim()}`.trim();

    return this.contacts.find(existing => {
      if (this.isEditMode && this.selectedContact && existing.id === this.selectedContact.id) {
        return false;
      }

      const existingPhone = (existing.phone || '').replace(/\s+/g, '').trim();
      const existingAccount = (existing.accountName || '').toLowerCase().trim();
      const existingEmail = (existing.email || '').toLowerCase().trim();
      const existingFullName = `${(existing.firstName || '').toLowerCase().trim()} ${(existing.lastName || '').toLowerCase().trim()}`.trim();

      // Phone و Email لوحدهم كافيين للتكرار لأنهم فريدين للشخص نفسه.
      const phoneMatch = !!phone && phone === existingPhone;
      const emailMatch = !!email && email === existingEmail;

      // الاسم الكامل مش كافي لوحده (ممكن يبقى فيه ناس بنفس الاسم في شركات مختلفة)،
      // فبنشترط تطابق الاسم الكامل + نفس الشركة مع بعض عشان يبقى تكرار حقيقي.
      const nameAndAccountMatch = !!fullName && !!account &&
        fullName === existingFullName && account === existingAccount;

      return phoneMatch || emailMatch || nameAndAccountMatch;
    }) || null;
  }

  highlightDuplicateContact(contact: any, duplicate: any): void {
    const matchedOn: string[] = [];

    const phone = (contact.phone || '').replace(/\s+/g, '').trim();
    const account = (contact.accountName || '').toLowerCase().trim();
    const email = (contact.email || '').toLowerCase().trim();
    const fullName = `${(contact.firstName || '').toLowerCase().trim()} ${(contact.lastName || '').toLowerCase().trim()}`.trim();

    if (phone && (duplicate.phone || '').replace(/\s+/g, '').trim() === phone) matchedOn.push('Phone');
    if (email && (duplicate.email || '').toLowerCase().trim() === email) matchedOn.push('Email');
    const duplicateFullName = `${(duplicate.firstName || '').toLowerCase().trim()} ${(duplicate.lastName || '').toLowerCase().trim()}`.trim();
    if (fullName && account && duplicateFullName === fullName &&
      (duplicate.accountName || '').toLowerCase().trim() === account) {
      matchedOn.push('Name + Account');
    }

    this.messageService.add({
      severity: 'error',
      summary: 'Duplicate Contact Found',
      detail: `Already registered — matched on ${matchedOn.join(' / ')}: "${duplicate.firstName} ${duplicate.lastName}" (${duplicate.accountName || '—'}). Check the highlighted row in the list.`,
      life: 8000
    });

    this.duplicateContactId = duplicate.id;

    setTimeout(() => {
      const row = document.getElementById('contact-row-' + duplicate.id);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 300);

    setTimeout(() => {
      if (this.duplicateContactId === duplicate.id) {
        this.duplicateContactId = null;
      }
    }, 4500);
  }
  deleteContact(): void {
    if (!this.selectedContact?.id) return;
    this.contactService.deleteDataContact(this.selectedContact.id).subscribe({
      next: () => {
        this.displayDeleteDialog = false;
        this.loadContactsFromApi();
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Not deleted', detail: extractApiErrorMessage(err, 'Failed to delete contact.'), life: 6000 });
      }
    });
  }

  onEdit(contact: any): void {
    if (this.rowMenu) this.rowMenu.hide();
    this.selectedContact = contact;
    this.newContact = { ...contact };
    this.isEditMode = true;
    this.refreshReportsToOptions();
    setTimeout(() => { this.displayNewContactDialog = true; }, 50);
  }

  onDeleteRow(contact: any): void { this.selectedContact = contact; this.displayDeleteDialog = true; }
  /** From a row's menu: that row only, whatever else is ticked. */
  onChangeOwner(contact: any): void {
    if (this.rowMenu) this.rowMenu.hide();
    if (!contact) { return; }
    this.selectedContact = contact;
    this.openOwnerFor([contact]);
  }
  toggleRowMenu(event: any, contact: any): void {
    this.selectedContact = contact;
    this.rowActions = [
      ...this.rowMenuItems(),
    ];
    if (this.rowMenu) this.rowMenu.toggle(event);
  }
  resetForm(): void {
    this.contactSubmitted = false;
    this.newContact = {
      firstName: '', lastName: '', accountId: null, accountName: '',
      phone: '', mobile: '', email: '', title: '', department: '',
      mailingStreet: '', mailingCity: '', mailingState: '',
      mailingZip: '', mailingCountry: '', reportsTo: '', owner: currentUserName(),
    };
    this.extraContacts = [];
  }

  // ── Owner ─────────────────────────────────────────────────────────────────
  /** The contacts Change Owner applies to. */
  ownerTargets: OwnedRecord[] = [];

  /** From the list's button: the ticked rows. */
  openChangeOwnerDialog(): void {
    const ids = new Set(this.getSelectedIds());
    if (ids.size === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one contact first.'
      });
      return;
    }
    this.openOwnerFor(this.contacts.filter(c => ids.has(c.id)));
  }

  private openOwnerFor(contacts: any[]): void {
    this.ownerTargets = contacts.map(c => ({
      id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Contact', ownerId: c.ownerId || null,
    }));
    this.displayChangeOwner = true;
  }

  /** The rows show the new owner at once; the list reloads from the server. */
  onOwnerChanged(result: OwnerChangeResult): void {
    const moved = new Set(result.changed);
    const update = (c: any) => moved.has(c.id) ? { ...c, ownerId: result.owner.id, owner: result.owner.name } : c;
    this.contacts = this.contacts.map(update);
    this.filteredContacts = this.filteredContacts.map(update);
    this.filteredContacts.forEach(c => c.selected = false);
    this.allSelected = false;
    this.selectedContact = null;
    this.loadContactsFromApi();
  }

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
  cellValue(contact: any, key: string): string {
    return listCellText(contact?.[key]);
  }

  // ── Email ─────────────────────────────────────────────────────────────────
  /**
   * Send Email: the ticked contacts' addresses open in the user's mail app. The CRM has no way to send mail, and with
   * several contacts there is no one record to keep the email on (a contact's page records it), so that is what it says.
   */
  onEmailOpened(): void {
    this.messageService.add({ severity: 'info', summary: 'Opened in your mail app', detail: MAIL_APP_NOTE, life: 7000 });
  }


  ExportExcel(): void {
    import('xlsx').then(xlsx => {
      const data = this.filteredContacts.map(c => ({
        'Full Name': `${c.firstName} ${c.lastName}`,
        'Account Name': c.accountName,
        'Title': c.title || '—',
        'Phone': c.phone,
        'Email': c.email,
        'Owner': c.owner,
        'Status': contactStatusOf(c.status),
        'Last Modified': c.lastModified ? new Date(c.lastModified).toLocaleString() : '',
      }));
      const ws = xlsx.utils.json_to_sheet(data);
      const wb = { Sheets: { 'Contacts': ws }, SheetNames: ['Contacts'] };
      ws['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 25 }, { wch: 15 }, { wch: 14 }, { wch: 20 }];
      const buf: any = xlsx.write(wb, { bookType: 'xlsx', type: 'array' });
      saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Contacts_Export_${Date.now()}.xlsx`);
    });
  }
  ExportPdf(): void {
    try {
      const doc = new jsPDF('p', 'pt', 'a4');
      doc.setFontSize(18);
      doc.setTextColor(1, 118, 211);
      doc.text('Contacts Management Report', 40, 40);
      autoTable(doc, {
        head: [['Full Name', 'Account Name', 'Title', 'Phone', 'Email', 'Owner', 'Status']],
        body: this.filteredContacts.map(c => [
          `${c.firstName} ${c.lastName}`,
          c.accountName,
          c.title || '—',
          c.phone,
          c.email,
          c.owner,
          contactStatusOf(c.status),
        ]),
        startY: 70, theme: 'grid',
        styles: { fontSize: 8 },
        headStyles: { fillColor: [1, 118, 211] },
        alternateRowStyles: { fillColor: [245, 247, 249] },
      });
      doc.save(`Contacts_Report_${Date.now()}.pdf`);
    } catch (error) {
      console.error('PDF Generation Error:', error);
    }
  }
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
      reader.onload = (e: any) => {
        this._processCSV(e.target.result);
      };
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

  private _processCSV(text: string): void {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));

    const autoMap: Record<string, string> = {
      'first name': 'firstName', 'firstname': 'firstName',
      'last name': 'lastName', 'lastname': 'lastName',
      'email': 'email', 'email address': 'email',
      'phone': 'phone', 'mobile': 'phone',
      'account': 'accountName', 'account name': 'accountName',
      'title': 'title', 'job title': 'title',
      'mailing street': 'mailingStreet', 'street': 'mailingStreet',
      'mailing city': 'mailingCity', 'city': 'mailingCity',
      'mailing country': 'mailingCountry', 'country': 'mailingCountry', 'full name': 'fullName', 'name': 'fullName',
      'customer name': 'fullName',
    };

    this.csvHeaders = headers;
    this.fieldMappings = headers.map(h => ({
      csvColumn: h,
      mappedTo: autoMap[h.toLowerCase()] ?? '',
    }));

    this.importedContactsPreview = lines.slice(1).map(line => {
      const cols = line.split(',').map(c => c.trim().replace(/"/g, ''));
      const obj: any = {};
      headers.forEach((h, i) => obj[h] = cols[i] ?? '');
      return obj;
    });
  }

  goToNextStep(): void {
    if (this.wizardStep === 1) {
      if (!this.selectedImportFile) {
        this.messageService.add({
          severity: 'warn', summary: 'No file',
          detail: 'Please select a file first.', life: 3000
        });
        return;
      }
      if (this.importedContactsPreview.length === 0) {
        this.messageService.add({
          severity: 'warn', summary: 'File not ready',
          detail: 'Please wait for file to load.', life: 3000
        });
        return;
      }
    }
    if (this.wizardStep < 3) { this.wizardStep++; return; }
    this._finishImport();
  }

  private _finishImport(): void {
    let imported = 0;
    let duplicates = 0;
    let skipped = 0;

    this.importedContactsPreview.forEach(row => {
      const contact: any = {};
      this.fieldMappings.forEach(m => {
        if (m.mappedTo && row[m.csvColumn] !== undefined)
          contact[m.mappedTo] = row[m.csvColumn];
      });

      if (!contact.lastName && contact.fullName) {
        const parts = contact.fullName.trim().split(' ');
        contact.firstName = parts.slice(0, -1).join(' ');
        contact.lastName = parts[parts.length - 1];
      }

      if (!contact.lastName?.trim()) {
        skipped++;
        return;
      }

      const isDuplicate = this.contacts.some(existing => {
        const emailMatch = contact.email && existing.email &&
          contact.email.toLowerCase().trim() === existing.email.toLowerCase().trim();
        const phoneMatch = contact.phone && existing.phone &&
          contact.phone.replace(/\s/g, '') === existing.phone.replace(/\s/g, '');
        const nameMatch = contact.firstName && contact.lastName &&
          existing.firstName && existing.lastName &&
          contact.firstName.toLowerCase().trim() === existing.firstName.toLowerCase().trim() &&
          contact.lastName.toLowerCase().trim() === existing.lastName.toLowerCase().trim();
        return emailMatch || phoneMatch || nameMatch;
      });

      if (isDuplicate) { duplicates++; return; }

      this.contactService.add(this.toContactDto({
        firstName: contact.firstName ?? '',
        lastName: contact.lastName ?? '',
        accountName: contact.accountName ?? '',
        phone: contact.phone ?? '',
        email: contact.email ?? '',
        title: contact.title ?? '',
      })).subscribe({
        error: () => {
          this.messageService.add({ severity: 'error', summary: 'Import Error', detail: `Failed to import "${contact.firstName} ${contact.lastName}".` });
        }
      });
      imported++;
    });

    this.loadContactsFromApi();
    this.displayWizard = false;
    this.displayImportDialog = false;
    this.importedContactsPreview = [];
    this.fieldMappings = [];
    this.wizardStep = 1;
    this.selectedImportFile = null;

    if (duplicates > 0 && imported > 0) {
      this.messageService.add({
        severity: 'success',
        summary: `✅ ${imported} Imported, ${duplicates} Skipped`,
        detail: `${imported} contact${imported > 1 ? 's' : ''} added. ${duplicates} duplicate${duplicates > 1 ? 's' : ''} skipped.`,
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
        detail: `${imported} contact${imported > 1 ? 's' : ''} imported.`, life: 4000
      });
    }
  }
  getSelectedIds(): string[] {
    return this.filteredContacts.filter(c => c.selected).map(c => c.id);
  }

  /** The selected contacts' emails: who the Send Email, Outlook and Teams actions reach. */
  get selectedEmails(): string[] {
    return this.filteredContacts.filter(c => c.selected).map(c => c.email);
  }
  get isContactTitleValid2(): boolean {
    if (!this.newContact.title) return true;
    return this.newContact.title.length <= 100;
  }
  get isContactMailingStreetValid(): boolean {
    if (!this.newContact.mailingStreet) return true;
    return this.newContact.mailingStreet.length <= 150;
  }
  get isContactMailingCityValid(): boolean {
    if (!this.newContact.mailingCity) return true;
    return this.namePattern.test(this.newContact.mailingCity) && this.newContact.mailingCity.length <= 50;
  }
  get isContactMailingStateValid(): boolean {
    if (!this.newContact.mailingState) return true;
    return this.namePattern.test(this.newContact.mailingState) && this.newContact.mailingState.length <= 50;
  }
  get isContactMailingZipValid(): boolean {
    if (!this.newContact.mailingZip) return true;
    return /^[0-9A-Za-z\-\s]{3,10}$/.test(this.newContact.mailingZip.trim());
  }
  openAssignLabel(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one contact first.'
      });
      return;
    }
    this.showAssignLabelModal = true;
  }

  onLabelsSaved(event: LabelsSaved): void {
    this.messageService.add(labelsSavedToast(event));
    this.filteredContacts.forEach(c => c.selected = false);
    this.allSelected = false;
    this.rowLabels.reload();
  }

  toggleSelectAllContacts(): void {
    this.filteredContacts.forEach(c => c.selected = this.allSelected);
  }

  onRowCheckboxChange(): void {
    this.allSelected = this.filteredContacts.length > 0 && this.filteredContacts.every(c => c.selected);
  }

  getDuplicateCount(): number {
    return this.importedContactsPreview.filter(row => {
      const mapped: any = {};
      this.fieldMappings.forEach(m => { if (m.mappedTo) mapped[m.mappedTo] = row[m.csvColumn]; });
      return this.contacts.some(existing => {
        const emailMatch = mapped.email && existing.email &&
          mapped.email.toLowerCase().trim() === existing.email.toLowerCase().trim();
        const phoneMatch = mapped.phone && existing.phone &&
          mapped.phone.replace(/\s/g, '') === existing.phone.replace(/\s/g, '');
        const nameMatch = mapped.firstName && mapped.lastName &&
          existing.firstName && existing.lastName &&
          mapped.firstName.toLowerCase().trim() === existing.firstName.toLowerCase().trim() &&
          mapped.lastName.toLowerCase().trim() === existing.lastName.toLowerCase().trim();
        return emailMatch || phoneMatch || nameMatch;
      });
    }).length;
  }
  goToPreviousStep(): void { if (this.wizardStep > 1) this.wizardStep--; }

  openNewCampaign(): void { this.showCampaignResults = false; this.resetCampaignForm(); this.displayNewCampaign = true; }


  /** The contacts Add to Campaign applies to: the ticked rows, or the one row whose menu opened it. */
  campaignTargets: CampaignTargetRecord[] = [];

  /** From the list's button: the ticked rows. */
  openAddCampaignDialog(): void {
    const ids = new Set(this.getSelectedIds());
    if (ids.size === 0) {
      this.messageService.add({ severity: 'warn', summary: 'No records selected', detail: 'Please select at least one contact first.' });
      return;
    }
    this.openAddCampaignFor(this.contacts.filter(c => ids.has(c.id)));
  }

  /** From a row's menu: that row only, whatever else is ticked. */
  onAddToCampaign(contact: any): void {
    if (this.rowMenu) { this.rowMenu.hide(); }
    if (contact) { this.openAddCampaignFor([contact]); }
  }

  private openAddCampaignFor(contacts: any[]): void {
    this.campaignTargets = contacts.map(c => ({ id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Contact' }));
    this.displayAddCampaign = true;
  }

  /** The members are on the server now; the ticks are cleared once it is done. */
  onAddedToCampaign(result: AddToCampaignResult): void {
    if (result.failed.length) { return; }
    this.filteredContacts.forEach(c => c.selected = false);
    this.allSelected = false;
    this.campaignTargets = [];
  }

    resetCampaignForm(): void {

    this.newCampaign = {
      name: '', status: '', type: '', parentCampaign: '', description: '',
      startDate: null, endDate: null, numSent: null,
      expectedResponse: null, expectedRevenue: null, budgetedCost: null, actualCost: null,
    };
  }


  navigateTo(stage: string): void {
    const path = stage.toLowerCase().replace(/\s+/g, '');
    const base = '/crm/leads/';

    switch (path) {
      case 'leads': this.router.navigateByUrl(base + 'list'); break;
      case 'contacts': this.router.navigateByUrl(base + 'contact-list'); break;
      case 'accounts': this.router.navigateByUrl(base + 'accounts'); break;
      case 'opportunities': this.router.navigateByUrl(base + 'opportunities-list'); break;
      default: break;
    }
  }
  // ── Countries ─────────────────────────────────────────────────────────────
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