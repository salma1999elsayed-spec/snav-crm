import { userDisplayName } from '../../shared/user-display.util';
import { CrmPageApi } from '../../shared/server-paging';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';
import { EmailLogService, mailtoLink, mergeServerEmails } from '../../shared/email-log.service';
import { findStageId, opportunitySummary, stageForId, stageProbability } from '../../opportunities/opportunity-stage.util';
import { RecordRef, RecordTimelineService, TimelineItem, mergeServerActivities } from '../../shared/record-timeline.service';
import { joinDateAndTime } from '../../shared/date-time.util';
import { ActivityChangesService } from '../../shared/activity-changes.service';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { defaultFollowUpParent, findParent, parentServerId } from '../../shared/communication/activity-thread.util';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { CrmCustomFieldsComponent } from '../../shared/custom-fields/crm-custom-fields.component';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { toLocalDateString } from '../../shared/local-date.util';
import { CrmActivityToolbarComponent } from '../../shared/communication/crm-activity-toolbar.component';
import { CrmActivityTimelineComponent, CrmTimelineActivity, CrmActivityCompletion, CrmFollowUpRequest, fullRecordLink } from '../../shared/communication/crm-activity-timeline.component';
import { CrmActivityDialogsComponent } from '../../shared/communication/crm-activity-dialogs.component';
import { ActivityDialogContext, ActivityDraft, ActivityKind, CallDraft, EmailDraft, MeetingDraft, TaskDraft, callDisposition, meetingAgenda, taskServerFields, meetingServerFields } from '../../shared/communication/activity-drafts';
import { CrmRecordLabelsComponent } from '../../../../shared/assign-label-dialog/record-labels.component';
import { Component, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { DropdownModule } from 'primeng/dropdown';
import { ToastModule } from 'primeng/toast';
import { MenuModule, Menu } from 'primeng/menu';
import { MenuItem, MessageService } from 'primeng/api';
import { CalendarModule } from 'primeng/calendar';
import { CheckboxModule } from 'primeng/checkbox';
import { TabViewModule } from 'primeng/tabview';
import { CrmDataService } from '../../leads/crm-data.service';
import { BehaviorSubject, Observable, Subscription, throwError, forkJoin } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';
import { combineLatest, of } from 'rxjs';
import { Quote } from '../../quotes/quote.models';
import { catalogErrorText } from '../../products/catalog.service';
import { QuoteService } from '../../quotes/quote.service';
import { quoteStatusStyle } from '../../quotes/quote-ui';
import { Order } from '../../Sales orders/order.models';
import { OrderService } from '../../Sales orders/order.service';
import { orderStatusStyle } from '../../Sales orders/order-ui';
import { Invoice } from '../../invoices/invoice.models';
import { InvoiceService } from '../../invoices/invoice.service';
import { ContractService, contractReadError } from '../../contracts/contract.service';
import { Contract } from '../../contracts/contract.models';
import { invoiceStatus, paymentStatusStyle } from '../../invoices/invoice-ui';
import { openTeamsChat } from '../../../../shared/communication.utils';
import { AccountsService, GUID_PATTERN, extractApiErrorMessage } from '../accounts.service';
import { AccountKeyContactService, KEY_CONTACT_NOT_CLEARED, KEY_CONTACT_NOT_TAKEN } from '../account-key-contact.service';
import { CrmRecordChangesService, touches } from '../../api/crm-record-changes.service';
import { AccountLookupsService, LookupSelectOption } from '../account-lookups.service';
import { ContactService } from '../../contacts/contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { toAccountDto, fromAccountDto, withLookupLabels, AccountLookupLists } from '../account.mapper';
import { accountTypeChoices, accountTypeRefusal, isCompetitorType } from '../account-types';
import { CaseStatusRollup, rollupCaseStatuses } from '../../shared/case-rollup';
import { CaseApiService, CrmCase, caseErrorText, caseSaveError } from '../../cases/case-api.service';
import { ACCOUNT_DEACTIVATION_REASONS, RecordActivationService } from '../../shared/activation/record-activation.service';
import { DeactivateDialogComponent } from '../../shared/activation/deactivate-dialog.component';
import { LIST_FETCH_SIZE, describeApiError } from '../../api/crm-api.contract';
import { AccountHistoryEntry, RecordHistoryService, ServerHistoryRow, accountHistoryFromServer, historyFromRows, unionHistory } from '../../shared/record-history.service';
import { contractDeclares } from '../../api/crm-api.contract';
import { OpportunityContactRoleApiService, contactRoleSaveError } from '../../opportunities/opportunity-contact-role-api.service';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { ContractAccess, NO_CONTRACT_ACCESS, loadContractAccess } from '../../contracts/contract-access';
import { ContractFormDialogComponent } from '../../contracts/contract-form/contract-form-dialog.component';
import { CrmAccountFeedComponent } from '../account-feed/crm-account-feed.component';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { hasPhoneOrEmail, PHONE_OR_EMAIL_HINT, PHONE_OR_EMAIL_MESSAGE } from '../../contacts/contact-reachability';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { activityByLine } from '../../shared/communication/activity-by-line';
import { ActivityOriginLinks, activityOrigin } from '../../shared/communication/activity-origin';
import { LeadNamesService } from '../../shared/lead-names.service';

/** An Account-level activity — same shape used on Leads/Contacts so the timeline renders identically everywhere. */
export interface Activity {
  id: string;
  /** A server activity's links, for where it came from (activity-origin.ts); none on one this page just logged. */
  originLinks?: ActivityOriginLinks;
  /** Its status on the server (Open, In Progress...), shown on an open item's badge. */
  serverStatus?: string;
  type: 'call' | 'email' | 'task' | 'meeting';
  subject: string;
  dueDate: Date;
  notes: string;
  status: 'done' | 'upcoming';
  date: Date;
  priority?: string;
  /** The CRMTasks id, once the server holds this task or call. */
  serverId?: string;
  /** The activity this one follows up on: the page's id for it, and its server id as the server returned it. */
  parentId?: string;
  parentServerId?: string | null;
  /** Who logged it, and who a task is assigned to (names). */
  loggedBy?: string;
  /** Who logged it and who it is assigned to (user ids), for who may change it (ActivityAccessService). */
  createdById?: string;
  assignedToId?: string;
  assignedName?: string;
}

/** An account as the hierarchy needs it. */
interface HierarchyAccount {
  id: string;
  name: string;
  parentAccountId: string | null;
}

/** The name is the account's name first; without its parent the hierarchy has nothing to draw. */
function hierarchyAccount(a: any): HierarchyAccount {
  return {
    id: a?.id, name: a?.name || a?.description || a?.code || '',
    parentAccountId: typeof a?.parentAccountId === 'string' && a.parentAccountId ? a.parentAccountId : null,
  };
}

@Component({
  selector: 'app-account-detail',
  standalone: true,
  imports: [CrmCustomFieldsComponent, CrmDatePipe, CrmDescriptionComponent, CrmRecordLabelsComponent, CrmRecordPickerComponent, ContractFormDialogComponent, CrmAccountFeedComponent, CrmActivityDialogsComponent, CrmChangeOwnerDialogComponent, CrmActivityToolbarComponent, CrmActivityTimelineComponent, CrmRecordFilesComponent, CrmRecordNotesComponent, DeactivateDialogComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule,
    DialogModule, InputTextModule, InputTextareaModule,
    DropdownModule, ToastModule, MenuModule,
    CalendarModule, CheckboxModule, TabViewModule
  ],
  providers: [MessageService],
  templateUrl: './account-detail.component.html',
  styleUrls: ['./account-detail.component.scss']
})
export class AccountDetailComponent implements OnInit, OnDestroy {
  private readonly pageApi = inject(CrmPageApi);
  private readonly contactRoleApi = inject(OpportunityContactRoleApiService);

  @ViewChild('menu') menu!: Menu;

  accountData: any = {};
  accountId = '';

  /**
   * The account is read from the server when the page opens: a loader while it is read, then the
   * account; 'notFound' when the server has no such account, 'error' with the server's reason and
   * Try again when the read failed. An older copy is never shown.
   */
  loadState: 'loading' | 'ready' | 'notFound' | 'error' = 'loading';
  loadErrorDetail = '';
  private loadSub?: Subscription;

  private subs: Subscription[] = [];
  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private relatedDataSub = new Subscription();

  displayEditDialog = false;
  displayDeleteDialog = false;
  displayOwnerDialog = false;
  showNewOpportunityDialog = false;

  activities: Activity[] = [];
  relatedContacts: any[] = [];
  relatedOpportunities: any[] = [];
  /** The account's cases, newest first, as the server has them (CaseApiService.forRecord). */
  relatedCases: CrmCase[] = [];
  /** How many cases the server holds for the account. */
  casesTotal = 0;
  casesLoading = false;
  casesError = '';
  private casesSub?: Subscription;
  private readonly caseApi = inject(CaseApiService);

  /** Reads the account's cases from the server; a failure says why and offers Try again. */
  loadRelatedCases(): void {
    this.casesSub?.unsubscribe();
    const accountId = this.accountId;
    this.casesLoading = true;
    this.casesError = '';
    this.casesSub = this.caseApi.forRecord({ accountId }).pipe(finalize(() => { this.casesLoading = false; })).subscribe({
      next: page => {
        if (this.accountId !== accountId) { return; }
        this.relatedCases = page.items;
        this.casesTotal = page.total;
      },
      error: err => { this.relatedCases = []; this.casesTotal = 0; this.casesError = caseErrorText(err); },
    });
  }

  /** What the user may do to accounts (Update: Edit, Change Owner, Change Status; Delete), as on the list. Closed until read. */
  access: RecordAccess = NO_RECORD_ACCESS;

  /**
   * The header's ▾, as on every record page: Change Owner, Change Status (Deactivate / Activate), — Clone, Send Email,
   * — Delete. New Contact, New Opportunity and Edit stay as buttons.
   */
  get moreActions(): MenuItem[] {
    return crmRowMenu({
      records: 'accounts',
      changeOwner: { run: () => this.openOwnerDialog(), allowed: this.access.canUpdate },
      changeStatus: { label: this.activationItem.label, run: () => this.toggleActive(), allowed: this.access.canUpdate && this.canChangeActive,
        hint: this.access.canUpdate ? 'Only an account saved on the server can be deactivated.' : undefined },
      delete: { run: () => { this.displayDeleteDialog = true; }, allowed: this.access.canDelete },
      more: [
        { label: 'Clone', icon: 'pi pi-copy', command: () => this.cloneAccount() },
        { label: 'Send Email', icon: 'pi pi-envelope', command: () => this.openComposer('email') },
      ],
    });
  }
  openNewCase(): void {
    this.newQuickCase = { subject: '', priority: 'Medium', status: 'New', origin: 'Web', description: '' };
    this.quickCaseSubmitted = false;
    this.showNewCaseDialog = true;
  }

  /** New Case is on its way to the server: Save waits for it. */
  savingCase = false;

  /** Server first: the case shows under the account once the server has it; the dialog stays open with its reason when not. */
  saveNewCase(): void {
    this.quickCaseSubmitted = true;

    if (!this.newQuickCase.subject?.trim()) {
      this.messageService.add({
        severity: 'warn', summary: 'Required',
        detail: 'Please fill the Case Subject.', life: 4000
      });
      return;
    }
    if (this.savingCase) { return; }

    this.savingCase = true;
    this.caseApi.create({
      subject: this.newQuickCase.subject,
      accountId: this.accountId,
      accountName: this.accountData?.name || '',
      status: this.newQuickCase.status,
      priority: this.newQuickCase.priority,
      origin: this.newQuickCase.origin,
      description: this.newQuickCase.description,
      // Whoever opens the case owns it.
      ownerId: currentUserId() || undefined,
    }).pipe(finalize(() => { this.savingCase = false; })).subscribe({
      next: saved => {
        this.messageService.add({
          severity: 'success', summary: 'Case Created',
          detail: `Case ${saved.caseNumber} "${saved.subject}" created for ${this.accountData?.name}.`, life: 4000
        });
        this.showNewCaseDialog = false;
        this.loadRelatedCases();
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Case not created', detail: caseSaveError(err), life: 8000 }),
    });
  }
  /** The sender is whoever is signed in; the CRM records them as the email's sender. */
  /** The latest a call can have taken place. */
  today = new Date();
  newOwnerName = '';
  sendNotification = false;
  shippingSameAsBilling = false;

  newOpp: any = {
    name: '', accountName: '', closeDate: null,
    stage: 'Qualify', amount: null
  };
  newQuickContact: any = {
    firstName: '', lastName: '', phone: '', email: '', title: ''
  };
  showNewCaseDialog = false;
  newQuickCase: any = {
    subject: '', priority: 'Medium', status: 'New', origin: 'Web', description: ''
  };
  quickCaseSubmitted = false;

  casePriorityOptions = ['Low', 'Medium', 'High'];
  caseOriginOptions = ['Web', 'Email', 'Phone'];
  quickContactSubmitted = false;

  stageToProb: Record<string, number> = {
    'Qualify': 20,
    'Meet & Present': 40,
    'Propose': 60,
    'Negotiate': 80,
    'Closed Won': 100,
    'Closed Lost': 0,
  };
  stageOptions = [
    { label: 'Qualify', value: 'Qualify' },
    { label: 'Meet & Present', value: 'Meet & Present' },
    { label: 'Propose', value: 'Propose' },
    { label: 'Negotiate', value: 'Negotiate' },
  ];


  // ── Active / inactive ──────────────────────────────────────────────────────

  readonly deactivationReasons = ACCOUNT_DEACTIVATION_REASONS;
  showDeactivateDialog = false;
  activationSaving = false;
  activationError = '';
  /** The More menu's Deactivate / Activate item, kept in step with the account. */
  readonly activationItem: MenuItem = { label: 'Deactivate', icon: 'pi pi-ban', command: () => this.toggleActive() };

  /** Only an account the server holds can be deactivated. */
  get canChangeActive(): boolean { return GUID_PATTERN.test(this.accountId); }

  private syncActivationItem(): void {
    const active = this.accountData?.isActive !== false;
    this.activationItem.label = active ? 'Deactivate' : 'Activate';
    this.activationItem.icon = active ? 'pi pi-ban' : 'pi pi-check-circle';
    this.activationItem.disabled = !this.canChangeActive;
  }

  toggleActive(): void {
    if (!this.canChangeActive) { return; }
    if (this.accountData?.isActive === false) { this.saveActive(true, null); return; }
    this.activationError = '';
    this.showDeactivateDialog = true;
  }

  saveActive(active: boolean, reason: string | null): void {
    this.activationSaving = true;
    this.activationError = '';
    this.activation.setAccountActive(this.accountId, active, reason).subscribe({
      next: row => {
        this.activationSaving = false;
        this.showDeactivateDialog = false;
        const changed = fromAccountDto({ ...row, isActive: active });
        this.accountData = { ...this.accountData, isActive: changed.isActive, deactivation: changed.deactivation };
        this.syncActivationItem();
        this.reloadAccount();
        this.messageService.add({
          severity: 'success', summary: active ? 'Account activated' : 'Account deactivated',
          detail: this.accountData?.name || '', life: 3000,
        });
      },
      error: err => {
        this.activationSaving = false;
        const message = err?.error?.title || describeApiError(err) || 'The server did not save the change.';
        if (active) { this.messageService.add({ severity: 'error', summary: 'Could not activate', detail: message, life: 5000 }); }
        else { this.activationError = message; }
      },
    });
  }
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private messageService: MessageService,
    private crmData: CrmDataService,
    private accountsService: AccountsService,
    private contactService: ContactService,
    private opportunitiesService: OpportnitiesService,
    private emailLog: EmailLogService,
    private recordTimeline: RecordTimelineService,
    private activityChanges: ActivityChangesService,
    private accountLookupsService: AccountLookupsService,
    private quoteService: QuoteService,
    private orderService: OrderService,
    private invoiceService: InvoiceService,
    private contractService: ContractService,
    private activation: RecordActivationService,
    private recordHistory: RecordHistoryService,
    private keyContact: AccountKeyContactService,
  ) { }

  accountTypeLookups: LookupSelectOption[] = [];
  sectorLookups: LookupSelectOption[] = [];
  /** Industry, Rating and Lifecycle Status. Empty until the gateway exposes those lookups. */
  accountLookupLists: AccountLookupLists = { industries: [], classifications: [], lifecycleStatuses: [] };
  /** The workspace's currencies, for the account's Currency (by code). */
  currencyOptions: { label: string; value: string }[] = [];

  /** True once any of the three account lookups has loaded, which is when their fields show. */
  get hasAccountLookups(): boolean {
    const l = this.accountLookupLists;
    return !!(l.industries.length || l.classifications.length || l.lifecycleStatuses.length);
  }

  /** Re-reads the labels after the lookups load or the account is saved. */
  private relabelAccount(): void {
    if (this.accountData) {
      this.accountData = withLookupLabels(this.accountData, this.accountLookupLists);
    }
  }

  private loadAccountLookups(): void {
    const load = (key: keyof AccountLookupLists, request: Observable<LookupSelectOption[]>) => request.subscribe({
      next: list => {
        this.accountLookupLists = { ...this.accountLookupLists, [key]: list };
        this.relabelAccount();
      },
      error: () => { /* the gateway does not have it yet: the field stays hidden */ },
    });
    load('industries', this.accountLookupsService.getIndustries());
    load('classifications', this.accountLookupsService.getAccountClassifications());
    load('lifecycleStatuses', this.accountLookupsService.getAccountLifecycleStatuses());
    this.accountLookupsService.getAccountTypes().subscribe({
      next: (list) => {
        this.accountTypeLookups = list;
        // Type is named from these (withLookupLabels).
        this.accountLookupLists = { ...this.accountLookupLists, types: list };
        this.relabelAccount();
      },
      error: () => this.accountTypeLookups = []
    });
    this.accountLookupsService.getSectors().subscribe({
      next: (list) => this.sectorLookups = list,
      error: () => this.sectorLookups = []
    });
  }

  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;
  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /** A contact needs a phone or an email, either one. */
  readonly phoneOrEmailMessage = PHONE_OR_EMAIL_MESSAGE;
  readonly phoneOrEmailHint = PHONE_OR_EMAIL_HINT;

  get quickContactReachable(): boolean {
    return hasPhoneOrEmail(this.newQuickContact.phone, this.newQuickContact.email);
  }

  get isQuickContactPhoneValid(): boolean {
    if (!this.newQuickContact.phone) return true;
    return this.phonePattern.test(this.newQuickContact.phone.trim());
  }
  get isQuickContactEmailValid(): boolean {
    if (!this.newQuickContact.email) return true;
    return this.emailPattern.test(this.newQuickContact.email.trim());
  }

  // ── Multiple contact people under this Account (different roles, one account) ──
  extraQuickContacts: { firstName: string; lastName: string; title: string; phone: string; email: string }[] = [];

  addAnotherQuickContact(): void {
    this.extraQuickContacts.push({ firstName: '', lastName: '', title: '', phone: '', email: '' });
  }

  removeQuickContact(index: number): void {
    this.extraQuickContacts.splice(index, 1);
  }

  isExtraQuickContactValid(row: { lastName: string; phone: string; email: string }): boolean {
    // A phone or an email, either one, as on New Contact.
    return !!row.lastName?.trim() && hasPhoneOrEmail(row.phone, row.email) &&
      (!row.phone?.trim() || this.phonePattern.test(row.phone.trim())) &&
      (!row.email || this.emailPattern.test(row.email.trim()));
  }

  get isQuickContactFormValid(): boolean {
    return !!this.newQuickContact.lastName?.trim() && this.quickContactReachable &&
      this.isQuickContactPhoneValid && this.isQuickContactEmailValid &&
      this.extraQuickContacts.every(r => this.isExtraQuickContactValid(r));
  }
  ngOnInit(): void {
    this.subs.push(this.accountsService.currencies().subscribe(list => { this.currencyOptions = list; }));
    // An activity saved on any page (this account's contact or opportunity too) is read back here.
    this.subs.push(this.activityChanges.refresh$.subscribe(() => { if (this.accountId) { this.loadServerTimeline(true); } }));
    // Changed on another page or tab: the account itself (unless its edit dialog is open), and its
    // contacts and opportunities (a phone edited on the Contacts list shows in its Contacts here).
    this.subs.push(this.recordChanges.watch(['Accounts', 'Contacts', 'Opportunitys']).subscribe(changes => {
      if (!this.accountId) { return; }
      // A deal won makes the account a customer on the server (its Type and Lifecycle Status), so a
      // change to an opportunity reads the account again too.
      const wonDealMayChangeIt = changes.some(c => c.entity === 'Opportunitys');
      if ((touches(changes, 'Accounts', this.accountId) || wonDealMayChangeIt) && !this.displayEditDialog) { this.reloadAccount(); }
      if (changes.some(c => c.entity !== 'Accounts')) { this.loadRelatedData(); }
    }));
    this.loadAccountLookups();
    loadContractAccess(this.permissions).then(access => this.contractAccess = access);

    loadRecordAccess(this.permissions, CRM_PERMISSIONS.ACCOUNTS).then(a => this.access = a);

    this.subs.push(
      this.route.paramMap.subscribe(params => {
        this.accountId = params.get('id') ?? '';
        // A read can take a while: the next account does not show this one's documents until its own are in.
        this.relatedOrders = [];
        this.ordersTotal = 0;
        this.loadAccount();
      })
    );
  }

  /**
   * Reads the account from the server: a loader while it is read; the account, all of it the
   * server's (its addresses and key contact too); or why it could not be read, with Try again.
   */
  loadAccount(): void {
    this.loadSub?.unsubscribe();
    const accountId = this.accountId;
    if (!GUID_PATTERN.test(accountId)) {
      this.loadState = 'notFound';
      this.loadErrorDetail = 'No account exists with this id.';
      return;
    }
    this.loadState = 'loading';
    this.loadErrorDetail = '';
    this.loadSub = this.accountsService.getById(accountId).subscribe({
      next: server => {
        if (this.accountId !== accountId) { return; }
        if (!server) {
          this.loadState = 'notFound';
          this.loadErrorDetail = 'No account exists with this id.';
          return;
        }
        this.accountData = withLookupLabels(fromAccountDto(server), this.accountLookupLists);
        this.accountServerHistory.next(historyFromRows(server.history));
        this.accountFeed = server.updates ?? [];
        this.syncActivationItem();
        this.loadState = 'ready';
        this.loadRelatedData();
        this.loadHierarchy();
      },
      error: error => {
        if (this.accountId !== accountId) { return; }
        this.loadState = error?.status === 404 ? 'notFound' : 'error';
        this.loadErrorDetail = extractApiErrorMessage(error, describeApiError(error) || 'The account could not be read from the server.');
      },
    });
  }

  relatedQuotes: Quote[] = [];
  /** The account's quotes are being read from the server, and why they could not be ('' when they were). */
  quotesLoading = false;
  quotesError = '';
  readonly quoteStatusStyle = quoteStatusStyle;
  /** The first orders and invoices of the account as the server pages them, and how many it has of each. */
  relatedOrders: Order[] = [];
  ordersTotal = 0;
  /** The account's orders are being read from the server, and why they could not be ('' when they were). */
  ordersLoading = false;
  ordersError = '';
  relatedInvoices: Invoice[] = [];
  invoicesTotal = 0;
  invoicesLoading = false;
  invoicesError = '';
  private ordersSub?: Subscription;
  private invoicesSub?: Subscription;
  private contractsSub?: Subscription;
  relatedContracts: Contract[] = [];
  /** The account's history, all of it the server's: what its GET carries and RecordHistories. */
  accountHistory: AccountHistoryEntry[] = [];
  historyLoading = false;
  /** Why the history could not be read. */
  historyError = '';
  private historySub?: Subscription;
  readonly orderStatusStyle = orderStatusStyle;
  readonly paymentStatusStyle = paymentStatusStyle;
  readonly invoiceStatus = invoiceStatus;
  /**
   * The history the server sends with the account (Accounts GET): field changes saved in the
   * database, with who made them and when. RecordHistories is read too (loadHistory).
   */
  private accountServerHistory = new BehaviorSubject<ServerHistoryRow[]>([]);
  /** The account's Updates feed as the server sent it (Accounts GET), posts with their comments. */
  accountFeed: unknown[] = [];
  /** The account's contracts are being read, and why they could not be (null when they were). */
  contractsLoading = false;
  contractsError: string | null = null;
  /** This account's opportunity ids, which arrive after the page does. */
  private relatedOpportunityIds = new BehaviorSubject<string[]>([]);

  // ── Contracts ───────────────────────────────────────────────────────
  @ViewChild(ContractFormDialogComponent) contractForm?: ContractFormDialogComponent;
  /** What the user may do with contracts (CRM.Contracts.*): none until the permissions are in. */
  contractAccess: ContractAccess = NO_CONTRACT_ACCESS;
  private readonly permissions = inject(PermissionService);

  /** New Contract, here on the account's page with the account filled in. */
  /**
   * Clone: New Account on the Accounts list, filled in with this account's own fields. Its
   * contacts, opportunities, contracts, files and history are not copied (cloneAccountFields).
   */
  cloneAccount(): void {
    if (!this.accountId) { return; }
    this.router.navigate(['/crm/leads/accounts'], { queryParams: { clone: this.accountId } });
  }

  openNewContract(): void {
    if (!this.contractAccess.canAdd) { return; }
    // The contract is this account's: the Account field shows it and cannot be changed.
    this.contractForm?.openNew(this.accountId, { lockAccount: true, accountName: this.accountData?.name });
  }

  onContractSaved(event: { contract: Contract; created: boolean }): void {
    this.messageService.add({
      severity: 'success', summary: event.created ? 'Contract created' : 'Contract saved',
      detail: `${event.contract.contractNumber} · ${this.accountData?.name || ''}`, life: 3000,
    });
    this.loadContracts();
  }

  /** The account's contracts, read from the server by the account. */
  loadContracts(): void {
    const accountId = this.accountId;
    this.contractsSub?.unsubscribe();
    this.contractsError = null;
    this.contractsLoading = true;
    this.contractsSub = this.contractService.listForAccount(accountId).pipe(finalize(() => { this.contractsLoading = false; })).subscribe({
      next: list => {
        if (accountId !== this.accountId) { return; }
        this.relatedContracts = list;
      },
      error: err => {
        if (accountId !== this.accountId) { return; }
        this.relatedContracts = [];
        this.contractsError = contractReadError(err);
      },
    });
  }

  /** The orders list, filtered by this account (its id goes too, so the server filters by it from the first page). */
  viewAllOrders(): void {
    this.router.navigate(['/crm/orders'], { queryParams: { account: this.accountData?.name || '', accountId: this.accountId } });
  }

  viewAllInvoices(): void {
    this.router.navigate(['/crm/invoices'], { queryParams: { account: this.accountData?.name || '', accountId: this.accountId } });
  }

  /** What the Quotes card lists: the quotes of the account's deals. */
  get shownQuotes(): Quote[] {
    return this.relatedQuotes;
  }

  /** How many the Quotes card counts. */
  get quotesCount(): number {
    return this.relatedQuotes.length;
  }

  /** What the Orders card lists. */
  get shownOrders(): Order[] {
    return this.relatedOrders;
  }

  /** The account's orders, as the server pages them. */
  loadOrders(): void {
    const accountId = this.accountId;
    this.ordersSub?.unsubscribe();
    this.ordersError = '';
    this.ordersLoading = true;
    this.ordersSub = this.orderService.listForAccount(accountId).pipe(finalize(() => { this.ordersLoading = false; })).subscribe({
      next: page => {
        if (accountId !== this.accountId) { return; }
        this.relatedOrders = page.items;
        this.ordersTotal = page.total;
      },
      error: err => {
        if (accountId !== this.accountId) { return; }
        this.relatedOrders = [];
        this.ordersTotal = 0;
        this.ordersError = catalogErrorText(err);
      },
    });
  }

  /** The account's invoices, as the server pages them, with what is paid and due. */
  loadInvoices(): void {
    const accountId = this.accountId;
    this.invoicesSub?.unsubscribe();
    this.invoicesError = '';
    this.invoicesLoading = true;
    this.invoicesSub = this.invoiceService.listForAccount(accountId).pipe(finalize(() => { this.invoicesLoading = false; })).subscribe({
      next: page => {
        if (accountId !== this.accountId) { return; }
        this.relatedInvoices = page.items;
        this.invoicesTotal = page.total;
      },
      error: err => {
        if (accountId !== this.accountId) { return; }
        this.relatedInvoices = [];
        this.invoicesTotal = 0;
        this.invoicesError = catalogErrorText(err);
      },
    });
  }

  /** The quotes list, opened on this account (searching its name: see QuoteListComponent). */
  viewAllQuotes(): void {
    this.router.navigate(['/crm/quotes'], { queryParams: { q: this.accountData?.name || '', accountId: this.accountId } });
  }

  loadRelatedData(): void {
    // Tear down the previous account's related-record subscriptions before starting new
    // ones, so re-navigating between accounts (which can reuse this component instance)
    // doesn't stack subscriptions or let a stale filter overwrite the current data.
    this.relatedDataSub.unsubscribe();
    this.relatedDataSub = new Subscription();

    // Emails recorded on the server for this account, by any user or device.
    this.relatedDataSub.add(this.emailLog.forRecord({ accountId: this.accountId }).subscribe(emails => {
      this.activities = mergeServerEmails(this.activities, emails, e => ({
        id: `srv-email-${e.id}`, serverId: e.id, parentServerId: e.parentTaskId, loggedBy: e.from, originLinks: e.links, type: 'email', status: 'done', subject: e.subject,
        date: new Date(e.sentAt), dueDate: new Date(e.sentAt),
        notes: [e.from && `From: ${e.from}`, `To: ${e.to}`].filter(Boolean).join(' · '),
      } as Activity));
    }));
    // Tasks, calls and meetings the server holds for this account, its contacts' and opportunities'.
    this.loadServerTimeline();

    // The account's cases, read from the server by the account.
    this.loadRelatedCases();

    // A CRM quote is on its account through its opportunity: the quotes of this account's opportunities,
    // read from the server once those ids arrive below.
    this.relatedOpportunityIds.next([]);
    this.relatedDataSub.add(
      this.relatedOpportunityIds.pipe(
        switchMap(ids => {
          this.quotesLoading = ids.length > 0;
          this.quotesError = '';
          return this.quoteService.listForOpportunities(ids).pipe(
            catchError(err => { this.quotesError = catalogErrorText(err); return of([] as Quote[]); }),
            finalize(() => { this.quotesLoading = false; }));
        }),
      ).subscribe(list => { this.relatedQuotes = list; })
    );
    // The account's orders and invoices, read from the server by the account.
    this.loadOrders();
    this.loadInvoices();
    this.loadHistory();
    this.loadContracts();

    forkJoin({
      // This account's opportunities only, from the server (not a thousand of them, kept here by account).
      res: this.pageApi.page('Opportunitys', 1, 500, { filters: { AccountId: this.accountId } }),
      stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ res, stages }) => {
        // A row may carry its stage id without the name: named from the lookup, so a Closed Won
        // deal is not counted in the open total.
        this.relatedOpportunities = (res.items || [])
          .map((dto: any) => {
            const o = opportunitySummary(dto);
            return { ...o, stage: stageForId(stages, dto.opportunityStageId) || o.stage };
          })
          .filter((o: any) => o.accountId === this.accountId);
        this.relatedOpportunityIds.next(this.relatedOpportunities.map((o: any) => o.id));
      },
      error: () => { this.relatedOpportunities = []; }
    });

    // This account's contacts only, from the server.
    this.pageApi.page('Contacts', 1, 500, { filters: { AccountId: this.accountId } }).subscribe({
      next: (res) => {
        // toView gives each contact the first/last name the list shows; the DTO carries fullName only.
        this.relatedContacts = this.sortKeyContactFirst((res.items || [])
          .map((c: any) => this.contactService.toView(c))
          .filter((c: any) => c.accountId === this.accountId));
      },
      error: () => { this.relatedContacts = []; }
    });
  }
  get totalOpenValue(): number {
    return this.relatedOpportunities
      .filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost')
      .reduce((sum, o) => sum + (o.amount || 0), 0);
  }

  /** Every opportunity of the account, open or closed: its whole pipeline. */
  get totalPipelineValue(): number {
    return this.relatedOpportunities.reduce((sum, o) => sum + (o.amount || 0), 0);
  }
  get openOpportunityCount(): number {
    return this.relatedOpportunities.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost').length;
  }
  get wonOpportunityCount(): number {
    return this.relatedOpportunities.filter(o => o.stage === 'Closed Won').length;
  }

  get totalWonValue(): number {
    return this.relatedOpportunities
      .filter(o => o.stage === 'Closed Won')
      .reduce((sum, o) => sum + (o.amount || 0), 0);
  }

  get completenessScore(): number {
    const fields = [
      this.accountData?.name,
      this.accountData?.phone,
      this.accountData?.website,
      this.accountData?.industry,
      this.accountData?.type,
      this.accountData?.employees,
      this.accountData?.annualRevenue,
      this.accountData?.billingCity,
      this.accountData?.billingCountry,
      this.accountData?.description,
    ];
    const filled = fields.filter(f => f !== null && f !== undefined && f !== '').length;
    return Math.round((filled / fields.length) * 100);
  }

  getInitials(): string {
    return (this.accountData?.name || 'A')[0].toUpperCase();
  }
  /** The accounts above and below this one, with each one's parent (loadHierarchy). */
  hierarchyAccounts: HierarchyAccount[] = [];
  /** What the Parent Account picker never offers: this account and those under it. */
  parentExcludedIds: string[] = [];
  private hierarchySub?: Subscription;

  /**
   * Reads the accounts around this one for the hierarchy card, the parent's name, and the check that it is not put
   * under its own descendant: its parents one by one, its children a level at a time. Not every account.
   */
  private loadHierarchy(): void {
    this.hierarchySub?.unsubscribe();
    const accountId = this.accountId;
    this.hierarchySub = forkJoin({
      above: this.accountsAbove(this.accountData?.parentAccountId, [accountId]),
      below: this.accountsBelow([accountId], new Set([accountId])),
    }).subscribe({
      next: ({ above, below }) => {
        this.hierarchyAccounts = [...above, ...below];
        this.parentExcludedIds = [accountId, ...below.map(a => a.id)];
      },
      error: err => {
        this.hierarchyAccounts = [];
        this.parentExcludedIds = [accountId];
        this.messageService.add({
          severity: 'warn', summary: 'Account hierarchy not loaded',
          detail: extractApiErrorMessage(err, 'The accounts around this one could not be read.'), life: 6000,
        });
      },
    });
  }

  /** The account with this id and those above it, up to the top; a loop in the data stops it. */
  private accountsAbove(accountId: string | null | undefined, seen: string[]): Observable<HierarchyAccount[]> {
    if (!accountId || seen.includes(accountId)) { return of([]); }
    return this.accountsService.getById(accountId).pipe(
      map(dto => hierarchyAccount(dto)),
      switchMap(account => this.accountsAbove(account.parentAccountId, [...seen, accountId]).pipe(map(above => [account, ...above]))),
    );
  }

  /** The accounts under these ones, a level at a time. The rows are checked too: a filter the server skipped would list every account. */
  private accountsBelow(parentIds: string[], seen: Set<string>): Observable<HierarchyAccount[]> {
    const filters = { ParentAccountId: { value: parentIds.join(','), op: 'in' as const } };
    return this.pageApi.page('Accounts', 1, LIST_FETCH_SIZE, { filters }).pipe(
      map(page => page.items.map(hierarchyAccount)
        .filter(a => !seen.has(a.id) && !!a.parentAccountId && parentIds.includes(a.parentAccountId))),
      switchMap(level => {
        level.forEach(a => seen.add(a.id));
        return level.length
          ? this.accountsBelow(level.map(a => a.id), seen).pipe(map(below => [...level, ...below]))
          : of([]);
      }),
    );
  }

  // Walks parentAccountId links to find every descendant of the current account, so it
  // (and its own descendants) can be excluded from the parent-account picker and blocked
  // at save time — otherwise a cycle (A -> B -> A) would infinite-loop any hierarchy walk.
  private getDescendantAccountIds(accountId: string): Set<string> {
    const descendants = new Set<string>();
    const stack: string[] = [accountId];
    while (stack.length) {
      const currentId = stack.pop()!;
      for (const acc of this.hierarchyAccounts) {
        if (acc.parentAccountId === currentId && !descendants.has(acc.id)) {
          descendants.add(acc.id);
          stack.push(acc.id);
        }
      }
    }
    return descendants;
  }

  /** The parent account's name, for the link on the Details tab. */
  get parentAccountName(): string {
    return this.accountNameOf(this.accountData?.parentAccountId) || '';
  }

  private accountNameOf(id: string | null | undefined): string | null {
    return (id && this.hierarchyAccounts.find(a => a.id === id)?.name) || null;
  }

  /** The website as a link: one typed without a scheme opened as a path of this app. */
  get websiteHref(): string {
    const site = (this.accountData?.website || '').trim();
    return /^https?:\/\//i.test(site) ? site : `https://${site}`;
  }

  get billingAddressLines(): string[] { return this.addressLines('billing'); }
  get shippingAddressLines(): string[] { return this.addressLines('shipping'); }

  /** Street, then "City, State Zip", then Country, leaving out what is blank. */
  private addressLines(kind: 'billing' | 'shipping'): string[] {
    const part = (p: string) => (this.accountData?.[kind + p] || '').toString().trim();
    const cityLine = [[part('City'), part('State')].filter(Boolean).join(', '), part('Zip')].filter(Boolean).join(' ');
    return [part('Street'), cityLine, part('Country')].filter(Boolean);
  }

  // ── Edit ────────────────────────────────────────────────────────────
  /** The account as it was when Edit opened: Cancel puts it back, Save logs what changed from it. */
  private editSnapshot: any = null;
  editSubmitted = false;
  savingAccount = false;
  historyShown = 10;

  get isEditPhoneValid(): boolean {
    const phone = (this.accountData?.phone || '').trim();
    return !phone || this.phonePattern.test(phone);
  }

  get isEditWebsiteValid(): boolean {
    const site = (this.accountData?.website || '').trim();
    return !site || /^(https?:\/\/)?([\w-]+\.)+[\w-]{2,}(\/\S*)?$/.test(site);
  }

  /** The Type picklist: the standard types in order; Company and Individual only for an account that has one. */
  get typeChoices() {
    return accountTypeChoices(this.accountTypeLookups, this.editSnapshot?.accountTypeId ?? this.accountData?.accountTypeId);
  }

  /** Why this account takes no new opportunity (a Competitor), or null. The server refuses one too. */
  get opportunityRefusal(): string | null {
    return accountTypeRefusal(this.accountData?.type, 'opportunity');
  }

  openEditDialog(): void {
    this.editSnapshot = JSON.parse(JSON.stringify(this.accountData ?? {}));
    this.editSubmitted = false;
    this.shippingSameAsBilling = false;
    this.displayEditDialog = true;
  }

  /** Closed without saving: the page shows the account as it was, not the abandoned edits. */
  onEditDialogHide(): void {
    if (this.editSnapshot && !this.savingAccount) {
      this.accountData = this.editSnapshot;
    }
    this.editSnapshot = null;
  }

  onBillingFieldChange(): void {
    if (this.shippingSameAsBilling) { this.onShippingSameAsBillingToggle(); }
  }

  /**
   * Reads the account's history from the server (RecordHistories), with what the account's GET carries: a loader
   * while it waits, the server's reason with Try again when it cannot be read. It follows a reload of the account.
   */
  loadHistory(): void {
    this.historySub?.unsubscribe();
    const accountId = this.accountId;
    this.historyLoading = true;
    this.historyError = '';
    this.accountHistory = [];
    this.historySub = combineLatest([this.recordHistory.forRecord('Account', accountId), this.accountServerHistory]).subscribe({
      next: ([routed, withAccount]) => {
        this.historyLoading = false;
        this.accountHistory = accountHistoryFromServer(accountId, unionHistory(withAccount, routed));
      },
      error: err => {
        this.historyLoading = false;
        this.historyError = catalogErrorText(err);
      },
    });
  }

  /** Re-reads the account from the server, so the page shows what was saved, and its history again. */
  private reloadAccount(): void {
    if (!GUID_PATTERN.test(this.accountId)) { return; }
    this.loadHistory();
    this.accountsService.getById(this.accountId).subscribe({
      next: server => {
        if (!server) { return; }
        this.accountData = withLookupLabels(fromAccountDto(server), this.accountLookupLists);
        this.accountServerHistory.next(historyFromRows(server.history));
        this.accountFeed = server.updates ?? [];
        this.syncActivationItem();
        this.loadHierarchy();
      },
      error: () => { /* the saved values stay on the page */ },
    });
  }

  // ── Account hierarchy ───────────────────────────────────────────────
  /** The accounts above this one, from the top of the hierarchy down to its parent. */
  get hierarchyAncestors(): { id: string; name: string }[] {
    const chain: { id: string; name: string }[] = [];
    const seen = new Set<string>([this.accountId]);
    let parentId = this.accountData?.parentAccountId as string | null;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = this.hierarchyAccounts.find(a => a.id === parentId);
      if (!parent) { break; }
      chain.unshift({ id: parent.id, name: parent.name || 'Account' });
      parentId = parent.parentAccountId;
    }
    return chain;
  }

  /** The accounts directly under this one (its branches), and how many are under each of them. */
  get hierarchyChildren(): { id: string; name: string; below: number }[] {
    return this.hierarchyAccounts
      .filter(a => a.parentAccountId === this.accountId && a.id !== this.accountId)
      .map(a => ({ id: a.id, name: a.name || 'Account', below: this.getDescendantAccountIds(a.id).size }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ── Key contact ─────────────────────────────────────────────────────
  savingKeyContact = false;

  /** Marks a contact as the account's key contact, or unmarks it. */
  toggleKeyContact(contact: any): void {
    if (this.savingKeyContact || !contact?.id) { return; }
    const next = this.accountData?.primaryContactId === contact.id ? null : contact.id;
    const name = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'The contact';
    this.savingKeyContact = true;
    this.keyContact.set(this.accountId, next).subscribe({
      // The key contact the server holds after the save, shown as it answered.
      next: held => {
        this.savingKeyContact = false;
        this.accountData = { ...this.accountData, primaryContactId: held };
        this.relatedContacts = this.sortKeyContactFirst(this.relatedContacts);
        if (held !== next) {
          this.messageService.add(next
            ? { severity: 'warn', summary: 'Key contact not set', detail: KEY_CONTACT_NOT_TAKEN, life: 7000 }
            : { severity: 'warn', summary: 'Key contact not cleared', detail: KEY_CONTACT_NOT_CLEARED, life: 7000 });
          return;
        }
        this.messageService.add({ severity: 'success', summary: next ? 'Key contact set' : 'Key contact cleared', detail: name, life: 3000 });
      },
      error: (err: any) => {
        this.savingKeyContact = false;
        this.messageService.add({ severity: 'error', summary: 'Key contact not saved', detail: extractApiErrorMessage(err, 'The server did not save the key contact.'), life: 6000 });
      },
    });
  }

  private sortKeyContactFirst(contacts: any[]): any[] {
    const key = this.accountData?.primaryContactId;
    return key ? [...contacts].sort((a, b) => (b.id === key ? 1 : 0) - (a.id === key ? 1 : 0)) : contacts;
  }

  onShippingSameAsBillingToggle(): void {
    if (this.shippingSameAsBilling) {
      this.accountData.shippingStreet = this.accountData.billingStreet;
      this.accountData.shippingCity = this.accountData.billingCity;
      this.accountData.shippingState = this.accountData.billingState;
      this.accountData.shippingZip = this.accountData.billingZip;
      this.accountData.shippingCountry = this.accountData.billingCountry;
    }
  }

  saveAccount(): void {
    this.editSubmitted = true;
    if (!this.accountData.name?.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Account Name is required.' });
      return;
    }
    if (!this.isEditPhoneValid || !this.isEditWebsiteValid) {
      this.messageService.add({ severity: 'warn', summary: 'Check the highlighted fields', detail: 'Enter a valid phone number and website.' });
      return;
    }
    if (this.accountData.parentAccountId) {
      if (this.accountData.parentAccountId === this.accountId) {
        this.messageService.add({
          severity: 'warn', summary: 'Invalid Parent Account',
          detail: 'An account cannot be its own parent.', life: 4000
        });
        return;
      }
      if (this.getDescendantAccountIds(this.accountId).has(this.accountData.parentAccountId)) {
        this.messageService.add({
          severity: 'warn', summary: 'Invalid Parent Account',
          detail: 'An account cannot be set as a child of one of its own descendants.', life: 4000
        });
        return;
      }
    }
    const after = withLookupLabels({ ...this.accountData }, this.accountLookupLists);
    /** Closes the dialog; the server recorded what changed in the account's history, read again by reloadAccount. */
    const saved = () => {
      this.accountData = after;
      this.editSnapshot = null;
      this.savingAccount = false;
      this.displayEditDialog = false;
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Account updated.' });
    };
    if (this.savingAccount) { return; }
    this.savingAccount = true;
    this.accountsService.edit(this.accountId, toAccountDto(this.accountData)).subscribe({
      next: () => {
        saved();
        this.reloadAccount();
      },
      error: (error: any) => {
        this.savingAccount = false;
        this.messageService.add({ severity: 'error', summary: 'Account not saved', detail: extractApiErrorMessage(error, 'Failed to update account.'), life: 6000 });
      }
    });
  }
  confirmDelete(): void {
    this.accountsService.deleteDataAcoount(this.accountId).subscribe({
      next: () => {
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'warn', summary: 'Deleted', detail: 'Account deleted.' });
        setTimeout(() => this.router.navigate(['/crm/leads/accounts']), 1500);
      },
      error: (err) => {
        this.messageService.add({
          severity: 'error', summary: 'Cannot Delete',
          detail: extractApiErrorMessage(err, 'Failed to delete account.')
        });
      }
    });
  }

  openTeams(): void {
    openTeamsChat(this.accountData?.email || '', `Regarding ${this.accountData?.name || 'account'}`);
  }

  /** Completed on the server first: it moves to Past Activity once the server has it, and says why when not. */
  markDone(act: Activity, outcomeNotes?: string): void {
    const current = this.activities.find(a => a.id === act.id);
    if (!current) { return; }
    const serverId = current.serverId ?? (GUID_PATTERN.test(current.id) ? current.id : null);
    this.recordTimeline.completeActivity(current.type, serverId).subscribe(ok => {
      if (!ok) {
        this.messageService.add({
          severity: 'error', summary: 'Not completed',
          detail: this.recordTimeline.lastFailure || 'The server did not complete it. Try again.', life: 5000,
        });
        return;
      }
      this.activities = this.activities.map(a =>
        a.id === act.id ? { ...a, status: 'done' as const, date: new Date(), notes: outcomeNotes || a.notes } : a);
      this.messageService.add({ severity: 'success', summary: 'Activity completed', detail: current.subject, life: 2500 });
    });
  }

  get upcomingActivities(): Activity[] {
    return this.activities
      .filter(a => a.status === 'upcoming')
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }
  get pastActivities(): Activity[] {
    return this.activities
      .filter(a => a.status === 'done')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  /** The activity a new call, task, meeting or email follows up on ("Follow-up of"). */
  followUpParentId: string | null = null;

  // ── Send Email, Log a Call, New Task, New Event (crm-activity-dialogs, shared by every record page) ──
  @ViewChild('activityDialogs') activityDialogs?: CrmActivityDialogsComponent;
  /** Whether the dialog's activity is being saved on the server. */
  savingActivity = false;
  private readonly activityAccess = inject(ActivityAccessService);

  /** What the activities are about (this account), and the account's contacts a call or task can be with. */
  get activityContext(): ActivityDialogContext {
    const name = this.accountData?.name || 'This account';
    return {
      recordType: 'account', recordName: name,
      what: { id: this.accountId, name },
      whoOptions: this.relatedContacts
        .filter(c => c?.id)
        .map(c => ({ id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email || 'Contact' })),
      emailTo: this.accountData?.email || '',
      mergeFields: { 'Record.Name': name, 'Account.Name': name },
    };
  }

  /** Opens a composer from the toolbar, continuing the latest activity of the last two weeks. */
  openComposer(kind: ActivityKind): void {
    this.activityDialogs?.open(kind);
  }

  onActivitySave(draft: ActivityDraft): void {
    this.followUpParentId = draft.parentId;
    switch (draft.kind) {
      case 'email': return this.sendEmail(draft);
      case 'call': return this.saveCall(draft);
      case 'task': return this.saveTask(draft);
      case 'meeting': return this.saveEvent(draft);
    }
  }

  /** Recorded on the account first, then opened in the user's mail app. */
  private sendEmail(d: EmailDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'email', status: 'done',
      subject: d.subject, date: new Date(), dueDate: new Date(),
      notes: `To: ${d.to}`,
      ...this.threadLink(),
    } as Activity;
    this.saveOnServer(act, this.emailLog.recordAndOpen({
      subject: d.subject, body: d.body, to: d.to, cc: d.cc, accountId: this.accountId, parentTaskId: act.parentServerId,
    }, mailtoLink(d)), 'Email recorded and opened in your mail app', () => this.emailLog.lastFailure);
  }

  /**
   * A call or task with one of the account's contacts is logged on that contact (WhoId) and this
   * account (WhatId), as on the contact's page; otherwise on the account alone.
   */
  private activityRef(whoId: string | null): { ref: RecordRef; related: { type: 'account'; id: string } | null } {
    return whoId
      ? { ref: { contactId: whoId }, related: { type: 'account', id: this.accountId } }
      : { ref: { accountId: this.accountId }, related: null };
  }

  private saveCall(d: CallDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'call', status: 'done',
      subject: d.subject, date: d.when, dueDate: d.when,
      notes: callDisposition(d) || 'No comments',
      ...this.threadLink(),
    } as Activity;
    const { ref, related } = this.activityRef(d.whoId);
    act.assignedToId = d.assignedTo;
    this.saveOnServer(act, this.recordTimeline.logCall(ref, {
      subject: d.subject, result: callDisposition(d), date: d.when, parentTaskId: act.parentServerId, related, assignedTo: d.assignedTo,
    }), 'Call logged');
  }

  private saveTask(d: TaskDraft): void {
    const due = d.dueDate || new Date();
    const act = {
      id: `task-${Date.now()}`, type: 'task', status: d.status === 'Completed' ? 'done' : 'upcoming', serverStatus: d.status,
      assignedToId: d.assignedTo,
      subject: d.subject, date: due, dueDate: due,
      notes: [`Priority: ${d.priority}`, d.comments].filter(Boolean).join(' · '), priority: d.priority,
      assignedName: userDisplayName(d.assignedTo) || undefined,
      ...this.threadLink(),
    } as Activity;
    const { ref, related } = this.activityRef(d.whoId);
    this.saveOnServer(act, this.recordTimeline.logTask(ref, {
      ...taskServerFields(d),
      subject: d.subject, dueDate: new Date(due), status: d.status, assignedTo: d.assignedTo, parentTaskId: act.parentServerId, related,
    }), 'Task created');
  }

  private saveEvent(d: MeetingDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'meeting',
      status: d.start > new Date() ? 'upcoming' : 'done',
      subject: d.subject, date: d.start, dueDate: d.start,
      notes: meetingAgenda(d) || 'No description',
      ...this.threadLink(),
    } as Activity;
    this.saveOnServer(act, this.recordTimeline.logMeeting({ accountId: this.accountId }, {
      subject: d.subject, start: d.start, end: d.end, parentTaskId: act.parentServerId, ...meetingServerFields(d),
    }), 'Event scheduled');
  }

  /**
   * Saved on the server first: the activity shows once the server has it, and the dialog stays open
   * with the server's reason when it does not. Nothing is kept on this device.
   */
  private saveOnServer(act: Activity, request: Observable<string | null>, done: string,
    failure: () => string | null = () => this.recordTimeline.lastFailure): void {
    this.savingActivity = true;
    request.subscribe(id => {
      this.savingActivity = false;
      if (!id) {
        this.activityDialogs?.fail(failure() || 'The server did not save it. Try again.');
        return;
      }
      this.activities = [{ ...act, serverId: id } as Activity, ...this.activities];
      this.activityDialogs?.close();
      this.followUpParentId = null;
      this.messageService.add({ severity: 'success', summary: done, detail: act.subject });
      // Saved, but not all of it (a task's description): said mildly.
      if (act.type !== 'email' && this.recordTimeline.lastWarning) {
        this.messageService.add({ severity: 'warn', summary: this.recordTimeline.lastWarning, detail: act.subject, life: 6000 });
      }
    });
  }

  /** The new activity's link to the one it follows up on, and who logged it. */
  private threadLink(): Pick<Activity, 'parentId' | 'parentServerId' | 'loggedBy' | 'createdById'> {
    return {
      parentId: this.followUpParentId ?? undefined,
      parentServerId: parentServerId(this.activities, this.followUpParentId) ?? null,
      loggedBy: currentUserName() || undefined,
      createdById: currentUserId() || undefined,
    };
  }

  /** "Assigned to" a task, a call or an event (named when shown), "Sent by" an email: activityByLine. */
  private byLine(a: Activity): { byLabel: string; byName: string } {
    return activityByLine(a);
  }

  // ── Shared Activity Timeline mapping — normalizes Activity into the shape
  // <crm-activity-timeline> renders the same way on every record detail page. ──
  /** Who a converted lead was, for its history's origin. */
  private readonly leadNames = inject(LeadNamesService);
  private readonly leadNameOf = (id: string) => this.leadNames.name(id);
  /** The contact or opportunity an activity rolled up from, by name, from the account's related lists. */
  private readonly childNameOf = (kind: 'contact' | 'opportunity', id: string): string => {
    const same = (v: unknown) => String(v || '').toLowerCase() === id.toLowerCase();
    if (kind === 'opportunity') { return this.relatedOpportunities.find(o => same(o.id))?.name || ''; }
    const c = this.relatedContacts.find(x => same(x.id));
    return c ? (c.fullName || `${c.firstName || ''} ${c.lastName || ''}`.trim()) : '';
  };

  private toTimelineActivity(a: Activity): CrmTimelineActivity {
    const statusLabel = a.serverStatus;
    return {
      id: a.id,
      kind: a.type, statusLabel,
      origin: activityOrigin(a.originLinks, 'account', this.leadNameOf, this.childNameOf),
      title: a.subject,
      date: a.status === 'upcoming' ? a.dueDate : a.date,
      notes: a.notes,
      parentId: findParent(this.activities, a)?.id,
      ...this.byLine(a),
      ownerAlias: this.accountData?.owner,
      priority: a.priority,
      // Completing is a change: the assignee, whoever logged it, or a CRM administrator.
      canComplete: (a.type === 'task' || a.type === 'meeting') && a.status === 'upcoming' && this.activityAccess.canManage(a),
      // Deleting is a change too; the timeline asks first and the server checks again.
      canDelete: !!fullRecordLink(a.type, a.serverId) && this.activityAccess.canManage(a),
      whatId: this.accountData?.id,
      whatName: this.accountData?.name,
      whatType: this.accountData?.id ? 'Account' : undefined,
      // Open Full Record, as on the lead page: the server's task, call or meeting.
      routerLink: fullRecordLink(a.type, a.serverId),
    };
  }
  get timelineUpcoming(): CrmTimelineActivity[] { return this.upcomingActivities.map(a => this.toTimelineActivity(a)); }
  get timelinePast(): CrmTimelineActivity[] { return this.pastActivities.map(a => this.toTimelineActivity(a)); }

  completeTask(completion: CrmActivityCompletion): void {
    const outcomeNotes = [completion.outcome, completion.notes].filter(Boolean).join(' — ');
    this.markDone({ id: completion.activity.id } as Activity, outcomeNotes);
  }

  /** Prefills the existing Task/Event composer with the follow-up's suggested subject and due
   *  date — Related To stays auto-locked to this account exactly like every other composer open. */
  onFollowUp(req: CrmFollowUpRequest): void {
    // The task or meeting saved next continues the activity it was started from.
    this.activityDialogs?.open(req.kind === 'event' ? 'meeting' : 'task',
      { subject: req.subject, date: req.dueDate, parentId: req.sourceActivity?.id ?? null });
  }

  openNewOpportunity(): void {
    if (this.opportunityRefusal) {
      this.messageService.add({ severity: 'warn', summary: 'No new opportunity', detail: this.opportunityRefusal, life: 6000 });
      return;
    }
    this.newOpp = {
      name: '',
      accountName: this.accountData?.name || '',
      closeDate: null,
      stage: 'Qualify',
      amount: null,
      // The account's key contact, when it has one.
      primaryContactId: this.relatedContacts.some(c => c.id === this.accountData?.primaryContactId) ? this.accountData.primaryContactId : null,
      contactRole: 'Decision Maker',
    };
    this.showNewOpportunityDialog = true;
  }

  /** The Primary Contact picker's choices: this account's contacts only. */
  get opportunityContactOptions(): { label: string; value: string; detail: string }[] {
    return this.relatedContacts
      .filter(c => c?.id)
      .map(c => ({
        label: `${c.firstName || ''} ${c.lastName || ''}`.trim() || c.email || 'Contact',
        value: c.id,
        detail: [c.title, c.email].filter(Boolean).join(' · '),
      }));
  }

  get contactRoleOptions(): string[] { return this.crmData.contactRoleOptions; }

  savingOpportunity = false;

  saveNewOpportunity(): void {
    if (!this.newOpp.name?.trim() || !this.newOpp.stage || !this.newOpp.closeDate) {
      this.messageService.add({
        severity: 'warn', summary: 'Required',
        detail: 'Fill Opportunity Name, Stage and Close Date.'
      });
      return;
    }
    const closeStr = this.newOpp.closeDate instanceof Date
      ? toLocalDateString(this.newOpp.closeDate)
      : this.newOpp.closeDate;

    if (this.savingOpportunity) { return; }
    const name = this.newOpp.name.trim();
    const amount = Number(this.newOpp.amount);
    const primaryContactId: string | null = this.newOpp.primaryContactId || null;
    const contactRole: string = this.newOpp.contactRole || 'Decision Maker';
    // The owner is a user id: the account owner's, else the signed-in user's. It used to be the
    // owner's display name, or the literal 'SAli' when the account had none.
    const ownerId = [this.accountData?.ownerId, currentUserId()].find(id => GUID_PATTERN.test(id || '')) || undefined;
    this.savingOpportunity = true;
    // The stage the dialog shows is a name; the request takes the tenant's OpportunityStages id,
    // and the server refuses an opportunity without one. It was never sent.
    this.opportunitiesService.getOpportunityStagesLookup().pipe(
      map(stages => findStageId(stages, this.newOpp.stage) ?? stages[0]?.id),
      switchMap(opportunityStageId => opportunityStageId
        ? this.opportunitiesService.add({
          name,
          description: name,
          accountId: this.accountId,
          expectedCloseDate: closeStr,
          opportunityStageId,
          probability: stageProbability(this.newOpp.stage),
          ...(amount > 0 ? { amount } : {}),
          ...(ownerId ? { assignTo: ownerId } : {}),
          // The contact picked is the deal's primary contact role, saved with it.
          ...(primaryContactId ? { primaryContactId, primaryContactRole: contactRole } : {}),
        })
        : throwError(() => ({ error: { title: 'The tenant has no Opportunity Stage, so the opportunity was not created.' } }))),
    ).subscribe({
      next: (response: any) => {
        // A gateway that does not carry primaryContactId yet drops it: the role is given on the server on its own.
        const opportunityId = response?.data?.id;
        if (opportunityId && primaryContactId && !contractDeclares('POST Opportunitys', 'primaryContactId')) {
          this.contactRoleApi.add({
            opportunityId, contactId: primaryContactId,
            contactName: this.opportunityContactOptions.find(o => o.value === primaryContactId)?.label || '',
            role: contactRole, isPrimary: true,
          }).subscribe({
            error: err => this.messageService.add({ severity: 'warn', summary: 'Contact role not added', detail: contactRoleSaveError(err), life: 7000 }),
          });
        }
        this.savingOpportunity = false;
        this.showNewOpportunityDialog = false;
        this.newOpp = { name: '', accountName: '', closeDate: null, stage: 'Qualify', amount: null, primaryContactId: null, contactRole: 'Decision Maker' };
        this.messageService.add({ severity: 'success', summary: 'Created', detail: 'Opportunity created.' });
        this.loadRelatedData();
      },
      error: (err: any) => {
        this.savingOpportunity = false;
        this.messageService.add({ severity: 'error', summary: 'Opportunity not created', detail: extractApiErrorMessage(err, 'Failed to create opportunity.'), life: 6000 });
      }
    });
  }
  saveNewContact(): void {
    this.quickContactSubmitted = true;

    if (!this.isQuickContactFormValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: this.quickContactReachable && this.extraQuickContacts.every(r => hasPhoneOrEmail(r.phone, r.email))
          ? 'Please fill Last Name for every contact person, and check the format of Email/Phone.'
          : PHONE_OR_EMAIL_MESSAGE, life: 5000
      });
      return;
    }

    const rows = [this.newQuickContact, ...this.extraQuickContacts];
    // createForAccount sends fullName as well: CreateContactRequest declares only fullName, so a
    // body with firstName/lastName alone arrived nameless and was refused ("'First Name' must not be empty").
    const creates$ = rows.map(row => this.contactService.createForAccount({
      accountId: this.accountId,
      firstName: (row.firstName || '').trim(),
      lastName: (row.lastName || '').trim(),
      phone: (row.phone || '').trim() || undefined,
      email: (row.email || '').trim() || undefined,
      title: (row.title || '').trim() || undefined,
    }));

    forkJoin(creates$).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'success', summary: 'Contact Created',
          detail: rows.length > 1
            ? `${rows.length} contacts added to ${this.accountData?.name}.`
            : `${this.newQuickContact.firstName} ${this.newQuickContact.lastName} added to ${this.accountData?.name}.`,
          life: 4000
        });
        this.showNewContactDialog = false;
        this.newQuickContact = { firstName: '', lastName: '', phone: '', email: '', title: '' };
        this.extraQuickContacts = [];
        this.quickContactSubmitted = false;
        this.loadRelatedData();
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to create one or more contacts.') });
      }
    });
  }
  /** The account, as Change Owner sees it. */
  ownerTargets: OwnedRecord[] = [];
  openOwnerDialog(): void {
    this.ownerTargets = [{
      id: this.accountId, name: this.accountData?.name || 'This account', ownerId: this.accountData?.ownerId || null,
    }];
    this.displayOwnerDialog = true;
  }

  /** The new owner shows at once; the related lists reload, since opportunities and contacts may have moved too. */
  onOwnerChanged(result: OwnerChangeResult): void {
    if (!result.changed.includes(this.accountId)) { return; }
    this.accountData = { ...this.accountData, ownerId: result.owner.id, owner: result.owner.name };
    this.reloadAccount();
    this.loadRelatedData();
  }

  showNewContactDialog = false;

  /** A post or comment was saved: the server sent the account back with its feed. */
  onFeedChanged(account: any): void {
    this.accountFeed = account?.updates ?? this.accountFeed;
  }
  viewAllOpportunities(): void {
    this.router.navigate(['/crm/leads/opportunities-list']);
  }

  showAllContactsDialog = false;

  viewAllContacts(): void {
    // A dedicated sub-view scoped to this account's own contacts, rather than
    // navigating away to the unrelated, unfiltered global Contacts list.
    this.showAllContactsDialog = true;
  }

  /** The Cases list (the shell mounts no /crm/service): it opens as it does from the menu, as it reads no filter from a link. */
  viewAllCases(): void {
    this.router.navigate(['/crm/leads/service']);
  }

  /** Open/closed counts and the open-High-priority count, for the Related Cases card. */
  get caseRollup(): CaseStatusRollup {
    return rollupCaseStatuses(this.relatedCases);
  }
  goBack(): void {
    this.router.navigate(['/crm/leads/accounts']);
  }

  /**
   * The account's server activities, with its contacts' and opportunities' (they carry its id), and a
   * converted lead's (the server's conversion links them to the account it became).
   */
  loadServerTimeline(quiet = false): void {
    const accountId = this.accountId;
    this.timelineSub?.unsubscribe();
    this.activitiesError = '';
    this.activitiesLoading = !quiet;
    this.timelineSub = this.recordTimeline.read({ accountId }).pipe(
      finalize(() => { if (this.accountId === accountId) { this.activitiesLoading = false; } }),
    ).subscribe({
      next: items => {
        if (this.accountId !== accountId) { return; }
        this.activities = mergeServerActivities(this.activities, items, (s: TimelineItem) => ({
          id: `srv-${s.kind}-${s.id}`, serverId: s.id, type: s.kind, status: s.done ? 'done' : 'upcoming', serverStatus: s.status,
          subject: s.subject, date: new Date(s.date), dueDate: new Date(s.date), notes: s.callResult || s.description || s.agenda,
          parentServerId: s.parentId, loggedBy: s.createdBy, assignedName: s.assignedTo,
          createdById: s.createdById, assignedToId: s.assignedToId, originLinks: s.links,
        } as Activity));
      },
      error: err => {
        if (this.accountId !== accountId) { return; }
        this.activitiesError = catalogErrorText(err);
      },
    });
  }

  /** The activity timeline is being read from the server. */
  activitiesLoading = false;
  /** Why the activity timeline could not be read. */
  activitiesError = '';
  private timelineSub?: Subscription;

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.loadSub?.unsubscribe();
    this.relatedDataSub.unsubscribe();
    this.timelineSub?.unsubscribe();
    this.ordersSub?.unsubscribe();
    this.invoicesSub?.unsubscribe();
    this.contractsSub?.unsubscribe();
    this.casesSub?.unsubscribe();
    this.historySub?.unsubscribe();
    this.hierarchySub?.unsubscribe();
  }
}
