import { defaultCloseDate, parseLocalDate, toLocalDateString } from '../../shared/local-date.util';
import { CrmActivityToolbarComponent } from '../../shared/communication/crm-activity-toolbar.component';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { CrmCustomFieldsComponent } from '../../shared/custom-fields/crm-custom-fields.component';
import { CrmActivityTimelineComponent, CrmTimelineActivity, CrmActivityCompletion, CrmFollowUpRequest, fullRecordLink } from '../../shared/communication/crm-activity-timeline.component';
import { RecordTimelineService, TaskExtras, TimelineItem, meetingCarriesWho, mergeServerActivities } from '../../shared/record-timeline.service';
import { joinDateAndTime } from '../../shared/date-time.util';
import { ActivityChangesService } from '../../shared/activity-changes.service';
import { applyServerThreadInfo, defaultFollowUpParent, findParent, parentServerId } from '../../shared/communication/activity-thread.util';
import { NO_RELATED, RelatedTo } from '../../shared/related-to-picker/related-to-picker.component';
import { CrmActivityDialogsComponent } from '../../shared/communication/crm-activity-dialogs.component';
import { ActivityDialogContext, ActivityDraft, CallDraft, EmailDraft, MeetingDraft, TaskDraft, attendeesNotAttached, callDisposition, meetingAgenda, taskServerFields, meetingServerFields } from '../../shared/communication/activity-drafts';
import { CrmRecordLabelsComponent } from '../../../../shared/assign-label-dialog/record-labels.component';
import { Component, OnInit, ViewChild, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { catalogErrorText } from '../../products/catalog.service';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { BulkStatusOption, BulkStatusOutcome, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { StepsModule } from 'primeng/steps';
import { ButtonModule } from 'primeng/button';
import { PanelMenuModule } from 'primeng/panelmenu';
import { AccordionModule } from 'primeng/accordion';
import { CardModule } from 'primeng/card';
import { DividerModule } from 'primeng/divider';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { ToastModule } from 'primeng/toast';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CheckboxModule } from 'primeng/checkbox';
import { DropdownModule } from 'primeng/dropdown';
import { MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { TabViewModule } from 'primeng/tabview';
import { CalendarModule } from 'primeng/calendar';
import { Menu } from 'primeng/menu';
import { RadioButtonModule } from 'primeng/radiobutton';
import { InputNumberModule } from 'primeng/inputnumber';
import { CrmDataService } from '../crm-data.service';
import { CampaignApiService } from '../../campaigns/campaign.service';
import { openTeamsChat } from '../../../../shared/communication.utils';
import {
  DEFAULT_LEAD_STATUSES, LeadConversionResult, LeadsService, cleanOpportunityName, conversionCreated, conversionDataFromLead,
  defaultOpportunityName, NO_OPPORTUNITY_LABEL, reuseCreatedRecords,
} from '../leads.service';
import {
  LeadStatusPhase, contactedStatusFor, selectableLeadStatuses, isLeadConverted, isLeadUnqualified, isReadyToConvert, leadPhase, leadStatusLabel,
  missingAdvancedFields, openLeadStatuses, tenantStatusNamed,
} from '../lead-status-workflow';
import { AccountsService, GUID_PATTERN, extractApiErrorMessage, replyLost } from '../../accounts/accounts.service';
import { fromAccountDto } from '../../accounts/account.mapper';
import { ConvertAccountChoice, DUPLICATE_CHECK_WARNING, accountChoiceFromDto, accountNameKey, accountPlace, billingAddressLine, duplicateAccountError, matchingAccountsFor, websiteKey } from '../lead-account-match';
import { CrmPageApi } from '../../shared/server-paging';
import { ConvertAccountMatchesComponent } from '../convert-account-matches/convert-account-matches.component';
import { describeApiError } from '../../api/crm-api.contract';
import { CrmRecordChangesService, touches } from '../../api/crm-record-changes.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { DEFAULT_OPPORTUNITY_STAGE, findStageId, opportunitySummary, stageForId, stageProbability } from '../../opportunities/opportunity-stage.util';
import { ContactService } from '../../contacts/contact.service';
import { ActivityAttendeeService, AttendeeCandidate } from '../../activities/activity-attendees/activity-attendee.service';
import { CrmCampaignHistoryComponent } from '../../shared/campaigns/crm-campaign-history.component';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { EmailLogService, LoggedEmail, mailtoLink, mergeServerEmails } from '../../shared/email-log.service';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { CrmCampaignSelectComponent } from '../../shared/campaigns/crm-campaign-select.component';
import { LeadFormDialogComponent, LeadFormSaved } from '../lead-form-dialog/lead-form-dialog.component';
import { INDUSTRIES, STATE_OPTIONS } from '../lead-form-dialog/lead-form-options';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { hasPhoneOrEmail } from '../../contacts/contact-reachability';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { activityByLine } from '../../shared/communication/activity-by-line';

export interface Activity {
  id: string;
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
  /** For a meeting: the leads and contacts invited. */
  attendees?: AttendeeCandidate[];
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
/**
 * Guidance for Success: what to do while a lead is at each point of its lifecycle, shown under
 * the path. Guidance only; nothing here blocks a status change. A checklist used to gate the
 * "Mark Status as Complete" button, and with nothing on the page to tick, the button never worked.
 */
const STATUS_GUIDANCE: Record<LeadStatusPhase | 'nurturing', { title: string; tips: string[] }> = {
  new: {
    title: 'Not contacted yet',
    tips: ['Check the name, email and phone', 'Look for a duplicate lead', 'Make the first contact: a call, email, task or meeting moves the lead to Contacted'],
  },
  working: {
    title: 'In conversation',
    tips: ['Log every call, email and meeting', 'Ask about budget, authority, need and timeline', 'Set a follow-up task'],
  },
  nurturing: {
    title: 'Interested, not ready yet',
    tips: ['Keep the Amount and Expected Close Date current', 'Send relevant content and follow up', 'Close the lead: Convert it, or mark it Unqualified'],
  },
  unqualified: {
    title: 'Closed without converting',
    tips: ['Its activities and history stay on the lead', 'Choose an open status on the path to reopen it'],
  },
  converted: {
    title: 'Read-only',
    tips: ['The lead became an Account, a Contact and an Opportunity', 'Its activities, attachments and campaigns moved with it; keep working the deal there'],
  },
};

/** A lead moved to Qualified by hand, before Converted could only be reached by converting. */
const READY_TO_CONVERT_GUIDANCE = {
  title: 'Ready to convert',
  tips: ['Convert the lead to create its Account, Contact and Opportunity'],
};

/** The last step of the path: closing the lead, as Converted or Unqualified. */
export const CLOSED_STEP = '__closed__';

export type PathStepState = 'done' | 'current' | 'todo' | 'won' | 'lost';

export interface PathStep {
  value: string;
  label: string;
}
/** Id prefix of a row shown from the server (emails, tasks, calls); such rows are never stored on the lead. */
const SERVER_ROW_PREFIX = 'srv-';

/** A contact the convert dialog can link the lead to instead of creating one. */
export interface ConvertContactChoice {
  id: string; firstName: string; lastName: string; email: string; phone: string; accountId: string | null;
}

/** An open opportunity the convert dialog can link the lead to instead of creating one. */
export interface ConvertOpportunityChoice {
  id: string; name: string; accountId: string | null; stage: string; amount: number | null; closeDate: string | null;
  /** Its currency, when it has one. */
  currencyCode?: string | null;
}

/** A reference the read DTOs send as an id or as a { id, text } lookup. */
function refId(value: unknown): string | null {
  if (typeof value === 'string') { return value || null; }
  return value && typeof value === 'object' ? ((value as { id?: string }).id || null) : null;
}

const sameText = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string' && !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();

/** How many accounts, contacts or opportunities a Convert search lists. */
const CONVERT_CHOICES_PAGE = 50;

/** The first of each id. */
function uniqueById<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter(x => !seen.has(x.id) && !!seen.add(x.id));
}

@Component({
  selector: 'app-lead-detail',
  standalone: true,
  providers: [MessageService],
  imports: [CrmCustomFieldsComponent, CrmBulkStatusDialogComponent, CrmDatePipe, CrmDescriptionComponent, CrmRecordLabelsComponent, CrmCampaignSelectComponent, ConvertAccountMatchesComponent, CrmActivityDialogsComponent, CrmCampaignHistoryComponent, CrmChangeOwnerDialogComponent, CrmActivityToolbarComponent, LeadFormDialogComponent, CrmActivityTimelineComponent, CrmRecordFilesComponent, CrmRecordNotesComponent, CommonModule, CheckboxModule, MenuModule, FormsModule, ButtonModule,
    PanelMenuModule, DialogModule, InputTextModule, InputTextareaModule, StepsModule,
    AccordionModule, CardModule, DividerModule, TabViewModule, TagModule, TooltipModule,
    ToastModule, OverlayPanelModule, CalendarModule, DropdownModule, RadioButtonModule, InputNumberModule, RouterLink
  ],
  templateUrl: './lead-detail.component.html',
  styleUrls: ['./lead-detail.component.scss'],
})
export class LeadDetailComponent implements OnInit {
  @ViewChild('menu') menu!: Menu;
  /** The server's contacts and open opportunities, for the convert dialog's "Choose Existing". */
  convertContacts: ConvertContactChoice[] = [];
  /** The tenant's accounts with what tells one apart (owner, phone, website, city), read when Convert opens. */
  convertAccounts: ConvertAccountChoice[] = [];
  /** "Create New Account" next to a matching one: the user confirmed it is not a duplicate. */
  confirmNewAccount = false;
  /** Convert was clicked with something missing: the account matches say what they still need. */
  convertTried = false;
  convertOpportunities: ConvertOpportunityChoice[] = [];
newOpportunityName = '';
  leadData: any = {
    status: 'New', firstName: '', lastName: '', company: '',
    email: '', phone: '', salutation: '', owner: '',
    city: '', state: '', country: '', zip: '', street: '',
    website: '', industry: '', source: '', desc: '',
    revenue: null, employees: null,
  };
  leadName = '';
  emailAddress = '';
  leadId = '';
  /**
   * The lead is read from the server when the page opens: a loader while it is read, then the lead;
   * 'notFound' when the server has no such lead, 'error' with the server's reason and Try again when
   * the read failed. The list's row is not shown in its place: an older copy is never shown.
   */
  loadState: 'loading' | 'ready' | 'notFound' | 'error' = 'loading';
  loadError = '';
  private loadSub?: { unsubscribe(): void };
  selectedStatus = 'New';
  editingSections: { about: boolean; contact: boolean; segment: boolean } = {
  about: false, contact: false, segment: false
};  isStatusMarked = false;
  isSavingStatus = false;
  isSavingLead = false;
  /** Why the last save failed, shown in the Save bar until the next try or a cancel. */
  saveError: string | null = null;
  /** Snapshot of leadData taken the moment inline editing starts, so the sticky footer can
   *  tell whether any field actually changed (and Cancel can revert to it) without touching
   *  the reactive-forms machinery the rest of this page doesn't use. */
  private editSnapshot: string | null = null;
  accounts: any[] = [];
  /**
   * Every add, complete and delete assigns a new array here, so persisting in the setter
   * covers all of them; before, the list lived only in memory and a reload emptied it.
   */
  private _activities: Activity[] = [];
  get activities(): Activity[] { return this._activities; }
  set activities(value: Activity[]) {
    // Shown only: every activity is saved on the server first and read back from it, so nothing is
    // kept on this device. (It used to be written to local storage on every change.)
    this._activities = value;
  }
  convertedAccountName = '';
  convertedContactName = '';
  convertedOpportunityName = '';
  showConvertedSummary = false;
  isConverting = false;
  displayConvertDialog = false;
  private leadDataSnapshot: any = null;
  isAccountExpanded = true;
  isContactExpanded = true;
  isOpportunityExpanded = true;
  accountMode: 'new' | 'existing' = 'new';
  contactMode: 'new' | 'existing' = 'new';
  oppMode: 'new' | 'existing' = 'new';
  dontCreateOpp = false;
  // Set when the dialog opens, from the same OpportunityStages lookup opportunityFor() resolves
  // against at submit time — lets the dialog warn up front, instead of the rep only finding out
  // after Convert, that this tenant has no stage a new Opportunity will land on.
  oppStageUnresolved = false;
  /** The stage a converted lead's opportunity starts in, named in the dialog. */
  conversionStageName = '';
  /** The probability (%) the opportunity starts with at that stage. */
  conversionStageProbability = stageProbability(DEFAULT_OPPORTUNITY_STAGE);
  /** The new opportunity's amount: the lead's, unless changed in the dialog. */
  convertAmount: number | null = null;
  /** The new opportunity's close date: the lead's Expected Close Date, unless changed in the dialog. */
  convertCloseDate: Date | null = null;
  /**
   * What a conversion that did not finish had already created on the server, so converting again
   * links them instead of creating them twice (reuseCreatedRecords). Kept while this page shows the
   * lead, never on the device.
   */
  private failedConversionCreated: LeadConversionResult | null = null;
  /** What this page converted the lead into, while it shows the lead: the server's lead names only the account. */
  private convertedHere: (LeadConversionResult & { leadId: string }) | null = null;
  leadOwner = '';
  convertedStatus = 'Converted';
  selectedAccountId: string | null = null;
  selectedContactId: string | null = null;
  selectedOpportunityId: string | null = null;
  matchedAccount: any = {};
  contactName = '';
  displayOwnerDialog = false;
  displayEditDialog = false;
  displayUnqualifyDialog = false;
  displayDeleteDialog = false;
  activeButton = '';
  sendNotification = false;
  /** The people a lead can be assigned to (CrmUsersService). */
  users: CrmUser[] = [];
  selectedNewOwnerId: string | null = null;
  changingOwner = false;
  /** The user id the converted records are assigned to; leadOwner is their name. */
  leadOwnerId = '';
  allExpanded = true;
  isRefreshing = false;
  activeTimeFilter = 'all';
  activeTypeFilter = 'all';
  selectedSort = 'newest';
  expandedSections: { [key: string]: boolean } = { upcoming: true, past: true };


  priorityOptions = [{ label: 'High', value: 'High' }, { label: 'Normal', value: 'Normal' }, { label: 'Low', value: 'Low' }];
  callSubjects = [{ label: 'Call', value: 'Call' }, { label: 'Follow up', value: 'Follow up' }];
  activityTypeSettings = [
    { label: 'Emails', key: 'email', icon: 'pi pi-envelope', color: 'var(--brand-primary)', enabled: true },
    { label: 'Calls', key: 'call', icon: 'pi pi-phone', color: 'var(--brand-success)', enabled: true },
    { label: 'Tasks', key: 'task', icon: 'pi pi-list', color: '#ff9e2c', enabled: true },
    { label: 'Events', key: 'event', icon: 'pi pi-calendar', color: '#9b59b6', enabled: true },
  ];
  /**
   * The tenant's lead statuses, in its own order. The path, the Lead Status dropdown and the
   * guidance are all built from them. DEFAULT_LEAD_STATUSES stands in until they load, or when
   * they cannot be read at all.
   */
  tenantStatuses: string[] = [...DEFAULT_LEAD_STATUSES];
  /** The open statuses as steps, then the closing step (Converted or Unqualified). */
  pathSteps: PathStep[] = this.buildPathSteps();
  /** The status and fields waiting on the Required Fields dialog, and what happens once they are saved. */
  requiredFieldsTarget: string | null = null;
  requiredFieldsMissing: { key: 'amount' | 'expectedCloseDate'; label: string }[] = [];
  requiredFieldsForm: { amount: number | null; expectedCloseDate: Date | null } = { amount: null, expectedCloseDate: null };
  displayRequiredFieldsDialog = false;
  displayCloseDialog = false;
  closeChoice: 'converted' | 'unqualified' = 'converted';
  /**
   * The header's ▾, as on every record page: Change Owner, Change Status, — the quick actions, — Delete.
   * Convert and Edit stay as buttons. A converted lead is read-only: its owner and status stay, and it takes no new
   * activity, so those three are closed too (only Delete stays open, as on the list).
   */
  get moreActions(): MenuItem[] {
    const converted = !!this.leadData?.isConverted;
    const hint = 'A converted lead is read-only.';
    return crmRowMenu({
      records: 'leads',
      changeOwner: { run: () => this.openOwnerDialog(), allowed: this.access.canUpdate && !converted, hint: this.access.canUpdate ? hint : undefined },
      changeStatus: { run: () => { this.displayStatusDialog = true; }, allowed: this.access.canUpdate && !converted, hint: this.access.canUpdate ? hint : undefined },
      delete: { run: () => { this.displayDeleteDialog = true; }, allowed: this.access.canDelete },
      more: [
        { label: 'New Task', icon: 'pi pi-check', disabled: converted, title: converted ? hint : undefined, command: () => this.openTaskModal() },
        { label: 'Log a Call', icon: 'pi pi-phone', disabled: converted, title: converted ? hint : undefined, command: () => this.openLogCallDialog() },
        { label: 'New Event', icon: 'pi pi-calendar', disabled: converted, title: converted ? hint : undefined, command: () => this.openEventDialog() },
      ],
    });
  }

  // ── Change Status (the header's ▾): the open statuses and Unqualified, as on the leads list ──
  displayStatusDialog = false;
  readonly statusDialogOptions: BulkStatusOption[] = selectableLeadStatuses(DEFAULT_LEAD_STATUSES)
    .map(s => ({ label: s, value: s }));
  get statusDialogNames(): Record<string, string> { return { [this.leadId]: [this.leadData?.firstName, this.leadData?.lastName].filter(Boolean).join(' ') || 'This lead' }; }
  readonly applyStatusFromDialog = (_id: string, status: string): Observable<unknown> =>
    this.leadsService.changeLeadStatus(this.leadData, status);

  onStatusDialogDone(outcome: BulkStatusOutcome): void {
    if (!outcome.saved.length) { return; }
    this.messageService.add({ severity: 'success', summary: 'Status updated', detail: `The lead is now "${outcome.status}".`, life: 3000 });
    this.reloadLead();
  }
  /**
   * The inline Lead Status dropdown: the open statuses. Closing the lead (Converted or
   * Unqualified) goes through the path, which asks for the conversion or the reason. A closed
   * lead's own status is listed too, so the dropdown can show it.
   */
  statusOptions: { label: string; value: string }[] = openLeadStatuses(DEFAULT_LEAD_STATUSES).map(s => ({ label: s, value: s }));
  salutationOptions = [
    { label: '--None--', value: '' }, { label: 'Mr.', value: 'Mr.' }, { label: 'Ms.', value: 'Ms.' },
    { label: 'Mrs.', value: 'Mrs.' }, { label: 'Dr.', value: 'Dr.' }, { label: 'Prof.', value: 'Prof.' },
  ];
  // The same choices the New / Edit form offers, so a value set there can be shown and kept here.
  readonly industryOptions = [{ label: '--None--', value: null }, ...INDUSTRIES.map(i => ({ label: i, value: i }))];
  readonly stateOptions = STATE_OPTIONS;
  /** States offered as suggestions in the State/Province text field. */
  readonly stateSuggestions = STATE_OPTIONS.filter(s => s.value).map(s => s.label);
  /** The countries to pick from; clearing the field is the empty choice ("--None--" saved as a country). */
  get countryChoices(): any[] { return this.countries.filter(c => c?.code); }
  /** The tenant's lead sources, valued by id (what leadSourceId holds). */
  leadSourceOptions: { label: string; value: string | null }[] = [{ label: '--None--', value: null }];
  get leadSourceName(): string {
    const id = this.leadData?.leadSources;
    return (id && this.leadSourceOptions.find(o => o.value === id)?.label) || this.leadData?.source || '';
  }
  convertedStatusOptions = [{ label: 'Converted', value: 'Converted' }];

  countries: any[] = [];
  recentEmails = [{ subject: 'Follow up on Quote', date: '2026-04-20', status: 'Sent' }];
  finalStatus = 'Qualified';
  private destroyRef = inject(DestroyRef);
  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private readonly pageApi = inject(CrmPageApi);
  private convertSearchTimer?: ReturnType<typeof setTimeout>;
  private attendees = inject(ActivityAttendeeService);
  private campaignApi = inject(CampaignApiService);
  private emailLog = inject(EmailLogService);
  private recordTimeline = inject(RecordTimelineService);
  private readonly activityAccess = inject(ActivityAccessService);
  private activityChanges = inject(ActivityChangesService);
  private readonly permissions = inject(PermissionService);
  /** What the user may do to leads (Update: Edit, Change Owner, Change Status; Delete), as on the list. Closed until read. */
  access: RecordAccess = NO_RECORD_ACCESS;
  private crmUsers = inject(CrmUsersService);

  constructor(
    private router: Router, private route: ActivatedRoute,
    private messageService: MessageService,
    private crmData: CrmDataService,
    private leadsService: LeadsService,
    private accountsService: AccountsService,
    private opportunitiesService: OpportnitiesService,
    private contactService: ContactService,
  )
{
  this.convertedStatus = 'Converted';
}
  /** The lead's activities as the server holds them: its tasks, calls and meetings, and the emails it recorded. */
  private restoreActivities(): void {
    if (!this.leadId) { return; }
    const withEmails = mergeServerEmails([] as Activity[], this.serverEmails, e => ({
      id: `${SERVER_ROW_PREFIX}email-${e.id}`, serverId: e.id, parentServerId: e.parentTaskId, loggedBy: e.from,
      type: 'email', status: 'done', subject: e.subject,
      date: new Date(e.sentAt), dueDate: new Date(e.sentAt),
      notes: [e.from && `From: ${e.from}`, `To: ${e.to}`].filter(Boolean).join(' · '),
    } as Activity));
    const merged = mergeServerActivities(withEmails, this.serverTasks, (s: TimelineItem) => ({
      id: `${SERVER_ROW_PREFIX}${s.kind}-${s.id}`, serverId: s.id, type: s.kind, status: s.done ? 'done' : 'upcoming', serverStatus: s.status,
      subject: s.subject, date: new Date(s.date), dueDate: new Date(s.date), notes: s.callResult || s.description || s.agenda,
      parentServerId: s.parentId, loggedBy: s.createdBy, assignedName: s.assignedTo,
      createdById: s.createdById, assignedToId: s.assignedToId,
    } as Activity));
    this._activities = applyServerThreadInfo(merged, [
      ...this.serverTasks.map(s => ({ id: s.id, parentId: s.parentId, createdBy: s.createdBy, assignedTo: s.assignedTo })),
      ...this.serverEmails.map(e => ({ id: e.id, parentId: e.parentTaskId, createdBy: e.from })),
    ]);
  }

  /** Emails the server recorded for this lead, by any user or device. */
  private serverEmails: LoggedEmail[] = [];
  /** Tasks, calls and meetings the server holds for this lead. */
  private serverTasks: TimelineItem[] = [];
  /** The activity timeline is being read from the server. */
  activitiesLoading = false;
  /** Why the activity timeline could not be read. */
  activitiesError = '';
  private activitiesSub?: Subscription;

  /**
   * Reads the lead's activities from the server: its tasks, calls and meetings (Activity LeadId) and the emails it
   * recorded. A loader while they are read, the server's reason with Try again when they cannot be. `quiet` keeps the
   * list shown while it is read again after a change (an activity saved here or on another page, a new owner).
   */
  loadActivities(quiet = false): void {
    this.activitiesSub?.unsubscribe();
    const id = this.leadId;
    this.activitiesError = '';
    if (!quiet) { this.serverEmails = []; this.serverTasks = []; this.restoreActivities(); }
    if (!GUID_PATTERN.test(id)) { this.activitiesLoading = false; return; }
    this.activitiesLoading = !quiet;
    this.activitiesSub = forkJoin({
      emails: this.emailLog.forRecord({ leadId: id }),
      items: this.recordTimeline.read({ leadId: id }),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ emails, items }) => {
        if (this.leadId !== id) { return; }
        this.activitiesLoading = false;
        this.serverEmails = emails;
        this.serverTasks = leadServerActivities(items);
        this.restoreActivities();
      },
      error: err => {
        if (this.leadId !== id) { return; }
        this.activitiesLoading = false;
        this.serverEmails = [];
        this.serverTasks = [];
        this.restoreActivities();
        this.activitiesError = catalogErrorText(err);
      },
    });
  }

  ngOnInit(): void {
    loadRecordAccess(this.permissions, CRM_PERMISSIONS.LEADS).then(a => this.access = a);
    // An activity saved on any page is read back here.
    this.activityChanges.refresh$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadActivities(true));
    // This lead changed on another page or tab (the list, a second tab): shown as the server has it,
    // unless it is being edited here (reloadLead keeps unsaved edits).
    this.recordChanges.watch(['Leads']).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(changes => {
      if (touches(changes, 'Leads', this.leadId)) { this.reloadLead(); }
    });
    this.leadsService.getLeadSource().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => this.leadSourceOptions = [{ label: '--None--', value: null }, ...list],
      error: () => { /* the source's id stays as it is; it is shown once the lookup works */ },
    });
    this.crmUsers.users().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(list => {
      this.users = list;
      // The names were not known when the lead was read; now its owner can be named.
      if (this.leadData?.assignTo) { this.leadData.owner = this.userName(this.leadData.assignTo) || this.leadData.owner; }
    });
    // The server returns the Primary Campaign Source's id only: it is named from the campaigns, read from the server.
    this.campaignApi.listCampaigns().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => { this.primaryCampaignOptions = list.map((c: any) => ({ label: c.name, value: c.id })); },
      error: () => { this.primaryCampaignOptions = []; },
    });

    // The statuses this tenant has. Both the stage bar and every Lead Status dropdown on this
    // page are built from them, so the page offers and shows the same names the list does
    // rather than a fixed five that the tenant may not use at all.
    this.leadsService.getLeadStatusOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(options => {
        const statuses = options.map(o => o.value).filter((v): v is string => !!v);
        if (!statuses.length) { return; }
        this.tenantStatuses = statuses;
        this.refreshStatusChoices();
      });

    this.loadCountries();
    // Account names come with the records that name them (the Convert dialog searches the server for accounts).

    this.route.paramMap.pipe(
      switchMap(params => {
        const idParam = params.get('id') ?? '';
        this.leadId = idParam;
        // Tasks, calls, meetings (Activity LeadId) and emails, from the server.
        this.loadActivities();
        return of(idParam);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.loadLead());
  }

  /**
   * Reads the lead from the server: a loader while it is read; the lead, as the server holds it (its
   * status, conversion and campaign included); or why it could not be read, with Try again.
   */
  loadLead(): void {
    this.loadSub?.unsubscribe();
    const id = this.leadId;
    if (this.failedConversionCreated && this.leadData?.id !== id) { this.failedConversionCreated = null; }
    if (!GUID_PATTERN.test(id)) {
      this.loadState = 'notFound';
      this.loadError = 'No lead exists with this id.';
      return;
    }
    this.loadState = 'loading';
    this.loadError = '';
    this.loadSub = this.leadsService.getById(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: dto => {
        if (this.leadId !== id) { return; }
        if (!dto) {
          this.loadState = 'notFound';
          this.loadError = 'No lead exists with this id.';
          return;
        }
        this.convertedAccountName = '';
        this.convertedContactName = '';
        this.convertedOpportunityName = '';
        this.convertedAccountId = '';
        this._applyLeadData(this.leadsService.fromLeadDto(dto));
        this.loadState = 'ready';
      },
      error: err => {
        if (this.leadId !== id) { return; }
        this.loadState = err?.status === 404 ? 'notFound' : 'error';
        this.loadError = extractApiErrorMessage(err, describeApiError(err) || 'The lead could not be read from the server.');
      },
    });
  }
  private _applyLeadData(data: any): void {
  const statusMap: Record<string, string> = {
    'new':            'New',
    'contacted':      'Contacted',
    'nurturing':      'Nurturing',
    'qualified':      'Qualified',
    'unqualified':    'Unqualified',
    'qualification':  'New',
    'qualify':        'New',
    'meet & present': 'Contacted',
    'propose':        'Nurturing',
    'negotiate':      'Nurturing',
    'closed won':     'Qualified',
    'closed':         'Qualified',
    'closed lost':    'Unqualified',
  };

  // The map above only translates the opportunity stage names a converted lead used to come
  // back with. Anything else is kept as it stands: `?? 'New'` used to swallow every status
  // this list does not happen to name, and the tenant defines its own — so a lead reading
  // "Open" or "Converted" in the list opened here saying "New", for every lead whose status
  // was not one of the five hard-coded ones.
  const rawStatus        = (data.status || 'New').toLowerCase().trim();
  const normalizedStatus = statusMap[rawStatus] ?? (data.status || 'New');

  const normalizedData   = { ...data, status: normalizedStatus };
  // The contact and opportunity this page converted the lead into: the server's lead does not name them.
  const here = this.convertedHere;
  if (here && here.leadId === data.id && data.isConverted) {
    normalizedData.convertedContactId = normalizedData.convertedContactId || here.contactId || null;
    normalizedData.convertedOpportunityId = normalizedData.convertedOpportunityId || here.opportunityId || null;
  }

  this.leadData = {
    firstName: '', lastName: '', company: '',
    email: '', phone: '', salutation: '', owner: '',
    city: '', state: '', country: '', zip: '', street: '',
    website: '', industry: '', source: '', desc: '',
    revenue: null, employees: null,
    ...normalizedData,
  };

  const sal         = this.leadData.salutation ? `${this.leadData.salutation} ` : '';
  this.leadName     = `${sal}${this.leadData.firstName} ${this.leadData.lastName}`.trim() || 'Unknown Lead';
  this.emailAddress = this.leadData.email || '';
  this.selectedStatus = normalizedStatus;
  this.leadOwner    = this.leadData.owner || '';
  this.leadOwnerId  = this.leadData.assignTo || '';
  this.nameConvertedRecords();
  this.refreshStatusChoices();
}

