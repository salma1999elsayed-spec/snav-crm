import { HttpClient } from '@angular/common/http';
import { CrmActivityDialogsComponent } from '../../shared/communication/crm-activity-dialogs.component';
import { CrmPageApi, asLoadResult } from '../../shared/server-paging';
import { ActivityDialogContext, ActivityDraft, ActivityKind, CallDraft, EmailDraft, MeetingDraft, TaskDraft, callDisposition, meetingAgenda, taskServerFields, meetingServerFields } from '../../shared/communication/activity-drafts';
import { EmailLogService, mailtoLink, mergeServerEmails } from '../../shared/email-log.service';
import { GUID_PATTERN, serverTimestamp } from '../../crm-payload.util';
import { opportunitySummary } from '../../opportunities/opportunity-stage.util';
import { RecordTimelineService, TimelineItem, mergeServerActivities } from '../../shared/record-timeline.service';
import { ActivityChangesService } from '../../shared/activity-changes.service';
import { CrmCampaignHistoryComponent } from '../../shared/campaigns/crm-campaign-history.component';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { userDisplayName } from '../../shared/user-display.util';
import { CrmUsersService } from '../../shared/crm-users.service';
import { findParent, parentServerId } from '../../shared/communication/activity-thread.util';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { CrmCustomFieldsComponent } from '../../shared/custom-fields/crm-custom-fields.component';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { CaseApiService, CrmCase, caseErrorText, caseSaveError } from '../../cases/case-api.service';
import { CaseAccessService, CaseDeleteDialogComponent } from '../../cases/case-delete-dialog/case-delete-dialog.component';
import { caseDetailLink } from '../../cases/case-routes';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { toLocalDateString } from '../../shared/local-date.util';
import { CrmActivityToolbarComponent } from '../../shared/communication/crm-activity-toolbar.component';
import { CrmActivityTimelineComponent, CrmTimelineActivity, CrmActivityCompletion, CrmFollowUpRequest, fullRecordLink } from '../../shared/communication/crm-activity-timeline.component';
import { CrmRecordPickerComponent, PickedRecord, RecordLookupApi } from '../../shared/record-picker/crm-record-picker.component';
import { CrmRecordLabelsComponent } from '../../../../shared/assign-label-dialog/record-labels.component';
import { Component, OnInit, OnDestroy, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { AccordionModule } from 'primeng/accordion';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { DropdownModule } from 'primeng/dropdown';
import { ToastModule } from 'primeng/toast';
import { MenuModule, Menu } from 'primeng/menu';
import { MenuItem, MessageService } from 'primeng/api';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { TabViewModule } from 'primeng/tabview';
import { CheckboxModule } from 'primeng/checkbox';
import { CalendarModule } from 'primeng/calendar';
import { CrmDataService } from '../../leads/crm-data.service';
import { Observable, Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { openTeamsChat } from '../../../../shared/communication.utils';
import { ContactService } from '../contact.service';
import { AccountsService, extractApiErrorMessage } from '../../accounts/accounts.service';
import { AccountKeyContactService, KEY_CONTACT_NOT_CLEARED, KEY_CONTACT_NOT_TAKEN } from '../../accounts/account-key-contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { ContactDto } from '../../crm-api.models';
import { CaseStatusRollup, rollupCaseStatuses } from '../../shared/case-rollup';
import { contractDeclares, describeApiError } from '../../api/crm-api.contract';
import { OpportunityContactRoleApiService, contactRoleSaveError } from '../../opportunities/opportunity-contact-role-api.service';
import { CrmRecordChangesService, touches } from '../../api/crm-record-changes.service';
import { ReportsToOption, reportsToChoices } from '../contact-reports-to';
import { contactStatusFields } from '../contact-status/contact-status';
import { ContactStatusBadgeComponent } from '../contact-status/contact-status-badge.component';
import { ContactStatusDialogComponent, ContactStatusTarget } from '../contact-status/contact-status-dialog.component';
import { ContactStatusResult } from '../contact-status/contact-status.service';
import { PHONE_OR_EMAIL_HINT, PHONE_OR_EMAIL_MESSAGE, hasPhoneOrEmail } from '../contact-reachability';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { activityByLine } from '../../shared/communication/activity-by-line';
import { ActivityOriginLinks, activityOrigin } from '../../shared/communication/activity-origin';
import { LeadNamesService } from '../../shared/lead-names.service';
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
  toEmail?: string;
  date: Date;
  typeLabel?: string;
  openedAt?: string;
  preview?: string;
  description?: string;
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
@Component({
  selector: 'app-contact-detail',
  standalone: true,
  imports: [CrmCustomFieldsComponent, CrmDatePipe, CrmRecordPickerComponent, CrmRecordLabelsComponent, CrmActivityDialogsComponent, ContactStatusBadgeComponent, ContactStatusDialogComponent, CrmCampaignHistoryComponent, CrmChangeOwnerDialogComponent, CrmActivityToolbarComponent, CrmActivityTimelineComponent, CrmRecordFilesComponent, CrmRecordNotesComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule,
    AccordionModule, DialogModule, InputTextModule, InputTextareaModule,
    DropdownModule, ToastModule, MenuModule, TabViewModule,
    CheckboxModule, CalendarModule, CaseDeleteDialogComponent
  ],
  providers: [MessageService],
  templateUrl: './contact-detail.component.html',
  styleUrls: ['./contact-detail.component.scss']
})
export class ContactDetailComponent implements OnInit, OnDestroy {
  private readonly pageApi = inject(CrmPageApi);
  private readonly contactRoleApi = inject(OpportunityContactRoleApiService);

  @ViewChild('menu') menu!: Menu;

  contactData: any = {};
  contactId = '';

  /**
   * The contact is read from the server when the page opens: a loader while it is read, then the
   * contact; 'notFound' when the server has no such contact, 'error' with the server's reason and
   * Try again when the read failed. An older copy is never shown.
   */
  loadState: 'loading' | 'ready' | 'notFound' | 'error' = 'loading';
  loadError = '';
  private loadSub?: Subscription;

  private subs: Subscription[] = [];
  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private relatedDataSub = new Subscription();
 activeTimeFilter = 'all';
  activeTypeFilter = 'all';
  displayEditDialog   = false;
  displayDeleteDialog = false;
  displayOwnerDialog  = false;

  accounts: any[] = [];
  isRefreshing = false;
  expandedSections: { [key: string]: boolean } = { upcoming: true, past: true };
  allExpanded = true;

  activities: any[] = [];
relatedOpportunities: any[] = [];
showNewOpportunityDialog = false;

// Notes & Feed tab — a lightweight Chatter-style timeline local to this contact.
/** Whoever writes a note is its author (it was the contact's owner). */
readonly myName = currentUserName() || 'You';

// Clone opens its own quick-create dialog instead of reusing the Edit form, so the record
// on screen is never mutated before the clone is actually saved as a new contact.
showCloneDialog = false;
cloneSubmitted = false;
cloneData: any = {};
  /** The sender is whoever is signed in; the CRM records them as the email's sender. */

  /** The latest a call can have taken place. */
  today = new Date();
  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;
  editSubmitted = false;

  /** A contact keeps a way to reach them: a phone or an email, either one (as on New Contact). */
  get isEditReachable(): boolean {
    return hasPhoneOrEmail(this.contactData?.phone, this.contactData?.email);
  }
  readonly phoneOrEmailMessage = PHONE_OR_EMAIL_MESSAGE;
  readonly phoneOrEmailHint = PHONE_OR_EMAIL_HINT;
  /** Department is editable once the gateway takes it on an update; until then it would be dropped. */
  readonly departmentOnServer = contractDeclares('PUT Contacts', 'department');
  /** Clone: the copy needs a phone or an email as well. */
  get isCloneReachable(): boolean { return hasPhoneOrEmail(this.cloneData?.phone, this.cloneData?.email); }

  get isEditEmailValid(): boolean {
    if (!this.contactData?.email) return true;
    return this.emailPattern.test(this.contactData.email.trim());
  }

  get isEditPhoneValid(): boolean {
    if (!this.contactData?.phone) return true;
    return this.phonePattern.test(this.contactData.phone.trim());
  }

  get isEditMobileValid(): boolean {
    if (!this.contactData?.mobile) return true;
    return this.phonePattern.test(this.contactData.mobile.trim());
  }

  /** Every contact belongs to an account: the server refuses a create or an edit without one. */
  get isEditAccountPicked(): boolean {
    return !!this.contactData?.accountId;
  }

  // Delete and Change Owner are primary header actions (see the header buttons in the template);
  // this menu holds Clone and the quick-log actions.
  /** The header's ▾, as on every record page: Change Owner, Change Status, — Clone and the quick actions, — Delete. */
  /** What the user may do to contacts (Update: Edit, Change Owner, Change Status; Delete), as on the list. Closed until read. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private readonly permissions = inject(PermissionService);

  get moreActions(): MenuItem[] {
    const canUpdate = this.access.canUpdate;
    return crmRowMenu({
      records: 'contacts',
      changeOwner: { run: () => this.openOwnerDialog(), allowed: canUpdate },
      changeStatus: { run: () => { this.displayStatusDialog = true; }, allowed: canUpdate && !!this.statusTarget,
        hint: canUpdate ? 'The contact is still loading.' : undefined },
      delete: { run: () => { this.displayDeleteDialog = true; }, allowed: this.access.canDelete },
      more: [
        { label: 'Clone', icon: 'pi pi-copy', command: () => this.openCloneDialog() },
        { label: 'New Task', icon: 'pi pi-check', command: () => this.openComposer('task') },
        { label: 'Log a Call', icon: 'pi pi-phone', command: () => this.openComposer('call') },
        { label: 'New Event', icon: 'pi pi-calendar', command: () => this.openComposer('meeting') },
      ],
    });
  }
  newOwnerName     = '';
  sendNotification = false;

get completenessScore(): number {
  const fields = [
    this.contactData?.firstName,
    this.contactData?.lastName,
    this.contactData?.accountName,
    this.contactData?.title,
    this.contactData?.phone,
    this.contactData?.email,
    this.contactData?.mailingCity,
    this.contactData?.mailingCountry,
  ];
  const filled = fields.filter(f => f !== null && f !== undefined && f !== '').length;
  return Math.round((filled / fields.length) * 100);
}
uploadedFiles: File[] = [];
showUploadDialog = false;  
isDragging = false;  

/** The contact's cases, newest first, as the server has them (CaseApiService.forRecord). */
relatedCases: CrmCase[] = [];
/** How many cases the server holds for the contact. */
casesTotal = 0;
casesLoading = false;
casesError = '';
private casesSub?: Subscription;

/** Reads the contact's cases from the server; a failure says why and offers Try again. */
loadRelatedCases(): void {
  this.casesSub?.unsubscribe();
  const contactId = this.contactId;
  this.casesLoading = true;
  this.casesError = '';
  this.casesSub = this.caseApi.forRecord({ contactId }).pipe(finalize(() => { this.casesLoading = false; })).subscribe({
    next: page => {
      if (this.contactId !== contactId) { return; }
      this.relatedCases = page.items;
      this.casesTotal = page.total;
    },
    error: err => { this.relatedCases = []; this.casesTotal = 0; this.casesError = caseErrorText(err); },
  });
}
newOpp: any = {
  name: '', accountName: '', closeDate: null,
  stage: '', amount: null
};
// مراحل الـ dropdown في "New Opportunity" — بس المراحل المفتوحة.
// الإغلاق (Won/Lost) بيحصل حصريًا من صفحة الـ Opportunity Detail.
stageOptions = [
  { label: 'Qualify',        value: 'Qualify'        },
  { label: 'Meet & Present', value: 'Meet & Present' },
  { label: 'Propose',        value: 'Propose'        },
  { label: 'Negotiate',      value: 'Negotiate'      },
];

stageToProb: Record<string, number> = {
  'Qualify': 20,
  'Meet & Present': 40,
  'Propose': 60,
  'Negotiate': 80,
  'Closed Won': 100,
  'Closed Lost': 0,
};
// Methods
onDragOver(event: DragEvent): void {
  event.preventDefault();
  this.isDragging = true;
}

onFileDrop(event: DragEvent): void {
  event.preventDefault();
  this.isDragging = false;
  const files = Array.from(event.dataTransfer?.files || []);
  this.uploadedFiles.push(...files);
}

onFileSelect(event: any): void {
  const files = Array.from(event.target.files) as File[];
  this.uploadedFiles.push(...files);
}

confirmUpload(): void {
  this.messageService.add({
    severity: 'success',
    summary: 'Uploaded',
    detail: `${this.uploadedFiles.length} file(s) uploaded successfully.`
  });
  this.showUploadDialog = false;
}

savingOpportunity = false;

saveNewOpportunity(): void {
  if (!this.newOpp.name?.trim() || !this.newOpp.accountId || !this.newOpp.stage || !this.newOpp.closeDate) {
    this.messageService.add({
      severity: 'warn', summary: 'Required',
      detail: 'Please fill Opportunity Name, Account, Stage and Close Date.'
    });
    return;
  }
  if (this.savingOpportunity) { return; }

  const closeStr = this.newOpp.closeDate instanceof Date
    ? toLocalDateString(this.newOpp.closeDate)
    : this.newOpp.closeDate;

  const amount = Number(this.newOpp.amount);
  this.savingOpportunity = true;
  this.opportunitiesService.add({
    description: this.newOpp.name.trim(),
    // The account picked in the dialog. The contact's own was sent before, and a contact with
    // no account sent none, which the server stored as an empty id and refused with a 500.
    accountId: this.newOpp.accountId,
    expectedCloseDate: closeStr,
    // A user id; the service falls back to the signed-in user when the contact has no owner id.
    assignTo: this.contactData?.ownerId || this.contactData?.owner,
    ...(amount > 0 ? { amount } : {}),
    // The contact it was created from is its primary contact role, saved with the
    // deal, so its Contact Roles list it instead of reading (0).
    ...(this.contactId ? { primaryContactId: this.contactId, primaryContactRole: this.newOpp.contactRole || 'Decision Maker' } : {}),
  }, this.newOpp.stage).subscribe({
    next: (response: any) => {
      // A gateway that does not carry primaryContactId yet drops it: the role is given on the server on its own.
      const opportunityId = response?.data?.id;
      if (opportunityId && this.contactId && !contractDeclares('POST Opportunitys', 'primaryContactId')) {
        this.contactRoleApi.add({
          opportunityId, contactId: this.contactId, contactName: this.contactDisplayName,
          role: this.newOpp.contactRole || 'Decision Maker', isPrimary: true,
        }).subscribe({
          error: err => this.messageService.add({ severity: 'warn', summary: 'Contact role not added', detail: contactRoleSaveError(err), life: 7000 }),
        });
      }
      this.savingOpportunity = false;
      this.showNewOpportunityDialog = false;
      this.newOpp = { name: '', accountId: null, accountName: '', closeDate: null, stage: '', amount: null, contactRole: 'Decision Maker' };
      this.messageService.add({
        severity: 'success', summary: 'Created',
        detail: 'Opportunity created successfully.'
      });
      this.loadRelatedData();
    },
    error: (err: any) => {
      this.savingOpportunity = false;
      this.messageService.add({ severity: 'error', summary: 'Opportunity not created', detail: extractApiErrorMessage(err, 'Failed to create opportunity.'), life: 6000 });
    }
  });
}
showNewCaseDialog = false;
newQuickCase: any = {
  subject: '', priority: 'Medium', status: 'New', origin: 'Web', description: ''
};
quickCaseSubmitted = false;
/** New Case is on its way to the server: Save waits for it. */
savingCase = false;
private readonly caseApi = inject(CaseApiService);
casePriorityOptions = ['Low', 'Medium', 'High'];
caseOriginOptions = ['Web', 'Email', 'Phone'];

  /** The accounts this page knows by name: the contact's own and those picked here (the pickers search the server). */
  private allAccounts: { id: string; name: string }[] = [];
  private readonly accountLookups = new RecordLookupApi(inject(HttpClient));

  constructor(
    private route:          ActivatedRoute,
    public router:          Router,
    private messageService: MessageService,
    private crmData:        CrmDataService,
    private contactService: ContactService,
    private accountsService: AccountsService,
    private opportunitiesService: OpportnitiesService,
    private emailLog: EmailLogService,
    private recordTimeline: RecordTimelineService,
    private activityChanges: ActivityChangesService,
    private keyContact: AccountKeyContactService,
  ) {}

  /** An account picked in one of the pickers: its name is known from now on. */
  rememberAccount(record: PickedRecord | null): void {
    if (record?.id && !this.allAccounts.some(a => a.id === record.id)) {
      this.allAccounts = [...this.allAccounts, { id: record.id, name: record.text || 'Unnamed Account' }];
    }
  }

  /** The name of one account, read by its id (not every account). */
  private loadAccountName(accountId: string | null | undefined): void {
    if (!accountId) { return; }
    this.accountLookups.namesOf('Accounts', [accountId]).subscribe(rows => {
      rows.forEach(r => this.rememberAccount(r));
      if (this.contactData?.accountId === accountId) {
        this.contactData = { ...this.contactData, accountName: this.allAccounts.find(a => a.id === accountId)?.name || this.contactData.accountName || '' };
      }
    });
  }

  /** Syncs the display name whenever the Account Name dropdown selects a different account by id. */
  onAccountChange(accountId: string | null): void {
    const account = this.allAccounts.find(a => a.id === accountId);
    this.contactData.accountId = accountId || null;
    this.contactData.accountName = account?.name || '';
  }

  /** Same as onAccountChange, but for the Clone Contact dialog's own copy of the field. */
  onCloneAccountChange(accountId: string | null): void {
    const account = this.allAccounts.find(a => a.id === accountId);
    this.cloneData.accountId = accountId || null;
    this.cloneData.accountName = account?.name || '';
  }

  private toContactDto(c: any): ContactDto {
    // accountId is set directly by the Account Name dropdown now, so it's the authoritative
    // source; the name lookup is only a fallback for data that predates that (e.g. imported rows).
    const account = this.allAccounts.find(a => a.name.toLowerCase().trim() === (c.accountName || '').toLowerCase().trim());
    return {
      accountId: c.accountId ?? account?.id ?? null,
      // The backend validates FirstName/LastName separately on create/update
      // ("'Last Name' must not be empty") — fullName alone doesn't satisfy that.
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      fullName: `${c.firstName || ''} ${c.lastName || ''}`.trim(),
      email: c.email,
      phone: c.phone,
      mobile: c.mobile,
      title: c.title,
      position: c.title,
      // Blank keeps the stored department on the server.
      department: (c.department || '').trim() || undefined,
      // UpdateContactRequest declares the mailing address; it was never sent from here.
      mailingStreet: c.mailingStreet,
      mailingCity: c.mailingCity,
      mailingState: c.mailingState,
      mailingZip: c.mailingZip,
      mailingCountry: c.mailingCountry,
      // Reports To: the manager picked; the empty Guid removes the one the contact had.
      ...this.reportsToChange(c),
    };
  }

  // ── Reports To (Reports To) ────────────────────────────────────
  /** The contacts this one can report to: its account's, not itself nor one of its own reports. */
  reportsToOptions: ReportsToOption[] = [];
  loadingReportsTo = false;

  /** Whether the server takes Reports To (the gateway declares it on PUT Contacts). */
  /** The roles a contact can have on a deal (Decision Maker, Economic Buyer, ...). */
  get contactRoleOptions(): string[] { return this.crmData.contactRoleOptions; }

  get reportsToSupported(): boolean { return contractDeclares('PUT Contacts', 'reportsToId'); }

  /** The account's contacts, read when the edit opens or the account changes. */
  loadReportsToOptions(): void {
    const c = this.contactData;
    if (!c?.id) { this.reportsToOptions = []; return; }
    this.loadingReportsTo = true;
    // The contacts of this contact's account only (a manager is someone at the same account).
    asLoadResult(this.pageApi.page('Contacts', 1, 500, { filters: { AccountId: c.accountId || '00000000-0000-0000-0000-000000000000' } })).subscribe({
      next: page => {
        const contacts = (page.Data || []).map((dto: any) => this.contactService.toView(dto));
        this.reportsToOptions = reportsToChoices(contacts, c.id, c.accountId || null);
        // A manager of another account is no longer one (the server drops it too).
        if (c.reportsToId && !this.reportsToOptions.some(o => o.id === c.reportsToId)) {
          c.reportsToId = null;
          c.reportsToName = '';
        }
        this.loadingReportsTo = false;
      },
      error: () => { this.reportsToOptions = []; this.loadingReportsTo = false; },
    });
  }

  onReportsToPicked(id: string | null): void {
    this.contactData.reportsToName = this.reportsToOptions.find(o => o.id === id)?.name || '';
  }

  /** reportsToId to send: the one picked, the empty Guid to remove one, nothing when unchanged. */
  private reportsToChange(c: any): { reportsToId?: string } {
    const before = this.editSnapshot?.reportsToId || null;
    const now = c.reportsToId || null;
    if (now === before) { return {}; }
    return { reportsToId: now || '00000000-0000-0000-0000-000000000000' };
  }

  private fromContactDto(dto: any): any {
    // toView reads the account as a plain id, and splits the server's FullName for the two name fields.
    const view = this.contactService.toView(dto);
    const account = this.allAccounts.find(a => a.id === view.accountId);
    return {
      id: dto.id,
      firstName: view.firstName,
      lastName: view.lastName,
      accountName: account?.name || dto.$names?.account || dto.accountName || '',
      accountId: view.accountId || null,
      phone: dto.phone,
      mobile: dto.mobile || '',
      email: dto.email,
      title: dto.title || dto.position,
      department: dto.department || '',
      // Read back so an edit sends them again rather than an empty address.
      mailingStreet: dto.mailingStreet || '',
      mailingCity: dto.mailingCity || '',
      mailingState: dto.mailingState || '',
      mailingZip: dto.mailingZip || '',
      mailingCountry: dto.mailingCountry || '',
      // Reports To: the manager (another contact of the account); the text typed before it was a lookup.
      reportsToId: dto.reportsToId || null,
      reportsToName: dto.reportsToName || '',
      reportsTo: dto.reportsTo || '',
      ownerId: view.owner || null,
      owner: userDisplayName(view.owner),
      // The status, why, and when it last changed, as the server holds them.
      ...contactStatusFields(dto),
      createdDate: serverTimestamp(dto.createdAt) ?? dto.createdDate ?? null,
    };
  }

  /** Shows the contact as the server now holds it. */
  private reloadContact(): void {
    const id = this.contactId;
    this.contactService.getContactById(id).subscribe({
      next: found => {
        if (!found || this.contactId !== id || this.displayEditDialog) { return; }
        this.contactData = this.fromContactDto(found);
        if (!this.contactData.accountName) { this.loadAccountName(this.contactData.accountId); }
      },
      error: () => { /* what is shown stays */ },
    });
  }

  /** The contact's account was renamed elsewhere: the name shown here follows. */
  private reloadAccountName(): void {
    const accountId = this.contactData?.accountId;
    if (!accountId) { return; }
    // Read again: the name known may be the old one.
    this.allAccounts = this.allAccounts.filter(a => a.id !== accountId);
    this.loadAccountName(accountId);
  }
  private crmUsers = inject(CrmUsersService);

  // ── Status ─────────────────────────────────────────────────────────────────
  displayStatusDialog = false;

  get statusTarget(): ContactStatusTarget | null {
    const c = this.contactData;
    return c?.id
      ? { id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim(), account: c.accountName || null, status: c.status }
      : null;
  }

  /** The header shows the new status at once; the record keeps its activities and history. */
  onStatusChanged(result: ContactStatusResult): void {
    this.contactData = { ...this.contactData, status: result.status, deactivation: result.deactivation, lastModified: result.lastModified };
  }

ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.CONTACTS).then(a => this.access = a);
  // Changed on another page or tab: the contact itself (unless its edit dialog is open), the
  // account it works for (its name), and the opportunities of that account.
  this.subs.push(this.recordChanges.watch(['Contacts', 'Accounts', 'Opportunitys']).subscribe(changes => {
    if (!this.contactId) { return; }
    if (touches(changes, 'Contacts', this.contactId) && !this.displayEditDialog) { this.reloadContact(); }
    if (touches(changes, 'Accounts', this.contactData?.accountId)) {
      this.reloadAccountName();
      // A new billing address on the account reaches a contact that had the old one (AccountAddressSync).
      if (!this.displayEditDialog) { this.reloadContact(); }
    }
    if (changes.some(c => c.entity === 'Opportunitys')) { this.loadRelatedData(); }
  }));
  // An activity saved on any page is read back here.
  // The owner is a user id on the server (ContactResponse.Owner); its name comes from the users
  // list (HR's employees), which may arrive after the contact: the name is filled in then.
  this.subs.push(this.crmUsers.users().subscribe(() => {
    if (this.contactData?.ownerId) { this.contactData = { ...this.contactData, owner: userDisplayName(this.contactData.ownerId) }; }
  }));
  this.subs.push(this.activityChanges.refresh$.subscribe(() => { if (this.contactId) { this.loadServerTimeline(true); } }));

  // The contact's account is named when the contact is read (loadAccountName); the pickers search the server.

  this.subs.push(
    this.route.paramMap.subscribe(params => {
      this.contactId = params.get('id') ?? '';
      this.loadContact();
    })
  );
}

/** Reads the contact from the server: a loader while it is read; the contact; or why not, with Try again. */
loadContact(): void {
  this.loadSub?.unsubscribe();
  const id = this.contactId;
  if (!GUID_PATTERN.test(id)) {
    this.loadState = 'notFound';
    this.loadError = 'No contact exists with this id.';
    return;
  }
  this.loadState = 'loading';
  this.loadError = '';
  this.loadSub = this.contactService.getContactById(id).subscribe({
    next: found => {
      if (this.contactId !== id) { return; }
      if (!found) {
        this.loadState = 'notFound';
        this.loadError = 'No contact exists with this id.';
        return;
      }
      this.contactData = this.fromContactDto(found);
      this.loadState = 'ready';
      if (!this.contactData.accountName) { this.loadAccountName(this.contactData.accountId); }
      this.loadRelatedData();
      this.loadPrimaryContact();
    },
    error: (err: any) => {
      if (this.contactId !== id) { return; }
      this.loadState = err?.status === 404 ? 'notFound' : 'error';
      this.loadError = extractApiErrorMessage(err, describeApiError(err) || 'The contact could not be read from the server.');
    },
  });
}

/**
 * The contact's server activities, with what was logged on the lead it was converted from (the
 * server's conversion links them to the contact).
 */
loadServerTimeline(quiet = false): void {
  const contactId = this.contactId;
  this.timelineSub?.unsubscribe();
  this.activitiesError = '';
  this.activitiesLoading = !quiet;
  this.timelineSub = this.recordTimeline.read({ contactId }).pipe(
    finalize(() => { if (this.contactId === contactId) { this.activitiesLoading = false; } }),
  ).subscribe({
    next: items => {
      if (this.contactId !== contactId) { return; }
      this.activities = mergeServerActivities(this.activities, items, (s: TimelineItem) => ({
        id: `srv-${s.kind}-${s.id}`, serverId: s.id, type: s.kind, status: s.done ? 'done' : 'upcoming', serverStatus: s.status,
        subject: s.subject, date: new Date(s.date), dueDate: new Date(s.date), notes: s.callResult || s.description || s.agenda,
        parentServerId: s.parentId, loggedBy: s.createdBy, assignedName: s.assignedTo,
        createdById: s.createdById, assignedToId: s.assignedToId, originLinks: s.links,
      } as Activity));
    },
    error: err => {
      if (this.contactId !== contactId) { return; }
      this.activitiesError = describeApiError(err) || 'The activity could not be read from the server.';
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
  this.casesSub?.unsubscribe();
}

loadRelatedData(): void {
  // Tear down the previous contact's related-record subscriptions before starting new
  // ones, so re-navigating between contacts (which can reuse this component instance)
  // doesn't stack subscriptions or let a stale filter overwrite the current data.
  this.relatedDataSub.unsubscribe();
  this.relatedDataSub = new Subscription();

  // Emails recorded on the server for this contact, by any user or device.
  this.relatedDataSub.add(this.emailLog.forRecord({ contactId: this.contactId }).subscribe(emails => {
    this.activities = mergeServerEmails(this.activities, emails, e => ({
      id: `srv-email-${e.id}`, serverId: e.id, parentServerId: e.parentTaskId, loggedBy: e.from, originLinks: e.links, type: 'email', status: 'done', subject: e.subject,
      date: new Date(e.sentAt), dueDate: new Date(e.sentAt),
      notes: [e.from && `From: ${e.from}`, `To: ${e.to}`].filter(Boolean).join(' · '),
    } as Activity));
  }));
  // Tasks, calls and meetings the server holds for this contact (a converted lead's included).
  this.loadServerTimeline();

  if (this.contactData?.accountId) {
    // The opportunities of this contact's account only, from the server.
    asLoadResult(this.pageApi.page('Opportunitys', 1, 500, { filters: { AccountId: this.contactData.accountId } })).subscribe({
      next: (res) => {
        this.relatedOpportunities = (res.Data || []).map(opportunitySummary);
      },
      error: () => { this.relatedOpportunities = []; }
    });
  } else {
    this.relatedOpportunities = [];
  }

  // This contact's cases (not every case of its account), read from the server by the contact.
  this.loadRelatedCases();

  // Its campaign memberships are read from the server by Campaign History (crm-campaign-history).
}
// في الـ moreActions أو في الـ button handler
openNewOpportunity(): void {
  this.newOpp = {
    name: '',
    // The account the deal is on: the contact's own, else the one picked in the dialog.
    accountId: this.contactData?.accountId || null,
    accountName: this.contactData?.accountName || '',
    // The deal's primary contact: the server saves it as its primary contact role.
    contactId: this.contactId,
    contactName: this.contactDisplayName,
    contactRole: 'Decision Maker',
    closeDate: null,
    stage: 'Qualify',
    amount: null,
  };
  this.showNewOpportunityDialog = true;
}
/** The contact's name: first and last, else the full name it was saved with. */
get contactDisplayName(): string {
  const c = this.contactData || {};
  return [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || (c.fullName || c.name || '').trim();
}

/** New Case's Account Name: the contact's account, named from the accounts list when the contact carries only its id. */
get newCaseAccountName(): string {
  const id = this.contactData?.accountId;
  return this.contactData?.accountName || (id && this.allAccounts.find(a => a.id.toLowerCase() === String(id).toLowerCase())?.name) || '';
}

openNewCase(): void {
  this.newQuickCase = { subject: '', priority: 'Medium', status: 'New', origin: 'Web', description: '' };
  this.quickCaseSubmitted = false;
  this.showNewCaseDialog = true;
}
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

  const kase = {
    subject: this.newQuickCase.subject.trim(),
    accountId: this.contactData?.accountId || '',
    accountName: this.newCaseAccountName,
    contactId: this.contactId,
    contactName: this.contactDisplayName,
    status: this.newQuickCase.status,
    priority: this.newQuickCase.priority,
    origin: this.newQuickCase.origin,
    description: this.newQuickCase.description,
    // Whoever opens the case owns it (default, as on the Cases page).
    ownerId: currentUserId() || undefined,
  };
  // Server first: the case shows under the contact once the server has it, read back from there.
  this.savingCase = true;
  this.caseApi.create(kase).pipe(finalize(() => { this.savingCase = false; })).subscribe({
    next: server => {
      this.messageService.add({
        severity: 'success', summary: 'Case Created',
        detail: `Case ${server.caseNumber} "${server.subject}" created.`, life: 4000,
      });
      this.showNewCaseDialog = false;
      this.loadRelatedCases();
    },
    error: err => {
      // Nothing was saved: the dialog stays open with what was typed.
      this.messageService.add({ severity: 'error', summary: 'Case not created', detail: caseSaveError(err), life: 8000 });
    },
  });
}
/** The contact as it was when Edit opened: Cancel (or closing the dialog) puts it back. */
private editSnapshot: any = null;

openEdit(): void {
  this.editSnapshot = { ...this.contactData };
  this.editSubmitted = false;
  this.displayEditDialog = true;
  this.loadReportsToOptions();
}

cancelEdit(): void {
  this.displayEditDialog = false;
  this.restoreUnsavedEdit();
}

/** The form edits the page's own copy, so what was typed and not saved is undone here. */
restoreUnsavedEdit(): void {
  if (this.editSnapshot) { this.contactData = { ...this.editSnapshot }; this.editSnapshot = null; }
}

/** Add Account: links the contact to an account, without opening the whole Edit form. */
displayAddAccountDialog = false;
addAccountId: string | null = null;
savingAccount = false;

openAddAccount(): void {
  this.addAccountId = null;
  this.displayAddAccountDialog = true;
}

saveAddAccount(): void {
  const accountId = this.addAccountId;
  if (!accountId || this.savingAccount) { return; }
  this.savingAccount = true;
  // Only the account changes; the server's copy supplies the rest. UpdateContactRequest names the
  // contact by fullName, so it goes with it.
  this.contactService.edit(this.contactId, {
    accountId,
    fullName: `${this.contactData?.firstName || ''} ${this.contactData?.lastName || ''}`.trim(),
  } as ContactDto).subscribe({
    next: () => {
      this.savingAccount = false;
      this.displayAddAccountDialog = false;
      this.onAccountChange(accountId);
      this.loadPrimaryContact();
      this.messageService.add({ severity: 'success', summary: 'Account added', detail: `${this.contactData.accountName} is the contact's account now.`, life: 4000 });
    },
    error: (err: any) => {
      this.savingAccount = false;
      this.messageService.add({ severity: 'error', summary: 'Account not added', detail: extractApiErrorMessage(err, 'The server did not save the account.'), life: 6000 });
    },
  });
}

/** The edit is on its way to the server: Save waits for it. */
savingContact = false;

saveContact(): void {
  if (this.savingContact) { return; }
  this.editSubmitted = true;

  if (!this.contactData.lastName?.trim()) {
    this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Last Name is required.' });
    return;
  }
  if (!this.isEditAccountPicked) {
    this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Account Name: pick the account this contact works for.' });
    return;
  }
  if (!this.isEditReachable) {
    this.messageService.add({ severity: 'warn', summary: 'Phone or Email', detail: PHONE_OR_EMAIL_MESSAGE });
    return;
  }
  if (!this.isEditEmailValid) {
    this.messageService.add({ severity: 'warn', summary: 'Invalid Email', detail: 'Please enter a valid email address.' });
    return;
  }
  if (!this.isEditPhoneValid) {
    this.messageService.add({ severity: 'warn', summary: 'Invalid Phone', detail: 'Please enter a valid phone number.' });
    return;
  }
  if (!this.isEditMobileValid) {
    this.messageService.add({ severity: 'warn', summary: 'Invalid Mobile', detail: 'Please enter a valid mobile number.' });
    return;
  }
  const accountBefore = this.editSnapshot?.accountId;

  this.savingContact = true;
  this.contactService.edit(this.contactId, this.toContactDto(this.contactData)).pipe(finalize(() => { this.savingContact = false; })).subscribe({
    next: () => {
      // Saved: nothing to put back when the dialog closes; the page shows the contact as the server now has it.
      this.editSnapshot = null;
      this.displayEditDialog = false;
      this.editSubmitted = false;
      if (this.contactData.accountId !== accountBefore) { this.loadPrimaryContact(); }
      this.reloadContact();
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Contact updated.' });
    },
    // The dialog stays open with what was typed, and says why the server did not take it.
    error: (err: any) => {
      this.messageService.add({ severity: 'error', summary: 'Not saved', detail: extractApiErrorMessage(err, 'Failed to update contact.'), life: 6000 });
    }
  });
}
  confirmDelete(): void {
    this.contactService.deleteDataContact(this.contactId).subscribe({
      next: () => {
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'warn', summary: 'Deleted', detail: 'Contact deleted.' });
        setTimeout(() => this.router.navigate(['/crm/leads/contact-list']), 1500);
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Not deleted', detail: extractApiErrorMessage(err, 'Failed to delete contact.'), life: 6000 });
      }
    });
  }
  openCloneDialog(): void {
    this.cloneData = {
      firstName: this.contactData?.firstName || '',
      lastName: `${this.contactData?.lastName || ''} (Copy)`.trim(),
      accountId: this.contactData?.accountId ?? null,
      accountName: this.contactData?.accountName || '',
      title: this.contactData?.title || '',
      phone: this.contactData?.phone || '',
      mobile: this.contactData?.mobile || '',
      email: this.contactData?.email || '',
      // The copy works at the same place: the same mailing address.
      mailingStreet: this.contactData?.mailingStreet || '',
      mailingCity: this.contactData?.mailingCity || '',
      mailingState: this.contactData?.mailingState || '',
      mailingZip: this.contactData?.mailingZip || '',
      mailingCountry: this.contactData?.mailingCountry || '',
    };
    this.cloneSubmitted = false;
    this.showCloneDialog = true;
  }

  saveClone(): void {
    this.cloneSubmitted = true;
    if (!this.cloneData.lastName?.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Last Name is required.' });
      return;
    }
    if (!this.cloneData.accountId) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Account Name: pick the account the copy works for.' });
      return;
    }
    if (!this.isCloneReachable) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: PHONE_OR_EMAIL_MESSAGE });
      return;
    }

    this.contactService.add({
      accountId: this.cloneData.accountId,
      firstName: this.cloneData.firstName || '',
      lastName: this.cloneData.lastName || '',
      fullName: `${this.cloneData.firstName || ''} ${this.cloneData.lastName || ''}`.trim(),
      email: this.cloneData.email,
      phone: this.cloneData.phone,
      mobile: this.cloneData.mobile,
      title: this.cloneData.title,
      position: this.cloneData.title,
      mailingStreet: this.cloneData.mailingStreet,
      mailingCity: this.cloneData.mailingCity,
      mailingState: this.cloneData.mailingState,
      mailingZip: this.cloneData.mailingZip,
      mailingCountry: this.cloneData.mailingCountry,
    }).subscribe({
      next: (res) => {
        this.showCloneDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Cloned', detail: 'Contact cloned successfully.' });
        const newId = res.data?.id;
        if (newId) { this.router.navigate(['/crm/leads/contact-detail', newId]); }
      },
      error: (err: any) => {
        this.messageService.add({ severity: 'error', summary: 'Not cloned', detail: extractApiErrorMessage(err, 'Failed to clone contact.'), life: 6000 });
      }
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

  /** Who the activities are with (this contact) and what they are about (its account). */
  get activityContext(): ActivityDialogContext {
    const name = `${this.contactData?.firstName || ''} ${this.contactData?.lastName || ''}`.trim() || 'This contact';
    return {
      recordType: 'contact', recordName: name,
      who: { id: this.contactId, name },
      what: this.contactData?.accountId ? { id: this.contactData.accountId, name: this.contactData.accountName || 'Account' } : null,
      emailTo: this.contactData?.email || '',
      mergeFields: {
        'Recipient.FirstName': this.contactData?.firstName || '', 'Recipient.Name': name,
        'Record.Name': name, 'Account.Name': this.contactData?.accountName || '',
      },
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

  /** Recorded on the contact and its account first, then opened in the user's mail app. */
  private sendEmail(d: EmailDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'email', status: 'done',
      subject: d.subject, date: new Date(), dueDate: new Date(),
      notes: `To: ${d.to}`,
      ...this.threadLink(),
    } as Activity;
    this.saveOnServer(act, this.emailLog.recordAndOpen({
      subject: d.subject, body: d.body, to: d.to, cc: d.cc,
      contactId: this.contactId, accountId: this.contactData?.accountId ?? undefined,
      parentTaskId: act.parentServerId,
    }, mailtoLink(d)), 'Email recorded and opened in your mail app', () => this.emailLog.lastFailure);
  }

  /** On the contact (WhoId) and its account (WhatId), so it shows on the account's timeline too. */
  private saveCall(d: CallDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'call', status: 'done',
      subject: d.subject, date: d.when, dueDate: d.when,
      notes: callDisposition(d) || 'No comments',
      ...this.threadLink(),
    } as Activity;
    act.assignedToId = d.assignedTo;
    this.saveOnServer(act, this.recordTimeline.logCall({ contactId: this.contactId }, {
      subject: d.subject, result: callDisposition(d), date: d.when, parentTaskId: act.parentServerId, related: this.relatedAccount,
      assignedTo: d.assignedTo,
    }), 'Call logged');
  }

  private saveTask(d: TaskDraft): void {
    const due = d.dueDate || new Date();
    const act = {
      id: `task-${Date.now()}`, type: 'task', status: d.status === 'Completed' ? 'done' : 'upcoming', serverStatus: d.status,
      assignedToId: d.assignedTo,
      subject: d.subject, date: due, dueDate: due,
      notes: [`Priority: ${d.priority}`, d.comments].filter(Boolean).join(' · '),
      assignedName: userDisplayName(d.assignedTo) || undefined,
      ...this.threadLink(),
    } as Activity;
    this.saveOnServer(act, this.recordTimeline.logTask({ contactId: this.contactId }, {
      ...taskServerFields(d),
      subject: d.subject, dueDate: new Date(due), status: d.status, assignedTo: d.assignedTo, parentTaskId: act.parentServerId, related: this.relatedAccount,
    }), 'Task created');
  }

  /** Scheduled with this contact invited. */
  private saveEvent(d: MeetingDraft): void {
    const act = {
      id: `act-${Date.now()}`, type: 'meeting',
      status: d.start > new Date() ? 'upcoming' : 'done',
      subject: d.subject, date: d.start, dueDate: d.start,
      notes: meetingAgenda(d) || 'No description',
      ...this.threadLink(),
    } as Activity;
    this.saveOnServer(act, this.recordTimeline.logMeeting({ contactId: this.contactId }, {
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
      // Saved, but not all of it (an attendee, a task's description): said mildly, the dialog closed all the same.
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

  private toTimelineActivity(a: Activity): CrmTimelineActivity {
    const statusLabel = a.serverStatus;
    const contactName = ((this.contactData?.firstName || '') + ' ' + (this.contactData?.lastName || '')).trim();
    return {
      id: a.id,
      kind: a.type, statusLabel,
      origin: activityOrigin(a.originLinks, 'contact', this.leadNameOf),
      title: a.subject,
      date: a.status === 'upcoming' ? a.dueDate : a.date,
      notes: a.notes,
      parentId: findParent(this.activities, a)?.id,
      ...this.byLine(a),
      ownerAlias: this.contactData?.owner,
      // Completing is a change: the assignee, whoever logged it, or a CRM administrator.
      canComplete: (a.type === 'task' || a.type === 'meeting') && a.status === 'upcoming' && this.activityAccess.canManage(a),
      // Deleting is a change too; the timeline asks first and the server checks again.
      canDelete: !!fullRecordLink(a.type, a.serverId) && this.activityAccess.canManage(a),
      whoId: this.contactData?.id,
      whoName: contactName,
      whoType: 'Contact',
      whatId: this.contactData?.accountId,
      whatName: this.contactData?.accountName,
      whatType: this.contactData?.accountId ? 'Account' : undefined,
      // Open Full Record, as on the lead page: the server's task, call or meeting.
      routerLink: fullRecordLink(a.type, a.serverId),
    };
  }

  /** The contact's account, which a call or task logged here is related to as well (Related To). */
  private get relatedAccount(): { type: 'account'; id: string | null } | null {
    return this.contactData?.accountId ? { type: 'account', id: this.contactData.accountId } : null;
  }
  get timelineUpcoming(): CrmTimelineActivity[] { return this.upcomingActivities.map(a => this.toTimelineActivity(a)); }
  get timelinePast(): CrmTimelineActivity[] { return this.pastActivities.map(a => this.toTimelineActivity(a)); }

  completeTask(completion: CrmActivityCompletion): void {
    const outcomeNotes = [completion.outcome, completion.notes].filter(Boolean).join(' — ');
    this.markDone({ id: completion.activity.id } as Activity, outcomeNotes);
  }

  /** Prefills the existing Task/Event composer with the follow-up's suggested subject and due
   *  date — Related To stays auto-locked to this contact exactly like every other composer open. */
  onFollowUp(req: CrmFollowUpRequest): void {
    // The task or meeting saved next continues the activity it was started from.
    this.activityDialogs?.open(req.kind === 'event' ? 'meeting' : 'task',
      { subject: req.subject, date: req.dueDate, parentId: req.sourceActivity?.id ?? null });
  }

  openTeams(): void {
    openTeamsChat(this.contactData?.email || '', `Regarding ${this.contactData?.firstName || ''} ${this.contactData?.lastName || ''}`.trim());
  }
  filteredUpcoming(): Activity[] { return this.applyActivityFilters(this.upcomingActivities); }
   filteredPast(): Activity[]     { return this.applyActivityFilters(this.pastActivities); }

  private applyActivityFilters(list: Activity[]): Activity[] {
    return list.filter(a => {
      if (this.activeTypeFilter !== 'all' && a.type !== this.activeTypeFilter) {
        return false;
      }
      if (this.activeTimeFilter === 'all') {
        return true;
      }
      const days = this.activeTimeFilter === 'week' ? 7 : this.activeTimeFilter === 'month' ? 30 : null;
      if (days === null) {
        return true;
      }
      const diffMs = Math.abs(new Date().getTime() - new Date(a.date).getTime());
      return diffMs <= days * 24 * 60 * 60 * 1000;
    });
  }
  isOverdue(d: Date): boolean { return new Date(d) < new Date(); }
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
        a.id === act.id ? { ...a, status: 'done', date: new Date(), dueDate: new Date(), notes: outcomeNotes || a.notes } : a);
      this.messageService.add({ severity: 'success', summary: 'Activity completed', detail: current.subject, life: 2500 });
    });
  }
  getActivityIcon(t: string): string { switch (t) { case 'email': return 'pi pi-envelope'; case 'call': return 'pi pi-phone'; case 'task': return 'pi pi-list'; case 'event': return 'pi pi-calendar'; default: return 'pi pi-list'; } }
  refreshActivities() { if (this.isRefreshing) return; this.isRefreshing = true; setTimeout(() => { this.isRefreshing = false; }, 1500); }
  toggleSection(s: string) { this.expandedSections[s] = !this.expandedSections[s]; }
  toggleExpandAll() { this.allExpanded = !this.allExpanded; Object.keys(this.expandedSections).forEach(k => { this.expandedSections[k] = this.allExpanded; }); }
  setTimeFilter(f: string) { this.activeTimeFilter = f; }
  setTypeFilter(f: string) { this.activeTypeFilter = f; }
  applyActivitySettings() { }
  saveActivitySettings(p: any) { p.hide(); }
  // ── Primary contact ──────────────────────────────────────────────────
  /** Whether this contact is its account's key (primary) contact. */
  isPrimaryContact = false;
  savingPrimary = false;

  /** Reads the account's key contact, for the account this contact is on now. */
  loadPrimaryContact(): void {
    const accountId = this.contactData?.accountId;
    if (!accountId) { this.isPrimaryContact = false; return; }
    this.keyContact.keyContactOf(accountId).subscribe({
      // Only if the contact is still on that account.
      next: id => { if (this.contactData?.accountId === accountId) { this.isPrimaryContact = id === this.contactId; } },
      // The account could not be read: not shown as its primary contact (the server says when it is).
      error: () => { if (this.contactData?.accountId === accountId) { this.isPrimaryContact = false; } },
    });
  }

  /** Makes this contact its account's primary contact, or stops it being one. */
  togglePrimaryContact(): void {
    const accountId = this.contactData?.accountId;
    if (!accountId || this.savingPrimary) { return; }
    const next = !this.isPrimaryContact;
    const account = this.contactData.accountName || 'the account';
    this.savingPrimary = true;
    this.keyContact.set(accountId, next ? this.contactId : null).subscribe({
      // Shown as the server answered: the key contact it holds after the save.
      next: held => {
        this.savingPrimary = false;
        this.isPrimaryContact = held === this.contactId;
        if (this.isPrimaryContact !== next) {
          this.messageService.add(next
            ? { severity: 'warn', summary: 'Primary contact not set', detail: KEY_CONTACT_NOT_TAKEN, life: 7000 }
            : { severity: 'warn', summary: 'Primary contact not cleared', detail: KEY_CONTACT_NOT_CLEARED, life: 7000 });
          return;
        }
        this.messageService.add({ severity: 'success', summary: next ? 'Primary contact set' : 'Primary contact cleared',
          detail: next ? `The primary contact of ${account} now.` : `No longer the primary contact of ${account}.`, life: 3000 });
      },
      error: (err: any) => {
        this.savingPrimary = false;
        this.messageService.add({ severity: 'error', summary: 'Primary contact not saved', detail: extractApiErrorMessage(err, 'The server did not save the primary contact.'), life: 6000 });
      },
    });
  }

  /** The contact, as Change Owner sees it. */
  ownerTargets: OwnedRecord[] = [];
  openOwnerDialog(): void {
    const name = `${this.contactData?.firstName || ''} ${this.contactData?.lastName || ''}`.trim();
    this.ownerTargets = [{ id: this.contactId, name: name || 'This contact', ownerId: this.contactData?.ownerId || null }];
    this.displayOwnerDialog = true;
  }

  /** The new owner shows at once; the contact's open tasks moved with it on the server. */
  onOwnerChanged(result: OwnerChangeResult): void {
    if (!result.changed.includes(this.contactId)) { return; }
    this.contactData = { ...this.contactData, ownerId: result.owner.id, owner: result.owner.name };
    // The contact's open tasks went to the new owner on the server; the timeline shows who has them.
    this.loadServerTimeline();
  }
getInitials(): string {
  const f = this.contactData?.firstName?.[0] ?? '';
  const l = this.contactData?.lastName?.[0]  ?? '';
  return (f + l).toUpperCase() || 'C';
}
  goBack(): void {
    this.router.navigate(['/crm/leads/contact-list']);
  }

  /** View All lists every case of the contact on the card, each linked to its page. */
  showAllCases = false;

  /** A case's page (/crm/leads/service/cases/:id: the shell mounts no /crm/services or /crm/cases). */
  caseLink(caseId: string): string[] {
    return caseDetailLink(caseId);
  }

  // ── A case's menu on the Cases card: View, Delete ──────────────────────────
  @ViewChild('caseMenu') caseMenu?: Menu;
  caseMenuItems: MenuItem[] = [];
  caseToDelete: CrmCase | null = null;
  showDeleteCase = false;
  private readonly caseAccess = inject(CaseAccessService);

  openCaseMenu(event: Event, c: CrmCase): void {
    event.stopPropagation();
    const canDelete = this.caseAccess.canDelete(c);
    this.caseMenuItems = [
      { label: 'View Details', icon: 'pi pi-eye', command: () => this.router.navigate(this.caseLink(c.id)) },
      { label: 'Edit', icon: 'pi pi-pencil', command: () => this.router.navigate(this.caseLink(c.id), { queryParams: { edit: 1 } }) },
      {
        label: 'Delete', icon: 'pi pi-trash', disabled: !canDelete,
        title: canDelete ? undefined : 'Only the case owner or an administrator can delete this case.',
        // Only the case goes; this contact and its account stay as they are.
        command: () => { this.caseToDelete = c; this.showDeleteCase = true; },
      },
    ];
    this.caseMenu?.toggle(event);
  }

  /** Open/closed counts and the open-High-priority count, for the Related Cases card. */
  get caseRollup(): CaseStatusRollup {
    return rollupCaseStatuses(this.relatedCases);
  }
}