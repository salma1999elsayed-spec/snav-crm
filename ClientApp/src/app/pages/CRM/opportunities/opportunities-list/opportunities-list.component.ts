import { FORECAST_CATEGORIES, STAGE_FORECAST_CATEGORY, stageProbability } from '../opportunity-stage.util';
import { defaultCloseDate } from '../../shared/local-date.util';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { userDisplayName } from '../../shared/user-display.util';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { prependRecord } from '../../shared/newest-first.util';
import { CrmPageApi, ServerFilter, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { SortHeaderDirective } from '../../shared/sort-header.directive';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { CrmUsersService } from '../../shared/crm-users.service';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { DataImportWizardModule } from '../../shared/data-import-wizard/data-import-wizard.module';
import { OPPORTUNITY_IMPORT_SCHEMA, ImportResult, ImportAction, ImportRowMatch } from '../../shared/data-import-wizard/import-schema';
import { Component, OnInit, OnDestroy, ChangeDetectorRef, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, Subscription, firstValueFrom, forkJoin, of, throwError } from 'rxjs';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CrmBulkActionsComponent } from '../../shared/record-actions/crm-bulk-actions.component';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { map, tap } from 'rxjs/operators';
import { CrmCampaignSelectComponent } from '../../shared/campaigns/crm-campaign-select.component';
import { CrmRecordChangesService } from '../../api/crm-record-changes.service';
import { catchError } from 'rxjs/operators';
import { Router, ActivatedRoute } from '@angular/router';
import { CheckboxModule } from 'primeng/checkbox';
import { CrmDataService, CrmPricebook } from '../../leads/crm-data.service';
import { CatalogService } from '../../products/catalog.service';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedToast } from '../../../../shared/assign-label-dialog/assign-label-dialog.component';
import { LabelApiService, ListRowLabels } from '../../../../shared/assign-label-dialog/label-api.service';
import { CrmLabelPillsComponent } from '../../../../shared/assign-label-dialog/label-pills.component';
import { OpportnitiesService } from '../opportnities.service';
import { OPPORTUNITY_LEAD_SOURCES } from '../opportunity-options';
import { AccountsService, extractApiErrorMessage } from '../../accounts/accounts.service';
import { MenuItem, MessageService } from 'primeng/api';
import { Menu, MenuModule } from 'primeng/menu';
import { CrmDeleteConfirmDialogComponent } from '../../shared/delete-confirm-dialog/crm-delete-confirm-dialog.component';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess, noPermissionHint } from '../../shared/record-access';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { ToastModule } from 'primeng/toast';
import { OpportunityDto } from '../../crm-api.models';
import { CrmLookupItem, lookupLabel } from '../../crm-lookup.util';
import { DEFAULT_OPPORTUNITY_STAGE, findStageId, stageForId } from '../opportunity-stage.util';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { parseServerTimestamp } from '../../crm-payload.util';
import { ListViewService, SavedListView } from '../../shared/list-view.service';
import { ListViewController } from '../../shared/list-view-controller';
import { ColumnLayout, ListColumn, ListLayout, listCellText } from '../../shared/list-columns';
import { ListViewMenuComponent } from '../../shared/column-picker/list-view-menu.component';
import { ListViewPinComponent } from '../../shared/column-picker/list-view-pin.component';
export interface Opportunity {
  id: string;
  name: string;
  accountName: string;
  stage: string;
  closeDate: string;
  ownerAlias: string;
  /** The owner's user id (assignTo); ownerAlias is their name. */
  ownerId?: string;
  pricebookId?: string;
  /** The account by id; accountName is its name. */
  accountId?: string;
  /** The Primary Campaign Source picked on the New Opportunity form. */
  primaryCampaignId?: string;
  amount?: number;
  /** What the amount is in: the main quotation's currency; none on a deal without one. */
  currencyCode?: string;
  probability?: number;
  type?: string;
  leadSource?: string;
  description?: string;
  nextStep?: string;
  createdDate: Date | null;
    forecastCategory?: string;
  selected?: boolean;
}

export interface ListViewOption { id: string; label: string; }

/** The New Opportunity form's values (OpportunitiesListComponent.newOppForm). */
export interface NewOpportunityValues {
  name: string;
  accountId: string;
  closeDate: string;
  amount: number | null;
  opportunityTypeId: string;
  leadSource: string;
  stage: string;
  probability: number | null;
  pricebookId: string;
  ownerId: string;
  primaryCampaignId: string;
  description: string;
}
@Component({
  selector: 'app-opportunities-list',
  standalone: true,
  imports: [CrmBulkActionsComponent, CrmBulkStatusDialogComponent, SortHeaderDirective, CrmRecordPickerComponent, CrmDatePipe, CrmDescriptionComponent, CrmCampaignSelectComponent, CrmChangeOwnerDialogComponent, CrmCommunicationActionsComponent, CommonModule, FormsModule, ReactiveFormsModule, AssignLabelDialogComponent, CrmLabelPillsComponent, CheckboxModule, DataImportWizardModule, CrmListPaginatorComponent, ToastModule, MenuModule, CrmDeleteConfirmDialogComponent, ListViewMenuComponent, ListViewPinComponent],
  providers: [MessageService],
  templateUrl: './opportunities-list.component.html',
  styleUrl: './opportunities-list.component.scss',
})
export class OpportunitiesListComponent implements OnInit, OnDestroy {

  // ── Data Import Wizard ────────────────────────────────────────────────────
  displayImportWizard = false;
  importSchema = OPPORTUNITY_IMPORT_SCHEMA;

  /**
   * Arrow property, not a method: the wizard calls this through an @Input, so it has
   * to carry its own `this`.
   */
  importCommit = (rows: any[], action: ImportAction, matches?: ImportRowMatch[]) =>
    this.opportunitiesService.importOpportunities(rows, action, matches);
  importMatch = (rows: any[]) => this.opportunitiesService.matchOpportunities(rows);

  onImportFinished(result: ImportResult): void {
    this.loadOpportunitiesFromApi();
  }

pricebooks: CrmPricebook[] = [];
private pbSub!: Subscription;