/**
 * Names the account and opportunity a converted lead became, for the banner. They were only
 * known in the session that converted it, so on a reload, or for anyone else, the banner read
 * "Account:" with nothing after it. The server keeps the account on the lead (accountId).
 */
private nameConvertedRecords(): void {
  if (!this.leadData?.isConverted) { return; }
  const accountId = this.leadData.convertedAccountId || this.leadData.accountId;
  const opportunityId = this.leadData.convertedOpportunityId;
  const contactId = this.leadData.convertedContactId;
  // The contact's name too: only the session that converted the lead knew it, so its link was gone on a reload.
  if (contactId && !this.convertedContactName) {
    this.contactService.getContactById(contactId).subscribe({
      next: (c: any) => {
        const view = this.contactService.toView(c);
        this.convertedContactName = [view.firstName, view.lastName].filter(Boolean).join(' ').trim() || c?.fullName || '';
      },
      error: () => { /* linked as "Open contact" */ },
    });
  }
  if (accountId && !this.convertedAccountName) {
    this.accountsService.getById(accountId).subscribe({
      next: (a: any) => { this.convertedAccountName = a?.name || a?.description || a?.code || ''; this.convertedAccountId = accountId; },
      error: () => { /* the banner says the lead was converted, without the name */ },
    });
  }
  if (opportunityId && !this.convertedOpportunityName) {
    this.opportunitiesService.getById(opportunityId).subscribe({
      next: (o: any) => { this.convertedOpportunityName = o?.name || o?.description || ''; },
      error: () => { /* shown without the opportunity */ },
    });
  }
}
convertedAccountId = '';

