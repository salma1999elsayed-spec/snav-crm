import { defaultCloseDate, parseLocalDate, toLocalDateString } from '../../shared/local-date.util';
import { CrmPageApi, ServerFilter, ServerPageQuery, withListView } from '../../shared/server-paging';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { MAIL_APP_NOTE } from '../../shared/communication/communication-links';
import { LeadPipelineHoverDirective, LeadStatusPopoverComponent } from '../lead-status-pipeline/lead-status-pipeline.component';
import { prependRecord } from '../../shared/newest-first.util';
import { DataImportWizardModule } from '../../shared/data-import-wizard/data-import-wizard.module';
import { LEAD_IMPORT_SCHEMA, ImportResult, ImportAction, ImportRowMatch } from '../../shared/data-import-wizard/import-schema';
import { Component, OnInit, ViewChild, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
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
import { LazyLoadEvent, MenuItem, MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { saveAs } from 'file-saver';
import { RouterModule } from '@angular/router';
import { CrmDataService } from '../crm-data.service';
import { ChangeDetectorRef } from '@angular/core';
import { Subscription, firstValueFrom, forkJoin, Observable, catchError, map, of, switchMap, throwError } from 'rxjs';
import { CrmRecordChangesService } from '../../api/crm-record-changes.service';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedToast } from '../../../../shared/assign-label-dialog/assign-label-dialog.component';
import { LabelApiService, ListRowLabels } from '../../../../shared/assign-label-dialog/label-api.service';
import { CrmLabelPillsComponent } from '../../../../shared/assign-label-dialog/label-pills.component';
import {
  LeadConversionResult, LeadsService, LeadStatusOutcome, cleanOpportunityName, conversionCreated, conversionDataFromLead, defaultOpportunityName,
  NO_OPPORTUNITY_LABEL, reuseCreatedRecords,
} from '../leads.service';
import { DEFAULT_OPPORTUNITY_STAGE, stageProbability } from '../../opportunities/opportunity-stage.util';
import {
  isLeadConverted, isLeadUnqualified, leadStatusLabel, leadStatusPhase, missingAdvancedFields, selectableLeadStatuses,
} from '../lead-status-workflow';
import { AccountsService, extractApiErrorMessage, replyLost } from '../../accounts/accounts.service';
import { ConvertAccountChoice, DUPLICATE_CHECK_WARNING, accountChoiceFromDto, accountNameKey, accountPlace, duplicateAccountError, matchingAccountsFor, websiteKey } from '../lead-account-match';
import { ConvertAccountMatchesComponent } from '../convert-account-matches/convert-account-matches.component';
import { CampaignTargetRecord, CrmAddToCampaignDialogComponent } from '../../shared/campaigns/crm-add-to-campaign-dialog.component';
import { AddToCampaignResult } from '../../campaigns/campaign.service';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { describeApiError } from '../../api/crm-api.contract';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { ListViewController } from '../../shared/list-view-controller';
import { ColumnLayout, ListColumn, listCellText } from '../../shared/list-columns';
import { ColumnPickerComponent } from '../../shared/column-picker/column-picker.component';
import { ListViewPinComponent } from '../../shared/column-picker/list-view-pin.component';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { LeadFormDialogComponent, LeadFormSaved } from '../lead-form-dialog/lead-form-dialog.component';
import { PHONE_OR_EMAIL_MESSAGE, hasPhoneOrEmail } from '../../contacts/contact-reachability';
import { currentUserId, isCurrentUser } from '../../shared/user-display.util';
import { CRM_PAGE_SIZE_OPTIONS } from '../../shared/list-paging';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CrmBulkActionsComponent } from '../../shared/record-actions/crm-bulk-actions.component';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';

@Component({
  selector: 'app-leads-list',
  templateUrl: './lead-list.component.html',
  styleUrls: ['./lead-list.component.scss'],
  standalone: true,
  imports: [CrmBulkActionsComponent, CrmBulkStatusDialogComponent, ConvertAccountMatchesComponent, CrmAddToCampaignDialogComponent, CrmChangeOwnerDialogComponent, CrmCommunicationActionsComponent, LeadStatusPopoverComponent, LeadPipelineHoverDirective,
    DataImportWizardModule,
    CommonModule, FormsModule, DialogModule, ButtonModule, InputTextModule,
    OverlayPanelModule, DropdownModule, TooltipModule, CheckboxModule,
    AccordionModule, MenuModule, CalendarModule, InputNumberModule,
    RadioButtonModule, TabViewModule, TableModule, PickListModule, RouterModule,
    ToastModule, AssignLabelDialogComponent, CrmLabelPillsComponent, LeadFormDialogComponent,
    ColumnPickerComponent, ListViewPinComponent,
  ],
  providers: [MessageService]
})
export class LeadsListComponent implements OnInit, OnDestroy {

  /**
   * The columns the Leads list can show (Select Fields to Display), drawn from these definitions. Name always shows;
   * the standard Leads columns show by default, and the lead's address and company details can be added. Only the
   * columns the server sorts by sort.
   */
  static readonly COLUMNS: ListColumn[] = [
    { key: 'name', label: 'Name', locked: true, default: true, sortable: true },
    { key: 'title', label: 'Title', default: true, sortable: true },
    { key: 'company', label: 'Company', default: true, sortable: true },
    { key: 'source', label: 'Lead Source', default: true, sortable: true, className: 'lead-col-source' },
    { key: 'phone', label: 'Phone', default: true, sortable: true },
    { key: 'email', label: 'Email', default: true, sortable: true },
    { key: 'status', label: 'Status', default: true, sortable: true },
    { key: 'age', label: 'Age', default: true, sortable: true },
    { key: 'owner', label: 'Owner Alias', default: true, sortable: true },
    { key: 'unread', label: 'Unread', default: true, sortable: true, className: 'text-center lead-col-unread' },
    { key: 'labels', label: 'Labels', default: true, className: 'col-labels' },
    { key: 'industry', label: 'Industry' },
    { key: 'website', label: 'Website' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State/Province' },
    { key: 'country', label: 'Country' },
    { key: 'employees', label: 'No. of Employees' },
    { key: 'annualRevenue', label: 'Annual Revenue' },
  ];

  /** The columns on screen, in order; a saved view keeps them. */
  readonly columns = new ColumnLayout(LeadsListComponent.COLUMNS);

  // ── Data Import Wizard ────────────────────────────────────────────────────
  displayImportWizard = false;
  importSchema = LEAD_IMPORT_SCHEMA;

  /**
   * Arrow property, not a method: the wizard calls this through an @Input, so it has
   * to carry its own `this`.
   */
  importCommit = (rows: any[], action: ImportAction, matches?: ImportRowMatch[]) =>
    this.leadsService.importLeads(rows, action, matches);
  importMatch = (rows: any[]) => this.leadsService.matchLeads(rows);

  onImportFinished(result: ImportResult): void {
    this.loadLeadsFromApi();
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

  trackByLeadId(index: number, lead: any): any {
    return lead?.id ?? index;
  }

  goToDetail(lead: any) {
    this.router.navigate(['/crm/leads/detail', lead.id], {
      state: { data: lead }
    });
  }
  currentPage: number = 1;
  pageSize: number = 25;
  pageSizeOptions = CRM_PAGE_SIZE_OPTIONS;
  Math = Math;
  showAssignLabelModal = false;
  allSelected = false;
  /** The labels of the leads on the page, read from the server after them. */
  readonly rowLabels = new ListRowLabels(inject(LabelApiService), 'lead',
    reason => this.messageService.add({ severity: 'warn', summary: 'Labels not loaded', detail: reason, life: 6000 }));

  selectedStatus: string = 'Leads';
  currentStage: string = 'Leads';
  @ViewChild('importMenu') importMenu!: Menu;
  @ViewChild('viewOp') viewOp!: any;
  @ViewChild('listSettings') listSettings!: Menu;
  @ViewChild('displayMenu') displayMenu!: Menu;
  @ViewChild('rowMenu') rowMenu!: Menu;
  leads: any[] = [];
  availableCampaigns: any[] = [];
  filteredLeads: any[] = [];
  csvHeaders: string[] = [];
  fieldMappings: { csvColumn: string; mappedTo: string }[] = [];
  displayBulkDeleteDialog: boolean = false;
  selectedCampaign: any = null;
  displayConvertDialog: boolean = false;
  leadToConvert: any = null;
  /** What the lead lacks of Amount and Expected Close Date: asked for in the convert dialog and saved on the lead first. */
  convertLeadMissing: { key: 'amount' | 'expectedCloseDate'; label: string }[] = [];
  /** Where a converted lead's opportunity starts, as the conversion resolves it (Qualify, 20%). */
  readonly convertStageName = DEFAULT_OPPORTUNITY_STAGE;
  readonly convertStageProbability = stageProbability(DEFAULT_OPPORTUNITY_STAGE);
  convertSubmitted: boolean = false;
  convertInProgress: boolean = false;
  readonly noOpportunityLabel = NO_OPPORTUNITY_LABEL;
  convertData: {
    accountName: string;
    contactFirstName: string;
    contactLastName: string;
    contactPhone: string;
    contactEmail: string;
    createOpportunity: boolean;
    opportunityName: string;
    opportunityAmount: number | null;
    closeDate: Date | null;
  } = {
      accountName: '', contactFirstName: '', contactLastName: '', contactPhone: '', contactEmail: '',
      createOpportunity: true, opportunityName: '', opportunityAmount: null, closeDate: null
    };
  /** The tenant's accounts, read when Convert opens, to find the ones the lead's company may already be. */
  convertAccounts: ConvertAccountChoice[] = [];
  convertAccountsLoading = false;
  /** A matching account the user chose to convert into, instead of creating one. */
  convertAccountId: string | null = null;
  /** "Create New Account" although accounts match: the user confirmed it is a different company. */
  confirmNewAccount = false;
  private readonly accountsService = inject(AccountsService);
  displayDeleteLeadDialog: boolean = false;
  layouts = [
    { id: 1, title: 'Brand Story', image: 'https://placehold.co/400x500?text=Brand+Story' },
    { id: 2, title: 'Appointment', image: 'https://placehold.co/400x500?text=Appointment' },
    { id: 3, title: 'Newsletter', image: 'https://placehold.co/400x500?text=Newsletter' }
  ];
  isDragging = false;

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;

    this.selectedImportFile = file;

    const extension = file.name.split('.').pop()?.toLowerCase();

    if (extension === 'csv') {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        this._processCSVText(e.target.result as string);
        this.cdRef.detectChanges();
      };
      reader.readAsText(file);

    } else if (extension === 'xlsx' || extension === 'xls') {
      import('xlsx').then(XLSX => {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          const workbook = XLSX.read(e.target.result, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const csvText = XLSX.utils.sheet_to_csv(firstSheet);
          this._processCSVText(csvText);
          this.cdRef.detectChanges();
        };
        reader.readAsArrayBuffer(file);
      });
    } else {
      this.messageService.add({
        severity: 'warn', summary: 'Unsupported file',
        detail: 'Please upload a CSV or Excel file.', life: 3000
      });
    }
  }
  displayNewLeadDialog: boolean = false;
  displayDeleteDialog: boolean = false;
  displayChangeOwner: boolean = false;
  /** The lead the form edits; null when it creates one. */
  editingLead: any = null;
  selectedLead: any = null;