  opportunities: any[] = [];
  private sub!: Subscription;
  private allAccounts: { id: string; name: string }[] = [];

currentView: 'table' | 'kanban' = 'table';
  activeListView = 'all';
  showListViewMenu = false;
  showNewModal     = false;
    newOppSubmitted = false;
  /**
   * The columns the Opportunities list can show (Select Fields to Display). Opportunity Name always shows; the rest
   * show by default, and Type, Lead Source, Forecast Category and Next Step can be added.
   */
  static readonly COLUMNS: ListColumn[] = [
    { key: 'name', label: 'Opportunity Name', locked: true, default: true, sortable: true },
    { key: 'accountName', label: 'Account Name', default: true, sortable: true },
    { key: 'stage', label: 'Stage', default: true, sortable: true },
    { key: 'closeDate', label: 'Close Date', default: true, sortable: true },
    { key: 'ownerAlias', label: 'Opportunity Owner Alias', default: true, sortable: true },
    { key: 'amount', label: 'Amount', default: true, sortable: true, className: 'col-amount' },
    { key: 'probability', label: 'Probability (%)', default: true, sortable: true, className: 'col-probability' },
    { key: 'labels', label: 'Labels', default: true, className: 'col-labels' },
    { key: 'type', label: 'Type' },
    { key: 'leadSource', label: 'Lead Source' },
    { key: 'forecastCategory', label: 'Forecast Category' },
    { key: 'nextStep', label: 'Next Step' },
    { key: 'createdDate', label: 'Created Date', sortable: true },
  ];

  /** The columns on screen, in order; a saved view keeps them. */
  readonly columns = new ColumnLayout(OpportunitiesListComponent.COLUMNS);

  /** A deal's Probability (%): the server's, else its stage's (as the deal's page shows it). */
  probabilityOf(opp: any): number {
    return typeof opp?.probability === 'number' ? opp.probability : stageProbability(opp?.stage);
  }

  /** The cells before Amount (check, # and the visible columns before it), which the Total Amount label spans. */
  get columnsBeforeAmount(): number {
    const at = this.columns.visible.findIndex(c => c.key === 'amount');
    return 2 + (at >= 0 ? at : this.columns.visible.length);
  }

  /** The cells after Amount (the visible columns after it and the actions). */
  get columnsAfterAmount(): number {
    const at = this.columns.visible.findIndex(c => c.key === 'amount');
    return (at >= 0 ? this.columns.visible.length - at - 1 : 0) + 1;
  }

  /** A saved view's filters on the page; the list reads page 1 again. */
  private applySavedFilters(f: Record<string, unknown>): void {
    const text = (key: string) => typeof f[key] === 'string' ? f[key] as string : '';
    const amount = (key: string) => typeof f[key] === 'number' ? f[key] as number : null;
    this.searchQuery = text('searchQuery');
    this.filterStage = text('filterStage');
    this.filterOwner = text('filterOwner');
    this.filterAmountMin = amount('filterAmountMin');
    this.filterAmountMax = amount('filterAmountMax');
    this.activeListView = this.listViewOptions.find(v => v.id === f['listView'])?.id ?? 'all';
    this.showListViewMenu = false;
    this.paging.reset();
  }

  /** A view's columns and sort; its filters follow and reload the list. */
  private applyLayout(layout: ListLayout): void {
    this.columns.apply(layout.columns);
    this.sortField = layout.sort?.field ?? '';
    this.sortAsc = layout.sort?.direction !== 'desc';
    this.paging.sort = this.sortField
      ? { field: OpportunitiesListComponent.SORT_FIELDS[this.sortField] ?? this.sortField, dir: this.sortAsc ? 'asc' : 'desc' }
      : null;
  }

  /** Value of a column without its own cell template. */
  cellValue(opp: any, key: string): string {
    return listCellText(opp?.[key]);
  }

  /** A saved view from the view picker. */
  selectSavedView(view: SavedListView): void {
    this.showListViewMenu = false;
    this.listViewSearch = '';
    this.views.select(view);
  }

  /** The saved views matching the picker's search. */
  get filteredSavedViews(): SavedListView[] {
    const q = this.listViewSearch.toLowerCase();
    return this.views.savedViews.filter(v => v.name.toLowerCase().includes(q));
  }

  /** The selected saved view was deleted: back to the first built-in view. */
  onSavedViewDeleted(): void {
    this.setListView(this.listViewOptions[0].id);
  }

  showFilters      = false;
  showImportModal  = false;
  // showExportMenu   = false;
    isRefreshing     = false;

    selectedViewLabel = 'All Opportunities';
  selectedLayout: any = null;
  layouts: any[] = [];
  countries: any[] = [];

  listViewOptions: ListViewOption[] = [
    { id: 'all', label: 'All Opportunities' },
    { id: 'closing_next_month', label: 'Closing Next Month' },
    { id: 'closing_this_month', label: 'Closing This Month' },
    { id: 'my_opportunities', label: 'My Opportunities' },
    { id: 'new_this_week', label: 'New This Week' },
    { id: 'opportunity_pipeline', label: 'Opportunity Pipeline' },
    { id: 'won', label: 'Won' },
  ];
 // ── Filters ──────────────────────────────────────────────────────
  filterStage: string = '';
  filterOwner: string = '';
  filterAmountMin: number | null = null;
  filterAmountMax: number | null = null;