/** The account the banner links: the one named once read, else the id the lead carries. */
get bannerAccountId(): string {
  return this.convertedAccountId || this.leadData?.convertedAccountId || this.leadData?.accountId || '';
}

readonly noOpportunityLabel = NO_OPPORTUNITY_LABEL;

openConvertDialog(): void {
  if (this.leadData?.isConverted) {
    this.messageService.add({ severity: 'info', summary: 'Already Converted', detail: 'This lead has already been converted.', life: 3000 });
    return;
  }
  this.activeButton = 'convert';
  // The records the lead becomes are the lead owner's, or the signed-in user's when it has none.
  this.leadOwnerId = this.leadOwnerId || this.leadData.assignTo || currentUserId();
  this.leadOwner = this.userName(this.leadOwnerId) || this.leadOwner || currentUserName();
  this.convertedStatus = 'Converted';
  // The company (or the person) the deal is with. It used to end in a hyphen for the user to
  // finish, which the review read as a broken name.
  this.newOpportunityName = defaultOpportunityName(this.leadData);
  this.convertAmount = typeof this.leadData.amount === 'number' ? this.leadData.amount : null;
  this.convertCloseDate = parseLocalDate(this.leadData.expectedCloseDate) ?? parseLocalDate(defaultCloseDate(null));
  this.leadDataSnapshot = { ...this.leadData };
  this.accountMode = 'new';
  this.contactMode = 'new';
  this.oppMode = 'new';
  this.dontCreateOpp = false;
  this.selectedAccountId = null;
  this.confirmNewAccount = false;
  this.convertTried = false;
  this.selectedContactId = null;
  this.selectedOpportunityId = null;
  this.oppStageUnresolved = false;
  this.duplicateCheckWarned = false;
  this.loadConvertChoices();
  this.conversionStageName = DEFAULT_OPPORTUNITY_STAGE;
  this.conversionStageProbability = stageProbability(DEFAULT_OPPORTUNITY_STAGE);
  this.opportunitiesService.getOpportunityStagesLookup().subscribe({
    next: (stages) => {
      // The stage the opportunity will actually start in: Qualify where the tenant has it, else its
      // first stage, which is what the conversion uses. The warning used to promise Qualify while
      // the opportunity started in Prospecting.
      const qualify = findStageId(stages, DEFAULT_OPPORTUNITY_STAGE);
      this.oppStageUnresolved = !qualify;
      const first = stages[0];
      this.conversionStageName = qualify ? DEFAULT_OPPORTUNITY_STAGE : (first?.text || first?.description || first?.code || '');
      this.conversionStageProbability = stageProbability(stageForId(stages, qualify ?? first?.id) || this.conversionStageName);
    },
    // A failed lookup is exactly the "might not resolve" case the warning exists for.
    error: () => { this.oppStageUnresolved = true; this.conversionStageName = ''; },
  });

  this.displayConvertDialog = true;
}
/**
 * The contacts and open opportunities "Choose Existing" offers, read from the server when the
 * dialog opens. They used to come from the page's demo store, so the choices were sample records
 * ("opp-1") the server has never heard of, and linking one failed the conversion.
 */