  selectedSplitLead: any = null;
  duplicateLeadId: string | null = null;
  searchTerm: string = '';
  isEditing: boolean = false;
  rowActions: MenuItem[] = [];
  importOptions: MenuItem[] = [];
  settingActions: MenuItem[] = [];
  toggleEdit(_data?: any) {
    this.isEditing = !this.isEditing;
  }

  get filteredCampaignResults(): any[] {
    if (!this.campaignSearchTerm?.trim()) return this.availableCampaigns;
    const term = this.campaignSearchTerm.toLowerCase().trim();
    return this.availableCampaigns.filter(c => c.label.toLowerCase().includes(term));
  }

  selectCampaign(campaign: any): void {
    this.selectedCampaign = campaign;
    this.campaignSearchTerm = campaign.label;
    this.showCampaignResults = false;
  }

  /** The leads Add to Campaign applies to: the ticked rows, or the one row whose menu opened it. */
  campaignTargets: CampaignTargetRecord[] = [];

  /** From the list's button: the ticked rows. */
  openAddCampaignDialog(): void {
    const ids = new Set(this.getSelectedIds());
    if (ids.size === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one lead first.'
      });
      return;
    }
    this.openAddCampaignFor(this.filteredLeads.filter(l => ids.has(l.id)));
  }

  /** From a row's menu: that row only, whatever else is ticked. */
  onAddToCampaign(lead: any): void {
    if (this.rowMenu) { this.rowMenu.hide(); }
    if (lead) { this.openAddCampaignFor([lead]); }
  }

  private openAddCampaignFor(leads: any[]): void {
    this.campaignTargets = leads.map(l => ({ id: l.id, name: this.leadDisplayName(l), readOnly: isLeadConverted(l) }));
    this.displayAddCampaign = true;
  }

  /** The members are on the server now; the ticks are cleared once it is done. */
  onAddedToCampaign(result: AddToCampaignResult): void {
    if (result.failed.length) { return; }
    this.filteredLeads.forEach(l => l.selected = false);
    this.allSelected = false;
    this.campaignTargets = [];
  }
  /**
   * Send Email: the ticked leads' addresses open in the user's mail app. The CRM has no way to send mail, and with
   * several leads there is no one record to keep the email on (a lead's page records it), so that is what it says.
   */
  onEmailOpened(): void {
    this.messageService.add({ severity: 'info', summary: 'Opened in your mail app', detail: MAIL_APP_NOTE, life: 7000 });
  }
  @ViewChild('menu') menu!: Menu;

  selectedViewLabel: string = 'All Leads';
  currentView: string = 'table';
  viewIcon: string = 'pi pi-table';
  displayMenuItems: any[] = [];
  displayNewListDialog: boolean = false;
  displayFieldsDialog: boolean = false;
  displaySharingDialog: boolean = false;
  displayEditDialog: boolean = false;

  /** The people a lead can be assigned to, from HR (CrmUsersService). It used to be three made-up names. */
  users: CrmUser[] = [];
  /** The leads Change Owner applies to: the row it was opened from, or the ticked ones. */
  ownerTargets: OwnedRecord[] = [];
  openChangeOwnerDialog(ids: string[] = this.getSelectedIds()) {
    if (ids.length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one lead first.'
      });
      return;
    }
    const byId = new Map([...this.leads, ...this.filteredLeads].map(l => [l.id, l]));
    this.ownerTargets = ids.map(id => byId.get(id)).filter(l => !!l).map(l => ({
      id: l.id, name: this.leadDisplayName(l), ownerId: l.assignTo || null, readOnly: isLeadConverted(l),
    }));
    this.displayChangeOwner = true;
  }
  openBulkDelete(): void {
    if (this.getSelectedIds().length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one lead first.'
      });
      return;
    }
    this.selectedLeadsCount = this.getSelectedIds().length;
    this.displayBulkDeleteDialog = true;
  }

  confirmBulkDelete(): void {
    const ids = this.getSelectedIds();
    if (ids.length === 0) return;

    Promise.all(ids.map(id => firstValueFrom(this.leadsService.delete(id)))).then(() => {
      this.messageService.add({
        severity: 'success', summary: 'Leads Deleted',
        detail: `${ids.length} lead${ids.length > 1 ? 's' : ''} deleted successfully.`,
        life: 4000
      });
      this.loadLeadsFromApi();
    }).catch(() => {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete one or more leads.' });
    });

    this.filteredLeads.forEach(l => l.selected = false);
    this.allSelected = false;
    this.displayBulkDeleteDialog = false;
  }
  /**
   * The dialog changed the owners (CrmChangeOwnerDialog, the same on every page): the rows show
   * the new owner at once, and the list reloads from the server.
   */
  onOwnerChanged(result: OwnerChangeResult): void {
    const moved = new Set(result.changed);
    const update = (l: any) => moved.has(l.id) ? { ...l, assignTo: result.owner.id, owner: result.owner.name } : l;
    this.leads = this.leads.map(update);
    this.filteredLeads = this.filteredLeads.map(update);
    this.filteredLeads.forEach(l => l.selected = false);
    this.allSelected = false;
    this.ownerTargets = [];
    this.loadLeadsFromApi();
  }

  transferNotes: boolean = true;
  transferActivities: boolean = true;
  activeTab: number = 0;
  searchQuery: string = '';
  selectedLayout: any = null;
  exportOptions: MenuItem[] = [];
  displayModes: MenuItem[] = [];
  displayImportDialog: boolean = false;
  displaySettingsDialog: boolean = false;
  displayChartDialog: boolean = false;
  displayFilterDialog: boolean = false;
  updateMode: string = 'keep';
  currentDisplayMode: string = 'Table';
  selectedLeadForAction: any = null;
  listName: string = '';
  visibility: string = 'only-me';
  displayWizard: boolean = false;
  selectedImportFile: any = null;
  wizardStep: number = 1;
  selectedImportType: string = '';
  displayAddCampaign: boolean = false;
  displayNewCampaign: boolean = false;
  showCampaignResults: boolean = false;
  isCloneMode: boolean = false;
  sharingOption: string = 'private';
  dialogHeader: string = 'New List View';
  selectedLeadsCount: number = 1;
  filterStatus: string | null = null;
  filterOwner: string | null = null;
  filterCompany: string = '';
  filterAgeMin: number | null = null;
  filterAgeMax: number | null = null;

  /** Owner filter choices: every user, by id (the server keeps the owner's user id). */
  get ownerFilterOptions(): { label: string; value: string }[] {
    return this.users.map(u => ({ label: u.name, value: u.id }));
  }
  private readonly pageApi = inject(CrmPageApi);
  private searchTimer?: ReturnType<typeof setTimeout>;
  get activeFilterCount(): number {
    let count = 0;
    if (this.filterStatus) count++;
    if (this.filterOwner) count++;
    if (this.filterCompany?.trim()) count++;
    if (this.filterAgeMin !== null) count++;
    if (this.filterAgeMax !== null) count++;
    return count;
  }
  campaignSearchTerm: string = '';
  campaignSubmitted: boolean = false;
  memberStatuses = [
    { label: 'Sent', value: 'sent' },
    { label: 'Responded', value: 'responded' }
  ];
  /**
   * The Member Status the Add to Campaign dialog sends. It used to write into selectedStatus,
   * which is this page's own stage field and starts at 'Leads' — a value this dropdown does
   * not offer, so it opened blank and the two fields could overwrite each other.
   */
  selectedMemberStatus: string = 'sent';
  openNewCampaign() {
    this.displayAddCampaign = false;
    this.displayNewCampaign = true;
    this.showCampaignResults = false;
  }
  leadFields = [
    { label: 'First Name', value: 'firstName' },
    { label: 'Last Name', value: 'lastName' },
    { label: 'Email', value: 'email' },
    { label: 'Phone', value: 'phone' },
    { label: 'Company', value: 'company' },
    { label: 'Title', value: 'title' },
    { label: 'Status', value: 'status' },
    { label: 'City', value: 'city' },
    { label: 'Country', value: 'country' },
    { label: 'Industry', value: 'industry' },
    { label: 'Website', value: 'website' },
    { label: 'Description', value: 'desc' },
    { label: 'Lead Source', value: 'leadSource' },
    { label: 'Annual Revenue', value: 'annualRevenue' },
  ];
  selectDataType(type: string) {
    this.selectedImportType = type;
  }

  /**
   * Downloads a ready-to-fill CSV. The headers are spelled exactly as _processCSVText's
   * auto-mapping expects, so a file built from it maps every column without touching step 2.
   * Status and Lead Source take this tenant's own first options, which the importer then
   * resolves to ids; no value contains a comma, because the parser splits on them.
   */
  downloadSampleFile(): void {
    const status = this.leadStatusFilterOptions[0]?.value || 'New';
    const source = this.sourceOptions.find(o => o.value && o.value !== 'None')?.label || '';
    const headers = ['First Name', 'Last Name', 'Email', 'Phone', 'Company', 'Title', 'Lead Status',
      'City', 'Country', 'Industry', 'Website', 'Description', 'Lead Source', 'Annual Revenue'];
    const rows = [
      ['Sara', 'Ahmed', 'sara.ahmed@example.com', '+966501234567', 'Example Trading', 'Purchasing Manager',
        status, 'Riyadh', 'Saudi Arabia', 'Retail', 'https://example.com', 'Met at the spring expo', source, '2500000'],
      ['Omar', 'Hassan', 'omar.hassan@example.com', '+201001234567', 'Sample Industries', 'IT Director',
        status, 'Cairo', 'Egypt', 'Technology', 'https://sample.example', 'Asked for a demo', source, '800000'],
    ];
    const csv = [headers, ...rows].map(r => r.join(',')).join('\r\n');
    // BOM so Excel opens it as UTF-8.
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'leads-import-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  completeImport() {
    this.displayWizard = false;
  }
  emailAddress: string = 'engineer.salma@company.com';
  leadName: string = 'New Lead';
  private readonly namePattern = /^[\p{L}\p{N}\s.\-'&,]*$/u;
  private emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  private phonePattern = /^[0-9+\-\s()]{7,20}$/;
  isNameValid(lead: any): boolean {
    return !!(lead.firstName?.trim() && lead.lastName?.trim());
  }

  // The list renders saved records, so it shows what a lead has rather than judging it
  // against the form's rules — a lead with no title is sparse, not invalid.
  /**
   * The lead's name for the list, falling back to what the server actually returns.
   *
   * LeadResponse carries FirstName and LastName. Description is the fallback for a lead saved
   * without them: it is the field the name is saved into then (see LeadsService.toLeadDto).
   */
  leadDisplayName(lead: any): string {
    const composed = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
    const code = (lead.code || '').toString().trim();
    return lead.fullName || composed || lead.name || lead.description
      || (code ? `Lead ${code}` : '') || '-';
  }

  isTitleValid(lead: any): boolean {
    return !!lead.title?.trim();
  }


  /** The rows the table draws: the page the server sent (loadLeadsFromApi). */
  get paginatedLeads(): any[] {
    return this.filteredLeads;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
  }

  /** How many leads match on the server (the search, filters and list view), the pager's count. */
  get pagedRecordCount(): number {
    return this.totalRecords;
  }

  /** First row number shown, 1-based; 0 when there is nothing to show. */
  get pageFirstRow(): number {
    return this.totalRecords ? (this.currentPage - 1) * this.pageSize + 1 : 0;
  }

  /** Last row number shown: the page end, or the final row when the last page is short. */
  get pageLastRow(): number {
    return Math.min(this.currentPage * this.pageSize, this.totalRecords);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.currentPage) return;
    this.currentPage = page;
    this.loadLeadsFromApi();
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }
  get isConvertAccountNameValid(): boolean {
    if (!this.convertData.accountName) return true;
    return this.namePattern.test(this.convertData.accountName) && this.convertData.accountName.length <= 100;
  }
  get isConvertFirstNameValid(): boolean {
    if (!this.convertData.contactFirstName) return true;
    return this.namePattern.test(this.convertData.contactFirstName) && this.convertData.contactFirstName.length <= 100;
  }
  get isConvertLastNameValid(): boolean {
    if (!this.convertData.contactLastName) return true;
    return this.namePattern.test(this.convertData.contactLastName) && this.convertData.contactLastName.length <= 100;
  }
  /** The new contact needs a phone or an email, either one (as on New Contact). */
  get isConvertContactReachable(): boolean {
    return hasPhoneOrEmail(this.convertData.contactPhone, this.convertData.contactEmail);
  }
  get isConvertContactEmailValid(): boolean {
    const email = this.convertData.contactEmail?.trim();
    return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }
  readonly phoneOrEmailMessage = PHONE_OR_EMAIL_MESSAGE;

  get isConvertOppNameValid(): boolean {
    if (!this.convertData.opportunityName) return true;
    return this.namePattern.test(this.convertData.opportunityName) && this.convertData.opportunityName.length <= 100;
  }

  get isCampaignNameValid(): boolean {
    if (!this.newCampaign.name) return true;
    return this.namePattern.test(this.newCampaign.name) && this.newCampaign.name.length <= 100;
  }

  // ── List View validation ──────────────────────────────────
  get isListNameValid(): boolean {
    if (!this.listName) return true;
    return this.namePattern.test(this.listName) && this.listName.length <= 80;
  }
  // The standard Lead Status options. LeadsService.getLeadStatusOptions() replaces this on init
  // with the same list, each status carrying the tenant's state id where it has one.
  leadStatuses: { label: string; value: string | null; stateId?: string }[] = [
    { label: '--None--', value: null },
    { label: 'New', value: 'New' },
    { label: 'Contacted', value: 'Contacted' },
    { label: 'Nurturing', value: 'Nurturing' },
    { label: 'Qualified', value: 'Qualified' },
    { label: 'Unqualified', value: 'Unqualified' }
  ];
  /**
   * The status names for the row hover pipeline. A field rather than a getter: the popover
   * rebuilds its stages whenever this changes identity, which should be once per load.
   */
  pipelineStatuses: string[] = this.leadStatuses.map(o => o.value).filter((v): v is string => !!v);
  /**
   * The status filter: every status, the converted one reading "Converted". Its own "All
   * Statuses" is the empty choice. A field, so the dropdown is not handed a new list each check.
   */
  leadStatusFilterOptions: { label: string; value: string }[] = this.statusFilterOptionsFrom(this.leadStatuses);
  /** What Change Status offers: the open statuses and Unqualified. Converted is reached by Convert only. */
  changeStatusOptions: { label: string; value: string }[] = selectableLeadStatuses(this.leadStatuses.map(o => o.value))
    .map(s => ({ label: s, value: s }));

  private statusFilterOptionsFrom(options: { value: string | null }[]): { label: string; value: string }[] {
    return options.map(o => o.value).filter((v): v is string => !!v)
      .map(s => ({ label: leadStatusPhase(s) === 'converted' ? 'Converted' : s, value: s }));
  }

  private refreshStatusLists(): void {
    this.leadStatusFilterOptions = this.statusFilterOptionsFrom(this.leadStatuses);
    this.changeStatusOptions = selectableLeadStatuses(this.leadStatuses.map(o => o.value)).map(s => ({ label: s, value: s }));
  }

  /** The status a row reads: a converted lead reads Converted. */
  statusLabel(lead: any): string { return leadStatusLabel(lead); }

  // ── Change Status (row menu): applies to that row only ──
  displayChangeStatus = false;
  changeStatusLead: any = null;
  changeStatusForm: { status: string | null; amount: number | null; expectedCloseDate: Date | null } =
    { status: null, amount: null, expectedCloseDate: null };
  savingStatus = false;

  onChangeStatus(lead: any): void {
    if (this.rowMenu) { this.rowMenu.hide(); }
    if (!lead) { return; }
    if (isLeadConverted(lead)) {
      this.messageService.add({ severity: 'info', summary: 'Converted lead', detail: 'A converted lead is read-only; its status stays Converted.', life: 3000 });
      return;
    }
    this.changeStatusLead = lead;
    this.changeStatusForm = {
      status: lead.status || null,
      amount: Number(lead.amount) > 0 ? Number(lead.amount) : null,
      expectedCloseDate: parseLocalDate(lead.expectedCloseDate),
    };
    this.displayChangeStatus = true;
  }

  /** The amount and close date the chosen status needs and the lead does not have. */
  get changeStatusMissing(): { key: 'amount' | 'expectedCloseDate'; label: string }[] {
    return this.changeStatusLead && this.changeStatusForm.status
      ? missingAdvancedFields(this.changeStatusLead, this.changeStatusForm.status) : [];
  }

  submitChangeStatus(): void {
    const lead = this.changeStatusLead;
    const status = this.changeStatusForm.status;
    if (!lead || !status || this.savingStatus) { return; }
    if (status === lead.status) { this.displayChangeStatus = false; return; }
    const missing = this.changeStatusMissing;
    const amount = Number(this.changeStatusForm.amount);
    const closeDate = this.changeStatusForm.expectedCloseDate;
    if (missing.length && (!(amount > 0) || !closeDate)) {
      this.messageService.add({
        severity: 'warn', summary: 'Required',
        detail: `Fill in ${missing.map(m => m.label).join(' and ')} to move the lead to "${status}".`, life: 4000,
      });
      return;
    }
    const withFields = missing.length && closeDate ? { ...lead, amount, expectedCloseDate: toLocalDateString(closeDate) } : lead;
    const fields$: Observable<unknown> = missing.length ? this.leadsService.edit(lead.id, this.leadsService.toLeadDto(withFields)) : of(null);
    const status$: Observable<LeadStatusOutcome> = this.leadsService.setLeadStatus(lead.id, status);
    this.savingStatus = true;
    fields$.pipe(switchMap(() => status$)).subscribe({
      next: () => {
        this.savingStatus = false;
        this.displayChangeStatus = false;
        const updated = { ...withFields, status };
        this.leads = this.leads.map(l => l.id === lead.id ? updated : l);
        this.applyAllFilters();
        this.messageService.add({
          severity: 'success', summary: 'Status updated',
          detail: `${this.leadDisplayName(lead)} moved to "${status}".`,
          life: 4000,
        });
        // The row as the server now holds it.
        this.loadLeadsFromApi();
      },
      error: err => {
        this.savingStatus = false;
        this.messageService.add({
          severity: 'error', summary: 'Status not changed',
          detail: extractApiErrorMessage(err, `Could not move the lead to "${status}".`), life: 5000,
        });
      },
    });
  }
  sourceOptions: any[] = [
    { label: 'None', value: 'None' },
    { label: 'Web', value: 'Web' },
    { label: 'Phone Inquiry', value: 'Phone Inquiry' },
    { label: 'Partner Referral', value: 'Partner Referral' }
  ];
  onViewChange(view: any) {
    this.selectedViewLabel = view.label;
    // A saved view's filters go with it: "All Leads" is every lead, not what that view kept.
    const leavingSavedView = !!this.views.selected;
    this.views.clearSelection();
    if (leavingSavedView) { this.applySavedFilters({ listView: view.value }); }
    else { this.applyListViewFilter(view.value); }
  }

  // ── Saved list views ───────────────────────────────────────────────────
  // The built-in views above, plus views saved with the page's filters (CRMListViews): the
  // caller's own and those other users shared. Only the owner renames, re-filters or deletes one.

  /** Saved list views (CRMListViews) next to the built-in ones, read from the server when the page opens. */
  readonly views: ListViewController;

  onSavedViewChange(view: SavedListView): void {
    this.selectedViewLabel = view.name;
    this.views.select(view);
  }

  /** The filters a saved view keeps: what the filter panel and the search box hold. */
  private currentFilters(): Record<string, unknown> {
    return {
      searchTerm: this.searchTerm || '',
      filterStatus: this.filterStatus, filterOwner: this.filterOwner, filterCompany: this.filterCompany || '',
      filterAgeMin: this.filterAgeMin, filterAgeMax: this.filterAgeMax,
      // The built-in view it was made from, so "Copy of Today's Leads" keeps showing today's leads.
      listView: this.activeListView,
    };
  }

  /** Puts a saved view's filters back on the page and reads the leads they match. */
  private applySavedFilters(f: Record<string, unknown>): void {
    this.searchTerm = typeof f['searchTerm'] === 'string' ? f['searchTerm'] as string : '';
    this.filterStatus = (f['filterStatus'] as string) ?? null;
    this.filterOwner = (f['filterOwner'] as string) ?? null;
    this.filterCompany = typeof f['filterCompany'] === 'string' ? f['filterCompany'] as string : '';
    this.filterAgeMin = typeof f['filterAgeMin'] === 'number' ? f['filterAgeMin'] as number : null;
    this.filterAgeMax = typeof f['filterAgeMax'] === 'number' ? f['filterAgeMax'] as number : null;
    // A view saved before the built-in views filtered kept none: it shows what its own filters match.
    this.activeListView = this.listViews.find(v => v.value === f['listView'])?.value ?? 'all';
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }

  /** The built-in list view picked, filtered on the server (listViewFilters). */
  activeListView = 'all';
  applyListViewFilter(viewValue: string) {
    this.activeListView = viewValue;
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }
  listViews = [
    { label: 'All Leads', value: 'all' },
    { label: 'All Open Leads', value: 'open' },
    { label: 'My Unread Leads', value: 'unread' },
    { label: 'Today\'s Leads', value: 'today' }
  ];

  /** What the built-in list view asks of the server. "Today" starts at midnight where the user is. */
  private listViewFilters(): Record<string, ServerFilter> {
    switch (this.activeListView) {
      case 'open': return { IsConverted: 'false' };
      case 'unread': return { IsUnreadByOwner: 'true', AssignTo: currentUserId() };
      case 'today': return { CreatedAt: { value: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(), op: 'gte' } };
      default: return {};
    }
  }
  campaignStatuses = [
    { label: 'Planned', value: 'Planned' },
    { label: 'In Progress', value: 'In Progress' },
    { label: 'Aborted', value: 'Aborted' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Aborted', value: 'Aborted' }
  ];
  campaignTypes = [
    { label: 'Email', value: 'Email' },
    { label: 'Advertisement', value: 'Advertisement' },
    { label: 'Telemarketing', value: 'Telemarketing' },
    { label: 'Banner Ads', value: 'Banner Ads' },
    { label: 'Seminar / Conference', value: 'Seminar / Conference' },
    { label: 'Public Relations', value: 'Public Relations' },
    { label: 'Partners', value: 'partners' },
    { label: 'Referral Program', value: 'Referral Program' },
    { label: 'Other', value: 'Other' }
  ]
  get isCampaignDatesValid(): boolean {
    if (!this.newCampaign.startDate || !this.newCampaign.endDate) return true;
    return new Date(this.newCampaign.endDate) >= new Date(this.newCampaign.startDate);
  }

  newCampaign: any = {
    startDate: null,
    endDate: null,
    numSent: 0,
    expectedResponse: 0,
    expectedRevenue: 0,
    budgetedCost: 0,
    actualCost: 0
  };
  isRenameMode: boolean = false;
  constructor(
    private messageService: MessageService,
    private router: Router,
    private crmData: CrmDataService,
    private leadsService: LeadsService,
    private cdRef: ChangeDetectorRef,
    listViewService: ListViewService,
    private crmUsers: CrmUsersService,
  ) {
    this.views = new ListViewController(listViewService, 'lead', messageService, {
      readFilters: () => this.currentFilters(),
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

  /** The tenant's lead states, for the status filter and the row pipeline. The form loads its own lookups. */
  private loadLeadStatuses(): void {
    this.leadsService.getLeadStatusOptions().subscribe(options => {
      this.leadStatuses = options;
      this.pipelineStatuses = options.map(o => o.value).filter((v): v is string => !!v);
      this.refreshStatusLists();
    });
  }

  viewLeadDetail(lead: any): void {
    const id = lead.id ?? lead.leadId ?? lead.LeadId ?? lead.lead_id ?? lead.Id ?? '';
    if (!id) {
      this.messageService.add({ severity: 'warn', summary: 'Cannot open lead', detail: 'This lead has no ID.' });
      return;
    }
    this.router.navigate(['/crm/leads/detail', id], { state: { data: lead } });
  }

  openConvertLead(lead: any): void {
    if (this.rowMenu) this.rowMenu.hide();

    if (lead.isConverted) {
      this.messageService.add({
        severity: 'info', summary: 'Already Converted',
        detail: `${lead.firstName} ${lead.lastName} has already been converted.`, life: 3000
      });
      return;
    }

    // Any open lead can be converted (Converted is reached only this way). An unqualified one is
    // reopened first, and the deal needs its amount and close date, as on the lead's own page.
    if (isLeadUnqualified(lead)) {
      this.messageService.add({
        severity: 'warn', summary: 'Lead is Unqualified',
        detail: 'Reopen the lead (Change Status to an open status) before converting it.', life: 5000,
      });
      return;
    }
    // A lead without its Amount or Expected Close Date is asked for them in the convert dialog,
    // and they are saved on the lead before anything is created.
    this.convertLeadMissing = missingAdvancedFields(lead, null);

    this.leadToConvert = lead;
    this.convertSubmitted = false;
    this.convertData = {
      accountName: lead.company || '',
      contactFirstName: lead.firstName || '',
      contactLastName: lead.lastName || '',
      contactPhone: lead.phone || '',
      contactEmail: lead.email || '',
      createOpportunity: true,
      // The company (or the person) the deal is with, never ending in a hyphen, and a plain label
      // for a lead with neither.
      opportunityName: defaultOpportunityName(lead),
      // The lead's amount is the deal's; its annual revenue is the company's, not the deal's.
      opportunityAmount: Number(lead.amount) > 0 ? Number(lead.amount) : null,
      // The lead's Expected Close Date; when it has none, the dialog asks for it.
      closeDate: parseLocalDate(lead.expectedCloseDate) ?? (this.convertLeadMissing.length ? null : parseLocalDate(defaultCloseDate(null))),
    };
    this.convertAccountId = null;
    this.confirmNewAccount = false;
    // What an earlier attempt for another lead created is not this lead's.
    if (this.convertCreatedFor !== lead.id) { this.convertCreated = null; this.convertCreatedFor = lead.id; }
    this.loadConvertAccounts();
    this.displayConvertDialog = true;
  }

  /**
   * The accounts the matches are looked for in: the server searched for the company's longest word and
   * for its website (not every account). When they cannot be read the user is warned, and can still convert.
   */
  private loadConvertAccounts(): void {
    this.convertAccounts = [];
    this.convertAccountsLoading = true;
    const lead = this.leadToConvert || {};
    const companyWord = accountNameKey(this.convertData?.accountName || lead.company).split(' ').sort((x, y) => y.length - x.length)[0] || '';
    const terms = [...new Set([companyWord, websiteKey(lead.website)].filter(Boolean))];
    if (!terms.length) { this.convertAccountsLoading = false; return; }
    let searchFailed = false;
    forkJoin(terms.map(text => this.pageApi.page('Accounts', 1, 50, { search: text }).pipe(
      map(page => page.items.map(accountChoiceFromDto).filter(a => !!a.id)),
      catchError(() => { searchFailed = true; return of([] as ConvertAccountChoice[]); }),
    ))).subscribe(lists => {
      const seen = new Set<string>();
      this.convertAccounts = lists.flat().filter(a => !seen.has(a.id) && !!seen.add(a.id));
      this.convertAccountsLoading = false;
      if (searchFailed) { this.messageService.add(DUPLICATE_CHECK_WARNING); }
    });
  }

  /** Accounts the lead's company may already be: same name (suffixes aside), website or phone. */
  get convertMatches(): ConvertAccountChoice[] {
    if (this.convertAccountId || !this.leadToConvert) { return []; }
    return matchingAccountsFor(
      { company: this.convertData.accountName, website: this.leadToConvert.website, phone: this.leadToConvert.phone },
      this.convertAccounts);
  }

  /** The matching account the lead converts into, when one was chosen. */
  get convertAccount(): ConvertAccountChoice | null {
    return this.convertAccounts.find(a => a.id === this.convertAccountId) ?? null;
  }

  readonly accountPlace = accountPlace;

  useConvertAccount(account: ConvertAccountChoice): void {
    this.convertAccountId = account.id;
    this.confirmNewAccount = false;
  }

  /** Back to "Create New Account" (the matches show again). */
  createNewConvertAccount(): void {
    this.convertAccountId = null;
  }

  get convertMissingLabels(): string { return this.convertLeadMissing.map(m => m.label).join(' or '); }
  get convertAmountValid(): boolean { return Number(this.convertData.opportunityAmount) > 0; }

  get isConvertFormValid(): boolean {
    // A new account needs its name, and, next to accounts like it, the user's confirmation.
    const accountValid = !!this.convertAccountId || (!!this.convertData.accountName?.trim() && this.isConvertAccountNameValid
      && !duplicateAccountError(this.convertMatches, this.confirmNewAccount));
    // As on New Contact: the Last Name, and a phone or an email; the First Name may be blank.
    const baseValid = accountValid &&
      !!this.convertData.contactLastName?.trim() &&
      this.isConvertContactReachable && this.isConvertContactEmailValid &&
      this.isConvertFirstNameValid &&
      this.isConvertLastNameValid;
    // Amount and Close Date are required to convert, whether or not an opportunity is created.
    const dealValid = Number(this.convertData.opportunityAmount) > 0 && !!this.convertData.closeDate;
    if (!this.convertData.createOpportunity) return baseValid && dealValid;
    return baseValid && dealValid && !!cleanOpportunityName(this.convertData.opportunityName) && this.isConvertOppNameValid;
  }
  confirmConvertLead(): void {
    // A second click while the first conversion runs would create a second account and opportunity.
    if (this.convertInProgress || this.convertAccountsLoading) { return; }
    this.convertSubmitted = true;
    const duplicate = this.convertAccountId ? null : duplicateAccountError(this.convertMatches, this.confirmNewAccount);
    if (duplicate) {
      this.messageService.add({ severity: 'warn', summary: 'Possible duplicate account', detail: duplicate, life: 6000 });
      return;
    }
    if (!this.isConvertFormValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing Required Fields',
        detail: 'Please fill Account Name, the Contact\'s Last Name and a Phone or an Email, Amount and Close Date, and the Opportunity Name if creating one.',
        life: 4500
      });
      return;
    }
    this.convertInProgress = true;
    const closeDate = toLocalDateString(new Date(this.convertData.closeDate!));
    const amount = Number(this.convertData.opportunityAmount);
    // What the lead lacked is saved on it first, so the lead and the deal agree.
    if (this.convertLeadMissing.length) {
      this.leadToConvert = { ...this.leadToConvert, amount, expectedCloseDate: closeDate };
    }
    const fields$: Observable<unknown> = this.convertLeadMissing.length
      ? this.leadsService.edit(this.leadToConvert.id, this.leadsService.toLeadDto(this.leadToConvert))
      : of(null);
    const fromLead = conversionDataFromLead(this.leadToConvert);
    fields$.pipe(switchMap(() => this.leadsService.convertLeadFull(reuseCreatedRecords({
      leadId: this.leadToConvert.id,
      accountMode: this.convertAccountId ? 'existing' : 'new',
      existingAccountId: this.convertAccountId,
      // Everything the lead has that the records take (conversionDataFromLead), with the names
      // given in the dialog. CreateAccountValidator requires name and phone.
      accountData: {
        ...fromLead.accountData, name: this.convertData.accountName, description: this.convertData.accountName,
        // Only after the user confirmed it is a different company: the server refuses an account
        // like an existing one without it.
        ...(this.convertMatches.length && this.confirmNewAccount ? { allowDuplicate: true } : {}),
      },
      contactMode: 'new',
      contactData: {
        ...fromLead.contactData,
        firstName: this.convertData.contactFirstName.trim(),
        lastName: this.convertData.contactLastName.trim(),
        phone: this.convertData.contactPhone.trim() || undefined,
        email: this.convertData.contactEmail.trim() || undefined,
      },
      createOpp: this.convertData.createOpportunity,
      oppMode: 'new',
      opportunityData: {
        ...fromLead.opportunityData,
        amount,
        name: cleanOpportunityName(this.convertData.opportunityName),
        description: cleanOpportunityName(this.convertData.opportunityName),
        expectedCloseDate: closeDate,
      },
    }, this.convertCreated)))).subscribe({
      next: (result) => {
        this.convertInProgress = false;
        this.convertCreated = null;
        this.convertLeadMissing = [];
        // The row reads Converted and locks at once; the reload below brings the server's copy.
        const convertedId = this.leadToConvert.id;
        this.leads = this.leads.map(l => l.id === convertedId
          ? { ...l, ...this.leadToConvert, isConverted: true, status: 'Converted', accountId: result.accountId ?? l.accountId }
          : l);
        this.applyAllFilters();
        this.crmData.applyLeadConversion(this.leadToConvert.id, result,
          `${this.convertData.contactFirstName} ${this.convertData.contactLastName}`.trim()).subscribe(problem => {
          if (problem) { this.messageService.add({ severity: 'warn', summary: 'Contact role not added', detail: problem, life: 7000 }); }
        });
        this.messageService.add({
          severity: 'success', summary: 'Lead Converted',
          detail: `${this.leadToConvert.firstName} ${this.leadToConvert.lastName} converted successfully. ` +
            (this.convertAccountId ? `Contact added to ${this.convertAccount?.name || 'the existing account'}` : `Account created with its Contact`) +
            (result.opportunityId ? `, with an Opportunity.` : '.'),
          life: 6000
        });
        this.displayConvertDialog = false;
        this.leadToConvert = null;
        this.convertSubmitted = false;
        this.loadLeadsFromApi();
      },
      // The dialog stays open with what was entered. Records the attempt already created are linked,
      // not created again, when Convert is pressed again (the error names them).
      error: (err: any) => {
        this.convertInProgress = false;
        const created = conversionCreated(err);
        if (created) { this.convertCreated = { ...this.convertCreated, ...created }; }
        // A new account confirmed as separate goes past the server's duplicate check, so with its reply lost a second
        // Convert could make a second account. The matches are read again and the user asked again.
        if (this.confirmNewAccount && replyLost(err)) {
          this.confirmNewAccount = false;
          this.loadConvertAccounts();
        }
        this.messageService.add({
          severity: 'error',
          summary: 'Conversion failed',
          detail: extractApiErrorMessage(err, 'Something went wrong while converting the lead.'),
          life: created ? 12000 : 6000,
        });
      }
    });
  }

  /**
   * What a conversion that did not finish had already created on the server, and for which lead, so
   * converting that lead again links them instead of creating them twice. Kept while the list is open,
   * never on the device.
   */
  private convertCreated: LeadConversionResult | null = null;
  private convertCreatedFor: string | null = null;
  /**
   * How many days ago the lead was created, or null when the server did not send a created date.
   *
   * Returning 0 for "not known" made every row read "0d" — every lead looked created today,
   * whatever its real age, and the Age filter matched on that invented number too. Null is the
   * honest answer, and the column shows a dash for it like every other field with no value.
   */
  getLeadAgeDays(createdDate: any): number | null {
    if (!createdDate) { return null; }
    const created = new Date(createdDate).getTime();
    if (Number.isNaN(created)) { return null; }
    return Math.max(0, Math.floor((Date.now() - created) / (1000 * 60 * 60 * 24)));
  }

  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private recordChangesSub?: Subscription;

  /** Edit and Delete on a row follow the user's CRM.Leads.Update / Delete keys. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private readonly permissions = inject(PermissionService);

  ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.LEADS).then(a => this.access = a);
    // A lead changed on another page or tab: the list reads the server again, its filters kept.
    this.recordChangesSub = this.recordChanges.watch(['Leads']).subscribe(() => this.loadLeadsFromApi());
    // The Lead Source column names a source the server sent by id only.
    this.leadsService.getLeadSource().subscribe({
      next: list => this.leadSourceNames = new Map(list.filter(o => o.value).map(o => [String(o.value).toLowerCase(), o.label])),
      error: () => { /* the column shows the names the server sent with the leads */ },
    });
    this.crmUsers.users().subscribe(list => { this.users = list; });
    this.loadLeadsFromApi();

    this.initExportOptions();
    this.initOptions();
    this.loadLeadStatuses();

    this.displayMenuItems = [
      { label: 'Table', icon: 'pi pi-table', command: () => this.switchView('table', 'pi pi-table') },
      { label: 'Kanban', icon: 'pi pi-th-large', command: () => this.switchView('kanban', 'pi pi-th-large') },
      { label: 'Split View', icon: 'pi pi-list', command: () => this.switchView('split', 'pi pi-list') }
    ];
    this.settingActions = [
      { label: 'New', icon: 'pi pi-plus', command: () => this.openDialog('new') },
      { label: 'Clone', icon: 'pi pi-copy', command: () => this.openDialog('clone') },
      { label: 'Rename', icon: 'pi pi-tag', command: () => this.openDialog('rename') },
      { label: 'Sharing Settings', icon: 'pi pi-lock', command: () => this.openSharingDialog() },
      { label: 'Select Fields to Display', icon: 'pi pi-list', command: () => this.displayFieldsDialog = true },
      { separator: true },
      { label: 'Save Filters, Columns & Sort', icon: 'pi pi-save', command: () => this.views.saveFilters() },
      { label: 'Delete', icon: 'pi pi-trash', command: () => this.deleteListView() }
    ];
    this.selectedLayout = this.layouts[0];

  }
  ngOnDestroy(): void {
    this.rowLabels.dispose();
    this.recordChangesSub?.unsubscribe();
    this.views.destroy();
  }


  /** Total the server reports, which is not the same as how many we hold. */
  totalRecords = 0;

  /** Distinguishes "the request has not come back" from "there are genuinely none". */
  leadsLoaded = false;

  /**
   * p-table-compatible lazy handler: maps first/rows off the event and refetches.
   * Bind directly with <p-table [lazy]="true" (onLazyLoad)="onLazyLoad($event)">.
   */
  onLazyLoad(event: LazyLoadEvent): void {
    this.loadLeadsFromApi(event);
  }

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    name: 'FirstName', title: 'Title', company: 'Company', source: 'LeadSourceId', phone: 'Phone', email: 'Email',
    status: 'LeadStateId', owner: 'AssignTo', createdDate: 'CreatedAt', unread: 'IsUnreadByOwner',
  };

  /** The search, the filters panel, the list view and the sort, as the server's query. */
  private serverQuery(): ServerPageQuery {
    const filters: Record<string, ServerFilter | null> = {
      AssignTo: this.filterOwner || null,
      Company: this.filterCompany?.trim() ? { value: this.filterCompany.trim(), op: 'like' } : null,
    };
    if (this.filterStatus) {
      if (leadStatusPhase(this.filterStatus) === 'converted') { filters['IsConverted'] = 'true'; }
      else { filters['LeadStateId'] = this.stateIdOf(this.filterStatus); filters['IsConverted'] = 'false'; }
    }
    // Age in days from the creation date: at least N days old is created on or before today - N.
    const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
    if (this.filterAgeMax !== null) { filters['CreatedAt'] = { value: daysAgo(this.filterAgeMax), op: 'gte' }; }
    else if (this.filterAgeMin !== null) { filters['CreatedAt'] = { value: daysAgo(this.filterAgeMin), op: 'lte' }; }
    const field = this.sortField === 'age' ? 'CreatedAt' : LeadsListComponent.SORT_FIELDS[this.sortField];
    // Oldest first is the most days old: the age column sorts the other way round from the date.
    const dir = this.sortField === 'age' ? (this.sortDirection === 'asc' ? 'desc' : 'asc') : this.sortDirection;
    return { search: this.searchTerm, filters: withListView(filters, this.listViewFilters()), sort: field ? { field, dir } : null };
  }

  /** The tenant's LeadStates id for a status name (the server filters on the id). */
  private stateIdOf(status: string): string | null {
    return (this.leadStatuses as any[]).find(o => o?.value === status)?.stateId ?? null;
  }

  /** One page of leads from the server, with what the search, filters, list view and sort ask for. */
  loadLeadsFromApi(_event?: LazyLoadEvent): void {
    this.pageApi.page('Leads', this.currentPage, this.pageSize, this.serverQuery()).subscribe({
      next: (page) => {
        this.leads = page.items.map((d: any) => this.leadsService.fromLeadDto(d));
        this.applyAllFilters();
        this.totalRecords = page.total;
        this.leadsLoaded = true;
        this.rowLabels.load(this.leads.map(l => l.id));
      },
      error: (err) => {
        this.leadsLoaded = true;
        // The toast alone doesn't say why — status, url and body land in the console so this
        // is diagnosable from a plain `ng serve` session without attaching a debugger.
        console.error('Failed to load leads from server:', describeApiError(err), err);
        this.messageService.add({
          severity: 'error', summary: 'Error',
          detail: extractApiErrorMessage(err, 'Failed to load leads from server.'),
        });
      }
    });
  }

  selectStatus(stage: string) {
    this.selectedStatus = stage;
  }
  confirmDelete() {
    if (!this.selectedLead) return;
    this.leadsService.delete(this.selectedLead.id).subscribe({
      next: () => {
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'warn', summary: 'Deleted', detail: 'Lead removed' });
        this.loadLeadsFromApi();
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete lead.' });
      }
    });
  }
  /** Deletes the selected saved view on the server; the built-in views stay. */
  deleteListView() {
    this.views.delete(this.selectedViewLabel, () => {
      this.clearFilters();
      this.onViewChange(this.listViews[0]);
      this.viewOp?.hide();
    });
  }
  /** Value of a column without its own cell template. */
  cellValue(lead: any, key: string): string {
    return listCellText(lead?.[key]);
  }
  selectLayout(layout: any) { this.selectedLayout = layout; }
  importedLeadsPreview: any[] = [];

  openDisplayMenu(event: Event): void {
    this.displayModes = [
      {
        label: 'Table', icon: this.currentDisplayMode === 'Table' ? 'pi pi-check' : 'pi pi-table',
        command: () => this.setDisplayMode('Table')
      },
      {
        label: 'Kanban', icon: this.currentDisplayMode === 'Kanban' ? 'pi pi-check' : 'pi pi-th-large',
        command: () => this.setDisplayMode('Kanban')
      },
      {
        label: 'Split View', icon: this.currentDisplayMode === 'Split' ? 'pi pi-check' : 'pi pi-window-maximize',
        command: () => this.setDisplayMode('Split')
      }
    ];
    this.displayMenu.toggle(event);
  }

  setDisplayMode(mode: 'Table' | 'Kanban' | 'Split'): void {
    this.currentDisplayMode = mode;
    const iconMap: any = { Table: 'pi-table', Kanban: 'pi-th-large', Split: 'pi-window-maximize' };
    this.viewIcon = 'pi ' + iconMap[mode];
    if (mode !== 'Split') {
      this.selectedSplitLead = null;
    }
  }

  selectSplitLead(lead: any): void {
    this.selectedSplitLead = lead;
  }
  getSelectedIds(): string[] {
    return this.filteredLeads.filter(l => l.selected).map(l => l.id);
  }

  /** The selected leads' emails: who the Send Email, Outlook and Teams actions reach. */
  get selectedEmails(): string[] {
    return this.filteredLeads.filter(l => l.selected).map(l => l.email);
  }
  isPhoneValidForLead(lead: any): boolean {
    return !lead.phone || this.phonePattern.test(lead.phone.trim());
  }

  isEmailValidForLead(lead: any): boolean {
    return !lead.email || this.emailPattern.test(lead.email.trim());
  }




  /** The leads Assign Label works on: the selected ones that are not converted. */
  labelTargetIds: string[] = [];

  openAssignLabel(): void {
    const selected = this.filteredLeads.filter(l => l.selected);
    if (selected.length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'No records selected',
        detail: 'Please select at least one lead first.'
      });
      return;
    }
    // A converted lead is read-only: its labels are managed on the account or contact it became.
    const open = selected.filter(l => !isLeadConverted(l));
    const converted = selected.length - open.length;
    if (open.length === 0) {
      this.messageService.add({
        severity: 'warn', summary: 'Converted leads are read-only',
        detail: 'Labels of a converted lead cannot be changed. Manage them on the account or contact it became.',
      });
      return;
    }
    if (converted > 0) {
      this.messageService.add({
        severity: 'info', summary: `${converted} converted lead${converted === 1 ? '' : 's'} left out`,
        detail: 'Converted leads are read-only, so only the other selected leads get the labels.',
      });
    }
    // A fixed list for the dialog, not getSelectedIds() read on every change detection.
    this.labelTargetIds = open.map(l => l.id);
    this.showAssignLabelModal = true;
  }

  onLabelsSaved(event: LabelsSaved): void {
    this.messageService.add(labelsSavedToast(event));
    this.filteredLeads.forEach(l => l.selected = false);
    this.allSelected = false;
    this.rowLabels.reload();
  }

  toggleSelectAllLeads(): void {
    this.filteredLeads.forEach(l => l.selected = this.allSelected);
  }

  onRowCheckboxChange(): void {
    this.allSelected = this.filteredLeads.length > 0 && this.filteredLeads.every(l => l.selected);
  }

  getKanbanColumns(): { status: string; leads: any[] }[] {
    // The same statuses the Lead Status dropdown offers; qualified leads have left the board.
    const statuses = selectableLeadStatuses(this.leadStatuses.map(o => o.value));
    return statuses.map(status => ({
      status,
      leads: this.filteredLeads.filter(l => !isLeadConverted(l) && (l.status || 'New') === status)
    }));
  }
  openDialog(mode: 'new' | 'clone' | 'rename') {
    this.displayNewListDialog = true;
    this.isCloneMode = (mode === 'clone');
    this.isRenameMode = (mode === 'rename');

    if (this.isRenameMode) {
      if (!this.views.canRename(this.selectedViewLabel)) {
        this.displayNewListDialog = false;
        return;
      }
      this.dialogHeader = 'Rename List View';
      this.listName = this.selectedViewLabel;
    } else if (this.isCloneMode) {
      this.dialogHeader = 'Clone List View';
      this.listName = `Copy of ${this.selectedViewLabel}`.slice(0, 80);
      this.visibility = 'only-me';
    } else {
      this.dialogHeader = 'New List View';
      this.listName = '';
      this.visibility = 'only-me';
    }
  }
  openNewListDialog() {
    this.displayNewListDialog = true;
  }
  saveListView() {
    if (!this.isListNameValid) {
      this.messageService.add({ severity: 'error', summary: 'Invalid Name', detail: 'List Name contains invalid characters or exceeds 80 characters.', life: 4000 });
      return;
    }
    if (!this.listName?.trim()) return;

    // New and Clone both save what the page is filtering on now, which is what the view shows.
    this.views.save(this.isRenameMode, this.listName, this.visibility, saved => {
      this.selectedViewLabel = saved.name;
      this.displayNewListDialog = false;
      this.listName = '';
    });
  }
  ExportExcel(): void {
    import('xlsx').then((xlsx) => {
      const dataToExport = this.filteredLeads.map(c => ({
        'Full Name': `${c.firstName} ${c.lastName}`,
        'Account Name': c.accountName,
        'Phone': c.phone,
        'Email Address': c.email,
        'Lead Owner': c.owner
      }));
      const worksheet = xlsx.utils.json_to_sheet(dataToExport);
      const workbook = { Sheets: { 'Leads Data': worksheet }, SheetNames: ['Leads Data'] };
      worksheet['!cols'] = [{ wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 25 }, { wch: 15 }];
      const excelBuffer: any = xlsx.write(workbook, { bookType: 'xlsx', type: 'array' });
      const EXCEL_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8';
      const data: Blob = new Blob([excelBuffer], { type: EXCEL_TYPE });
      saveAs(data, 'Leads_Export_' + new Date().getTime() + '.xlsx');
    });
  }
  ExportPdf(): void {
    try {
      const doc = new jsPDF('p', 'pt', 'a4');
      const head = [['Full Name', 'Account Name', 'Phone', 'Email', 'Owner']];
      const body = this.filteredLeads.map(c => [
        `${c.firstName} ${c.lastName}`,
        c.accountName,
        c.phone,
        c.email,
        c.owner
      ]);
      doc.setFontSize(18);
      doc.setTextColor(1, 118, 211);
      doc.text('Leads Management Report', 40, 40);
      autoTable(doc, {
        head,
        body,
        startY: 70,
        theme: 'grid',
        styles: { fontSize: 9 },
        headStyles: { fillColor: [1, 118, 211] },
        alternateRowStyles: { fillColor: [245, 247, 249] }
      });
      doc.save(`Leads_Report_${new Date().getTime()}.pdf`);
    } catch (error) {
      console.error('PDF Generation Error:', error);
    }
  }
  initOptions(): void {
    this.exportOptions = [
      { label: 'Export as Excel', icon: 'pi pi-file-excel', command: () => { this.ExportExcel(); this.displayImportDialog = false; } },
      { label: 'Export as PDF', icon: 'pi pi-file-pdf', command: () => { this.ExportPdf(); this.displayImportDialog = false; } }
    ];
    this.importOptions = [
      { label: 'Import Leads', icon: 'pi pi-upload', command: () => this.displayImportWizard = true }
    ];
  }
  initExportOptions(): void {
    this.exportOptions = [
      { label: 'Export as Excel', icon: 'pi pi-file-excel', command: () => { this.ExportExcel(); this.displayImportDialog = false; } },
      { label: 'Export as PDF', icon: 'pi pi-file-pdf', command: () => { this.ExportPdf(); this.displayImportDialog = false; } }
    ];
  }
  openImportWizard(): void {
    // Opens the shared Data Import Wizard: matching rules, the three import actions and a real CSV parser.
    this.displayImportDialog = false;
    this.displayImportWizard = true;
  }
  goToNextStep(): void {
    if (this.wizardStep === 1) {
      if (!this.selectedImportFile) {
        this.messageService.add({ severity: 'warn', summary: 'No file selected', detail: 'Please select a CSV or Excel file first.', life: 3000 });
        return;
      }
      if (this.importedLeadsPreview.length === 0) {
        this.messageService.add({ severity: 'warn', summary: 'File not ready', detail: 'Please wait for the file to load.', life: 3000 });
        return;
      }
    }

    if (this.wizardStep === 2) {
      const hasLastNameMapping = this.fieldMappings.some(m => m.mappedTo === 'lastName');
      if (!hasLastNameMapping) {
        this.messageService.add({
          severity: 'warn', summary: 'Last Name Not Mapped',
          detail: 'Please map at least one column to "Last Name" — rows without it will be skipped otherwise.',
          life: 5000
        });
        return;
      }
    }

    if (this.wizardStep < 3) {
      this.wizardStep++;
    } else {
      this._finishImport();
    }
  }

  private _finishImport(): void {
    if (!this.importedLeadsPreview.length) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No data',
        detail: 'No leads found in file.',
        life: 3000
      });
      return;
    }

    let imported = 0;
    let duplicates = 0;
    let skipped = 0;

    this.importedLeadsPreview.forEach(row => {
      const lead: any = {
        id: Date.now().toString() + Math.random(),
        owner: 'SAli',
        createdDate: new Date(),
        status: 'New',
      };

      this.fieldMappings.forEach(m => {
        if (m.mappedTo && row[m.csvColumn] !== undefined) {
          let value = row[m.csvColumn];
          if (typeof value === 'string' && value.length > 200) {
            value = value.substring(0, 200);
          }
          lead[m.mappedTo] = value;
        }
      });
      if (!lead.lastName?.trim()) { skipped++; return; }

      const isDuplicate = this.leads.some(existing => {
        const emailMatch = lead.email && existing.email &&
          lead.email.toLowerCase().trim() === existing.email.toLowerCase().trim();
        const phoneMatch = lead.phone && existing.phone &&
          lead.phone.replace(/\s/g, '') === existing.phone.replace(/\s/g, '');
        const nameMatch = lead.firstName && lead.lastName &&
          existing.firstName && existing.lastName &&
          lead.firstName.toLowerCase().trim() === existing.firstName.toLowerCase().trim() &&
          lead.lastName.toLowerCase().trim() === existing.lastName.toLowerCase().trim();
        return emailMatch || phoneMatch || nameMatch;
      });

      if (isDuplicate) { duplicates++; return; }

      this.leadsService.add(this.leadsService.toLeadDto(lead)).subscribe({
        error: () => {
          this.messageService.add({ severity: 'error', summary: 'Import Error', detail: `Failed to import "${lead.firstName} ${lead.lastName}".` });
        }
      });
      imported++;
    });

    this.loadLeadsFromApi();
    this.displayWizard = false;
    this.displayImportDialog = false;
    this.importedLeadsPreview = [];
    this.fieldMappings = [];
    this.wizardStep = 1;

    if (duplicates > 0 && imported > 0) {
      this.messageService.add({
        severity: 'success',
        summary: `✅ ${imported} Imported, ${duplicates} Skipped`,
        detail: `${imported} new lead${imported > 1 ? 's' : ''} added successfully. ${duplicates} duplicate${duplicates > 1 ? 's' : ''} were skipped.${skipped > 0 ? ` ${skipped} invalid rows ignored.` : ''}`,
        life: 6000
      });
    } else if (duplicates > 0 && imported === 0) {
      this.messageService.add({
        severity: 'error',
        summary: 'No New Records',
        detail: `All ${duplicates} records already exist. No new leads were imported.`,
        life: 6000
      });
    } else {
      this.messageService.add({
        severity: 'success',
        summary: 'Import Complete',
        detail: `${imported} lead${imported > 1 ? 's' : ''} imported successfully.${skipped > 0 ? ` ${skipped} invalid rows skipped.` : ''}`,
        life: 4000
      });
    }
  }
  private _processCSVText(text: string): void {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return;

    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
    const dataRows = lines.slice(1);

    const autoMap: Record<string, string> = {
      'first name': 'firstName', 'firstname': 'firstName',
      'last name': 'lastName', 'lastname': 'lastName',
      'customer name': 'lastName',
      'email': 'email', 'email address': 'email',
      'phone': 'phone', 'mobile': 'phone',
      'company': 'company', 'account': 'company',
      'title': 'title', 'job title': 'title',
      'status': 'status', 'lead status': 'status',
      'city': 'city', 'country': 'country',
      'industry': 'industry', 'website': 'website',
      'description': 'desc', 'notes': 'desc',
      'opportunity': 'lastName', 'name': 'lastName',
      'full name': 'lastName', 'stage': 'status',
      'amount': 'annualRevenue', 'annual revenue': 'annualRevenue',
      'lead source': 'leadSource', 'source': 'leadSource',
    };

    this.csvHeaders = headers;
    this.fieldMappings = headers.map(h => ({
      csvColumn: h,
      mappedTo: autoMap[h.toLowerCase()] ?? '',
    }));

    this.importedLeadsPreview = dataRows.map(row => {
      const cols = row.split(',').map(c => c.trim().replace(/"/g, ''));
      const obj: any = {};
      headers.forEach((h, i) => obj[h] = cols[i] ?? '');
      return obj;
    });
  }
  goToPreviousStep(): void {
    if (this.wizardStep > 1) this.wizardStep--;
  }

  onFileSelect(event: any): void {
    const file = event.target.files?.[0];
    if (!file) return;
    this.selectedImportFile = file;

    const extension = file.name.split('.').pop()?.toLowerCase();

    if (extension === 'csv') {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        this._processCSVText(e.target.result as string);
        this.cdRef.detectChanges();
      };
      reader.readAsText(file);

    } else if (extension === 'xlsx' || extension === 'xls') {
      import('xlsx').then(XLSX => {
        const reader = new FileReader();
        reader.onload = (e: any) => {
          const workbook = XLSX.read(e.target.result, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const csvText = XLSX.utils.sheet_to_csv(firstSheet);
          this._processCSVText(csvText);
          this.cdRef.detectChanges();
        };
        reader.readAsArrayBuffer(file);
      });
    } else {
      this.messageService.add({
        severity: 'warn',
        summary: 'Unsupported file',
        detail: 'Please upload a CSV or Excel file.',
        life: 3000
      });
    }
  }



  /** Points out the lead a new one duplicates: the form has already said what matched. */
  highlightDuplicateRow(duplicate: any): void {
    this.duplicateLeadId = duplicate.id;
    setTimeout(() => {
      document.getElementById('lead-row-' + duplicate.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
    setTimeout(() => {
      if (this.duplicateLeadId === duplicate.id) {
        this.duplicateLeadId = null;
      }
    }, 4500);
  }

  /** After the form saves: a new lead is the first row straight away; the reload keeps it there. */
  onLeadSaved(event: LeadFormSaved): void {
    if (event.created && event.id) {
      this.leads = prependRecord(this.leads, event.lead);
      this.filteredLeads = prependRecord(this.filteredLeads, event.lead);
    }
    this.loadLeadsFromApi();
  }

  toggleRowMenu(event: any, lead: any) {
    this.selectedLead = lead;
    this.rowActions = this.rowMenuFor(lead);
    if (this.rowMenu) {
      this.rowMenu.toggle(event);
    }
  }
  /**
   * A row's ⋯ menu, as on every CRM table: View Details, Edit, Change Owner, Change Status, then the
   * lead's own (Convert, Add to Campaign), then Delete. A converted lead is read-only: only View and Delete stay open.
   */
  rowMenuFor(lead: any): MenuItem[] {
    const converted = isLeadConverted(lead);
    const update = (run: () => void) => ({
      run, allowed: this.access.canUpdate && !converted,
      hint: this.access.canUpdate ? 'A converted lead is read-only.' : undefined,
    });
    return crmRowMenu({
      records: 'leads',
      view: () => this.viewLead(lead),
      edit: update(() => this.onEdit(lead)),
      changeOwner: update(() => this.onChangeOwner(lead)),
      changeStatus: update(() => this.onChangeStatus(lead)),
      delete: { run: () => this.onDeleteRow(lead), allowed: this.access.canDelete },
      more: [
        { label: 'Convert', icon: 'pi pi-sync', disabled: converted, command: () => this.openConvertLead(lead) },
        { label: 'Add to Campaign', icon: 'pi pi-megaphone', disabled: converted, command: () => this.onAddToCampaign(lead) },
      ],
    });
  }

  // ── Change Status for the selected leads ───────────────────────────────
  displayBulkStatus = false;
  bulkStatusIds: string[] = [];
  bulkStatusNames: Record<string, string> = {};

  /** The statuses Change Status offers for many leads at once: the open ones and Unqualified. */
  get bulkStatusOptions(): BulkStatusOption[] {
    return this.changeStatusOptions.map(o => ({ ...o }));
  }

  openBulkChangeStatus(): void {
    const ids = this.getSelectedIds();
    const selected = this.leads.filter(l => ids.includes(l.id));
    if (!selected.length) { return; }
    this.bulkStatusIds = selected.map(l => l.id);
    this.bulkStatusNames = Object.fromEntries(selected.map(l => [l.id, this.leadDisplayName(l)]));
    this.displayBulkStatus = true;
  }

  /** One lead's change (LeadsService.changeLeadStatus); a status needing the deal's amount and close date is left to the lead. */
  readonly applyLeadStatus = (id: string, status: string): Observable<unknown> =>
    this.leadsService.changeLeadStatus(this.leads.find(l => l.id === id), status);

  onBulkStatusDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    const n = outcome.saved.length;
    this.messageService.add({ severity: 'success', summary: 'Status updated',
      detail: `${n} lead${n === 1 ? '' : 's'} moved to "${outcome.status}".`, life: 4000 });
    this.loadLeadsFromApi();
  }
  currentLeadFullName: string = '';
  viewLead(lead: any): void {
    this.rowMenu?.hide();
    if (lead?.id) { this.router.navigate(['/crm/leads/detail', lead.id], { state: { data: lead } }); }
  }
  onEdit(lead: any) {
    if (this.rowMenu) {
      this.rowMenu.hide();
    }
    // A converted lead is read-only on the server, which answers the save with 409
    // ConflictException. Saying so here costs one click; letting the dialog open means filling
    // the whole form before the save is refused, with the work lost. Convert is already hidden
    // on these rows for the same reason.
    if (lead?.isConverted) {
      this.messageService.add({
        severity: 'info',
        summary: 'Converted lead',
        detail: `${this.leadDisplayName(lead)} has been converted, so it can no longer be edited. `
          + `Edit the Account, Contact or Opportunity it became instead.`,
        life: 6000,
      });
      return;
    }
    this.displayFieldsDialog = false;
    this.displayDeleteDialog = false;
    this.selectedLead = lead;
    this.editingLead = lead;
    this.displayNewLeadDialog = true;
  }
  onDeleteRow(lead: any) {
    if (this.rowMenu) {
      this.rowMenu.hide();
    }
    this.selectedLead = lead;
    this.displayDeleteLeadDialog = true;
  }
  onChangeOwner(lead: any) {
    this.openChangeOwnerDialog(lead?.id ? [lead.id] : []);
  }
  /** Searches on the server once typing pauses. */
  onSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.currentPage = 1; this.loadLeadsFromApi(); }, 300);
  }

  openFilters(): void {
    this.displayFilterDialog = true;
  }
  /**
   * The page shown, after a change made here (a label, a status, a saved row). The search, the filters, the sort
   * and the paging are the server's (loadLeadsFromApi); nothing is filtered or sorted here any more.
   */
  applyAllFilters(): void {
    this.filteredLeads = [...this.leads];
  }
  applyFilters(): void {
    this.displayFilterDialog = false;
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }

  clearFilters(): void {
    this.filterStatus = null;
    this.filterOwner = null;
    this.filterCompany = '';
    this.filterAgeMin = null;
    this.filterAgeMax = null;
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }

  switchView(view: string, icon: string) {
    this.currentView = view;
    this.viewIcon = icon;
  }
  refreshList(): void {
    this.searchTerm = '';
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }

  sortField: string = '';
  sortDirection: 'asc' | 'desc' = 'asc';
  openSharingDialog() {
    const value = this.views.sharingValue();
    if (value === null) { return; }
    this.visibility = value;
    this.displaySharingDialog = true;
  }
  saveSharingSettings() {
    this.views.setVisibility(this.visibility, () => { this.displaySharingDialog = false; });
  }
  sortBy(field: string): void {
    if (this.sortField === field) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = field;
      this.sortDirection = 'asc';
    }
    this.currentPage = 1;
    this.loadLeadsFromApi();
  }
  //   sortBy(field: string): void {
  //   if (this.sortField === field) {
  //     this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
  //   } else {
  //     this.sortField = field;
  //     this.sortDirection = 'asc';
  //   }

  //   const dir = this.sortDirection === 'asc' ? 1 : -1;

  //   this.filteredLeads = [...this.filteredLeads].sort((a, b) => {
  //     let valA: any;
  //     let valB: any;

  //     switch (field) {
  //       case 'name':
  //         valA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
  //         valB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
  //         break;
  //       case 'age':
  //         valA = this.getLeadAgeDays(a.createdDate);
  //         valB = this.getLeadAgeDays(b.createdDate);
  //         break;
  //       default:
  //         valA = (a[field] ?? '').toString().toLowerCase();
  //         valB = (b[field] ?? '').toString().toLowerCase();
  //     }

  //     if (valA < valB) return -1 * dir;
  //     if (valA > valB) return 1 * dir;
  //     return 0;
  //   });
  // }

  /** The tenant's lead sources by id, for the Lead Source column. */
  private leadSourceNames = new Map<string, string>();

  /** A lead's Lead Source: the name the server sent, else its id's name in the sources lookup. */
  leadSourceLabel(lead: any): string {
    return lead?.source || this.leadSourceNames.get(String(lead?.leadSources || '').toLowerCase()) || '';
  }

  /** The Unread flag: shown to the lead's owner until they open it. */
  isUnreadByMe(lead: any): boolean {
    return lead?.isUnreadByOwner === true && isCurrentUser(lead?.assignTo);
  }

  getSortIcon(field: string): string {
    if (this.sortField !== field) return 'pi pi-chevron-down small';
    return this.sortDirection === 'asc' ? 'pi pi-arrow-up small text-primary' : 'pi pi-arrow-down small text-primary';
  }
  getDuplicateCount(): number {
    return this.importedLeadsPreview.filter(row => {
      const mapped: any = {};
      this.fieldMappings.forEach(m => {
        if (m.mappedTo) mapped[m.mappedTo] = row[m.csvColumn];
      });

      return this.leads.some(existing => {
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
  confirmDeleteLeadRow(): void {
    if (!this.selectedLead) return;

    const name = `${this.selectedLead.firstName || ''} ${this.selectedLead.lastName || ''}`.trim();
    this.leadsService.delete(this.selectedLead.id).subscribe({
      next: () => {
        this.displayDeleteLeadDialog = false;
        this.messageService.add({
          severity: 'success',
          summary: 'Lead Deleted',
          detail: `"${name || 'Lead'}" was removed successfully.`,
          life: 4000
        });
        this.selectedLead = null;
        this.loadLeadsFromApi();
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete lead.' });
      }
    });
  }
  /** A blank form every time: Cancel on an edit used to leave that lead in it, still in edit mode. */
  openNewLead() {
    this.editingLead = null;
    this.displayNewLeadDialog = true;
  }
  openImport() { this.displayImportDialog = true; }
  openPopUp(type: string) {
    if (type === 'settings') this.displaySettingsDialog = true;
    if (type === 'charts') this.displayChartDialog = true;
    if (type === 'filter') this.displayFilterDialog = true;
  }
  navigateTo(stage: string) {
    const path = stage.toLowerCase().replace(/\s+/g, '');
    const base = '/crm/leads/';

    switch (path) {
      case 'leads': this.router.navigateByUrl(base + 'list'); break;
      case 'contacts': this.router.navigateByUrl(base + 'contact-list'); break;
      case 'accounts': this.router.navigateByUrl(base + 'accounts'); break;
      case 'opportunities': this.router.navigateByUrl(base + 'opportunities-list'); break;
      case 'product': this.router.navigateByUrl(base + 'products'); break;
      case 'pricebooks': this.router.navigateByUrl(base + 'price'); break;
      case 'calendar': this.router.navigateByUrl(base + 'calendar'); break;
      case 'analytics': this.router.navigateByUrl(base + 'analytics'); break;
      default: console.warn(`Destination ${stage} not defined`); break;
    }
  }
}