  get uniqueOwners(): string[] {
    const owners = this.opportunities.map(o => o.ownerAlias).filter(Boolean);
    return [...new Set(owners)];
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.filterStage) count++;
    if (this.filterOwner) count++;
    if (this.filterAmountMin !== null) count++;
    if (this.filterAmountMax !== null) count++;
    return count;
  }

  clearFilters(): void {
    this.filterStage = '';
    this.filterOwner = '';
    this.filterAmountMin = null;
    this.filterAmountMax = null;
    this.paging.reset();
  }

  searchQuery = '';
  // '' is the order the list was loaded in, which is newest first. A column header sorts by it.
  sortField = '';


  sortAsc = true;
  allSelected = false;
  
  stages = ['Qualify', 'Meet & Present', 'Propose', 'Negotiate', 'Closed Won', 'Closed Lost'];
  stageOptions = [
    { label: 'Qualify',        value: 'Qualify'        },
    { label: 'Meet & Present', value: 'Meet & Present' },
    { label: 'Propose',        value: 'Propose'        },
    { label: 'Negotiate',      value: 'Negotiate'      },
  ];

  listViewSearch = '';

  stageToProb: Record<string, number> = {
    'Qualify': 20,
    'Meet & Present': 40,
    'Propose': 60,
    'Negotiate': 80,
    'Closed Won': 100,
    'Closed Lost': 0,
  };

  leadSources: readonly string[] = OPPORTUNITY_LEAD_SOURCES;
  opportunityTypes = ['Existing Business', 'New Business', 'Upsell', 'Renewal'];

  stageToForecast: Record<string, string> = STAGE_FORECAST_CATEGORY;
  
  forecastCategoryOptions = [...FORECAST_CATEGORIES];

  /**
   * The New Opportunity form: name, account, close date and stage required; the
   * stage starts in Qualify with its probability, the owner is the signed-in user. Save & New
   * resets it to these defaults (newOppDefaults) and keeps the modal open.
   */
  readonly newOppForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    accountId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    closeDate: new FormControl('', { nonNullable: true, validators: Validators.required }),
    amount: new FormControl<number | null>(null, Validators.min(0)),
    opportunityTypeId: new FormControl('', { nonNullable: true }),
    leadSource: new FormControl('', { nonNullable: true }),
    stage: new FormControl(DEFAULT_OPPORTUNITY_STAGE, { nonNullable: true, validators: Validators.required }),
    probability: new FormControl<number | null>(stageProbability(DEFAULT_OPPORTUNITY_STAGE), [Validators.min(0), Validators.max(100)]),
    pricebookId: new FormControl('', { nonNullable: true }),
    ownerId: new FormControl('', { nonNullable: true }),
    primaryCampaignId: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
  });

  /** The server's opportunity types (OpportunityTypes), for the Type picklist. */
  opportunityTypeOptions: { label: string; value: string }[] = [];

  exportOptions: any[] = [];
  importOptions: any[] = [];
  // ── Import state ─────────────────────────────────────────────────────
  importStep = 1;
  importFileSelected = false;
    importFileName     = ''; 
      importDone         = false;
  importPreviewCount = 0;
  importData: any[]  = [];
  fieldMappings: { csvColumn: string; mappedTo: string; sample: string }[] = [];
 
  mappableFields = [
    { label: 'Opportunity Name', value: 'name'            },
    { label: 'Account Name',     value: 'accountName'     },
    { label: 'Stage',            value: 'stage'           },
    { label: 'Close Date',       value: 'closeDate'       },
    { label: 'Amount',           value: 'amount'          },
    { label: 'Probability (%)',  value: 'probability'     },
    { label: 'Lead Source',      value: 'leadSource'      },
    { label: 'Description',      value: 'description'     },
    { label: 'Owner',            value: 'ownerAlias'      },
  ];
 
  // ── ASSIGN LABEL ─────────────────────────────────────────────────
  
  showAssignLabelModal  = false;
    showNoSelectionWarning = false;
        updateMode = 'keep';

  constructor(private crmData: CrmDataService,
     private router: Router,
     private cdRef: ChangeDetectorRef,
     private analyticsRoute: ActivatedRoute,
     private opportunitiesService: OpportnitiesService,
     private accountsService: AccountsService,
     private messageService: MessageService,
) { }

  /** The accounts a new opportunity can be on, picked by id. */
  get accountChoices(): { id: string; name: string }[] { return this.allAccounts; }


  /** The fields the New Opportunity form needs before it saves, by name (amount and probability when out of range). */
  get newOppMissingFields(): string[] {
    const c = this.newOppForm.controls;
    const named: [string, AbstractControl][] = [
      ['Opportunity Name', c.name], ['Account Name', c.accountId], ['Close Date', c.closeDate], ['Stage', c.stage],
      ['Amount', c.amount], ['Probability (%)', c.probability],
    ];
    return named.filter(([, control]) => control.invalid).map(([label]) => label);
  }

  /** Whether a field of the New Opportunity form shows its error: after a save was tried. */
  newOppError(field: keyof typeof this.newOppForm.controls): boolean {
    return this.newOppSubmitted && this.newOppForm.controls[field].invalid;
  }

  /** Amount × Probability for the New Opportunity form, or null before an amount is entered. */
  get newOppExpectedRevenue(): number | null {
    const { amount, probability } = this.newOppForm.getRawValue();
    return Number(amount) > 0 ? Number(amount) * (Number(probability) || 0) / 100 : null;
  }

  /** Active price books only: an inactive one sells nothing, so it is not offered (no warning to dismiss). */
  get activePricebooks(): CrmPricebook[] {
    return this.pricebooks.filter(pb => pb.isActive);
  }

  /** The owner choices, with the signed-in user first known even before the user list has loaded. */
  get newOppOwnerChoices(): { label: string; value: string }[] {
    const me = currentUserId();
    return !me || this.ownerChoices.some(o => o.value === me)
      ? this.ownerChoices
      : [{ label: currentUserName() || 'Me', value: me }, ...this.ownerChoices];
  }

  private showError(summary: string, err: any, fallback: string): void {
    this.messageService.add({ severity: 'error', summary, detail: extractApiErrorMessage(err, fallback), life: 6000 });
  }

  /** The tenant's OpportunityStages, to name the stage behind each record's opportunityStageId. */
  private stagesLookup: CrmLookupItem[] = [];

  // Moved to OpportnitiesService so the CRM home page's New Opportunity form builds the
  // identical request. The account lookup this page already holds is what it needs from here.
  private toOpportunityDto(o: any): OpportunityDto {
    return this.opportunitiesService.toOpportunityDto(o, this.allAccounts);
  }

  private fromOpportunityDto(dto: any): any {
    const accountId = dto.accountId && typeof dto.accountId === 'object' ? dto.accountId.id : dto.accountId;
    const account = this.allAccounts.find(a => a.id === accountId);
    // Every field is the server's: its amount is rolled up from the deal's products there.
    return {
      id: dto.id,
      name: dto.description,
      // Named by the gateway for the page ($names): no read of every account to look it up.
      accountName: account?.name || dto.$names?.account || '',
      accountId,
      // Named from the stage lookup. A record with a stage id used to get '' here, which is the
      // blank stage converted leads showed; one without a stage starts in Qualify.
      stage: this.stageOf(dto),
      closeDate: dto.expectedCloseDate,
      // assignTo is the owner's user id (or a lookup item): shown as their name.
      ownerId: typeof dto.assignTo === 'object' ? (dto.assignTo?.id || '') : (dto.assignTo || ''),
      ownerAlias: dto.assignTo?.text || userDisplayName(typeof dto.assignTo === 'object' ? (dto.assignTo?.id || '') : (dto.assignTo || '')),
      amount: dto.amount,
      ...(dto.currencyCode ? { currencyCode: dto.currencyCode } : {}),
      // The server's probability; a deal without one shows its stage's.
      ...(typeof dto.probability === 'number' ? { probability: dto.probability } : {}),
      description: dto.note,
      createdDate: parseServerTimestamp(dto.createdAt),
      // Kept by the server (OpportunityResponse LeadSource, PriceBookId, PrimaryCampaignId).
      ...(dto.leadSource ? { leadSource: dto.leadSource } : {}),
      ...(dto.priceBookId ? { pricebookId: dto.priceBookId } : {}),
      ...(dto.primaryCampaignId ? { primaryCampaignId: dto.primaryCampaignId } : {}),
    };
  }

  /** An id the lookup does not know (it failed to load) falls back to Qualify, rather than a blank stage. */
  private stageOf(dto: any): string {
    return stageForId(this.stagesLookup, dto.opportunityStageId) || DEFAULT_OPPORTUNITY_STAGE;
  }

  /** Shows a just-created opportunity as the first row, before the reload that follows. */
  private showCreatedOpportunity(res: any, dto: OpportunityDto, v: NewOpportunityValues): void {
    if (!res?.data?.id) { return; }
    // As the request sent it (the stage, amount, price book, lead source and campaign are the server's fields), until
    // the reload that follows brings the server's copy.
    const created = this.fromOpportunityDto({ ...dto, ...res.data, createdAt: res.data.createdAt ?? new Date() });
    this.opportunities = prependRecord(this.opportunities, {
      ...created, stage: v.stage, amount: Number(v.amount) || 0, probability: Number(v.probability),
      pricebookId: v.pricebookId || undefined, leadSource: v.leadSource, primaryCampaignId: v.primaryCampaignId || undefined,
    });
  }

  /** The page shown, read again from the server (after a save, or a change made elsewhere). */
  loadOpportunitiesFromApi(): void {
    this.paging.load();
  }

  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private readonly catalog = inject(CatalogService);
  private recordChangesSub?: Subscription;

ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.OPPORTUNITIES).then(a => this.access = a);
    // A deal, or an account named in the list, changed on another page or tab: read the server again.
    this.recordChangesSub = this.recordChanges.watch(['Opportunitys', 'Accounts']).subscribe(() => this.loadOpportunitiesFromApi());
    // Analytics funnel links here with ?stage=..., so the table opens filtered to the
    // stage that was clicked.
    this.analyticsRoute.queryParamMap.subscribe(params => {
      const stage = params.get('stage');
      // filteredOpportunities is a getter, so setting the field is all that is needed.
      if (stage) { this.filterStage = stage; this.paging.reset(); }
    });

    this.initOptions();
    this.initExportOptions();
    this.selectedViewLabel = 'All Opportunities';

    // The stages once, then the first page (its rows name their stage from them; accounts come named).
    this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([] as CrmLookupItem[]))).subscribe(stages => {
      this.stagesLookup = stages;
      this.paging.load();
    });
    this.crmUsers.users().subscribe(users => this.ownerChoices = users.map(u => ({ label: u.name, value: u.id })));

    // The price books (the server's, a handful) for New Opportunity's price book picker.
    this.pbSub = this.catalog.pricebooks().subscribe({
      next: list => { this.pricebooks = list; },
      error: () => { this.pricebooks = []; },
    });

    // The stage sets the probability; a probability typed afterwards is kept.
    this.stageSub = this.newOppForm.controls.stage.valueChanges.subscribe(stage => {
      if (stage) { this.newOppForm.controls.probability.setValue(this.stageToProb[stage] ?? stageProbability(stage), { emitEvent: false }); }
    });
  }
  ngOnDestroy(): void { 
    this.sub?.unsubscribe();
    this.recordChangesSub?.unsubscribe();
  this.pbSub?.unsubscribe();
    this.stageSub?.unsubscribe();
    this.rowLabels.dispose();
    this.views.destroy();
 }
  initOptions(): void {
    this.importOptions = [
      { label: 'Import Opportunities', icon: 'pi pi-upload', command: () => this.displayImportWizard = true }
    ];
  }
    initExportOptions(): void {
    this.exportOptions = [
      { label: 'Export as CSV', command: () => this.exportCSV() },
    ];
  }
 
  loadCountries(): void {
    this.countries = [
      { name: '--None--', code: null }, { name: 'Egypt', code: 'EG' },
      { name: 'Saudi Arabia', code: 'SA' }, { name: 'United States', code: 'US' },
    ];
  }