private loadConvertChoices(): void {
  this.convertChoicesLoading = true;
  const lead = this.leadData || {};
  // Its email and name: the server is searched for each, as for the accounts (readConvertAccounts).
  const fullName = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
  const contactTerms = [...new Set([lead.email || '', fullName].filter(Boolean))];
  forkJoin({
    accounts: this.readConvertAccounts(),
    contacts: contactTerms.length
      ? forkJoin(contactTerms.map(t => this.contactChoices({ search: t }))).pipe(map(lists => uniqueById(lists.flat())))
      : of([] as ConvertContactChoice[]),
  }).subscribe(({ accounts, contacts }) => {
    this.convertAccounts = accounts;
    this.rememberAccountNames(this.convertAccounts);
    // An account like the lead's company is already on file: the dialog starts on it (Choose
    // Existing Account), the one match picked; a new account takes an explicit confirmation.
    const matches = this.duplicateAccounts;
    if (matches.length && this.accountMode === 'new' && !this.selectedAccountId) {
      this.accountMode = 'existing';
      this.selectedAccountId = matches.length === 1 ? matches[0].id : null;
    }
    this.convertContacts = contacts.filter(c => GUID_PATTERN.test(c.id));
    this.convertOpportunities = [];
    this.convertChoicesLoading = false;
    if (this.selectedAccountId) { this.loadAccountChoices(this.selectedAccountId); }
  });
}

/**
 * The accounts the lead may already be: the server searched for the word its company is known by (legal suffixes aside)
 * and its website, and the matching (duplicateAccounts) picks the real duplicates from what comes back.
 */
private readConvertAccounts(): Observable<ConvertAccountChoice[]> {
  const lead = this.leadData || {};
  const companyWord = accountNameKey(lead.company).split(' ').sort((x, y) => y.length - x.length)[0] || '';
  const accountTerms = [...new Set(['', companyWord, websiteKey(lead.website)].filter(t => t !== undefined))];
  return forkJoin(accountTerms.map(t => this.searchAccountChoices(t))).pipe(
    map(lists => uniqueById(lists.flat()).filter(a => GUID_PATTERN.test(a.id))),
  );
}

/**
 * A new account confirmed as separate goes past the server's duplicate check, so with its reply lost a second Convert could
 * make a second account. The matches are read again and the user asked again. "Create New Account" stays
 * chosen: moving to a match, as the dialog does when it opens, would attach the lead to a company the user just ruled out.
 */
private recheckConvertAccounts(): void {
  this.confirmNewAccount = false;
  this.readConvertAccounts().subscribe(accounts => {
    this.convertAccounts = accounts;
    this.rememberAccountNames(accounts);
  });
}

/** A page of accounts matching the text, as the Convert dialog lists them. */
private searchAccountChoices(text: string): Observable<ConvertAccountChoice[]> {
  return this.pageApi.page('Accounts', 1, CONVERT_CHOICES_PAGE, { search: text }).pipe(
    map(page => page.items.map((dto: any) => accountChoiceFromDto(dto))),
    catchError(() => { this.warnDuplicateCheck(); return of([] as ConvertAccountChoice[]); }),
  );
}

/** A search for what the lead may already be failed: said once each time Convert opens; it can still be converted. */
private warnDuplicateCheck(): void {
  if (this.duplicateCheckWarned) { return; }
  this.duplicateCheckWarned = true;
  this.messageService.add(DUPLICATE_CHECK_WARNING);
}
private duplicateCheckWarned = false;

/** The account list's search box: the server is searched once typing pauses; the account picked stays listed. */
searchConvertAccounts(text: string): void {
  clearTimeout(this.convertSearchTimer);
  this.convertSearchTimer = setTimeout(() => {
    this.searchAccountChoices(text || '').subscribe(found => {
      const keep = this.convertAccounts.filter(a => a.id === this.selectedAccountId || this.duplicateAccounts.some(d => d.id === a.id));
      this.convertAccounts = uniqueById([...keep, ...found.filter(a => GUID_PATTERN.test(a.id))]);
      this.rememberAccountNames(this.convertAccounts);
    });
  }, 300);
}

/** Contacts as the Convert dialog lists them, with their account's name. */
private contactChoices(query: { search?: string; filters?: Record<string, string> }): Observable<ConvertContactChoice[]> {
  return this.pageApi.page('Contacts', 1, CONVERT_CHOICES_PAGE, query).pipe(
    map(page => page.items.map((dto: any): ConvertContactChoice => {
      const c = this.contactService.toView(dto);
      const accountId = refId(c.accountId);
      if (accountId && dto.$names?.account) { this.rememberAccountNames([{ id: accountId, name: dto.$names.account }]); }
      return {
        id: c.id as string, firstName: c.firstName || '', lastName: c.lastName || '',
        email: c.email || '', phone: c.phone || '', accountId,
      };
    })),
    catchError(() => { this.warnDuplicateCheck(); return of([] as ConvertContactChoice[]); }),
  );
}

/** The chosen account's contacts and open opportunities, read when it is chosen. */
private loadAccountChoices(accountId: string): void {
  forkJoin({
    contacts: this.contactChoices({ filters: { AccountId: accountId } }),
    res: this.pageApi.page('Opportunitys', 1, CONVERT_CHOICES_PAGE, { filters: { AccountId: accountId } }).pipe(
      catchError(() => { this.warnDuplicateCheck(); return of({ items: [] as any[], total: 0 }); })),
    stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([]))),
  }).subscribe(({ contacts, res, stages }) => {
    if (this.linkedAccountId !== accountId) { return; }
    this.convertContacts = uniqueById([...this.convertContacts, ...contacts.filter(c => GUID_PATTERN.test(c.id))]);
    const opportunities = res.items
      .map((dto: any): ConvertOpportunityChoice => {
        const o = opportunitySummary(dto);
        return {
          id: o.id, name: o.name, accountId: refId(dto.accountId),
          stage: stageForId(stages, refId(dto.opportunityStageId) ?? undefined) || o.stage || '',
          amount: o.amount, currencyCode: dto.currencyCode || null, closeDate: dto.expectedCloseDate || null,
        };
      })
      // A lead brings in a deal still being worked; a closed one is history.
      .filter((o: ConvertOpportunityChoice) => !/^closed/i.test(o.stage) && GUID_PATTERN.test(o.id));
    this.convertOpportunities = uniqueById([...this.convertOpportunities, ...opportunities]);
  });
}

/** Account names this page has seen, for the names it shows by id. */
private rememberAccountNames(list: { id: string; name: string }[]): void {
  const fresh = list.filter(a => a.id && a.name && !this.accounts.some(k => k.id === a.id));
  if (fresh.length) { this.accounts = [...this.accounts, ...fresh.map(a => ({ id: a.id, name: a.name }))]; }
}
convertChoicesLoading = false;

/** The account the lead converts into, when it is an existing one. */
private get linkedAccountId(): string | null {
  return this.accountMode === 'existing' ? this.selectedAccountId : null;
}

/** The chosen account's contacts: an existing contact is linked on its own account. */
get contactOptions(): any[] {
  const accountId = this.linkedAccountId;
  return accountId
    ? this.convertContacts.filter(c => c.accountId === accountId)
      .map(c => ({ label: `${c.firstName} ${c.lastName}`.trim() + (c.email ? ` · ${c.email}` : ''), value: c.id }))
    : [];
}

/** The chosen account's open opportunities, matched by id (the name match took another account's deals). */
get opportunityOptions(): any[] {
  const accountId = this.linkedAccountId;
  return accountId
    ? this.convertOpportunities.filter(o => o.accountId === accountId).map(o => ({ label: o.name, value: o.id }))
    : [];
}

/**
 * Accounts the lead's company may already be: the same name (legal suffixes and punctuation aside),
 * website or phone. Converting into one of them keeps the company from being entered twice.
 */
get duplicateAccounts(): ConvertAccountChoice[] {
  return matchingAccountsFor(this.leadData, this.knownAccounts);
}

/** The accounts read for Convert, or the names the page already has while they load. */
private get knownAccounts(): ConvertAccountChoice[] {
  return this.convertAccounts.length
    ? this.convertAccounts
    : this.accounts.map(a => ({ id: a.id, name: a.name, owner: '', phone: '', website: '', city: '', country: '', type: '' }));
}

/** The matches, shown next to "Create New Account". */
get matchingAccounts(): ConvertAccountChoice[] {
  return this.accountMode === 'new' ? this.duplicateAccounts : [];
}

/** "City, Country" of an account, or "". */
accountPlace(a: ConvertAccountChoice | null | undefined): string {
  return accountPlace(a);
}

/** Contacts with the lead's email, or its full name, wherever they are. */
get matchingContacts(): ConvertContactChoice[] {
  if (this.contactMode !== 'new') { return []; }
  const fullName = `${this.leadData?.firstName || ''} ${this.leadData?.lastName || ''}`;
  return this.convertContacts.filter(c =>
    sameText(c.email, this.leadData?.email) || sameText(`${c.firstName} ${c.lastName}`, fullName));
}

useMatchingAccount(account: { id: string }): void {
  this.confirmNewAccount = false;
  this.accountMode = 'existing';
  this.selectedAccountId = account.id;
  this.onConvertAccountChange();
}

/** Links the lead to a contact that matches it, on the contact's own account. */
useMatchingContact(contact: ConvertContactChoice): void {
  if (contact.accountId) {
    this.accountMode = 'existing';
    this.selectedAccountId = contact.accountId;
    this.onConvertAccountChange();
  }
  this.contactMode = 'existing';
  this.selectedContactId = contact.id;
}

accountNameOf(id: string | null | undefined): string {
  return (id && this.accounts.find(a => a.id === id)?.name) || '';
}

/** A contact or opportunity picked for another account no longer applies once the account changes. */
onConvertAccountChange(): void {
  if (this.linkedAccountId) { this.loadAccountChoices(this.linkedAccountId); }
  if (this.selectedContactId && !this.contactOptions.some(o => o.value === this.selectedContactId)) {
    this.selectedContactId = null;
  }
  if (this.selectedOpportunityId && !this.opportunityOptions.some(o => o.value === this.selectedOpportunityId)) {
    this.selectedOpportunityId = null;
  }
}

onExistingContactSelect(event: any): void {
  this.selectedContactId = event.value;
}

onExistingOpportunitySelect(event: any): void {
  this.selectedOpportunityId = event.value;
}

/**
 * "Don't create an opportunity": the opportunity's fields empty out and lock, and the conversion
 * makes (or links) the account and contact only. Unticking it starts them again from the lead.
 */
onDontCreateOppChange(): void {
  this.oppMode = 'new';
  this.selectedOpportunityId = null;
  if (this.dontCreateOpp) {
    this.newOpportunityName = '';
    this.convertAmount = null;
    this.convertCloseDate = null;
  } else {
    this.newOpportunityName = defaultOpportunityName(this.leadData);
    this.convertAmount = typeof this.leadData.amount === 'number' ? this.leadData.amount : null;
    this.convertCloseDate = parseLocalDate(this.leadData.expectedCloseDate) ?? parseLocalDate(defaultCloseDate(null));
  }
}

/** The name as it will be saved: no stray hyphens or punctuation at its ends, no doubled separators. */
tidyOpportunityName(): void {
  this.newOpportunityName = cleanOpportunityName(this.newOpportunityName);
}

getSelectedContactDetails(): any {
  if (!this.selectedContactId) return null;
  const c = this.convertContacts.find(x => x.id === this.selectedContactId);
  return c ? { ...c, accountName: this.accountNameOf(c.accountId) } : null;
}

getSelectedOpportunityDetails(): any {
  if (!this.selectedOpportunityId) return null;
  return this.convertOpportunities.find(o => o.id === this.selectedOpportunityId) ?? null;
}

  getConvertValidationError(): string | null {
    if (this.accountMode === 'new' && !(this.leadData.company || '').trim()) {
      return 'Account Name is required.';
    }
    const duplicate = this.accountMode === 'new' ? duplicateAccountError(this.duplicateAccounts, this.confirmNewAccount) : null;
    if (duplicate) { return duplicate; }
    if (this.accountMode === 'existing' && !this.selectedAccountId) {
      return 'Please select an existing Account.';
    }
    if (this.contactMode === 'new' && !(this.leadData.lastName || '').trim()) {
      return 'Contact Last Name is required.';
    }
    // The new contact gets the lead's phone and email, and a contact needs one or the other.
    if (this.contactMode === 'new' && !hasPhoneOrEmail(this.leadData.phone, this.leadData.email)) {
      return 'The new Contact needs a phone or an email: add one to the lead first.';
    }
    if (this.contactMode === 'existing' && this.accountMode !== 'existing') {
      return 'Choose an existing Account to link one of its Contacts.';
    }
    if (this.contactMode === 'existing' && !this.selectedContactId) {
      return 'Please select an existing Contact.';
    }
    if (!this.dontCreateOpp) {
      if (this.oppMode === 'new' && !cleanOpportunityName(this.newOpportunityName)) {
        return 'Opportunity Name is required.';
      }
      if (this.oppMode === 'new' && (this.convertAmount === null || this.convertAmount === undefined)) {
        return 'Amount is required.';
      }
      if (this.oppMode === 'new' && !this.convertCloseDate) {
        return 'Close Date is required.';
      }
      if (this.oppMode === 'existing' && !this.selectedOpportunityId) {
        return 'Please select an existing Opportunity.';
      }
    }
    if (!this.leadOwnerId) {
      return 'Record Owner is required.';
    }
    if (!(this.convertedStatus || '').trim()) {
      return 'Converted Status is required.';
    }
    return null;
  }

  canConvert(): boolean {
    return this.getConvertValidationError() === null;
  }