openDetail(opp: any): void {
  if (!opp?.id) return;
  this.router.navigate(['/crm/leads/opportunity-detail', opp.id]);
}
get kanbanStages() {
  return this.stages.map(stage => ({
    stage,
    opps: this.filteredOpportunities.filter(o => o.stage === stage),
    total: this.filteredOpportunities
      .filter(o => o.stage === stage)
      .reduce((s, o) => s + (o.amount ?? 0), 0),
  }));
}

getStageColor(stage: string): string {
  const colors: Record<string, string> = {
    'Qualify':        'var(--brand-primary)',
    'Meet & Present': '#06b6d4',
    'Propose':        'var(--brand-warning)',
    'Negotiate':      '#ec4899',
    'Closed Won':     'var(--brand-success)',
    'Closed Lost':    'var(--brand-danger)',
  };
  return colors[stage] ?? 'var(--brand-text-secondary)';
}
isOverdue(date: string): boolean { return new Date(date) < new Date(); }

  /**
   * Pages the table's rows. Only the table: the record count, the "Total Pipeline" row, the
   * Kanban grouping and everything the selection does keep reading filteredOpportunities whole,
   * because a pipeline total or a select-all that covered one page of the matches would be
   * telling you something different from what it says.
   */
  readonly paging = new ServerPaging<Opportunity>(
    (pageIndex, pageSize, sort) => this.pageApi.page('Opportunitys', pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      map(page => ({ items: page.items.map((d: any) => this.fromOpportunityDto(d)) as Opportunity[], total: page.total })),
      tap(page => this.afterPage(page.items))),
  );
  private readonly pageApi = inject(CrmPageApi);
  private readonly crmUsers = inject(CrmUsersService);
  /** Declared after `paging` and `pageApi`, which a pinned view uses to reload. Saved list views (CRMListViews) next to the built-in ones: filters, columns, sort and the user's pinned default. */
  readonly views = new ListViewController(inject(ListViewService), 'opportunity', inject(MessageService), {
    readFilters: () => ({
      searchQuery: this.searchQuery || '', filterStage: this.filterStage, filterOwner: this.filterOwner,
      filterAmountMin: this.filterAmountMin, filterAmountMax: this.filterAmountMax,
      // The built-in view it was made from, so "Copy of Won" keeps showing won deals.
      listView: this.activeListView,
    }),
    applyFilters: f => this.applySavedFilters(f),
    readLayout: () => ({ columns: this.columns.keys(), sort: this.sortField ? { field: this.sortField, direction: this.sortAsc ? 'asc' : 'desc' } : null }),
    applyLayout: layout => this.applyLayout(layout),
    openBuiltIn: name => { if (this.listViewOptions.some(v => v.id === name)) { this.setListView(name); } },
  });
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** Owner filter choices: every user, by id (the server keeps the owner's user id). */
  ownerChoices: { label: string; value: string }[] = [];

  /** The page shown: the server searched, filtered, sorted and paged it (serverQuery). */
  get filteredOpportunities(): Opportunity[] {
    return this.paging.items;
  }

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    name: 'Description', accountName: 'AccountId', stage: 'OpportunityStageId', closeDate: 'ExpectedCloseDate',
    ownerAlias: 'AssignTo', amount: 'Amount', probability: 'Probability', createdDate: 'CreatedAt',
  };

  /** The search, the filters panel and the list view, as the server's filters. */
  private serverQuery(): ServerPageQuery {
    const today = new Date();
    const dateOnly = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString();
    const stageId = (name: string) => name ? findStageId(this.stagesLookup, name) ?? null : null;
    const filters: Record<string, ServerFilter | null> = {
      OpportunityStageId: stageId(this.filterStage),
      AssignTo: this.filterOwner || null,
      Amount: null,
    };
    if (this.filterAmountMin !== null) { filters['Amount'] = { value: String(this.filterAmountMin), op: 'gte' }; }
    if (this.filterAmountMax !== null) {
      // One filter per field: a max with a min is applied on the page (rare; both bounds at once).
      if (this.filterAmountMin === null) { filters['Amount'] = { value: String(this.filterAmountMax), op: 'lte' }; }
    }
    switch (this.activeListView) {
      case 'closing_next_month':
        filters['ExpectedCloseDate'] = { value: dateOnly(new Date(today.getFullYear(), today.getMonth() + 2, 0)), op: 'lte' };
        break;
      case 'closing_this_month':
        filters['ExpectedCloseDate'] = { value: dateOnly(new Date(today.getFullYear(), today.getMonth() + 1, 0)), op: 'lte' };
        break;
      case 'my_opportunities':
        filters['AssignTo'] = currentUserId() || null;
        break;
      case 'new_this_week':
        filters['CreatedAt'] = { value: new Date(today.getTime() - 7 * 86400000).toISOString(), op: 'gte' };
        break;
      case 'won':
        filters['OpportunityStageId'] = stageId('Closed Won');
        break;
    }
    return { search: this.searchQuery, filters };
  }

  /** After a page: the rows the rest of the list reads, their labels, and the emails of their accounts. */
  private afterPage(rows: Opportunity[]): void {
    this.opportunities = rows as any[];
    this.rowLabels.load(this.opportunities.map(o => o.id));
    this.loadAccountEmails(rows);
    this.cdRef.detectChanges();
  }

  /** The search, a filter or the list view changed: page 1 again, once typing pauses. */
  onQueryChange(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.paging.reset(), 300);
  }

  get filteredListViewOptions() {
    const q = this.listViewSearch.toLowerCase();
    return this.listViewOptions.filter(lv => lv.label.toLowerCase().includes(q));
  }

  /** Sorts on the server by the column (ascending, then descending). */
  sortBy(field: string) {
    if (this.sortField === field) this.sortAsc = !this.sortAsc;
    else { this.sortField = field; this.sortAsc = true; }
    this.paging.sort = { field: OpportunitiesListComponent.SORT_FIELDS[field] ?? field, dir: this.sortAsc ? 'asc' : 'desc' };
    this.paging.reset();
  }
  setListView(id: string) {
    // A saved view's filters, columns and sort go with it: "All Opportunities" is every deal.
    const leavingSavedView = !!this.views.selected;
    this.views.clearSelection();
    if (leavingSavedView) {
      this.searchQuery = '';
      this.filterStage = '';
      this.filterOwner = '';
      this.filterAmountMin = null;
      this.filterAmountMax = null;
    }
    this.activeListView = id;
    this.showListViewMenu = false;
    this.listViewSearch = '';
    this.paging.reset();
  }
  getListViewLabel(): string {
    return this.views.selected?.name ?? this.listViewOptions.find(l => l.id === this.activeListView)?.label ?? 'List View';
  }
  toggleSelectAll() {
    this.allSelected = !this.allSelected;
    this.filteredOpportunities.forEach(o => o.selected = this.allSelected);
  }
  selectedCount() {
    return this.filteredOpportunities.filter(o => o.selected).length;
  }
  /** A clean New Opportunity form: Qualify with its probability, the default close date, the signed-in owner. */
  private newOppDefaults(): NewOpportunityValues {
    return {
      name: '', accountId: '', closeDate: defaultCloseDate(), amount: null,
      opportunityTypeId: '', leadSource: '',
      stage: DEFAULT_OPPORTUNITY_STAGE, probability: this.stageToProb[DEFAULT_OPPORTUNITY_STAGE] ?? stageProbability(DEFAULT_OPPORTUNITY_STAGE),
      pricebookId: '', ownerId: currentUserId(), primaryCampaignId: '', description: '',
    };
  }

  /** Back to a clean form: every value to its default and no error shown, ready for the next deal. */
  private resetNewOppForm(): void {
    this.newOppForm.reset(this.newOppDefaults());
    this.newOppSubmitted = false;
  }

  private stageSub?: Subscription;

  openNewModal() {
    this.cloneSource = null;
    this.resetNewOppForm();
    this.showNewModal = true;
    if (!this.opportunityTypeOptions.length) {
      this.opportunitiesService.getOpportunityTypesLookup().pipe(catchError(() => of([] as CrmLookupItem[])))
        .subscribe(types => this.opportunityTypeOptions = (types || []).filter(t => t.id).map(t => ({ label: lookupLabel(t), value: t.id! })));
    }
  }

  /** Cancel (or ✕, or a click outside): closes without saving; the next open starts clean. */
  closeNewModal(): void {
    if (this.savingOpportunity) { return; }
    this.showNewModal = false;
    this.cloneSource = null;
    this.resetNewOppForm();
  }

  /** The create request for the New Opportunity form: the account, owner and type by id, the amount and the probability. */
  private newOppDto(v: NewOpportunityValues): OpportunityDto {
    const probability = Number(v.probability);
    const amount = Number(v.amount);
    return {
      ...this.toOpportunityDto({
        name: v.name.trim(),
        accountId: v.accountId,
        closeDate: v.closeDate,
        ownerAlias: v.ownerId,
        description: v.description,
      }),
      ...(v.amount != null && String(v.amount) !== '' && Number.isFinite(amount) ? { amount } : {}),
      ...(v.probability != null && String(v.probability) !== '' && Number.isFinite(probability) ? { probability } : {}),
      opportunityTypeId: v.opportunityTypeId || undefined,
      primaryCampaignId: v.primaryCampaignId || undefined,
      leadSource: v.leadSource || undefined,
      priceBookId: v.pricebookId || undefined,
    } as OpportunityDto;
  }

  savingOpportunity = false;

  /** Save: creates the deal, closes the modal and opens the new deal's page. */
  saveOpportunity(): void {
    this.createOpportunity(created => {
      this.showNewModal = false;
      this.cloneSource = null;
      this.resetNewOppForm();
      if (created?.id) { this.openDetail(created); }
    });
  }

  /**
   * Save & New: creates the deal and, only once the server has it, says so and resets the form in
   * the still-open modal for the next one. A refused create keeps what was typed, to correct it.
   */
  saveOpportunityAndNew(): void {
    this.createOpportunity(created => {
      this.messageService.add({ severity: 'success', summary: 'Opportunity created',
        detail: `"${created?.name || 'The opportunity'}" was created.`, life: 3000 });
      this.cloneSource = null;
      this.resetNewOppForm();
    });
  }

  /** Validates the form and sends the create; `done` runs on the server's success only. */
  private createOpportunity(done: (created: { id?: string; name?: string } | null) => void): void {
    this.newOppSubmitted = true;
    this.newOppForm.markAllAsTouched();
    const missing = this.newOppMissingFields;
    if (missing.length) {
      this.messageService.add({ severity: 'warn', summary: 'Review the errors on this page', detail: `Check ${missing.join(', ')}.`, life: 4000 });
      return;
    }
    if (this.savingOpportunity) { return; }
    this.savingOpportunity = true;
    const values = this.newOppForm.getRawValue();
    const dto = this.newOppDto(values);
    this.opportunitiesService.add(dto, values.stage).subscribe({
      next: (res: any) => {
        this.savingOpportunity = false;
        this.showCreatedOpportunity(res, dto, values);
        this.loadOpportunitiesFromApi();
        done(res?.data?.id ? { id: res.data.id, name: values.name.trim() } : null);
        this.cdRef.detectChanges();
      },
      error: (err: any) => {
        this.savingOpportunity = false;
        this.showError('Opportunity not created', err, 'Failed to create the opportunity.');
        this.cdRef.detectChanges();
      }
    });
  }
   openImportModal(): void {
    // Opens the shared Data Import Wizard: matching rules, the three import actions and a real CSV parser.
    this.showImportModal = false;
    this.displayImportWizard = true;
  }
 
  onImportFileChange(event: any): void {
    const file = event.target?.files?.[0];
    if (!file) return;
    this.importFileSelected = true;
    this.importFileName     = file.name;   // ← uses the declared property
 
    // Read CSV and build field mappings
    const reader = new FileReader();
    reader.onload = (e: any) => {
      const text  = e.target.result as string;
      const lines = text.split('\n').filter(l => l.trim());
      if (lines.length < 2) return;
 
      const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
      const dataRows = lines.slice(1).map(l =>
        l.split(',').map(c => c.trim().replace(/"/g, ''))
      );
 
      this.importPreviewCount = dataRows.length;
      this.importData         = dataRows.map(row => {
        const obj: any = {};
        headers.forEach((h, i) => obj[h] = row[i] ?? '');
        return obj;
      });
       const autoMap: Record<string, string> = {
        'name': 'name', 'opportunity name': 'name', 'opportunity': 'name',
        'account': 'accountName', 'account name': 'accountName',
        'stage': 'stage',
        'close date': 'closeDate', 'close': 'closeDate', 'date': 'closeDate',
        'amount': 'amount', 'value': 'amount',
        'probability': 'probability', 'prob': 'probability',
        'lead source': 'leadSource', 'source': 'leadSource',
        'owner': 'ownerAlias', 'owner alias': 'ownerAlias',
        'description': 'description', 'notes': 'description',
      };
 
      this.fieldMappings = headers.map((h, _i) => ({
        csvColumn: h,
        mappedTo:  autoMap[h.toLowerCase()] ?? '',
        sample:    this.importData[0]?.[h] ?? '',
      }));
 
      this.cdRef.detectChanges();
    };
    reader.readAsText(file);
  }
 
  nextImportStep(): void { if (this.importStep < 3) this.importStep++; }
  prevImportStep(): void { if (this.importStep > 1) this.importStep--; }
 
  finishImport(): void {
    // Apply field mappings and add to service
    const mappingMap: Record<string, string> = {};
    this.fieldMappings.forEach(m => {
      if (m.mappedTo) mappingMap[m.csvColumn] = m.mappedTo;
    });
 
    this.importData.forEach(row => {
      const opp: any = { id: Date.now().toString() + Math.random(), createdDate: new Date() };
      Object.keys(mappingMap).forEach(csvCol => {
        const field = mappingMap[csvCol];
        opp[field]  = row[csvCol] ?? '';
      });
 
      // Defaults
      if (!opp.name) return;
      opp.ownerAlias  = opp.ownerAlias  || 'SAli';
      opp.stage       = opp.stage       || 'Qualify';
      opp.closeDate   = opp.closeDate   || defaultCloseDate();
      opp.amount      = opp.amount ? Number(opp.amount) : undefined;
      opp.probability = opp.probability ? Number(opp.probability) : this.stageToProb[opp.stage] ?? 20;

      this.opportunitiesService.add(this.toOpportunityDto(opp)).subscribe();
    });

    this.loadOpportunitiesFromApi();
    this.importDone = true;
  }
openAssignLabel(): void {
    if (this.selectedCount() === 0) {
      this.showNoSelectionWarning = true;
      setTimeout(() => this.showNoSelectionWarning = false, 3000);
      return;
    }
    this.showAssignLabelModal = true;
  }
  /** The labels of the opportunities on the page, read from the server after them. */
  readonly rowLabels = new ListRowLabels(inject(LabelApiService), 'opportunity',
    reason => this.messageService.add({ severity: 'warn', summary: 'Labels not loaded', detail: reason, life: 6000 }));

  /** Change Owner: one row from its button, or the ticked rows from the selection bar. */
  showOwnerDialog = false;
  ownerTargets: OwnedRecord[] = [];
  openOwnerFor(opps: any[]): void {
    if (!opps.length) { return; }
    this.ownerTargets = opps.map(o => ({ id: o.id, name: o.name || 'Opportunity', ownerId: o.ownerId || null }));
    this.showOwnerDialog = true;
  }
  openOwnerForSelected(): void {
    const ids = new Set(this.getSelectedIds());
    this.openOwnerFor(this.opportunities.filter(o => ids.has(o.id)));
  }

  /** The rows show the new owner at once; the list reloads from the server. */
  onOwnerChanged(result: OwnerChangeResult): void {
    const moved = new Set(result.changed);
    const update = (o: any) => moved.has(o.id) ? { ...o, ownerId: result.owner.id, ownerAlias: result.owner.name } : o;
    this.opportunities = this.opportunities.map(update);
    this.filteredOpportunities.forEach(o => o.selected = false);
    this.allSelected = false;
    this.loadOpportunitiesFromApi();
  }

  getSelectedIds(): string[] {
    return this.filteredOpportunities.filter(o => o.selected).map(o => o.id);
  }

  /** Account emails by account id. Opportunities carry no email; the Email actions reach the account. */
  private accountEmails = new Map<string, string>();

  /** Account names by account id, for rows the page came back without one. */
  private accountNames = new Map<string, string>();

  /**
   * The emails of the page's accounts, and the names of those the page did not name: one small read of
   * those accounts, by id. The Opportunities page comes without the gateway's account names ($names), so
   * every row's Account Name was blank.
   */
  private loadAccountEmails(rows: Opportunity[]): void {
    rows.forEach((o: any) => { if (!o.accountName && this.accountNames.has(o.accountId)) { o.accountName = this.accountNames.get(o.accountId); } });
    const ids = [...new Set(rows.map((o: any) => o.accountId)
      .filter((id: string) => !!id && (!this.accountEmails.has(id) || !this.accountNames.has(id))))];
    if (!ids.length) { return; }
    this.pageApi.page('Accounts', 1, ids.length + 5, { filters: { Id: { value: ids.join(','), op: 'in' } } }).subscribe({
      next: page => {
        page.items.filter((a: any) => a?.id && a?.email).forEach((a: any) => this.accountEmails.set(a.id, a.email));
        page.items.forEach((a: any) => {
          const name = a?.name ?? a?.description;
          if (a?.id && name) { this.accountNames.set(a.id, name); }
        });
        rows.forEach((o: any) => { if (!o.accountName && this.accountNames.has(o.accountId)) { o.accountName = this.accountNames.get(o.accountId); } });
        this.cdRef.detectChanges();
      },
      // Without them each row simply has no Email action, and the header says there is no address.
      error: () => { },
    });
  }

  accountEmailFor(opp: any): string {
    return this.accountEmails.get(opp?.accountId) || '';
  }

  /** The selected opportunities' account emails. */
  get selectedEmails(): string[] {
    return this.filteredOpportunities.filter(o => o.selected).map(o => this.accountEmailFor(o));
  }

  onLabelsSaved(event: LabelsSaved): void {
    this.messageService.add(labelsSavedToast(event));
    this.filteredOpportunities.forEach(o => o.selected = false);
    this.allSelected = false;
    this.rowLabels.reload();
    this.cdRef.detectChanges();
  }
  exportCSV(): void {
    const headers = ['Name', 'Account', 'Stage', 'Close Date', 'Amount', 'Owner'];
    const rows    = this.filteredOpportunities.map(o => [
      o.name, o.accountName, o.stage, o.closeDate, o.amount ?? '', o.ownerAlias,
    ]);
    const csv  = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'opportunities.csv'; a.click();
    URL.revokeObjectURL(url);
  }
    trackById(_: number, item: Opportunity): string { return item.id; }
 
  refreshList(): void {
    this.isRefreshing = true;
    setTimeout(() => { this.isRefreshing = false; this.cdRef.detectChanges(); }, 800);
  }
  // ── Row menu: View Details, Edit, Change Owner, Change Stage, — Delete ─
  /** Edit, Change Owner, Change Stage and Delete follow the user's CRM.Opportunitys.Update / Delete keys. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private readonly permissions = inject(PermissionService);
  @ViewChild('oppRowMenu') oppRowMenu?: Menu;
  rowMenuItems: MenuItem[] = [];

  /** As on every CRM table; a deal's status is its stage, so Change Status is Change Stage here. */
  rowMenuFor(opp: Opportunity): MenuItem[] {
    const { canUpdate, canDelete } = this.access;
    return crmRowMenu({
      records: 'opportunities',
      view: () => this.openDetail(opp),
      edit: { run: () => this.editOpportunity(opp), allowed: canUpdate },
      changeOwner: { run: () => this.openOwnerFor([opp]), allowed: canUpdate },
      changeStatus: { label: 'Change Stage', run: () => this.openBulkChangeStage([opp]), allowed: canUpdate },
      more: [{ label: 'Clone', icon: 'pi pi-copy', command: () => this.cloneOpportunity(opp) }],
      delete: { run: () => this.askDelete([opp]), allowed: canDelete },
    });
  }

  // ── Change Stage for the selected deals ────────────────────────────────
  displayBulkStage = false;
  bulkStageIds: string[] = [];
  bulkStageNames: Record<string, string> = {};
  /** The open stages. Closing a deal asks for more (the Closed Won wizard, a lost reason), so it is done on the deal. */
  readonly bulkStageOptions: BulkStatusOption[] = ['Qualify', 'Meet & Present', 'Propose', 'Negotiate'].map(s => ({ label: s, value: s }));

  openBulkChangeStage(deals: Opportunity[] = this.filteredOpportunities.filter(o => o.selected)): void {
    if (!deals.length) { return; }
    this.bulkStageIds = deals.map(o => o.id);
    this.bulkStageNames = Object.fromEntries(deals.map(o => [o.id, o.name || 'Opportunity']));
    this.displayBulkStage = true;
  }

  /** One deal's stage, as its stage path saves it: OpportunityStageId with the stage's probability. A closed deal stays closed. */
  readonly applyOpportunityStage = (id: string, stage: string): Observable<unknown> => {
    const deal = this.opportunities.find(o => o.id === id);
    if (deal && (deal.stage === 'Closed Won' || deal.stage === 'Closed Lost')) {
      return throwError(() => new Error(`It is ${deal.stage}: reopen it from the deal.`));
    }
    const opportunityStageId = findStageId(this.stagesLookup, stage);
    if (!opportunityStageId) { return throwError(() => new Error(`The server has no "${stage}" stage.`)); }
    return this.opportunitiesService.edit(id, { opportunityStageId, probability: stageProbability(stage) } as any);
  };

  onBulkStageDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    const n = outcome.saved.length;
    this.messageService.add({ severity: 'success', summary: 'Stage updated',
      detail: `${n} opportunit${n === 1 ? 'y' : 'ies'} moved to "${outcome.status}".`, life: 4000 });
    this.loadOpportunitiesFromApi();
  }

  openRowMenu(event: Event, opp: Opportunity): void {
    this.rowMenuItems = this.rowMenuFor(opp);
    this.oppRowMenu?.toggle(event);
  }

  /** The deal the New Opportunity form was filled from (Clone), or null for a new one. */
  cloneSource: Opportunity | null = null;

  /**
   * Clone: the New Opportunity form, filled from this deal (name, account, close date, amount, type, lead source,
   * price book, owner, campaign, description and, for an open deal, its stage). Saving creates a new deal; the original
   * is not changed, and its products, quotes and history stay with it.
   */
  cloneOpportunity(opp: Opportunity): void {
    this.openNewModal();
    this.cloneSource = opp;
    const open = !!opp.stage && opp.stage !== 'Closed Won' && opp.stage !== 'Closed Lost';
    const stage = open ? opp.stage : DEFAULT_OPPORTUNITY_STAGE;
    this.newOppForm.patchValue({
      name: opp.name || '',
      accountId: opp.accountId || '',
      closeDate: opp.closeDate ? String(opp.closeDate).slice(0, 10) : this.newOppForm.controls.closeDate.value,
      amount: opp.amount ?? null,
      leadSource: opp.leadSource || '',
      stage,
      probability: open && opp.probability != null ? opp.probability : stageProbability(stage),
      pricebookId: opp.pricebookId || '',
      ownerId: opp.ownerId || this.newOppForm.controls.ownerId.value,
      primaryCampaignId: opp.primaryCampaignId || '',
      description: opp.description || '',
    });
    // The type is shown by name on the row: its id once the types are read.
    const typeName = (opp.type || '').trim().toLowerCase();
    if (typeName) {
      this.opportunitiesService.getOpportunityTypesLookup().pipe(catchError(() => of([] as CrmLookupItem[]))).subscribe(types => {
        const found = (types || []).find(t => t.id && lookupLabel(t).trim().toLowerCase() === typeName);
        if (found?.id && this.cloneSource === opp) { this.newOppForm.controls.opportunityTypeId.setValue(found.id); }
      });
    }
  }

  /** Edit opens the deal's page with its edit form open (?edit=1). */
  editOpportunity(opp: Opportunity): void {
    if (opp?.id) { this.router.navigate(['/crm/leads/opportunity-detail', opp.id], { queryParams: { edit: 1 } }); }
  }

  // ── Delete: asks first, then deletes on the server ─────────────────────
  toDelete: Opportunity[] = [];
  showDeleteConfirm = false;
  deleting = false;

  /** What the question names: the deal, or how many. */
  get deleteLabel(): string {
    return this.toDelete.length === 1 ? `Opportunity "${this.toDelete[0].name}"` : `${this.toDelete.length} opportunities`;
  }

  askDelete(opps: Opportunity[]): void {
    if (!opps.length) { return; }
    if (!this.access.canDelete) {
      this.messageService.add({ severity: 'warn', summary: 'Not allowed', detail: noPermissionHint('delete', 'opportunities') });
      return;
    }
    this.toDelete = opps;
    this.showDeleteConfirm = true;
  }

  confirmDelete(): void {
    const ids = this.toDelete.map(o => o.id);
    if (!ids.length || this.deleting) { return; }
    this.deleting = true;
    Promise.all(ids.map(id => firstValueFrom(this.opportunitiesService.delete(id)))).then(() => {
      this.messageService.add({ severity: 'success', summary: 'Deleted', detail: ids.length === 1 ? 'The opportunity was deleted.' : `${ids.length} opportunities were deleted.` });
    }).catch((err: any) => {
      this.showError('Not deleted', err, ids.length === 1 ? 'Failed to delete the opportunity.' : 'Failed to delete one or more opportunities.');
    }).finally(() => {
      this.deleting = false;
      this.showDeleteConfirm = false;
      this.toDelete = [];
      this.allSelected = false;
      this.loadOpportunitiesFromApi();
    });
  }

  deleteOpportunity(opp: Opportunity): void {
    this.askDelete([opp]);
  }

  deleteSelected(): void {
    this.askDelete(this.filteredOpportunities.filter(o => o.selected));
  }

getStageBadgeClass(stage: string): string {
    if (stage === 'Closed Won') return 'stage-won';
    if (stage === 'Closed Lost') return 'stage-lost';
    if (stage === 'Qualify' || stage === 'Meet & Present') return 'stage-early';
    if (stage === 'Negotiate') return 'stage-late';
    return 'stage-mid'; // Propose بتقع هنا كمرحلة وسطى
  }

  getWinRate(): number {
    const total = this.opportunities.length;
    const won   = this.opportunities.filter(o => o.stage === 'Closed Won').length;
    return total > 0 ? Math.round((won / total) * 100) : 0;
  }
 
 getTotalAmount(): number {
    return this.filteredOpportunities.reduce((s, o) => s + (o.amount ?? 0), 0);
  }

get pipelineStages() {
    return this.stages.map(stage => ({
      stage,
      opps:  this.opportunities.filter(o => o.stage === stage),
      total: this.opportunities.filter(o => o.stage === stage)
               .reduce((s, o) => s + (o.amount ?? 0), 0),
    }));
  }

}