confirmConvert(): void {
  // A second click while the first conversion runs would create a second account and opportunity.
  if (this.isConverting) { return; }
  const validationError = this.getConvertValidationError();
  this.convertTried = !!validationError;
  if (validationError) {
    this.messageService.add({
      severity: 'warn',
      summary: 'Missing fields',
      detail: validationError,
      life: 4000,
    });
    return;
  }

  this.isConverting = true;
  const owner = this.leadOwnerId || this.leadData.assignTo || '';
  const accountName = (this.leadData.company || this.leadData.lastName || 'Unnamed Account').trim();
  const contactFullName = `${this.leadData.firstName || ''} ${this.leadData.lastName || ''}`.trim();
  // The banner and the toast name the records the lead became: an existing account or contact by its own name.
  const existingContact = this.contactMode === 'existing' ? this.getSelectedContactDetails() : null;
  const resultAccountName = this.accountMode === 'existing' ? this.accountNameOf(this.selectedAccountId) || accountName : accountName;
  const resultContactName = existingContact ? `${existingContact.firstName} ${existingContact.lastName}`.trim() : contactFullName;
  const resultOpportunityName = this.oppMode === 'existing'
    ? this.getSelectedOpportunityDetails()?.name || ''
    : cleanOpportunityName(this.newOpportunityName);
  const fromLead = conversionDataFromLead(this.leadData);

  this.leadsService.convertLeadFull(reuseCreatedRecords({
    leadId: this.leadId,
    // The Record Owner owns every record the conversion creates; linked ones keep their owner.
    ownerId: owner || undefined,

    accountMode: this.accountMode,
    existingAccountId: this.selectedAccountId,
    // Everything the lead has that the records take: industry, employees, revenue and address on
    // the account, the address on the contact, the amount on the opportunity (conversionDataFromLead).
    // CreateAccountValidator requires name and phone; a phone-less lead is still refused there.
    accountData: {
      ...fromLead.accountData, name: accountName, description: accountName,
      // Only after the user confirmed it is a different company: the server refuses an account
      // like an existing one without it.
      ...(this.duplicateAccounts.length && this.confirmNewAccount ? { allowDuplicate: true } : {}),
    },

    contactMode: this.contactMode,
    existingContactId: this.selectedContactId,
    contactData: { ...fromLead.contactData, position: this.leadData.title },

    createOpp: !this.dontCreateOpp,
    oppMode: this.oppMode,
    existingOpportunityId: this.selectedOpportunityId,
    opportunityData: {
      ...fromLead.opportunityData,
      amount: this.convertAmount ?? fromLead.opportunityData.amount,
      name: cleanOpportunityName(this.newOpportunityName),
      description: cleanOpportunityName(this.newOpportunityName),
      assignTo: owner,
      // The lead's Expected Close Date, as shown (and changeable) in the dialog.
      expectedCloseDate: this.convertCloseDate ? toLocalDateString(this.convertCloseDate) : undefined,
    },
  }, this.failedConversionCreated)).subscribe({
    next: (result) => {
      this.failedConversionCreated = null;
      this.convertedHere = { ...result, leadId: this.leadId };
      // Read-only from here, with the path all green and the banner naming the account: no reload.
      this.leadData = {
        ...this.leadData,
        status: 'Converted',
        isConverted: true,
        accountId: result.accountId ?? this.leadData.accountId,
        convertedAccountId: result.accountId,
        convertedContactId: result.contactId ?? null,
        convertedOpportunityId: result.opportunityId ?? null,
      };
      this.selectedStatus = 'Converted';
      this.selectedStep = null;
      this.editingSections = { about: false, contact: false, segment: false };
      this.isStatusMarked = true;
      this.refreshStatusChoices();

      this.convertedAccountName = resultAccountName;
      this.convertedAccountId = result.accountId ?? '';
      // Its campaigns go to the contact and the contact becomes the deal's primary contact role on the server.
      this.crmData.applyLeadConversion(this.leadId, result, resultContactName).subscribe(problem => {
        if (problem) { this.messageService.add({ severity: 'warn', summary: 'Contact role not added', detail: problem, life: 7000 }); }
      });
      this.convertedContactName = resultContactName;
      this.convertedOpportunityName = result.opportunityId ? resultOpportunityName : '';

      this.displayConvertDialog = false;
      this.isConverting = false;
      this.showConvertedSummary = true;

      const made = (label: string, existing: boolean, name: string) => `${label} ${existing ? 'linked' : 'created'}: ${name}`;
      this.messageService.add({
        severity: 'success',
        summary: 'Lead Converted',
        detail: [
          made('Account', this.accountMode === 'existing', resultAccountName),
          made('Contact', this.contactMode === 'existing', resultContactName),
          result.opportunityId ? made('Opportunity', this.oppMode === 'existing', resultOpportunityName) : 'No opportunity',
        ].join(' · '),
        life: 6000,
      });
    },
    // The dialog stays open with what was chosen. Records the attempt already created are linked,
    // not created again, when Convert is pressed again (the error names them).
    error: (err: any) => {
      this.isConverting = false;
      const created = conversionCreated(err);
      if (created) { this.failedConversionCreated = { ...this.failedConversionCreated, ...created }; }
      if (this.confirmNewAccount && replyLost(err)) { this.recheckConvertAccounts(); }
      this.messageService.add({
        severity: 'error',
        summary: 'Conversion failed',
        detail: extractApiErrorMessage(err, 'Something went wrong while converting the lead.'),
        life: created ? 12000 : 6000,
      });
    }
  });
}
cancelConvert(): void {
  if (this.leadDataSnapshot) {
    this.leadData = { ...this.leadDataSnapshot };
    this.leadDataSnapshot = null;
  }
  this.displayConvertDialog = false;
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

  // ── Shared Activity Timeline mapping — normalizes Activity into the shape
  // <crm-activity-timeline> renders the same way on every record detail page. ──
  /** "Assigned to" a task, a call or an event (named when shown), "Sent by" an email: activityByLine. */
  private byLine(a: Activity): { byLabel: string; byName: string } {
    return activityByLine(a);
  }

  private toTimelineActivity(a: Activity): CrmTimelineActivity {
    const statusLabel = a.serverStatus;
    return {
      id: a.id,
      kind: a.type, statusLabel,
      title: a.subject,
      date: a.status === 'upcoming' ? a.dueDate : a.date,
      notes: a.notes,
      ownerAlias: this.leadData?.owner,
      ...this.byLine(a),
      // Completing is a change: the assignee, whoever logged it, or a CRM administrator.
      canComplete: (a.type === 'task' || a.type === 'meeting') && a.status === 'upcoming' && this.activityAccess.canManage(a),
      // Deleting is a change too; the timeline asks first and the server checks again.
      canDelete: !!fullRecordLink(a.type, a.serverId) && this.activityAccess.canManage(a),
      whoId: this.leadId,
      whoName: this.leadName,
      whoType: 'Lead',
      parentId: findParent(this.activities, a)?.id,
      // The full record is the server's: a task or call opens as a task, a meeting as an activity.
      // One without a server id has none to open; it used to open "Untitled Activity".
      routerLink: fullRecordLink(a.type, a.serverId),
    };
  }
  get timelineUpcoming(): CrmTimelineActivity[] { return this.upcomingActivities.map(a => this.toTimelineActivity(a)); }
  get timelinePast(): CrmTimelineActivity[] { return this.pastActivities.map(a => this.toTimelineActivity(a)); }

  completeTask(completion: CrmActivityCompletion): void {
    if (this.refuseOnConverted()) { return; }
    const outcomeNotes = [completion.outcome, completion.notes].filter(Boolean).join(' — ');
    this.markDone({ id: completion.activity.id } as Activity, outcomeNotes);
  }

  /** Prefills the existing Task/Event composer with the follow-up's suggested subject and due
   *  date — Related To stays auto-locked to this lead exactly like every other composer open. */
  onFollowUp(req: CrmFollowUpRequest): void {
    if (this.refuseOnConverted()) { return; }
    // The task or event saved next is a follow-up of this activity, and threads under it.
    this.activityDialogs?.open(req.kind === 'event' ? 'meeting' : 'task',
      { subject: req.subject, date: req.dueDate, parentId: req.sourceActivity?.id ?? null });
  }
  /** Every account, with owner and place to tell namesakes apart; the matches first. */
  get accountOptions(): any[] {
  const source = this.knownAccounts;
  const matched = new Set(this.duplicateAccounts.map(a => a.id));
  return [...source.filter(a => matched.has(a.id)), ...source.filter(a => !matched.has(a.id))].map(a => ({
    label: a.name, value: a.id, owner: a.owner, place: this.accountPlace(a), phone: a.phone, website: a.website,
    // What tells namesakes apart in the list: the billing address (else the city), beside phone, website and owner.
    address: a.billingAddress || this.accountPlace(a),
    match: matched.has(a.id),
  }));
}
  readonly CLOSED_STEP = CLOSED_STEP;

  /** The badge colour for the status: the lifecycle phase, with Nurturing told apart from Contacted. */
  get statusBadgeClass(): string {
    const phase = this.phase;
    if (phase === 'converted') { return 'badge-qualified'; }
    if (phase === 'working') {
      return (this.leadData?.status || '').trim().toLowerCase() === 'nurturing' ? 'badge-nurturing' : 'badge-contacted';
    }
    return 'badge-' + phase;
  }

  /** Where the lead is in its lifecycle: new, working, unqualified or converted. */
  get phase(): LeadStatusPhase { return leadPhase(this.leadData); }
  /** The conversion flag decides; the status only when the lead carries no flag (see isLeadConverted). */
  isConverted(): boolean { return isLeadConverted(this.leadData); }
  isUnqualified(): boolean { return isLeadUnqualified(this.leadData); }
  /** The status as it reads everywhere: a converted lead reads Converted. */
  get statusLabel(): string { return leadStatusLabel(this.leadData); }

  /** Guidance for Success for where the lead is now. */
  get guidance(): { title: string; tips: string[] } {
    if (isReadyToConvert(this.leadData)) { return READY_TO_CONVERT_GUIDANCE; }
    const phase = this.phase;
    const nurturing = phase === 'working' && (this.leadData?.status || '').trim().toLowerCase() === 'nurturing';
    return STATUS_GUIDANCE[nurturing ? 'nurturing' : phase];
  }

  /** The open statuses as steps, then the closing one, labelled with how the lead closed. */
  private buildPathSteps(): PathStep[] {
    return [
      ...openLeadStatuses(this.tenantStatuses).map(s => ({ value: s, label: s })),
      { value: CLOSED_STEP, label: this.isUnqualified() ? (this.leadData?.status || 'Unqualified') : 'Converted' },
    ];
  }

  /** Rebuilds the path and the Lead Status dropdown once the statuses or the lead change. */
  private refreshStatusChoices(): void {
    this.pathSteps = this.buildPathSteps();
    const open = openLeadStatuses(this.tenantStatuses);
    const own = (this.leadData?.status || '').trim();
    const listed = !own || open.some(s => s.toLowerCase() === own.toLowerCase());
    this.statusOptions = [...open, ...(listed ? [] : [own])]
      .map(s => ({ label: s === own ? this.statusLabel : s, value: s }));
  }

  /** The open step the lead is at, or -1 when its status is not one of them. */
  currentStepIndex(): number {
    const status = (this.leadData?.status || '').trim().toLowerCase();
    return this.pathSteps.findIndex(s => s.value !== CLOSED_STEP && s.value.toLowerCase() === status);
  }

  /**
   * How a step reads: the open steps behind the lead are done and the one it is at is current.
   * A converted lead has every step done and the last one won; an unqualified one has the last
   * one lost and nothing done, since it was closed without going through them.
   */
  stepState(step: PathStep, index: number): PathStepState {
    const closed = step.value === CLOSED_STEP;
    const phase = this.phase;
    if (phase === 'converted') { return closed ? 'won' : 'done'; }
    if (phase === 'unqualified') { return closed ? 'lost' : 'todo'; }
    if (isReadyToConvert(this.leadData)) { return closed ? 'current' : 'done'; }
    const current = this.currentStepIndex();
    if (closed || current < 0) { return 'todo'; }
    return index < current ? 'done' : index === current ? 'current' : 'todo';
  }

  onExistingAccountSelect(event: any): void {
  this.selectedAccountId = event.value;
}

getSelectedAccountDetails(): ConvertAccountChoice | null {
  if (!this.selectedAccountId) return null;
  return this.knownAccounts.find(a => a.id === this.selectedAccountId) ?? null;
}
  /**
   * The step picked on the path but not yet applied. Clicking a step only selects it; the
   * button then applies it, so a stray click on the path changes nothing by itself.
   */
  selectedStep: string | null = null;

  selectStep(value: string): void {
    if (this.isConverted() || this.isSavingStatus) { return; }
    const own = (this.leadData?.status || '').trim().toLowerCase();
    // The step the lead is at already (an open one, or the closing one of an unqualified lead).
    const atIt = value === CLOSED_STEP ? this.isUnqualified() : value.toLowerCase() === own;
    this.selectedStep = atIt || value === this.selectedStep ? null : value;
  }

  /** What the path's button does: apply the picked step, or move on to the next one. */
  getButtonLabel(): string {
    if (this.isConverted()) { return 'Converted'; }
    const target = this.selectedStep ?? this.nextStep();
    if (target === CLOSED_STEP) { return 'Select Closed Status'; }
    return this.selectedStep || this.isUnqualified() ? 'Mark as Current Status' : 'Mark Status as Complete';
  }

  /** A converted lead is final; an unqualified one reopens by picking an open step first. */
  get statusButtonDisabled(): boolean {
    return this.isSavingStatus || this.isConverted() || (this.isUnqualified() && !this.selectedStep);
  }

  /** The step after the lead's: the next open status, or closing it after the last one. */
  private nextStep(): string | null {
    if (this.isUnqualified()) { return null; }
    if (isReadyToConvert(this.leadData)) { return CLOSED_STEP; }
    const current = this.currentStepIndex();
    return this.pathSteps[current < 0 ? 0 : current + 1]?.value ?? null;
  }

  handleStatusAction(): void {
    if (this.statusButtonDisabled) { return; }
    const target = this.selectedStep ?? this.nextStep();
    this.selectedStep = null;
    if (target) { this.requestStageChange(target); }
  }

  /**
   * Moves the lead by the lifecycle's rules: an open status is saved at once (forwards or back,
   * which also reopens an unqualified lead); closing asks Converted or Unqualified; Unqualified
   * asks for the reason; Converted is reached only by converting. Nurturing and converting need
   * the Amount and Expected Close Date, and ask for them when the lead has none.
   */
  requestStageChange(target: string): void {
    if (this.isConverted()) {
      this.messageService.add({ severity: 'info', summary: 'Already Converted', detail: 'A converted lead is read-only.', life: 3000 });
      return;
    }
    if (target === CLOSED_STEP) { this.closeChoice = 'converted'; this.displayCloseDialog = true; return; }
    const phase = leadPhase({ status: target });
    if (phase === 'unqualified') { this.openUnqualifyDialog(); return; }
    if (phase === 'converted') { this.startConversion(); return; }
    if (this.askForRequiredFields(target)) { return; }
    this.applyStatus(target);
  }

  /** The Select Closed Status dialog's choice. */
  confirmCloseChoice(): void {
    this.displayCloseDialog = false;
    if (this.closeChoice === 'unqualified') { this.openUnqualifyDialog(); } else { this.startConversion(); }
  }

  /** Every way into the convert dialog: an unqualified lead is reopened first, and the deal needs its amount and date. */
  startConversion(): void {
    if (this.isConverted()) { this.openConvertDialog(); return; }
    if (this.isUnqualified()) {
      this.messageService.add({
        severity: 'warn', summary: 'Lead is Unqualified',
        detail: 'Reopen the lead (pick an open status on the path) before converting it.', life: 5000,
      });
      return;
    }
    if (this.askForRequiredFields(null)) { return; }
    this.openConvertDialog();
  }

  private openUnqualifyDialog(): void {
    this.displayUnqualifyDialog = true;
  }

  /** Opens the Required Fields dialog when the lead lacks what `target` (null: converting) needs. True when it did. */
  private askForRequiredFields(target: string | null): boolean {
    const missing = missingAdvancedFields(this.leadData, target);
    if (!missing.length) { return false; }
    this.requiredFieldsTarget = target;
    this.requiredFieldsMissing = missing;
    this.requiredFieldsForm = {
      amount: Number(this.leadData?.amount) > 0 ? Number(this.leadData.amount) : null,
      expectedCloseDate: parseLocalDate(this.leadData?.expectedCloseDate),
    };
    this.displayRequiredFieldsDialog = true;
    return true;
  }

  get requiredFieldsAction(): string {
    return this.requiredFieldsTarget === null ? 'Save & Convert' : `Save & Move to ${this.requiredFieldsTarget}`;
  }

  /** Saves what the Required Fields dialog asked for, then carries on to the status or the conversion. */
  saveRequiredFields(): void {
    const amount = Number(this.requiredFieldsForm.amount);
    const closeDate = this.requiredFieldsForm.expectedCloseDate;
    if (!(amount > 0) || !closeDate) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Enter an Amount above zero and an Expected Close Date.', life: 4000 });
      return;
    }
    const target = this.requiredFieldsTarget;
    const updated = { ...this.leadData, amount, expectedCloseDate: toLocalDateString(closeDate) };
    this.isSavingStatus = true;
    this.leadsService.edit(this.leadId, this.leadsService.toLeadDto(updated)).subscribe({
      next: () => {
        this.isSavingStatus = false;
        this.leadData = updated;
        this.displayRequiredFieldsDialog = false;
        if (target === null) { this.openConvertDialog(); } else { this.applyStatus(target); }
      },
      error: (err) => {
        this.isSavingStatus = false;
        this.messageService.add({
          severity: 'error', summary: 'Not saved',
          detail: extractApiErrorMessage(err, 'The Amount and Expected Close Date could not be saved.'), life: 5000,
        });
      },
    });
  }

  /** Saves an open status. Applied at once and rolled back if the server refuses it. */
  private applyStatus(target: string): void {
    const previousStatus = this.leadData.status;
    this.leadData.status = target;
    this.selectedStatus = target;
    this.isStatusMarked = true;
    this.isSavingStatus = true;
    this.refreshStatusChoices();

    this.leadsService.setLeadStatus(this.leadId, target).subscribe({
      next: () => {
        this.isSavingStatus = false;
        this.messageService.add({
          severity: 'success',
          summary: 'Status updated',
          detail: `Lead moved to "${target}".`,
          life: 4000,
        });
        this.reloadLead();
      },
      error: (err) => {
        this.isSavingStatus = false;
        this.leadData.status = previousStatus;
        this.selectedStatus = previousStatus;
        this.refreshStatusChoices();
        this.messageService.add({
          severity: 'error', summary: 'Status not changed',
          detail: extractApiErrorMessage(err, `Could not move the lead to "${target}".`), life: 5000,
        });
      }
    });
  }

  /**
   * The first call, email, task or meeting with a New lead moves it to Contacted. The server
   * does the same when a task or meeting reaches it; this covers an email, and shows the
   * change at once.
   */
  private markContactedOnFirstTouch(): void {
    const target = contactedStatusFor(this.leadData, this.tenantStatuses);
    if (!target || this.isSavingStatus || !this.leadId) { return; }
    const previous = this.leadData.status;
    this.leadData.status = target;
    this.selectedStatus = target;
    this.refreshStatusChoices();
    this.leadsService.setLeadStatus(this.leadId, target).subscribe({
      next: () => {
        this.messageService.add({ severity: 'info', summary: 'Lead contacted', detail: `First contact logged: the lead moved to "${target}".`, life: 4000 });
      },
      error: () => {
        this.leadData.status = previous;
        this.selectedStatus = previous;
        this.refreshStatusChoices();
      },
    });
  }

  openTeams(): void {
    openTeamsChat(this.leadData?.email || '', `Regarding ${this.leadName || 'lead'}`);
  }
  /**
   * Closes the lead without converting it: its Unqualified status on the server. (Why it was closed has
   * no server field, so it is not asked for.) The dialog stays open, saying why, if the server refuses.
   */
  confirmUnqualify(): void {
    if (this.isSavingStatus) { return; }
    const status = tenantStatusNamed(this.tenantStatuses, 'Unqualified', 'Closed - Not Converted') || 'Unqualified';
    this.isSavingStatus = true;
    this.leadsService.setLeadStatus(this.leadId, status).subscribe({
      next: () => {
        this.isSavingStatus = false;
        this.displayUnqualifyDialog = false;
        this.leadData.status = status;
        this.selectedStatus = status;
        this.isStatusMarked = true;
        this.refreshStatusChoices();
        this.messageService.add({
          severity: 'info',
          summary: 'Lead Unqualified',
          detail: `Lead moved to "${status}".`,
          life: 4000,
        });
        this.reloadLead();
      },
      error: (err) => {
        this.isSavingStatus = false;
        this.messageService.add({
          severity: 'error', summary: 'Status not changed',
          detail: extractApiErrorMessage(err, 'Could not mark the lead Unqualified.'), life: 6000,
        });
      }
    });
  }
   filteredUpcoming(): Activity[] { return this.upcomingActivities; }
   filteredPast(): Activity[]     { return this.pastActivities; }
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
  /** Every campaign, for the Primary Campaign Source dropdown — distinct from the Campaign
   *  History related list above, which tracks every campaign this lead was sent as part of. */
  primaryCampaignOptions: { label: string; value: string }[] = [];

  /** The Primary Campaign Source's name, from the campaigns: the server's lead names only its id. */
  get primaryCampaignName(): string {
    const id = this.leadData?.primaryCampaignId;
    return id ? (this.primaryCampaignOptions.find(c => c.value === id)?.label || '') : '';
  }

  /** Set while the Task or Event dialog is open for a follow-up; cleared when it saves or closes. */
  followUpParentId: string | null = null;

  /** The new activity's link to the one it follows up on, and who logged it. */
  private threadLink(): Pick<Activity, 'parentId' | 'parentServerId' | 'loggedBy' | 'createdById'> {
    return {
      parentId: this.followUpParentId ?? undefined,
      parentServerId: parentServerId(this.activities, this.followUpParentId) ?? null,
      loggedBy: currentUserName() || undefined,
      createdById: currentUserId() || undefined,
    };
  }

  refreshActivities() { if (this.isRefreshing) return; this.isRefreshing = true; setTimeout(() => { this.isRefreshing = false; }, 1500); }
  toggleSection(s: string) { this.expandedSections[s] = !this.expandedSections[s]; }
  toggleExpandAll() { this.allExpanded = !this.allExpanded; Object.keys(this.expandedSections).forEach(k => { this.expandedSections[k] = this.allExpanded; }); }
  setTimeFilter(f: string) { this.activeTimeFilter = f; }
  setTypeFilter(f: string) { this.activeTypeFilter = f; }
  applyActivitySettings() { }
  saveActivitySettings(p: any) { p.hide(); }
  /** What a new activity is related to, for its description on this page. */
  private relatedLabel(related: RelatedTo): string {
    if (related.type === 'none' || !related.name) { return ''; }
    const label = { account: 'Account', opportunity: 'Opportunity', contract: 'Contract', case: 'Case' }[related.type];
    return `${label}: ${related.name}`;
  }

  // ── Send Email, Log a Call, New Task, New Event (crm-activity-dialogs, shared by every record page) ──
  @ViewChild('activityDialogs') activityDialogs?: CrmActivityDialogsComponent;
  /** True while the server is saving a call, task or event: the dialog's Save waits. */
  savingActivity = false;

  /** Who the activities are with (this lead); Related To is picked, and a new event can invite people. */
  get activityContext(): ActivityDialogContext {
    const name = this.leadName || 'This lead';
    return {
      recordType: 'lead', recordName: name,
      who: { id: this.leadId, name },
      whatPicker: true, attendees: true,
      emailTo: this.leadData?.email || '',
      mergeFields: {
        'Recipient.FirstName': this.leadData?.firstName || '', 'Recipient.Name': this.leadName || '',
        'Record.Name': this.leadName || '', 'Account.Name': this.leadData?.company || '',
      },
    };
  }

  onActivitySave(draft: ActivityDraft): void {
    if (this.refuseOnConverted()) { this.activityDialogs?.close(); return; }
    this.followUpParentId = draft.parentId;
    switch (draft.kind) {
      case 'email': return this.sendQuickEmail(draft);
      case 'call': return this.saveCall(draft);
      case 'task': return this.saveTask(draft);
      case 'meeting': return this.saveEvent(draft);
    }
  }

  /** Closes the dialog once the activity is on the page. */
  private activitySaved(summary: string, subject: string): void {
    this.markContactedOnFirstTouch();
    this.activityDialogs?.close();
    this.followUpParentId = null;
    this.messageService.add({ severity: 'success', summary, detail: subject });
  }

  /**
   * Saved on the server first, as on the contact, account and opportunity pages: the activity shows
   * once the server has it, and the dialog stays open with the server's reason when it does not.
   */
  private saveOnServer(act: Activity, request: Observable<string | null>, done: string, failure: () => string | null,
    warning: () => string | null = () => act.type !== 'email' ? this.recordTimeline.lastWarning : null): void {
    this.savingActivity = true;
    request.subscribe(serverId => {
      this.savingActivity = false;
      if (!serverId) {
        this.activityDialogs?.fail(failure() || 'The server did not save it. Try again.');
        return;
      }
      // Shown at once with the server's id; the server's copy replaces it when the timeline is read again.
      this.activities = [{ ...act, serverId }, ...this.activities];
      this.activitySaved(done, act.subject);
      // Saved, but something beside it was not (attendees): said mildly, the dialog closed all the same.
      const partly = warning();
      if (partly) { this.messageService.add({ severity: 'warn', summary: partly, detail: act.subject, life: 6000 }); }
    });
  }

  private saveTask(d: TaskDraft): void {
    const assignee = this.userName(d.assignedTo);
    const related = d.related ?? { ...NO_RELATED };
    const due = d.dueDate || new Date();
    const act: Activity = {
      id: Date.now().toString() + Math.random(),
      type: 'task',
      typeLabel: 'Task',
      assignedName: assignee || undefined,
      ...this.threadLink(),
      subject: d.subject,
      date: due,
      dueDate: due,
      notes: [d.comments, `Priority: ${d.priority}`].filter(Boolean).join(' · '),
      description: [
        `Lead: ${this.leadName}`,
        this.relatedLabel(related),
        assignee ? `Assigned to ${assignee}` : '',
      ].filter(Boolean).join(' · '),
      status: d.status === 'Completed' ? 'done' : 'upcoming', serverStatus: d.status, assignedToId: d.assignedTo,
    };
    this.saveOnServer(act, this.recordTimeline.logTask({ leadId: this.leadId }, {
      ...taskServerFields(d),
      subject: act.subject, dueDate: new Date(due), status: d.status, parentTaskId: act.parentServerId, assignedTo: d.assignedTo, related,
    }), 'Task Created', () => this.recordTimeline.lastFailure);
  }

  private saveCall(d: CallDraft): void {
    const related = d.related ?? { ...NO_RELATED };
    const act: Activity = {
      id: Date.now().toString() + Math.random(),
      type: 'call',
      typeLabel: 'Call',
      subject: d.subject,
      date: d.when,
      dueDate: d.when,
      notes: callDisposition(d),
      description: [this.leadName, this.relatedLabel(related)].filter(Boolean).join(' · '),
      status: 'done',
      ...this.threadLink(),
    };
    act.assignedToId = d.assignedTo;
    this.saveOnServer(act, this.recordTimeline.logCall({ leadId: this.leadId }, {
      subject: act.subject, result: callDisposition(d), date: d.when, parentTaskId: act.parentServerId, related, assignedTo: d.assignedTo,
    }), 'Call Logged', () => this.recordTimeline.lastFailure);
  }

  private saveEvent(d: MeetingDraft): void {
    const related = d.related ?? { ...NO_RELATED };
    const act: Activity = {
      id: Date.now().toString() + Math.random(),
      type: 'meeting',
      typeLabel: 'Event',
      ...this.threadLink(),
      subject: d.subject,
      date: d.start,
      dueDate: d.start,
      notes: meetingAgenda(d),
      description: [
        `Lead: ${this.leadName}`,
        this.relatedLabel(related),
        d.attendees.length ? `Attendees: ${d.attendees.map(a => a.name).join(', ')}` : '',
      ].filter(Boolean).join(' · '),
      status: 'upcoming',
      attendees: [...d.attendees],
    };
    // The server's meeting runs from start to end; the page shows it on its start. The lead is on the
    // meeting itself (Activity LeadId), saved like on the other pages; the people invited are added once it exists.
    if (!meetingCarriesWho('leadId')) {
      this.activityDialogs?.fail('The server does not take the lead on a meeting yet, so the event was not saved.');
      return;
    }
    // The invitations never hold the event back: those the server did not attach are named after.
    let missed: string[] = [];
    const saved$ = this.recordTimeline.logMeeting({ leadId: this.leadId }, {
      subject: d.subject, start: d.start, end: d.end, parentTaskId: act.parentServerId, ...meetingServerFields(d),
    }).pipe(switchMap(id => id && d.attendees.length
      ? this.attendees.inviteAll(id, d.attendees, { kind: 'lead', id: this.leadId }).pipe(tap(names => { missed = names; }), map(() => id))
      : of(id)));
    this.saveOnServer(act, saved$, 'Event Created', () => this.recordTimeline.lastFailure,
      () => missed.length ? attendeesNotAttached(missed) : null);
  }

  /** Recorded on the lead first, then opened in the user's mail app. */
  private sendQuickEmail(d: EmailDraft): void {
    const act: Activity = {
      id: Date.now().toString() + Math.random(),
      type: 'email',
      typeLabel: 'Email',
      subject: d.subject,
      date: new Date(),
      dueDate: new Date(),
      notes: d.body || '',
      toEmail: d.to,
      status: 'done',
      ...this.threadLink(),
    };
    this.saveOnServer(act, this.emailLog.recordAndOpen({
      subject: d.subject, body: d.body, to: d.to, cc: d.cc, leadId: this.leadId, parentTaskId: act.parentServerId,
    }, mailtoLink(d)), 'Email recorded and opened in your mail app', () => this.emailLog.lastFailure);
  }
  /** The delete is on its way to the server. */
  deleting = false;

  /** Deletes the lead on the server and goes back to the list; a refusal keeps the dialog open and says why. */
  confirmDelete(): void {
    if (this.deleting) { return; }
    this.deleting = true;
    this.leadsService.delete(this.leadId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.deleting = false;
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Deleted', detail: 'The lead was deleted.' });
        this.router.navigate(['/crm/leads']);
      },
      error: err => {
        this.deleting = false;
        this.messageService.add({ severity: 'error', summary: 'Not deleted', detail: extractApiErrorMessage(err, 'The lead could not be deleted.') });
      },
    });
  }
  toggleEdit(section: 'about' | 'contact' | 'segment'): void {
  // A converted lead is read-only, here as on the server.
  if (this.isConverted()) {
    this.messageService.add({ severity: 'info', summary: 'Already Converted', detail: 'This lead has been converted and is read-only.', life: 3000 });
    return;
  }
  const turningOn = !this.editingSections[section];
  this.editingSections[section] = turningOn;
  // Only the first section opened takes the snapshot — About, Get in Touch and Segment all
  // edit the same leadData object, so re-snapshotting on a second section would treat the
  // first section's not-yet-saved edits as the new baseline and make them uncancellable.
  if (turningOn && this.editSnapshot === null) {
    this.editSnapshot = JSON.stringify(this.leadData);
  }
}

  get isAnySectionEditing(): boolean {
    return this.editingSections.about || this.editingSections.contact || this.editingSections.segment;
  }

  /** Drives the sticky "Unsaved changes" footer — true only once a field actually differs
   *  from what was loaded, not just because a section is open for editing. */
  get hasUnsavedChanges(): boolean {
    if (!this.isAnySectionEditing || this.editSnapshot === null) { return false; }
    return JSON.stringify(this.leadData) !== this.editSnapshot;
  }

  private closeAllEditSections(): void {
    this.editingSections = { about: false, contact: false, segment: false };
  }

  cancelAllEdits(): void {
    this.saveError = null;
    if (this.editSnapshot !== null) {
      this.leadData = JSON.parse(this.editSnapshot);
    }
    this.editSnapshot = null;
    this.closeAllEditSections();
  }

  toggleAccountSection() { }
  openTaskModal() { if (!this.refuseOnConverted()) { this.activityDialogs?.open('task'); } }
  openEventDialog() { if (!this.refuseOnConverted()) { this.activityDialogs?.open('meeting'); } }
  openQuickEmailDialog() { if (!this.refuseOnConverted()) { this.activityDialogs?.open('email'); } }
  openLogCallDialog() { if (!this.refuseOnConverted()) { this.activityDialogs?.open('call'); } }

  /**
   * A converted lead takes no new activity (its menu's New Event / Log a Call / New Task too): it
   * says where to log one instead. True when it refused.
   */
  private refuseOnConverted(): boolean {
    if (!this.isConverted()) { return false; }
    this.messageService.add({
      severity: 'info', summary: 'This lead is converted',
      detail: 'Log new activities on its account, contact or opportunity.', life: 5000,
    });
    return true;
  }
  /** The lead, as Change Owner sees it: a converted lead is read-only and keeps its owner. */
  ownerTargets: OwnedRecord[] = [];
  openOwnerDialog() {
    if (this.leadData?.isConverted) { return; }
    this.activeButton = 'owner';
    this.ownerTargets = [{
      id: this.leadId, name: this.leadName || 'This lead',
      ownerId: this.leadData?.assignTo || this.leadOwnerId || null, readOnly: !!this.leadData?.isConverted,
    }];
    this.displayOwnerDialog = true;
  }

  /** The server took the new owner (and moved the lead's open tasks): show it here. */
  onOwnerChanged(result: OwnerChangeResult): void {
    if (!result.changed.includes(this.leadId)) { return; }
    const owner = result.owner;
    this.leadData = { ...this.leadData, assignTo: owner.id, owner: owner.name };
    this.leadOwner = owner.name;
    this.leadOwnerId = owner.id;
    this.activeButton = '';
    // Open tasks moved to the new owner on the server; the timeline shows who has them now.
    this.loadActivities(true);
  }
  userName(userId: string | null | undefined): string {
    return this.users.find(u => u.id === userId)?.name ?? '';
  }
  openEditDialog() {
    // Same rule saveLead() enforces server-side — refusing here saves the round trip to a
    // guaranteed 409 and tells the user why up front instead of after they fill out the form.
    if (this.leadData?.isConverted) {
      this.messageService.add({ severity: 'info', summary: 'Already Converted', detail: 'This lead has already been converted and is read-only.', life: 3000 });
      return;
    }
    this.activeButton = 'edit';
    // A copy, made once: the form refills whenever the lead it is given changes.
    this.editLead = { ...this.leadData, id: this.leadId };
    this.displayEditDialog = true;
  }
  editLead: any = null;

  /** The form saved the lead (and its status, through ChangeLeadState): show what it saved. */
  onLeadEdited(event: LeadFormSaved): void {
    const lead = { ...this.leadData, ...event.lead, id: this.leadId };
    this.leadData = lead;
    this.selectedStatus = lead.status;
    this.refreshStatusChoices();
    this.leadOwner = lead.owner || this.userName(lead.assignTo) || this.leadOwner;
    this.leadOwnerId = lead.assignTo || this.leadOwnerId;
    const sal = lead.salutation ? `${lead.salutation} ` : '';
    this.leadName = `${sal}${lead.firstName || ''} ${lead.lastName || ''}`.trim() || this.leadName;
    this.emailAddress = lead.email || '';
    // Then as the server now holds it.
    this.reloadLead();
  }
  saveChanges() { this.displayConvertDialog = false; this.displayOwnerDialog = false; this.displayEditDialog = false; this.activeButton = ''; }
  saveLead(): void {
  if (!this.leadData.lastName?.trim()) {
    this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Last Name is required.' });
    return;
  }
  // UpdateLeadHandler refuses any PUT on a converted lead with a 409 ("This Lead has already
  // been converted and is Read-Only.") — same rule openConvertDialog() already guards for.
  // isConverted is the server's own flag as of the last read.
  if (this.leadData?.isConverted) {
    this.messageService.add({ severity: 'info', summary: 'Already Converted', detail: 'This lead has already been converted and is read-only.', life: 3000 });
    return;
  }
  this.isSavingLead = true;
  this.saveError = null;
  const dto = this.leadsService.toLeadDto(this.leadData);
  // The status is not part of the update request; it goes through ChangeLeadState. The inline
  // Lead Status used to change only what this page showed, and came back on the next load.
  const status = this.leadData.status;
  const statusBefore = this.editSnapshot ? JSON.parse(this.editSnapshot).status : status;
  const statusChanged = !!status && statusBefore !== status;
  // Nurturing asks for the deal's amount and close date, the same as on the path.
  const missing = statusChanged ? missingAdvancedFields(this.leadData, status) : [];
  if (missing.length) {
    this.isSavingLead = false;
    this.messageService.add({
      severity: 'warn', summary: 'Required',
      detail: `Fill in ${missing.map(m => m.label).join(' and ')} before moving the lead to "${status}".`, life: 5000,
    });
    return;
  }
  this.leadsService.edit(this.leadId, dto).subscribe({
    next: () => {
      if (statusChanged) {
        this.leadsService.setLeadStatus(this.leadId, status).subscribe({
          next: () => {
            this.selectedStatus = status;
            this.refreshStatusChoices();
            this.reloadLead();
          },
          error: err => {
            this.messageService.add({
              severity: 'error', summary: 'Status not changed',
              detail: extractApiErrorMessage(err, `The lead was saved, but its status could not be changed to "${status}".`), life: 6000,
            });
            this.reloadLead();
          },
        });
      } else {
        this.reloadLead();
      }
      // The request above carries the Primary Campaign Source (UpdateLeadRequest.PrimaryCampaignId).
      this.isSavingLead = false;
      this.editSnapshot = null;
      this.closeAllEditSections();
      this.displayEditDialog = false;
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Lead updated successfully.' });
    },
    error: (err) => {
      // The edit stays open with what was typed, and the bar says why, so it can be fixed and saved again.
      this.isSavingLead = false;
      this.saveError = extractApiErrorMessage(err, 'The lead could not be saved to the server.');
      this.messageService.add({ severity: 'error', summary: 'Lead not saved', detail: this.saveError, life: 6000 });
    }
  });
}

/**
 * Shows the lead as the server now holds it, and gives the list the same copy: the page shows what
 * was saved rather than what was typed, so a value the server did not keep is seen at once.
 */
private reloadLead(): void {
  const id = this.leadId;
  if (!GUID_PATTERN.test(id)) { return; }
  this.leadsService.getById(id).subscribe({
    next: dto => {
      if (!dto || this.leadId !== id || this.hasUnsavedChanges) { return; }
      const lead = this.leadsService.fromLeadDto(dto);
      this._applyLeadData(lead);
    },
    error: () => { /* what was saved stays shown */ },
  });
}

saveAndNew(): void {
  this.saveLead();
  this.router.navigate(['/crm/leads/list']);
}
  markStatus() { this.isStatusMarked = true; this.leadData.status = this.selectedStatus; }
  onStatusChange(v: string) { this.leadData.status = v; }
  selectStatus(s: string) { this.selectedStatus = s; }
  onSearchOwner(_e: any) { }
  viewLeadDetails(l: any) {
    if (l && l.id) {
      this.router.navigate(['/crm/leads/detail', l.id]);
    } else {
      this.messageService.add({ severity: 'info', summary: 'تنبيه', detail: 'هذا العميل جديد وليس له سجل تفصيلي بعد.' });
    }
  }
  navigateTo(stage: string): void {
    const p = stage.toLowerCase().replace(/\s+/g, '');
    switch (p) {
      case 'leads': this.router.navigate(['/crm/leads/list']); break;
      case 'contacts': this.router.navigate(['/crm/leads/contact-list']); break;
      case 'accounts': this.router.navigate(['/crm/leads/accounts']); break;
      case 'opportunities-list': this.router.navigate(['/crm/leads/opportunities-list']); break;
    }
  }
  loadCountries(): void {
    this.countries = [
      { name: '--None--', code: null }, { name: 'Egypt', code: 'EG' }, { name: 'Saudi Arabia', code: 'SA' },
      { name: 'United Arab Emirates', code: 'AE' }, { name: 'United States', code: 'US' },
      { name: 'United Kingdom', code: 'GB' }, { name: 'France', code: 'FR' },
      { name: 'Germany', code: 'DE' }, { name: 'India', code: 'IN' },
      { name: 'Canada', code: 'CA' }, { name: 'Australia', code: 'AU' },
      { name: 'Jordan', code: 'JO' }, { name: 'Kuwait', code: 'KW' },
      { name: 'Qatar', code: 'QA' }, { name: 'Turkey', code: 'TR' },
    ];
  }
}
/**
 * The lead's activities the page takes from the server timeline: meetings too once they carry the
 * lead (the gateway takes LeadId). Every read of the timeline goes through here.
 */
export function leadServerActivities(items: TimelineItem[]): TimelineItem[] {
  return meetingCarriesWho('leadId') ? items : items.filter(i => i.kind !== 'meeting');
}
