import { EmailLogService, mailtoLink, mergeServerEmails } from '../../shared/email-log.service';
import { CrmRecordPickerComponent, PickedRecord } from '../../shared/record-picker/crm-record-picker.component';
import { CrmPageApi, asLoadResult } from '../../shared/server-paging';
import { RecordRef, RecordTimelineService, TimelineItem, mergeServerActivities } from '../../shared/record-timeline.service';
import { joinDateAndTime } from '../../shared/date-time.util';
import { ActivityChangesService } from '../../shared/activity-changes.service';
import { CrmChangeOwnerDialogComponent } from '../../shared/owner/crm-change-owner-dialog.component';
import { OwnedRecord, OwnerChangeResult } from '../../shared/owner/owner-change.service';
import { defaultFollowUpParent, findParent, parentServerId } from '../../shared/communication/activity-thread.util';
import { CrmActivityToolbarComponent } from '../../shared/communication/crm-activity-toolbar.component';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { CrmCustomFieldsComponent } from '../../shared/custom-fields/crm-custom-fields.component';
import { CrmActivityTimelineComponent, CrmTimelineActivity, CrmActivityCompletion, CrmFollowUpRequest, fullRecordLink } from '../../shared/communication/crm-activity-timeline.component';
// src/app/pages/CRM/leads/opportunity-detail/opportunity-detail.component.ts
import { CrmActivityDialogsComponent } from '../../shared/communication/crm-activity-dialogs.component';
import { ActivityDialogContext, ActivityDraft, CallDraft, EmailDraft, MeetingDraft, TaskDraft, callDisposition, meetingAgenda, taskServerFields, meetingServerFields } from '../../shared/communication/activity-drafts';
import { CrmRecordLabelsComponent } from '../../../../shared/assign-label-dialog/record-labels.component';
import { Component, OnInit, DestroyRef, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap, map, catchError, debounceTime, finalize, toArray } from 'rxjs/operators';
import { of, concat, forkJoin, Observable, Subject, Subscription } from 'rxjs';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { BulkStatusOption, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { CalendarModule } from 'primeng/calendar';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { MenuModule } from 'primeng/menu';
import { ConfirmationService, MessageService, MenuItem } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { OpportunityContactRoleApiService, contactRoleRemoveError, contactRoleSaveError } from '../opportunity-contact-role-api.service';
import { CrmDataService, CrmOpportunity } from '../../leads/crm-data.service';
import { OpportunityProductApiService } from '../opportunity-product-api.service';
import { DiscountApprovalRequest, DiscountApprovalService, DISCOUNT_APPROVAL_THRESHOLD } from '../discount-approval.service';
import { GUID_PATTERN, parseServerTimestamp } from '../../crm-payload.util';
import { OpportunityLineItem, CrmPricebookEntry, CrmPricebook, OpportunityContactRole } from '../../leads/crm-data.service';
import { CaseApiService, CrmCase, caseErrorText } from '../../cases/case-api.service';
import { Quote, QuoteLineItem } from '../../quotes/quote.models';
import { QuoteService, toIsoDate } from '../../quotes/quote.service';
import { PriceBookService } from '../../price-books/price-book.service';
import { CatalogService, catalogErrorText } from '../../products/catalog.service';
import { PriceBookSwitchPlan, lineTotal, rollupAmount, validateLineItem } from '../../shared/line-item-pricing';
import { quoteStatusStyle } from '../../quotes/quote-ui';
import { Order } from '../../Sales orders/order.models';
import { OrderService } from '../../Sales orders/order.service';
import { orderStatusStyle } from '../../Sales orders/order-ui';
import { AccountLifecycleService } from '../../accounts/account-lifecycle.service';
import { openTeamsChat } from '../../../../shared/communication.utils';
import { OpportnitiesService } from '../opportnities.service';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { findStageId, forecastCategoryFor, stageForId } from '../opportunity-stage.util';
import { SalesGate, orderGate, quoteGate } from '../opportunity-sales-gates';
import { OPPORTUNITY_LEAD_SOURCES } from '../opportunity-options';
import { CrmLookupItem, lookupLabel } from '../../crm-lookup.util';
import { toDateInputValue, toLocalDateString } from '../../shared/local-date.util';
import { currentUserId, currentUserName, userDisplayName } from '../../shared/user-display.util';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { AccountsService } from '../../accounts/accounts.service';
import { ContactService } from '../../contacts/contact.service';
import { cleanEmails } from '../../shared/communication/communication-links';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { NO_RECORD_ACCESS, RecordAccess, loadRecordAccess } from '../../shared/record-access';
import { CrmCampaignSelectComponent } from '../../shared/campaigns/crm-campaign-select.component';
import { CampaignApiService } from '../../campaigns/campaign.service';
import { CrmRecordChangesService, touches } from '../../api/crm-record-changes.service';
import { RecordHistoryService, StageHistoryEntry, stageHistoryFromServer } from '../../shared/record-history.service';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { activityByLine } from '../../shared/communication/activity-by-line';
import { ActivityOriginLinks, activityOrigin } from '../../shared/communication/activity-origin';
import { LeadNamesService } from '../../shared/lead-names.service';
/** A user reference as the BFF sends it: an id, or a lookup item. */
function userIdOf(value: unknown): string {
  if (typeof value === 'string') { return value; }
  const item = value as { id?: string; text?: string } | null | undefined;
  return item?.text || item?.id || '';
}

/** A person the Email action reaches and a contact role can be given to. */
export interface AccountContactOption {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  /** What the contact is shown as: first and last name, else the full name or the email. */
  name: string;
}

/** Products Add Product lists for a search: the server finds the rest as the search narrows. */
const ADD_PRODUCT_PAGE = 50;

/** Two account ids for the same account, whatever their case. */
function sameAccount(a: string | null | undefined, b: string): boolean {
  return !!a && a.toLowerCase() === b.toLowerCase();
}

/**
 * The account's contacts as options. The server already filtered them by AccountId, so an id in another case is the
 * same account (the strict check dropped them all). A contact created with a full name only has an empty first name,
 * which `??` kept, so its option was blank: it is named from the full name, else the email.
 */
export function toAccountContactOptions(views: { id?: string | null; firstName?: string; lastName?: string; fullName?: string | null;
  email?: string | null; accountId?: string | null }[], accountId: string): AccountContactOption[] {
  const seen = new Set<string>();
  return views
    .filter(c => !!c.id && (!c.accountId || c.accountId.toLowerCase() === accountId.toLowerCase()))
    .filter(c => !seen.has(c.id!) && !!seen.add(c.id!))
    .map(c => {
      const firstName = (c.firstName || '').trim();
      const lastName = (c.lastName || '').trim();
      const name = `${firstName} ${lastName}`.trim() || (c.fullName || '').trim() || (c.email || '').trim() || 'Unnamed contact';
      return { id: c.id!, firstName, lastName, email: c.email || '', name };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface OppActivity {
  id: string;
  /** A server activity's links, for where it came from (activity-origin.ts); none on one this page just logged. */
  originLinks?: ActivityOriginLinks;
  /** Its status on the server (Open, In Progress...), shown on an open item's badge. */
  serverStatus?: string;
  type: 'call' | 'email' | 'task' | 'meeting';
  subject: string;
  date: Date;
  notes: string;
  status: 'done' | 'upcoming';
  toEmail?: string;
  callDuration?: string;
  callResult?: string;
  dueDate?: Date;
  priority?: string;
  assignedTo?: string;
  location?: string;
  startTime?: Date;
  endTime?: Date;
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
// Stage guidance text
const STAGE_GUIDANCE: Record<string, { title: string; bullets: string[]; footer?: string }> = {
  'Qualify': {
    title: 'Determine if the opportunity is worth pursuing.',
    bullets: [
      'What problems do they want to solve and what are they hoping to improve?',
      'Why are they looking now and where are they in the buying cycle?',
      "What's their budget?",
      'What other solutions are they considering?',
      'Can we win this opportunity?',
    ],
    footer: 'Identify and add the key decision makers and other information that you gather to the opportunity.',
  },
  'Meet & Present': {
    title: 'Meet with the key stakeholders, present solutions, and quantify return on investment.',
    bullets: [
      'Are the right stakeholders involved?',
      'Are you personalizing the value proposition to your audience?',
      'Why is our solution the best fit for the customer?',
      'Does the customer feel confident that their needs are being met?',
    ],
    footer: 'Demonstrate the value and benefits of our solutions, and determine the right solution to propose.',
  },
  'Propose': {
    title: 'Make the offer',
    bullets: [
      '- Does the quote cover the complete solution discussed with the customer?',
      '- Have you presented how our solution meets the Customer\'s needs?',
    ],
    footer: 'Send detailed price information and prepare updated quotes if changes are needed.',
  },
  'Negotiate': {
    title: 'Negotiate value and resolve objections.',
    bullets: [
      'Have you answered all outstanding questions?',
      'Have you confirmed all key decision makers are on board?',
      'Do you need to offer a discount or other pricing incentive?',
    ],
    footer: 'Prepare a negotiation strategy and work to close the deal.',
  },
  'Closed Won': {
    title: 'Finalize the deal and transition to implementation.',
    bullets: [
      'Has the contract been signed?',
      'Has the customer been handed off to the implementation team?',
      'Have you asked for a referral?',
    ],
    footer: 'Congratulations! Close the opportunity and set up for success.',
  },
};

/** The Back button's label for the page a deal was opened from, first match wins. */
const BACK_LABELS: [RegExp, string][] = [
  [/\/account-detail\//, 'Back to Account'],
  [/\/contact-detail\//, 'Back to Contact'],
  [/\/crm\/leads\/detail\//, 'Back to Lead'],
  [/\/dashboard(?:[/?#]|$)/, 'Back to Dashboard'],
  [/\/crm\/quotes\/[^/?#]+/, 'Back to Quote'],
  [/\/(opportunities-list|crm\/opportunities)(?:[/?#]|$)/, 'Back to Opportunities'],
];

@Component({
  selector: 'app-opportunity-detail',
  standalone: true,
  providers: [MessageService, ConfirmationService],
  imports: [CrmCustomFieldsComponent, CrmBulkStatusDialogComponent, CrmRecordPickerComponent, CrmDatePipe, CrmDescriptionComponent, CrmRecordLabelsComponent, CrmCampaignSelectComponent, CrmActivityDialogsComponent, CrmChangeOwnerDialogComponent, CrmActivityToolbarComponent, CrmActivityTimelineComponent, CrmRecordFilesComponent, CrmRecordNotesComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule, DialogModule,
    DropdownModule, InputTextModule, InputTextareaModule,
    CalendarModule, ToastModule, TooltipModule, MenuModule, ConfirmDialogModule,
  ],
  templateUrl: './opportunity-detail.component.html',
  styleUrls: ['./opportunity-detail.component.scss'],
})
export class OpportunityDetailComponent implements OnInit {
  private readonly pageApi = inject(CrmPageApi);
  trackById(index: number, item: any): any {
    return item?.id ?? index;
  }

  /** The deal's stage history, the server's (RecordHistories), read when the page opens and after a stage change. */
  stageHistory: StageHistoryEntry[] = [];
  stageHistoryLoading = false;
  /** Why the stage history could not be read. */
  stageHistoryError = '';
  private stageHistorySub?: Subscription;

  contactRoles: OpportunityContactRole[] = [];
  /** The account's contacts: who Email reaches and who a contact role can be given to. */
  accountContacts: AccountContactOption[] = [];
  /** The account's own email address. */
  accountEmail = '';
  /** Accounts to pick from when editing a server opportunity. */
  accountOptions: { label: string; value: string }[] = [];
  /** The tenant's opportunity types, for editing a server opportunity. */
  serverTypeOptions: { label: string; value: string }[] = [{ label: '--None--', value: '' }];
  private opportunityTypesLookup: CrmLookupItem[] = [];
  private accountPeopleSub?: Subscription;
  showAddContactRoleModal = false;
  newContactRole: { contactId: string; role: string; isPrimary: boolean } = {
    contactId: '', role: '', isPrimary: false,
  };
  // ── Quotes ────────────────────────────────────────────────────────────────
  // Status, line items and PDFs are managed on the quote's own page (/crm/quotes/:id). This related list creates
  // quotes and starts their sync with this deal.
  private quoteService = inject(QuoteService);
  readonly quoteStatusStyle = quoteStatusStyle;
  quotes: Quote[] = [];
  private quotesSub?: Subscription;
  /** The deal's quotes are being read from the server, and why they could not be ('' when they were). */
  quotesLoading = false;
  quotesError = '';

  showCreateQuoteModal = false;
  creatingQuote = false;
  createQuoteSubmitted = false;
  createQuoteError = '';
  newQuote = { name: '', priceBookId: '', expirationDate: '' };

  showStartSyncConfirm = false;
  pendingSyncQuote: Quote | null = null;
  /** The quote's lines are being read for the Start Sync confirmation; Start Sync is on its way to the server. */
  syncPreviewLoading = false;
  startingSync = false;

  // ── Orders ────────────────────────────────────────────────────────────────
  // On a standalone CRM a won deal becomes an order here; activation and invoicing happen on the order's page.
  private orderService = inject(OrderService);
  private contactService = inject(ContactService);
  private contactRoleApi = inject(OpportunityContactRoleApiService);
  private confirmationService = inject(ConfirmationService);
  private accountLifecycle = inject(AccountLifecycleService);
  readonly orderStatusStyle = orderStatusStyle;
  /** The deal's orders as the server holds them, read when the deal opens and after an order is made here. */
  orders: Order[] = [];
  /** The orders are being read, and why they could not be ('' when they were). */
  ordersLoading = false;
  ordersError = '';
  private ordersSub?: Subscription;
  creatingOrder = false;
  /** The deal's products as the server holds them (OpportunityProducts), read when the deal opens and after each change. */
  lineItems: OpportunityLineItem[] = [];
  /** The products are being read, and why they could not be ('' when they were). */
  productsLoading = false;
  productsError = '';
  /** A change to the products is on its way to the server: its button waits for it. */
  savingProducts = false;
  private productsSub?: Subscription;
  private readonly dealProducts = inject(OpportunityProductApiService);
  availableEntries: CrmPricebookEntry[] = [];
  showAddProductModal = false;
  newLineItem: Partial<OpportunityLineItem> & { qty?: number; disc?: number } = {};
  currentCurrency = 'USD';
  pricebooks: CrmPricebook[] = [];
  get currentPricebookName(): string {
    if (!this.opp?.pricebookId) return '—';
    return this.pricebooks.find(pb => pb.id === this.opp!.pricebookId)?.name ?? '—';
  }

  // ── Campaign attribution ───────────────────────────────────────────────────
  // The deal's Primary Campaign Source is the server's (Opportunity.PrimaryCampaignId), saved with the edit;
  // its name is read from the campaigns.
  campaigns: any[] = [];

  get primaryCampaignOptions(): { label: string; value: string }[] {
    return this.campaigns.map((c: any) => ({ label: c.name, value: c.id }));
  }

  /** The Primary Campaign Source's name, from the campaigns: the deal names only its id. */
  get primaryCampaignName(): string {
    const id = this.opp?.primaryCampaignId;
    return id ? (this.campaigns.find((c: any) => c.id === id)?.name || id) : '';
  }

  opp: CrmOpportunity | null = null;
  oppId = '';
  isEditing = false;
  editForm: Partial<CrmOpportunity> = {};
  showGuidance = true;


  // شريط التقدّم (Path) — بيتضمن Closed Won كخطوة نهائية.
  // Closed Lost مش خطوة "تقدّم عادي"؛ بتتوصل بس من زرار "Close Lost" المخصص
  // عشان نضمن تطبيق قاعدة "سبب الخسارة إلزامي".
  stages = ['Qualify', 'Meet & Present', 'Propose', 'Negotiate', 'Closed Won'];

  stageToProb: Record<string, number> = {
    'Qualify': 20, 'Meet & Present': 40, 'Propose': 60,
    'Negotiate': 80, 'Closed Won': 100, 'Closed Lost': 0,
  };

  // دروب داون تعديل الـ Stage يدويًا (Edit mode) — بس المراحل المفتوحة.
  // الإغلاق (Won/Lost) بيحصل حصريًا من الأزرار المخصصة (Close Won / Close Lost)
  // عشان نضمن تطبيق probability=100% ورسالة التهنئة، أو سبب الخسارة الإلزامي.
  stageOptions = [
    { label: 'Qualify', value: 'Qualify' },
    { label: 'Meet & Present', value: 'Meet & Present' },
    { label: 'Propose', value: 'Propose' },
    { label: 'Negotiate', value: 'Negotiate' },
  ];

  leadSourceOptions = [
    { label: '--None--', value: '' },
    ...OPPORTUNITY_LEAD_SOURCES.map(s => ({ label: s, value: s as string })),
  ];
  priorityOptions = [
    { label: 'High', value: 'High' },
    { label: 'Normal', value: 'Normal' },
    { label: 'Low', value: 'Low' },
  ];
  typeOptions = [
    { label: '--None--', value: '' },
    { label: 'Existing Business', value: 'Existing Business' },
    { label: 'New Business', value: 'New Business' },
    { label: 'Renewal', value: 'Renewal' },
  ];

  forecastOptions = [
    { label: 'Pipeline', value: 'Pipeline' },
    { label: 'Best Case', value: 'Best Case' },
    { label: 'Commit', value: 'Commit' },
    { label: 'Closed', value: 'Closed' },
    { label: 'Omitted', value: 'Omitted' },
  ];

  /** Activities logged on this page. */
  activities: OppActivity[] = [];

  showDeleteDialog = false;

  /**
   * The header's ▾, as on every record page: Change Owner, Change Stage, — Delete. Edit and Close Won / Close
   * Lost stay as buttons. A closed deal's stage is changed by reopening it from the path.
   */
  /** What the user may do to opportunities (Update: Edit, Change Owner, Change Status; Delete), as on the list. Closed until read. */
  access: RecordAccess = NO_RECORD_ACCESS;

  get moreActions(): MenuItem[] {
    const closed = this.isWon() || this.isLost();
    const canUpdate = this.access.canUpdate;
    return crmRowMenu({
      records: 'opportunities',
      dangerClass: 'opp-menu-danger',
      changeOwner: { run: () => this.openOwnerDialog(), allowed: canUpdate },
      changeStatus: { label: 'Change Stage', run: () => { this.showStageDialog = true; }, allowed: canUpdate && !closed,
        hint: canUpdate ? 'A closed deal is reopened from its stage path.' : undefined },
      delete: { run: () => { this.showDeleteDialog = true; }, allowed: this.access.canDelete },
    });
  }

  // ── Change Stage (the header's ▾): the open stages, as the stage path moves them ──
  showStageDialog = false;
  readonly stageDialogOptions: BulkStatusOption[] = ['Qualify', 'Meet & Present', 'Propose', 'Negotiate'].map(s => ({ label: s, value: s }));
  get stageDialogNames(): Record<string, string> { return this.opp ? { [this.opp.id]: this.opp.name || 'This opportunity' } : {}; }
  /** The path's own move (moveToStage): it saves on the server, and puts the deal back with the reason if refused. */
  readonly applyStageFromDialog = (_id: string, stage: string): Observable<unknown> => {
    this.moveToStage(stage);
    return of(true);
  };
  showCloseWonDialog = false;

  /** Change Owner: the same dialog on every page (CrmChangeOwnerDialog). */
  showOwnerDialog = false;
  ownerTargets: OwnedRecord[] = [];
  openOwnerDialog(): void {
    if (!this.opp) { return; }
    this.ownerTargets = [{ id: this.opp.id, name: this.opp.name || 'This opportunity', ownerId: this.opp.ownerId || null }];
    this.showOwnerDialog = true;
  }

  /** The new owner shows at once; the deal's open tasks moved with it on the server. */
  onOwnerChanged(result: OwnerChangeResult): void {
    if (!this.opp || !result.changed.includes(this.opp.id)) { return; }
    this.opp = { ...this.opp, ownerId: result.owner.id, ownerAlias: result.owner.name };
  }
  showCloseLostDialog = false;
  isOpeningOutlook = false;
  isOpeningEmail = false;



  lostReason = '';
  // ── Choose Price Book (outside the edit form) ─────────────────────────────
  showChoosePricebookModal = false;
  chosenPricebookId = '';
  /** Set when the choice would re-price or remove existing products and needs confirming. */
  showSwapPricebookWarning = false;
  /** What a pending switch keeps and removes, for the confirmation in either dialog. */
  pricebookSwitchPlan: PriceBookSwitchPlan<OpportunityLineItem> | null = null;
  /** Set when Add Products triggered the picker, so it can reopen once one is chosen. */
  private addProductsAfterChoosing = false;
  private priceBookService = inject(PriceBookService);
  private readonly catalog = inject(CatalogService);

  get activePricebooks(): CrmPricebook[] {
    return this.pricebooks.filter(pb => pb.isActive);
  }

  get currentPricebook(): CrmPricebook | undefined {
    return this.pricebooks.find(pb => pb.id === this.opp?.pricebookId);
  }

  /** Standard for the one Standard Price Book, Custom for every other. */
  pricebookKind(pb: CrmPricebook | undefined): string {
    return pb?.isStandard ? 'Standard' : 'Custom';
  }

  pricebookCurrency(id: string | undefined): string {
    return this.pricebooks.find(pb => pb.id === id)?.currency || 'USD';
  }

  /** What a price book switch does, in the words both confirmation dialogs show. */
  switchPlanSummary(plan: PriceBookSwitchPlan, toPriceBookId: string | undefined): string[] {
    const products = (n: number) => `${n} product${n === 1 ? '' : 's'}`;
    const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
    const lines: string[] = [];
    if (plan.kept.length) {
      lines.push(`${products(plan.kept.length)} the new book also sells will be re-priced at its list prices, keeping quantity and discount.`);
    }
    if (plan.removed.length) {
      lines.push(`${products(plan.removed.length)} it does not sell will be removed: ${plan.removed.map(r => r.productName).join(', ')}.`);
    }
    lines.push(`Amount: ${money(plan.amountBefore)} ${this.currentCurrency} → ${money(plan.amountAfter)} `
      + `${this.pricebookCurrency(toPriceBookId)}. Do you wish to continue?`);
    return lines;
  }

  openChoosePricebook(fromAddProducts = false): void {
    this.addProductsAfterChoosing = fromAddProducts;
    // A deal without a book starts on the Standard Price Book, which prices every product.
    this.chosenPricebookId = this.opp?.pricebookId || this.activePricebooks.find(pb => pb.isStandard)?.id || '';
    this.showSwapPricebookWarning = false;
    this.pricebookSwitchPlan = null;
    this.showChoosePricebookModal = true;
  }

  /**
   * Swapping the book re-evaluates every product, since each line points at an entry of the
   * old book: products the new book sells move to its prices, the rest are removed. Warn
   * with exactly what will happen before doing it, never silently.
   */
  confirmPricebookChoice(): void {
    if (!this.opp || !this.chosenPricebookId) { return; }
    const changing = this.chosenPricebookId !== this.opp.pricebookId;
    if (changing && this.lineItems.length > 0 && !this.showSwapPricebookWarning) {
      this.planSwitch(this.opp.id, this.chosenPricebookId);
      this.showSwapPricebookWarning = true;
      return;
    }
    // The plan is still being read: confirming waits for it.
    if (changing && this.lineItems.length > 0 && this.planningSwitch) { return; }
    this.applyPricebookChoice();
  }

  /** The new book's prices for the deal's products are being read, for the switch plan; why they could not be. */
  planningSwitch = false;
  planError = '';
  /** The book the plan in pricebookSwitchPlan was worked out for. */
  private pricebookSwitchPlanFor = '';

  /** Works out what a switch would do (the deal's products in the new book, read from the server), for the dialogs. */
  private planSwitch(opportunityId: string, toPriceBookId: string): void {
    this.pricebookSwitchPlan = null;
    this.pricebookSwitchPlanFor = '';
    this.planError = '';
    this.planningSwitch = true;
    this.priceBookService.planOpportunitySwitch(opportunityId, toPriceBookId)
      .pipe(finalize(() => { this.planningSwitch = false; }))
      .subscribe({
        next: plan => { this.pricebookSwitchPlan = plan; this.pricebookSwitchPlanFor = toPriceBookId; },
        error: err => { this.planError = catalogErrorText(err); },
      });
  }

  private applyPricebookChoice(): void {
    if (!this.opp) { return; }
    if (this.isRealOpp && this.chosenPricebookId !== this.opp.pricebookId) {
      if (this.savingPricebook) { return; }
      // The server keeps the deal's price book (and checks it is active) before its products move to it.
      this.savingPricebook = true;
      this.opportunitiesService.edit(this.opp.id, { priceBookId: this.chosenPricebookId }).subscribe({
        next: () => { this.savingPricebook = false; this.applyPricebookChoiceHere(); },
        error: (err: any) => {
          this.savingPricebook = false;
          this.messageService.add({ severity: 'error', summary: 'Price Book not set',
            detail: extractApiErrorMessage(err, 'The server did not save the price book.'), life: 6000 });
        },
      });
      return;
    }
    this.applyPricebookChoiceHere();
  }

  /** The price book is being saved on the server: Choose Price Book waits for it. */
  savingPricebook = false;

  /** The chosen price book on the page, its products moved to it (once the new prices are read). */
  private applyPricebookChoiceHere(): void {
    if (!this.opp) { return; }
    const opp = this.opp;
    const toPriceBookId = this.chosenPricebookId;
    const switch$: Observable<PriceBookSwitchPlan | null> = toPriceBookId !== opp.pricebookId
      ? this.switchPriceBook(opp.id, toPriceBookId)
      : of(null);
    this.savingPricebook = true;
    switch$.pipe(finalize(() => { this.savingPricebook = false; })).subscribe({
      next: plan => {
        this.opp = { ...opp, pricebookId: toPriceBookId };

        this.showChoosePricebookModal = false;
        this.showSwapPricebookWarning = false;
        this.pricebookSwitchPlan = null;
        // The products as the server moved them, its amount rolled up from them, and the synced quote following them.
        if (plan) { this.afterProductsChanged(); } else { this.loadLineItems(); }

        this.messageService.add({
          severity: 'success', summary: 'Price Book set',
          detail: `${this.currentPricebookName} is now the price book for this opportunity.${this.describeSwitch(plan)}`,
          life: 5000,
        });

        if (this.addProductsAfterChoosing) {
          this.addProductsAfterChoosing = false;
          this.openAddProducts();
        }
      },
      error: err => {
        this.messageService.add({ severity: 'error', summary: 'Products not moved',
          detail: `The products could not be moved to the new price book: ${catalogErrorText(err)}`, life: 6000 });
        // Some may have moved before the server refused: the page shows what it holds now.
        this.afterProductsChanged();
      },
    });
  }

  cancelPricebookChoice(): void {
    this.showChoosePricebookModal = false;
    this.showSwapPricebookWarning = false;
    this.pricebookSwitchPlan = null;
    this.addProductsAfterChoosing = false;
  }

  /**
   * Moves this deal's products to another price book on the server, from either the picker or the edit form
   * (the book itself is saved with the deal). The quote syncing with the deal follows the re-priced products
   * afterwards (afterProductsChanged): a CRM quote is priced from its deal's book.
   */
  private switchPriceBook(opportunityId: string, toPriceBookId: string): Observable<PriceBookSwitchPlan<OpportunityLineItem>> {
    // The plan the confirmation showed, when it was for this book; else it is read now.
    const plan$ = this.pricebookSwitchPlan && this.pricebookSwitchPlanFor === toPriceBookId
      ? of(this.pricebookSwitchPlan)
      : this.priceBookService.planOpportunitySwitch(opportunityId, toPriceBookId);
    return plan$.pipe(switchMap(plan => this.priceBookService.applyOpportunitySwitch(opportunityId, plan).pipe(map(() => plan))));
  }

  private describeSwitch(plan: PriceBookSwitchPlan | null): string {
    if (!plan) return '';
    const products = (n: number) => `${n} product${n === 1 ? '' : 's'}`;
    return (plan.kept.length ? ` ${products(plan.kept.length)} re-priced from it.` : '')
      + (plan.removed.length
        ? ` ${products(plan.removed.length)} it does not sell ${plan.removed.length === 1 ? 'was' : 'were'} removed.`
        : '');
  }

  /**
   * Products cannot be picked before a price book is, since the selector lists that
   * book's entries. Rather than leaving the button dead, open the picker first.
   */
  openAddProducts(): void {
    if (!this.opp?.pricebookId) {
      this.openChoosePricebook(true);
      return;
    }
    // The price book's products are read from the server every time the dialog opens — see refreshAvailableEntries().
    this.productSearch = '';
    this.refreshAvailableEntries();
    this.showAddProductModal = true;
  }

  // ── Edit Products (inline quantity / sales price / discount) ──────────────
  editingProducts = false;
  productDrafts: Record<string, { quantity: number | null; unitPrice: number | null; discount?: number | null }> = {};

  startEditProducts(): void {
    this.productDrafts = {};
    this.lineItems.forEach(i => {
      this.productDrafts[i.id] = { quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount || 0 };
    });
    this.editingProducts = true;
  }

  cancelEditProducts(): void {
    this.editingProducts = false;
    this.productDrafts = {};
  }

  /** A row as it would be saved. A draft without a discount keeps the line's own. */
  private draftValues(item: OpportunityLineItem): { quantity: unknown; unitPrice: unknown; discount: unknown } {
    const d = this.productDrafts[item.id];
    return d
      ? { quantity: d.quantity, unitPrice: d.unitPrice, discount: d.discount ?? item.discount ?? 0 }
      : { quantity: item.quantity, unitPrice: item.unitPrice, discount: item.discount || 0 };
  }

  /** Why a row cannot be saved, or null — the same rule a quote line is held to. */
  draftRowError(id: string): string | null {
    const item = this.lineItems.find(i => i.id === id);
    return item ? validateLineItem(this.draftValues(item)) : null;
  }

  isDraftRowValid(id: string): boolean {
    return !this.draftRowError(id);
  }

  get canSaveProducts(): boolean {
    return this.lineItems.every(i => this.isDraftRowValid(i.id));
  }

  /** What a row would total once saved, or null while it is invalid. */
  draftLineTotal(item: OpportunityLineItem): number | null {
    const v = this.draftValues(item);
    return validateLineItem(v) ? null : lineTotal(Number(v.quantity), Number(v.unitPrice), Number(v.discount) || 0);
  }

  /** Live total while editing, so the deal value updates as the user types. An invalid row counts as saved. */
  get draftTotal(): number {
    return rollupAmount(this.lineItems.map(i => ({ totalPrice: this.draftLineTotal(i) ?? i.totalPrice })));
  }

  /** Saves the changed rows on the server, one at a time (each re-rolls the deal's amount there), then reads them back. */
  saveEditProducts(): void {
    if (!this.opp || !this.canSaveProducts || this.savingProducts) { return; }
    const changed = this.lineItems
      .map(i => ({ line: i, v: this.draftValues(i) }))
      .filter(({ line, v }) => Number(v.quantity) !== line.quantity || Number(v.unitPrice) !== line.unitPrice
        || (Number(v.discount) || 0) !== (line.discount || 0));
    if (!changed.length) { this.cancelEditProducts(); return; }
    const total = this.draftTotal;
    this.savingProducts = true;
    concat(...changed.map(({ line, v }) => this.dealProducts.update({
      ...line, quantity: Number(v.quantity), unitPrice: Number(v.unitPrice), discount: Number(v.discount) || 0,
    }))).pipe(toArray(), finalize(() => { this.savingProducts = false; })).subscribe({
      next: () => {
        this.editingProducts = false;
        this.productDrafts = {};
        this.afterProductsChanged();
        this.messageService.add({
          severity: 'success', summary: 'Products updated',
          detail: `Deal total is now ${this.getCurrencySymbol()}${total.toLocaleString()}.`,
          life: 4000,
        });
      },
      error: err => {
        this.messageService.add({ severity: 'error', summary: 'Products not saved', detail: catalogErrorText(err), life: 6000 });
        // Rows saved before the refusal stay saved: the list shows what the server holds.
        this.editingProducts = false;
        this.productDrafts = {};
        this.afterProductsChanged();
      },
    });
  }

  /** Stops the backend lookup for the same id starting twice. */
  private realOppLookupStarted = false;

  showChangePricebookConfirm = false;
  pendingUpdatedOpp: CrmOpportunity | null = null;
  private destroyRef = inject(DestroyRef);
  /** The same record reads the same on every page: told when the server changed one (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService);
  private emailLog = inject(EmailLogService);
  private recordTimeline = inject(RecordTimelineService);
  private campaignApi = inject(CampaignApiService);
  private activityChanges = inject(ActivityChangesService);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    public crmData: CrmDataService,
    private recordHistory: RecordHistoryService,
    private messageService: MessageService,
    private opportunitiesService: OpportnitiesService,
    private accountsService: AccountsService,
    private permissionService: PermissionService,
    private discountApprovalService: DiscountApprovalService,
    private location: Location,
  ) {
    const previous = this.router.getCurrentNavigation()?.previousNavigation;
    this.openedFrom = previous ? this.router.serializeUrl(previous.finalUrl ?? previous.extractedUrl) : null;
  }

  /** The page this deal was opened from in the app; null when opened directly (a pasted link, a reload). */
  private openedFrom: string | null;

  // --- Approval status flow (Draft / In Progress / Approved / Rejected) ---
  // Separate from the sales-pipeline "stage" above (Qualify/Negotiate/...): this is the
  // approval workflow, backed by the real OpportunityState lookup + ChangeOpportunityState
  // action. Working assumption on the exact state names (Draft/In Progress/Approved/
  // Rejected), pending confirmation of the tenant's actual OpportunityState records.
  readonly APPROVAL_STATES = ['Draft', 'Pending', 'Approved', 'Rejected'] as const;
  approvalState: string = 'Draft';
  canChangeApprovalState = false;
  /** An Approve / Reject / Reset waiting for the server: the buttons are locked meanwhile. */
  approvalSaving = false;
  /**
   * The tenant's OpportunityState rows. They carry `name` (Open, Pending Approval, Approved,
   * Rejected); matching on `description`, which they do not have, found no state, so Approve and
   * Reject changed only this page and a refresh showed Draft again.
   */
  private approvalStatesLookup: { id?: string; name?: string; description?: string; text?: string }[] = [];

  /** The page's approval label for a server status name: Open (not submitted) is Draft. */
  private approvalLabelForName(name: string | null | undefined): string | null {
    const key = (name || '').trim().toLowerCase();
    if (!key) { return null; }
    if (key === 'open' || key === 'draft' || key === 'not submitted') { return 'Draft'; }
    if (key.startsWith('pending') || key === 'in progress' || key === 'submitted') { return 'Pending'; }
    if (key.startsWith('approved')) { return 'Approved'; }
    if (key.startsWith('rejected')) { return 'Rejected'; }
    return null;
  }

  private stateName(s: { name?: string; description?: string; text?: string }): string {
    return s.name || s.description || s.text || '';
  }

  /**
   * The deal's approval label from the server's record: its status by name (OpportunityResponse's
   * opportunityState), else by id through the lookup; the fallback when it has neither.
   */
  private approvalLabelOf(dto: any, fallback: string): string {
    const byName = this.approvalLabelForName(typeof dto?.opportunityState === 'string' ? dto.opportunityState : dto?.opportunityState?.name);
    if (byName) { return byName; }
    const stateId = dto?.opportunityStateId ?? dto?.stateId ?? dto?.state?.id;
    const match = stateId ? this.approvalStatesLookup.find(s => s.id === stateId) : undefined;
    return (match && this.approvalLabelForName(this.stateName(match))) || fallback;
  }

  /** The tenant's status id for a page label (Draft → Open, ...), or undefined when it has none. */
  private resolveApprovalStateId(label: string): string | undefined {
    return this.approvalStatesLookup.find(s => s.id && this.approvalLabelForName(this.stateName(s)) === label)?.id;
  }

  // Mandatory deal fields gate for Approve/Reject. Deliberately scoped to fields that are
  // reliably populated for both mock and real-backed opportunities today (name, account,
  // expected close date) — "total value > 0" was dropped per business decision, since there
  // is no real amount/value field on the backend Opportunity record (line items are mock-only,
  // confirmed via swagger).
  hasMandatoryDealFields(): boolean {
    if (!this.opp) return false;
    return !!(this.opp.name?.trim() && (this.opp.accountId || this.opp.accountName?.trim()) && this.opp.closeDate);
  }

  /** Closed Won or Closed Lost: the approval status it closed with stays (the server refuses a change too). */
  isClosedDeal(): boolean { return this.isWon() || this.isLost(); }

  canApprove(): boolean {
    return !this.isClosedDeal() && this.approvalState !== 'Approved' && this.approvalState !== 'Rejected'
      && this.canChangeApprovalState && this.hasMandatoryDealFields();
  }

  // Approved -> Rejected is a direct, one-click transition (no Reset in between) —
  // the only state Reject is blocked from is Rejected itself (nothing to re-reject).
  canReject(): boolean {
    return !this.isClosedDeal() && this.approvalState !== 'Rejected'
      && this.canChangeApprovalState && this.hasMandatoryDealFields();
  }

  // Reset/Reopen is still the direct path back to Draft from either Approved or
  // Rejected — "Rejected can be open" is exactly this button, already one-click.
  canResetApprovalState(): boolean {
    return !this.isClosedDeal() && (this.approvalState === 'Approved' || this.approvalState === 'Rejected') && this.canChangeApprovalState;
  }

  approveOpportunity(): void {
    if (!this.canApprove()) return;
    this.syncApprovalStateToServer('Approved');
  }

  rejectOpportunity(): void {
    if (!this.canReject()) return;
    this.syncApprovalStateToServer('Rejected');
  }

  resetApprovalState(): void {
    if (!this.canResetApprovalState()) return;
    this.syncApprovalStateToServer('Draft');
  }

  /**
   * Server first (ChangeOpportunityState): the status shown changes only once the server has saved
   * it, so a refresh shows the same. A refusal, a failure, a deal not on the server or a tenant with
   * no such status changes nothing here and says why. It used to show the new status on this page
   * whenever the state was not found, which was always (see approvalStatesLookup).
   */
  private syncApprovalStateToServer(label: string): void {
    if (!this.opp || this.approvalSaving) return;
    const fail = (detail: string) =>
      this.messageService.add({ severity: 'error', summary: 'Approval status not changed', detail, life: 6000 });
    if (!this.isRealOpp || !GUID_PATTERN.test(this.opp.id)) {
      fail('This opportunity is not saved on the server yet, so its approval status cannot change.');
      return;
    }
    const stateId = this.resolveApprovalStateId(label);
    if (!stateId) {
      fail(`This tenant has no "${label === 'Draft' ? 'Open' : label}" approval status. Ask an administrator to add it.`);
      return;
    }
    this.approvalSaving = true;
    this.opportunitiesService.changeState({ id: this.opp.id, stateId }).subscribe({
      next: (res: any) => {
        this.approvalSaving = false;
        // What the server holds now (its answer names it), else the status it accepted.
        this.approvalState = this.approvalLabelOf(res?.data ?? res, label);
        const verb = label === 'Approved' ? 'approved' : label === 'Rejected' ? 'rejected' : 'reopened as Draft';
        this.messageService.add({ severity: 'success', summary: `Opportunity ${verb}`, detail: `Approval status: ${this.approvalState}.`, life: 3000 });
      },
      error: (err: any) => {
        this.approvalSaving = false;
        fail(extractApiErrorMessage(err, 'The server did not save the approval status.'));
      },
    });
  }

  // True once `opp` was read from the server (rather than handed over in the navigation state).
  // Its products, quotes and contact roles are the server's, read when it opens; edits and
  // deletes on it go through the real service.
  private isRealOpp = false;

  // Cached once a real opportunity is loaded — used to translate between the
  // local stage labels (Qualify, Meet & Present, ...) and the
  // tenant's actual OpportunityStages lookup records, since the backend only
  // knows stages by id, never by these labels.
  private stagesLookup: CrmLookupItem[] = [];

  // lookup/all carries the stage name in `text`; reading only `description` found no stage, so
  // every backend opportunity opened as Qualify and a stage change never reached the server.
  private resolveStageLabel(stageId: string | null | undefined, fallback: string): string {
    return stageForId(this.stagesLookup, stageId) || fallback;
  }

  private resolveStageId(label: string): string | undefined {
    return findStageId(this.stagesLookup, label);
  }

  // The pipeline stage is the record's opportunityStageId, saved through an update. It is
  // not ChangeOpportunityState: that endpoint's stateId is the approval-state lookup
  // (OpportunityState), so a stage id sent there changed nothing or the wrong thing.
  // Undefined when the local label matches none of the tenant's stages — the update then
  // leaves the server's stage as it is rather than guessing.
  private stageIdFor(label: string): string | undefined {
    return this.isRealOpp ? this.resolveStageId(label) : undefined;
  }

  private syncStageToServer(oppId: string, label: string, previous: CrmOpportunity): void {
    if (!this.isRealOpp) return;
    const opportunityStageId = this.stageIdFor(label);
    if (!opportunityStageId) { this.warnStageNotOnServer(label); return; }
    // The stage's probability goes with it: the server kept the old one, and its forecast with it.
    this.opportunitiesService.edit(oppId, { opportunityStageId, probability: this.opp?.probability }).subscribe({
      // The server recorded the change in the deal's history.
      next: () => this.loadStageHistory(),
      error: (err: any) => this.undoRefused(previous, 'Stage not changed', err, 'The server did not save the stage.'),
    });
  }

  /**
   * The page shows a change at once; when the server refuses it, the deal goes back to what it
   * was, and the toast gives the server's reason.
   */
  private undoRefused(previous: CrmOpportunity, summary: string, err: any, fallback: string): void {
    if (this.opp?.id === previous.id) { this.opp = { ...previous }; }
    this.loadStageHistory();
    this.messageService.add({ severity: 'error', summary, detail: extractApiErrorMessage(err, fallback), life: 6000 });
  }

  // Closing (won or lost) moves the stage and records when/why it closed, in one update:
  // each update merges into the server's record, so two concurrent ones would each start
  // from the same copy and the second would undo the first. closedLostCase holds the lost
  // reason and is cleared for a win.
  private syncCloseToServer(oppId: string, stage: string, previous: CrmOpportunity, closedLostCase?: string): void {
    if (!this.isRealOpp) return;
    const opportunityStageId = this.stageIdFor(stage);
    if (!opportunityStageId) { this.warnStageNotOnServer(stage); }
    this.opportunitiesService.edit(oppId, {
      opportunityStageId,
      probability: stage === 'Closed Won' ? 100 : 0,
      closedDate: toLocalDateString(new Date()),
      closedLostCase: closedLostCase || '',
    }).subscribe({
      next: () => this.loadStageHistory(),
      error: (err: any) => this.undoRefused(previous, 'Not closed', err, 'The server did not save the close.'),
    });
  }

  ngOnInit(): void {
    loadRecordAccess(this.permissionService, CRM_PERMISSIONS.OPPORTUNITIES).then(a => this.access = a);
    // Changed on another page or tab: the deal itself, its account (the name shown), or a contact
    // playing a role on it. Read again unless the deal is being edited here.
    this.recordChanges.watch(['Opportunitys', 'Accounts', 'Contacts']).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(changes => {
      if (!this.opp || !this.isRealOpp || this.isEditing) { return; }
      const roleContact = (this.serverContactRoles || []).some(r => touches(changes, 'Contacts', r.contactId));
      if (touches(changes, 'Opportunitys', this.opp.id) || touches(changes, 'Accounts', this.opp.accountId) || roleContact) {
        this.reloadOpportunity();
      }
    });
    // An activity saved on any page is read back here.
    this.activityChanges.refresh$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.opp?.id) { this.loadActivities(true); }
    });
    this.permissionService.hasPermission(CRM_PERMISSIONS.OPPORTUNITIES.CHANGE_OPPORTUNITY_STATE).then(has => {
      this.canChangeApprovalState = !!has;
    });

    const stateOpp = history.state?.opp as CrmOpportunity | undefined;
    this.route.paramMap.pipe(
      switchMap(params => {
        const nextId = params.get('id') ?? '';
        if (nextId !== this.oppId) {
          this.opp = null;
          this.realOppLookupStarted = false;
          // Or the next deal shows this one's quotes and orders until its own are read.
          this.quotes = [];
          this.orders = [];
        }
        this.oppId = nextId;
        return of(stateOpp && stateOpp.id === this.oppId ? stateOpp : undefined);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(found => {
      if (found) {
        const firstLoad = !this.opp;
        this.opp = { ...found };
        if (firstLoad) { this.afterOppLoaded(); }
        return;
      }
      // The deal is the server's: read it from there. Guarded so the same id cannot start a
      // second identical lookup, or repeat its error toast.
      if (this.realOppLookupStarted) { return; }
      this.realOppLookupStarted = true;
      this.opportunitiesService.getById(this.oppId).subscribe({
        next: (dto: any) => {
          if (!dto) return;
          this.isRealOpp = true;
          forkJoin({
            stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([]))),
            states: this.opportunitiesService.getOpportunityStatesLookup().pipe(catchError(() => of([]))),
            types: this.opportunitiesService.getOpportunityTypesLookup().pipe(catchError(() => of([]))),
          }).subscribe(({ stages, states, types }) => {
            this.stagesLookup = stages;
            this.approvalStatesLookup = states;
            this.setOpportunityTypes(types);
            this.loadRealOppAccountAndFinish(dto);
          });
        },
        error: (err: any) => {
          this.messageService.add({ severity: 'error', summary: 'Opportunity not loaded', detail: extractApiErrorMessage(err, 'Opportunity not found.'), life: 6000 });
        }
      });
    });
    // The price books for the pickers, the deal's book name and its currency: read from the server when the page opens.
    this.loadPricebooks();
    // The campaigns, read from the server when the page opens, to name the Primary Campaign Source (the deal names only its id).
    this.campaignApi.listCampaigns().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => { this.campaigns = list; },
      error: () => { this.campaigns = []; },
    });
  }

  /**
   * The account's name. Account lookups carry it in `text`; an account the lookup does not list
   * yet (created a moment ago) is read on its own.
   */
  private accountNameFor(accountId: string | undefined): Observable<string> {
    if (!accountId) { return of(''); }
    // The one account, by its id (not every account).
    return this.accountsService.getById(accountId).pipe(
      map((a: any) => a?.name || a?.description || a?.code || ''),
      catchError(() => of('')),
    );
  }

  private loadRealOppAccountAndFinish(dto: any): void {
    this.accountNameFor(dto.accountId).subscribe(accountName => {
      const stage = this.resolveStageLabel(dto.opportunityStageId, 'Qualify');
      const fromServer: CrmOpportunity = {
        id: dto.id,
        name: dto.description || '',
        accountName,
        stage,
        closeDate: dto.expectedCloseDate || '',
        ownerAlias: userDisplayName(userIdOf(dto.assignTo)),
        ownerId: typeof dto.assignTo === 'object' ? (dto.assignTo?.id || '') : (dto.assignTo || ''),
        // The deal's Primary Campaign Source (Opportunity.PrimaryCampaignId); its name is read from the campaigns.
        ...(dto.primaryCampaignId ? { primaryCampaignId: dto.primaryCampaignId } : {}),
        createdBy: userDisplayName(userIdOf(dto.createdBy ?? dto.creatorId)),
        // The server rolls it up from the deal's products.
        amount: dto.amount,
        ...(dto.currencyCode ? { currencyCode: dto.currencyCode } : {}),
        // The server's probability; a deal without one shows its stage's.
        probability: typeof dto.probability === 'number' ? dto.probability : (this.stageToProb[stage] ?? 0),
        lostReason: dto.closedLostCase || undefined,
        description: dto.note,
        // The server sends createdAt. A deal without one shows a dash, never the moment the page was opened.
        createdDate: parseServerTimestamp(dto.createdAt),
        accountId: dto.accountId,
        opportunityTypeId: dto.opportunityTypeId || undefined,
        type: this.typeLabel(dto.opportunityTypeId),
        // Kept by the server now (OpportunityResponse LeadSource, PriceBookId).
        ...(dto.leadSource ? { leadSource: dto.leadSource } : {}),
        ...(dto.priceBookId ? { pricebookId: dto.priceBookId } : {}),
      };
      // Every field is the server's: nothing of the deal is kept on this device.
      this.opp = fromServer;
      // The deal's contact roles, read with it (GetById returns them); else read on their own (afterOppLoaded).
      this.rolesCameWithDeal = Array.isArray(dto.contactRoles);
      this.serverContactRoles = (Array.isArray(dto.contactRoles) ? dto.contactRoles : [])
        .filter((r: any) => r?.contactId)
        .map((r: any): OpportunityContactRole => ({
          id: r.id, opportunityId: dto.id, contactId: r.contactId, contactName: r.contactName || 'Contact',
          role: r.role || '', isPrimary: !!r.isPrimary,
        }));
      // The approval status the server saved: OpportunityResponse names it (opportunityState) and
      // carries no id. Read by id only, it was never found, so every refresh showed Draft.
      this.approvalState = this.approvalLabelOf(dto, 'Draft');
      this.afterOppLoaded();
    });
  }

  /** Shows the deal as the server now holds it, with what it brings along (account name, roles). */
  private reloadOpportunity(): void {
    const id = this.opp?.id;
    if (!id || !GUID_PATTERN.test(id)) { return; }
    this.opportunitiesService.getById(id).subscribe({
      next: (dto: any) => { if (dto && this.opp?.id === id && !this.isEditing) { this.loadRealOppAccountAndFinish(dto); } },
      error: () => { /* what is shown stays */ },
    });
  }

  private afterOppLoaded(): void {
    // Opened with Edit from the Opportunities list (?edit=1): the edit form opens once, then the address drops it.
    if (this.route.snapshot.queryParamMap.get('edit') === '1') {
      this.startEdit();
      this.router.navigate([], { relativeTo: this.route, replaceUrl: true, queryParams: { edit: null }, queryParamsHandling: 'merge' });
    }
    this.loadLineItems();
    this.loadStageHistory();
    this.loadContactRoles();
    this.loadActivities();
    this.loadQuotes();
    this.loadOrders();
    this.loadCases();
    this.loadDiscountApprovals();
    // A server that does not return the roles with the deal: they are read on their own (OpportunityContactRoles GetAll).
    if (this.isRealOpp && !this.rolesCameWithDeal) { this.reloadServerContactRoles(); }
  }

  /** Whether the deal's contact roles came with it from the server (OpportunityResponse.ContactRoles). */
  private rolesCameWithDeal = false;

  getStageIndex(s: string): number { return this.stages.indexOf(s); }
  getCurrentIdx(): number {
    const idx = this.opp ? this.getStageIndex(this.opp.stage) : -1;
    return idx === -1 ? 0 : idx;
  }
  isWon(): boolean { return this.opp?.stage === 'Closed Won'; }
  isLost(): boolean { return this.opp?.stage === 'Closed Lost'; }

  get currentGuidance() {
    const stage = this.opp?.stage ?? '';
    return STAGE_GUIDANCE[stage] ?? null;
  }
  /**
   * Reads the deal's products from the server (OpportunityProducts of this deal only), with a loader. A deal of this
   * store's own list is not on the server, so it has none. A failure says why; no older copy is shown.
   */
  loadLineItems(): void {
    const opp = this.opp;
    if (!opp) return;
    this.currentCurrency = this.currentPricebook?.currency ?? 'USD';
    if (!opp.pricebookId) { this.availableEntries = []; }
    this.productsSub?.unsubscribe();
    this.productsError = '';
    if (!GUID_PATTERN.test(opp.id)) { this.lineItems = []; this.productsLoading = false; return; }
    const id = opp.id;
    this.productsLoading = true;
    this.productsSub = this.dealProducts.list(id).pipe(finalize(() => { this.productsLoading = false; })).subscribe({
      next: items => { if (this.opp?.id === id) { this.lineItems = items; } },
      error: err => {
        if (this.opp?.id !== id) { return; }
        this.lineItems = [];
        this.productsError = catalogErrorText(err);
      },
    });
  }

  /**
   * After the deal's products changed on the server: they are read again, the deal's amount with them (the server
   * rolls it up), the discount approvals a high discount raised, and the quote syncing with the deal follows them.
   */
  private afterProductsChanged(): void {
    const opp = this.opp;
    if (!opp || !GUID_PATTERN.test(opp.id)) { this.loadLineItems(); return; }
    const id = opp.id;
    this.productsSub?.unsubscribe();
    this.productsError = '';
    this.productsLoading = true;
    this.productsSub = this.dealProducts.list(id).pipe(finalize(() => { this.productsLoading = false; })).subscribe({
      next: items => {
        if (this.opp?.id !== id) { return; }
        this.lineItems = items;
        this.followSyncedQuote(items);
      },
      error: err => {
        if (this.opp?.id !== id) { return; }
        this.lineItems = [];
        this.productsError = catalogErrorText(err);
      },
    });
    this.refreshAmount();
    this.loadDiscountApprovals();
  }

  /** The deal's amount, and what it is in, as the server worked them out from its products. */
  private refreshAmount(): void {
    const id = this.opp?.id;
    if (!id || !this.isRealOpp) { return; }
    this.opportunitiesService.getById(id).subscribe({
      next: (dto: any) => {
        if (dto && this.opp?.id === id) {
          this.opp = { ...this.opp, amount: dto.amount ?? this.opp.amount, currencyCode: dto.currencyCode || undefined };
        }
      },
      error: () => { /* the products show; the amount is read again with the deal */ },
    });
  }

  /** A deal of this store's own list is not on the server: its products, quotes and roles cannot be saved there. */
  private onServerOrSay(summary: string): boolean {
    if (this.opp && GUID_PATTERN.test(this.opp.id)) { return true; }
    this.messageService.add({ severity: 'warn', summary, life: 6000,
      detail: 'This opportunity is not on the CRM server, so this cannot be saved.' });
    return false;
  }

  /** The price books are being read for the pickers, and why they could not be ('' when they were). */
  pricebooksLoading = false;
  pricebooksError = '';

  /** Reads the price books from the server (a tenant has a handful): the pickers, and the deal's book name and currency. */
  loadPricebooks(): void {
    this.pricebooksLoading = true;
    this.pricebooksError = '';
    this.catalog.pricebooks().pipe(finalize(() => { this.pricebooksLoading = false; }), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => {
        this.pricebooks = list;
        this.currentCurrency = this.currentPricebook?.currency ?? 'USD';
      },
      error: err => {
        this.pricebooks = [];
        this.pricebooksError = catalogErrorText(err);
      },
    });
  }

  /** What the Add Product search asks for; the server is asked again once typing pauses. */
  productSearch = '';
  /** How many of the book's active products match the search on the server. */
  availableTotal = 0;
  private readonly productSearchChanges = new Subject<void>();
  private readonly productSearchSub = this.productSearchChanges.pipe(debounceTime(300), takeUntilDestroyed())
    .subscribe(() => this.refreshAvailableEntries());
  private entriesSub?: Subscription;

  onProductSearch(): void {
    this.productSearchChanges.next();
  }

  /** Typing in the Add Product picker: the list narrows at once, and the server is searched once typing pauses. */
  onProductFilter(filter: string | null | undefined): void {
    const search = filter ?? '';
    if (search === this.productSearch) { return; }
    this.productSearch = search;
    this.onProductSearch();
  }

  /**
   * The product picked in Add Product. It stays in the picker's options while another search runs, so the picker
   * keeps showing it until another one is picked or it is cleared.
   */
  private selectedEntry: CrmPricebookEntry | null = null;
  private productOptionsCache: { entries: CrmPricebookEntry[]; picked: CrmPricebookEntry | null; list: CrmPricebookEntry[] } | null = null;

  /** The Add Product picker's options: the server's page for the search, and the picked product if it is not on it. */
  get productOptions(): CrmPricebookEntry[] {
    const picked = this.selectedEntry && this.selectedEntry.id === this.newLineItem.pricebookEntryId ? this.selectedEntry : null;
    const cache = this.productOptionsCache;
    if (cache && cache.entries === this.availableEntries && cache.picked === picked) { return cache.list; }
    const list = picked && !this.availableEntries.some(e => e.id === picked.id) ? [picked, ...this.availableEntries] : this.availableEntries;
    this.productOptionsCache = { entries: this.availableEntries, picked, list };
    return list;
  }

  /** The picked product, for the summary under the picker; null until one is picked. */
  get pickedEntry(): CrmPricebookEntry | null {
    return this.productOptions.find(e => e.id === this.newLineItem.pricebookEntryId) ?? null;
  }

  /** The deal already has a line of this product: the picker says so (a second line is still allowed). */
  isOnDeal(entry: CrmPricebookEntry): boolean {
    return this.lineItems.some(l => l.pricebookEntryId === entry.id);
  }

  /** The picker's clear (×): no product, and no price taken from it. */
  clearProductSelection(): void {
    this.selectedEntry = null;
    this.newLineItem = {
      ...this.newLineItem, pricebookEntryId: '', productId: undefined, productName: undefined, productCode: undefined, unitPrice: undefined,
    };
  }

  /**
   * Reads one page of what the deal's price book sells (its active entries whose product is active), searched by
   * product name or code, every time Add Product opens or the search changes: a product priced since the page
   * opened is there, and a book of thousands is never read whole.
   */
  refreshAvailableEntries(): void {
    this.entriesSub?.unsubscribe();
    this.entriesError = '';
    if (!this.opp?.pricebookId) { this.availableEntries = []; this.availableTotal = 0; this.entriesLoading = false; return; }
    const pricebookId = this.opp.pricebookId;
    const search = this.productSearch.trim();
    this.entriesLoading = true;
    this.entriesSub = this.catalog.sellableEntriesPage(pricebookId, 1, ADD_PRODUCT_PAGE, search).pipe(
      finalize(() => { this.entriesLoading = false; }),
    ).subscribe({
      next: page => {
        if (this.opp?.pricebookId !== pricebookId) { return; }
        this.availableEntries = page.items;
        this.availableTotal = page.total;
        // A search keeps the picked product; another price book's product is not this deal's to add.
        if (this.selectedEntry?.pricebookId && this.selectedEntry.pricebookId !== pricebookId) { this.clearProductSelection(); }
        this.loadStandardBookOffer(pricebookId, search, page.items.length);
      },
      error: err => {
        this.availableEntries = [];
        this.availableTotal = 0;
        this.entriesError = catalogErrorText(err);
      },
    });
  }

  /** An empty custom book offers the Standard Price Book instead, saying how many active products it lists. */
  private loadStandardBookOffer(pricebookId: string, search: string, found: number): void {
    const standard = this.activePricebooks.find(pb => pb.isStandard);
    this.standardBookOffer = null;
    if (!standard || standard.id === pricebookId || search || found) { return; }
    this.catalog.entryCount(standard.id, { filters: { IsActive: 'true' } }).subscribe({
      next: count => {
        if (this.opp?.pricebookId === pricebookId) { this.standardBookOffer = { id: standard.id, name: standard.name, count }; }
      },
      error: () => { this.standardBookOffer = null; },
    });
  }

  /**
   * The Standard Price Book, when the deal is on another book, and how many products it sells: an empty
   * custom book then offers the switch rather than a dead end.
   */
  standardBookOffer: { id: string; name: string; count: number } | null = null;

  /** From an empty Add Product: Choose Price Book on the Standard Price Book, then back to Add Product. */
  useStandardBookFromEmpty(): void {
    if (!this.standardBookOffer) { return; }
    const standardId = this.standardBookOffer.id;
    this.showAddProductModal = false;
    this.openChoosePricebook(true);
    this.chosenPricebookId = standardId;
  }

  /** Why the price book's products could not be read; '' when they were. Add Product then offers nothing. */
  entriesError = '';

  /** The price book's products are being read. */
  entriesLoading = false;

  /** True once the current price book has been read, unsearched, and it has no sellable entries. */
  get noActiveProductsInPriceBook(): boolean {
    return !!this.opp?.pricebookId && !this.entriesLoading && !this.entriesError && !this.productSearch.trim()
      && this.availableEntries.length === 0;
  }
  /** Reads the stage history from the server: a loader while it waits, the server's reason with Try again. */
  loadStageHistory(): void {
    this.stageHistorySub?.unsubscribe();
    this.stageHistory = [];
    this.stageHistoryError = '';
    this.stageHistoryLoading = false;
    if (!this.opp || !this.isRealOpp) { return; }
    const id = this.opp.id;
    this.stageHistoryLoading = true;
    this.stageHistorySub = this.recordHistory.forRecord('Opportunity', id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: server => {
        if (this.opp?.id !== id) { return; }
        this.stageHistoryLoading = false;
        this.stageHistory = stageHistoryFromServer(id, server);
      },
      error: err => {
        if (this.opp?.id !== id) { return; }
        this.stageHistoryLoading = false;
        this.stageHistoryError = catalogErrorText(err);
      },
    });
  }
  // ── Discount approvals ─────────────────────────────────────────────────────
  // The CRM service raises a request when a product is saved with a discount above the
  // threshold, and puts the deal's approval state on hold until a manager decides it.

  readonly discountThreshold = DISCOUNT_APPROVAL_THRESHOLD;
  /** Null until the gateway answers (or for a deal the server does not hold): the section stays hidden. */
  discountApprovals: DiscountApprovalRequest[] | null = null;
  /** The request being approved or rejected, while the comments dialog is open. */
  pendingDecision: { request: DiscountApprovalRequest; approve: boolean } | null = null;
  decisionComments = '';
  decidingApproval = false;

  get pendingDiscountApprovals(): number {
    return (this.discountApprovals ?? []).filter(a => a.status === 'Pending').length;
  }

  /** A line whose discount the server will send for approval when it is saved. */
  /** The product a request is for, by its deal line; '' for an older request, kept per deal, or a removed line. */
  approvalProductName(request: DiscountApprovalRequest): string {
    if (!request.opportunityProductId) { return ''; }
    const line = this.lineItems.find(l => l.id.toLowerCase() === request.opportunityProductId.toLowerCase());
    return line ? (line.productName || line.productCode || '') : '';
  }

  needsDiscountApproval(item: { discount?: number | null }): boolean {
    return (Number(item.discount) || 0) > DISCOUNT_APPROVAL_THRESHOLD;
  }

  loadDiscountApprovals(): void {
    const oppId = this.opp?.id;
    if (!oppId || !GUID_PATTERN.test(oppId)) { this.discountApprovals = null; return; }
    this.discountApprovalService.forOpportunity(oppId).subscribe({
      next: list => {
        if (this.opp?.id !== oppId) { return; }
        this.discountApprovals = list
          ? [...list].sort((a, b) => (a.status === 'Pending' ? 0 : 1) - (b.status === 'Pending' ? 0 : 1))
          : null;
      },
      error: () => { this.discountApprovals = null; },
    });
  }

  openDecision(request: DiscountApprovalRequest, approve: boolean): void {
    this.pendingDecision = { request, approve };
    this.decisionComments = '';
  }

  confirmDecision(): void {
    const decision = this.pendingDecision;
    if (!decision || this.decidingApproval) { return; }
    if (!decision.approve && !this.decisionComments.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Reason required', detail: 'Say why the discount is rejected.' });
      return;
    }
    this.decidingApproval = true;
    this.discountApprovalService.decide(decision.request.id, decision.approve, this.decisionComments.trim())
      .subscribe({
        next: () => {
          this.decidingApproval = false;
          this.pendingDecision = null;
          this.messageService.add({
            severity: decision.approve ? 'success' : 'info',
            summary: decision.approve ? 'Discount approved' : 'Discount rejected',
            detail: `${decision.request.discountPercent}% discount ${decision.approve ? 'approved' : 'rejected'}.`,
          });
          this.loadDiscountApprovals();
          this.refreshApprovalState();
        },
        error: (err: Error) => {
          this.decidingApproval = false;
          this.messageService.add({ severity: 'error', summary: 'Not saved', detail: err.message });
        },
      });
  }

  /** The decision moved the deal's approval state on the server; read it back. */
  private refreshApprovalState(): void {
    if (!this.opp || !GUID_PATTERN.test(this.opp.id)) { return; }
    this.opportunitiesService.getById(this.opp.id).subscribe({
      next: (dto: any) => {
        if (dto) {
          this.approvalState = this.approvalLabelOf(dto, this.approvalState);
        }
      },
      error: () => { /* the state shown stays until the next reload */ },
    });
  }

  /** The contact roles the server returned with the deal (OpportunityResponse.ContactRoles). */
  serverContactRoles: OpportunityContactRole[] = [];

  /** The deal's contact roles as the server holds them. */
  loadContactRoles(): void {
    if (!this.opp) return;
    this.contactRoles = this.serverContactRoles.filter(r => r.opportunityId === this.opp!.id);
    this.loadAccountPeople();
  }

  /**
   * Who Email reaches and who a contact role can be given to: the account's own email and its
   * contacts. A server opportunity reads both by accountId; a seeded one, which has no accountId,
   * matches the local contacts by account name.
   */
  loadAccountPeople(): void {
    const opp = this.opp;
    this.accountPeopleSub?.unsubscribe();
    if (!opp) return;
    if (!opp.accountId) {
      // No account, so no account contacts (it matched the store's sample contacts by name).
      this.accountEmail = '';
      this.accountContacts = [];
      this.contactsError = '';
      return;
    }
    const accountId = opp.accountId;
    this.contactsLoading = true;
    this.contactsError = '';
    this.accountPeopleSub = forkJoin({
      account: this.accountsService.getById(accountId).pipe(catchError(() => of(null))),
      // The account's contacts only, from the server. A failure is said, not shown as "no contacts".
      contacts: asLoadResult(this.pageApi.page('Contacts', 1, 500, { filters: { AccountId: accountId } })).pipe(
        map(result => ({ rows: result.Data || [], error: '' })),
        catchError(err => of({ rows: [] as any[], error: extractApiErrorMessage(err, 'The account\'s contacts could not be read.') }))),
    }).subscribe(({ account, contacts }) => {
      if (!sameAccount(this.opp?.accountId, accountId)) return;
      this.contactsLoading = false;
      this.contactsError = contacts.error;
      this.accountEmail = account?.email || '';
      this.accountContacts = toAccountContactOptions((contacts.rows as any[]).map(c => this.contactService.toView(c)), accountId);
    });
  }

  /** The account's contacts are being read, for the Add Contact Role picker. */
  contactsLoading = false;
  /** Why the account's contacts could not be read; '' when they were. */
  contactsError = '';

  /** A contact that already has a role here: shown in the picker, but not offered again. */
  hasContactRole(contactId: string): boolean {
    return this.contactRoles.some(r => r.contactId === contactId);
  }

  /** The account page, where a contact is added under the account (the empty picker's way forward). */
  get accountLink(): string[] | null {
    return this.opp?.accountId && GUID_PATTERN.test(this.opp.accountId) ? ['/crm/leads/account-detail', this.opp.accountId] : null;
  }

  /** The activity timeline is being read from the server. */
  activitiesLoading = false;
  /** Why the activity timeline could not be read. */
  activitiesError = '';
  private activitiesSub?: Subscription;

  /**
   * The opportunity's activities, all of them the server's: its tasks, calls and meetings (with what was logged on the
   * lead it came from: the server's conversion links them) and the emails it recorded, by any user. A loader while they
   * are read, the server's reason with Try again when they cannot be. `quiet` keeps the list shown while it is read
   * again after a change (an activity saved here or on another page).
   */
  loadActivities(quiet = false): void {
    this.activitiesSub?.unsubscribe();
    this.activitiesError = '';
    if (!quiet) { this.activities = []; }
    if (!this.opp || !this.isRealOpp) { this.activities = []; this.activitiesLoading = false; return; }
    const oppId = this.opp.id;
    this.activitiesLoading = !quiet;
    this.activitiesSub = forkJoin({
      emails: this.emailLog.forRecord({ opportunityId: oppId }),
      items: this.recordTimeline.read({ opportunityId: oppId }),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ emails, items }) => {
        if (this.opp?.id !== oppId) { return; }
        this.activitiesLoading = false;
        const withEmails = mergeServerEmails([] as OppActivity[], emails, (e): OppActivity => ({
          id: `srv-email-${e.id}`, serverId: e.id, parentServerId: e.parentTaskId, loggedBy: e.from, originLinks: e.links,
          type: 'email', status: 'done', subject: e.subject,
          date: new Date(e.sentAt), toEmail: e.to,
          notes: [e.from && `From: ${e.from}`, `To: ${e.to}`].filter(Boolean).join(' · '),
        }));
        this.activities = mergeServerActivities(withEmails, items, (s: TimelineItem): OppActivity => ({
          id: `srv-${s.kind}-${s.id}`, serverId: s.id, type: s.kind, status: s.done ? 'done' : 'upcoming', serverStatus: s.status,
          subject: s.subject, date: new Date(s.date), dueDate: s.kind === 'task' ? new Date(s.date) : undefined,
          notes: s.callResult || s.description || s.agenda, callResult: s.callResult || undefined,
          parentServerId: s.parentId, loggedBy: s.createdBy, assignedName: s.assignedTo,
          createdById: s.createdById, assignedToId: s.assignedToId, originLinks: s.links,
        }));
      },
      error: err => {
        if (this.opp?.id !== oppId) { return; }
        this.activitiesLoading = false;
        this.activities = [];
        this.activitiesError = catalogErrorText(err);
      },
    });
  }

  /** The forecast category that follows from the current stage. */
  get forecastCategory(): string {
    return forecastCategoryFor(this.opp?.stage);
  }

  /** True for an opportunity read from the server, whose account and type are server ids. */
  get isServerRecord(): boolean {
    return this.isRealOpp;
  }

  private setOpportunityTypes(types: CrmLookupItem[]): void {
    this.opportunityTypesLookup = types || [];
    this.serverTypeOptions = [
      { label: '--None--', value: '' },
      ...this.opportunityTypesLookup.filter(t => t.id).map(t => ({ label: lookupLabel(t), value: t.id! })),
    ];
  }

  private typeLabel(typeId: string | null | undefined): string {
    const match = typeId ? this.opportunityTypesLookup.find(t => t.id === typeId) : undefined;
    return match ? lookupLabel(match) : '';
  }

  /** The accounts named on the edit form: the current one, then each picked (the picker searches the server). */
  private loadAccountOptions(): void {
    const current = this.opp;
    this.accountOptions = current?.accountId ? [{ label: current.accountName || current.accountId, value: current.accountId }] : [];
  }

  /** An account picked on the edit form: its name goes with the save. */
  rememberAccount(record: PickedRecord | null): void {
    if (record?.id && !this.accountOptions.some(o => o.value === record.id)) {
      this.accountOptions = [...this.accountOptions, { label: record.text || record.id, value: record.id }];
    }
  }

  /** A stage the tenant has no match for is not saved; say so rather than skipping the server silently. */
  private warnStageNotOnServer(stage: string): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Stage not saved to the server',
      detail: `This tenant has no "${stage}" opportunity stage, so the server keeps the deal's stage as it was.`,
      life: 6000,
    });
  }
  /** The deal's orders, read from the server (re-keyed per opportunity, like the quotes). */
  loadOrders(): void {
    const opp = this.opp;
    if (!opp) return;
    this.ordersSub?.unsubscribe();
    this.ordersError = '';
    if (!GUID_PATTERN.test(opp.id)) { this.orders = []; this.ordersLoading = false; return; }
    const id = opp.id;
    this.ordersLoading = true;
    this.ordersSub = this.orderService.listForOpportunity(id)
      .pipe(finalize(() => { this.ordersLoading = false; }), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => { if (this.opp?.id === id) { this.orders = list; } },
        error: err => {
          if (this.opp?.id !== id) { return; }
          this.orders = [];
          this.ordersError = catalogErrorText(err);
        },
      });
  }

  /** What the Orders card lists. */
  get shownOrders(): Order[] {
    return this.orders;
  }

  /** The order still in play for this deal. A deal has at most one; cancelled orders do not count. */
  get activeOrder(): Order | null {
    return this.orders.find(o => o.status !== 'Cancelled') ?? null;
  }

  /**
   * Create Quote: always shown, disabled with what is missing (stage, price book, products, primary contact).
   */
  get quoteGate(): SalesGate {
    const order = this.activeOrder;
    return quoteGate(this.opp?.stage, {
      hasPriceBook: !!this.opp?.pricebookId,
      productCount: this.lineItems.length,
      hasPrimaryContact: this.contactRoles.some(r => r.isPrimary),
      orderNumber: order ? (order.orderNumber || order.id) : null,
    });
  }

  /**
   * Create Order: always shown, disabled with the reason until the deal is won, has products and no order yet.
   */
  get orderGate(): SalesGate {
    const active = this.activeOrder;
    return orderGate(this.opp?.stage, active ? (active.orderNumber || active.id) : null, this.lineItems.length);
  }

  /**
   * Creates the order on the server (it checks the deal's orders there again first: one open order per deal), then
   * opens it. A refusal says the server's reason.
   */
  createOrder(): void {
    if (!this.opp || this.creatingOrder || this.ordersLoading || !this.orderGate.allowed) return;
    this.creatingOrder = true;
    this.orderService.createFromOpportunity(this.opp).pipe(finalize(() => { this.creatingOrder = false; })).subscribe(result => {
      this.loadOrders();
      if (!result.ok) {
        this.messageService.add({ severity: 'warn', summary: 'Order not created', detail: result.message, life: 6000 });
        return;
      }
      // The order's page is where it is activated and invoiced, so go straight there.
      this.router.navigate(['/crm/orders', result.value.id]);
    });
  }

  /** Account rules for a deal won on this page. Quote acceptance runs them in QuoteService. */
  private notifyOpportunityWon(opp: CrmOpportunity): void {
    this.accountLifecycle.onOpportunityWon(
      { id: opp.id, name: opp.name, accountId: opp.accountId, accountName: opp.accountName }, 'manual');
  }

  /** The deal's quotes, read from the server with a loader; re-keyed per opportunity, so moving between deals never shows the previous one's. */
  loadQuotes(): void {
    const opp = this.opp;
    if (!opp) return;
    this.quotesSub?.unsubscribe();
    this.quotesError = '';
    if (!GUID_PATTERN.test(opp.id)) { this.quotes = []; this.quotesLoading = false; return; }
    const id = opp.id;
    this.quotesLoading = true;
    this.quotesSub = this.quoteService.listForOpportunity(id)
      .pipe(finalize(() => { this.quotesLoading = false; }), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => {
          if (this.opp?.id !== id) { return; }
          this.quotes = list;
        },
        error: err => {
          if (this.opp?.id !== id) { return; }
          this.quotes = [];
          this.quotesError = catalogErrorText(err);
        },
      });
  }

  /** How many products the card lists. */
  get productCount(): number {
    return this.lineItems.length;
  }

  // ── Cases ─────────────────────────────────────────────────────────────────
  // Service Cloud alerting: an open, High-priority Case on this deal's account is
  // surfaced here so a rep sees it before reaching out, without leaving the Opportunity.
  // Read from the server (the account's newest open High-priority case) when the deal opens.
  /** The open, High-priority case on this deal's account to warn the rep about, if any. */
  openHighPriorityCase: CrmCase | null = null;
  casesLoading = false;
  /** Why the account's cases could not be checked; the banner offers Try again. */
  casesError = '';
  private casesSub?: Subscription;
  private readonly caseApi = inject(CaseApiService);

  loadCases(): void {
    this.casesSub?.unsubscribe();
    this.openHighPriorityCase = null;
    this.casesError = '';
    const accountId = this.opp?.accountId || '';
    if (!this.opp || !GUID_PATTERN.test(accountId)) { this.casesLoading = false; return; }
    this.casesLoading = true;
    this.casesSub = this.caseApi.openHighPriorityFor(accountId).pipe(
      finalize(() => { this.casesLoading = false; }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: found => { if (this.opp?.accountId === accountId) { this.openHighPriorityCase = found; } },
      error: err => { this.casesError = caseErrorText(err); },
    });
  }

  /** The Cases list (the shell mounts no /crm/service). */
  viewCases(): void {
    this.router.navigate(['/crm/leads/service']);
  }

  get syncedQuote(): Quote | null {
    return this.quotes.find(q => q.isSyncing) ?? null;
  }

  /** Price Book Guard: with no book on the deal, Create Quote asks for one first. */
  get quoteNeedsPriceBook(): boolean {
    return !this.opp?.pricebookId;
  }

  openCreateQuote(): void {
    if (!this.opp || !this.quoteGate.allowed) return;
    const expires = new Date();
    expires.setDate(expires.getDate() + 30);
    this.newQuote = {
      name: `${this.opp.name} Quote ${this.quotes.length + 1}`.slice(0, 80),
      priceBookId: '',
      expirationDate: toIsoDate(expires),
    };
    this.createQuoteSubmitted = false;
    this.createQuoteError = '';
    this.showCreateQuoteModal = true;
  }

  saveCreateQuote(): void {
    this.createQuoteSubmitted = true;
    this.createQuoteError = '';
    const opp = this.opp;
    if (!opp || this.creatingQuote || !this.newQuote.name.trim()
      || (this.quoteNeedsPriceBook && !this.newQuote.priceBookId)) {
      return;
    }
    // The prerequisites may have changed while the dialog was open (a product removed, the stage moved back).
    const gate = this.quoteGate;
    if (!gate.allowed) {
      this.createQuoteError = gate.reason;
      return;
    }

    this.creatingQuote = true;
    this.quoteService.createQuoteFromOpportunity(opp.id, {
      name: this.newQuote.name,
      priceBookId: this.quoteNeedsPriceBook ? this.newQuote.priceBookId : undefined,
      expirationDate: this.newQuote.expirationDate || null,
    }, opp).subscribe(result => {
      this.creatingQuote = false;
      if (!result.ok) {
        this.createQuoteError = result.message;
        return;
      }
      this.showCreateQuoteModal = false;
      // The guard may have just saved this deal's price book: a CRM quote's book is its deal's.
      if (!opp.pricebookId && result.value.priceBookId && this.opp?.id === opp.id) {
        this.opp = { ...this.opp, pricebookId: result.value.priceBookId };
        this.loadLineItems();
      }
      this.loadQuotes();
      const count = result.value.lineItems.length;
      this.messageService.add({
        severity: 'success', summary: 'Quote created',
        detail: `${result.value.quoteNumber} was created with ${count} product${count === 1 ? '' : 's'}.`,
        life: 4000,
      });
    });
  }

  /** Start Sync asks first, saying what it replaces: the quote and its lines are read from the server for it. */
  confirmStartSync(quote: Quote): void {
    if (this.syncPreviewLoading) { return; }
    this.syncPreviewLoading = true;
    this.quoteService.getById(quote.id).pipe(finalize(() => { this.syncPreviewLoading = false; })).subscribe({
      next: full => {
        if (!full) {
          this.messageService.add({ severity: 'warn', summary: 'Sync not started', detail: 'That quote no longer exists.', life: 5000 });
          this.loadQuotes();
          return;
        }
        this.pendingSyncQuote = full;
        this.showStartSyncConfirm = true;
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Sync not started',
        detail: `The quote could not be read from the server: ${catalogErrorText(err)}`, life: 6000 }),
    });
  }

  cancelStartSync(): void {
    this.showStartSyncConfirm = false;
    this.pendingSyncQuote = null;
  }

  /**
   * Starts the sync on the server (Quotes/SyncQuote): the deal's products and amount become the quote's there, and
   * the page reads them back. The server has no call that stops a sync; another quote starting one does.
   */
  executeStartSync(): void {
    const quote = this.pendingSyncQuote;
    this.cancelStartSync();
    if (!quote || !this.opp || this.startingSync) return;
    this.startingSync = true;
    this.quoteService.startSync(quote.id, this.opp.id).pipe(finalize(() => { this.startingSync = false; })).subscribe(result => {
      if (!result.ok) {
        this.messageService.add({ severity: 'error', summary: 'Sync failed', detail: result.message, life: 6000 });
        return;
      }
      const outcome = result.value;
      this.loadQuotes();
      this.loadLineItems();
      this.refreshAmount();
      this.loadDiscountApprovals();
      this.messageService.add({
        severity: 'success', summary: 'Quote synced',
        detail: `${quote.quoteNumber} now drives this opportunity: ${outcome.opportunityLineItems} `
          + `product${outcome.opportunityLineItems === 1 ? '' : 's'}, `
          + `${this.getCurrencySymbol()}${outcome.opportunityAmount.toLocaleString()}.`,
        life: 5000,
      });
      if (result.warning) {
        this.messageService.add({ severity: 'warn', summary: 'Order not updated', detail: result.warning, life: 8000 });
      }
    });
  }

  openAddContactRoleModal(): void {
    this.newContactRole = { contactId: '', role: '', isPrimary: this.contactRoles.length === 0 };
    this.showAddContactRoleModal = true;
    // Read again: a contact added under the account since the page opened is offered too.
    this.loadAccountPeople();
  }

  saveContactRole(): void {
    if (!this.opp || !this.newContactRole.contactId || !this.newContactRole.role) {
      this.messageService.add({ severity: 'warn', summary: 'Contact and Role are required', life: 3000 });
      return;
    }
    const contact = this.accountContacts.find(c => c.id === this.newContactRole.contactId);
    if (!contact || this.savingContactRole) return;
    const role = {
      opportunityId: this.opp.id,
      contactId: contact.id,
      contactName: contact.name,
      role: this.newContactRole.role,
      isPrimary: this.newContactRole.isPrimary,
    };

    // The role is the server's (OpportunityContactRoles), shown once it has it.
    if (!this.onServerOrSay('Contact role not added')) { return; }
    if (this.contactRoles.some(r => r.contactId === contact.id)) {
      this.messageService.add({ severity: 'warn', summary: 'Contact role not added', detail: 'This contact already has a role on this opportunity.', life: 5000 });
      return;
    }
    this.savingContactRole = true;
    this.contactRoleApi.add(role).subscribe({
      next: saved => {
        this.savingContactRole = false;
        this.takeServerRole(saved);
        this.showAddContactRoleModal = false;
        this.messageService.add({ severity: 'success', summary: 'Contact role added', detail: saved.contactName, life: 2500 });
      },
      error: err => {
        this.savingContactRole = false;
        this.messageService.add({ severity: 'error', summary: 'Contact role not added', detail: contactRoleSaveError(err), life: 7000 });
      },
    });
  }

  /** The contact role being saved on the server; Add waits meanwhile. */
  savingContactRole = false;

  /** A role the server saved, in the list: the deal's only primary when it is one, as on the server. */
  private takeServerRole(saved: OpportunityContactRole): void {
    const others = this.serverContactRoles.filter(r => r.id !== saved.id && r.contactId !== saved.contactId);
    this.serverContactRoles = [...others.map(r => saved.isPrimary ? { ...r, isPrimary: false } : r), saved];
    this.loadContactRoles();
    this.recordChanges.notify('Opportunitys', this.opp?.id, 'update');
  }

  /** The id of the contact role being removed on the server; its button waits meanwhile. */
  removingContactRoleId: string | null = null;

  /** Asks first, then removes the role on the server (OpportunityContactRoles Delete), and from the list once it has. */
  deleteContactRole(role: OpportunityContactRole): void {
    if (this.removingContactRoleId) { return; }
    this.confirmationService.confirm({
      key: 'contactRole',
      header: 'Remove Contact Role',
      message: `Remove ${role.contactName}${role.role ? ` (${role.role})` : ''} from this opportunity's contact roles? The contact itself is not deleted.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.removeContactRole(role),
    });
  }

  private removeContactRole(role: OpportunityContactRole): void {
    if (!this.onServerOrSay('Contact role not removed')) { return; }
    this.removingContactRoleId = role.id;
    this.contactRoleApi.remove(role.id).subscribe({
      next: () => {
        this.removingContactRoleId = null;
        this.serverContactRoles = this.serverContactRoles.filter(r => r.id !== role.id);
        this.loadContactRoles();
        this.messageService.add({ severity: 'success', summary: 'Contact role removed', detail: role.contactName, life: 2500 });
        // The deal's other pages and tabs read it again.
        this.recordChanges.notify('Opportunitys', this.opp?.id, 'update');
      },
      error: err => {
        this.removingContactRoleId = null;
        this.messageService.add({ severity: 'error', summary: 'Contact role not removed', detail: contactRoleRemoveError(err), life: 7000 });
      },
    });
  }

  /** Makes a role the deal's primary on the server, which keeps one primary per deal (it clears the others). */
  setPrimaryContactRole(role: OpportunityContactRole): void {
    if (!this.onServerOrSay('Primary contact not changed')) { return; }
    if (this.removingContactRoleId) { return; }
    this.removingContactRoleId = role.id;
    this.contactRoleApi.makePrimary(role).subscribe({
      next: saved => {
        this.removingContactRoleId = null;
        this.serverContactRoles = this.serverContactRoles.filter(r => r.id !== role.id);
        this.takeServerRole(saved);
        this.messageService.add({ severity: 'success', summary: 'Primary contact changed', detail: saved.contactName, life: 2500 });
      },
      error: err => {
        this.removingContactRoleId = null;
        this.messageService.add({ severity: 'error', summary: 'Primary contact not changed', detail: contactRoleSaveError(err, 'The primary contact was not changed.'), life: 7000 });
        // The role may have been given again under a new id: read the deal's roles as the server has them.
        this.reloadServerContactRoles();
      },
    });
  }

  /** The deal's contact roles as the server has them now (OpportunityContactRoles GetAll). */
  private reloadServerContactRoles(): void {
    const id = this.opp?.id;
    if (!id || !GUID_PATTERN.test(id)) { return; }
    this.contactRoleApi.list(id).subscribe({
      next: roles => { if (this.opp?.id === id) { this.serverContactRoles = roles; this.loadContactRoles(); } },
      error: () => {},
    });
  }
  onEntrySelect(): void {
    const entry = this.productOptions.find(
      e => e.id === this.newLineItem.pricebookEntryId
    );
    if (!entry) { this.clearProductSelection(); return; }
    this.selectedEntry = entry;
    this.newLineItem.productId = entry.productId;
    this.newLineItem.productName = entry.productName;
    this.newLineItem.productCode = entry.productCode;
    this.newLineItem.unitPrice = entry.listPrice;
  }

  /** The Add Product form as it would be saved. A blank quantity means 1, as its placeholder shows. */
  private newLineItemValues(): { quantity: unknown; unitPrice: unknown; discount: unknown } {
    const qty: unknown = this.newLineItem.qty;
    const blank = qty === null || qty === undefined || String(qty).trim() === '';
    return { quantity: blank ? 1 : qty, unitPrice: this.newLineItem.unitPrice, discount: this.newLineItem.disc };
  }

  /** Why the product cannot be added, or null. Out-of-range values are refused, not clamped. */
  get newLineItemError(): string | null {
    return this.newLineItem.pricebookEntryId ? validateLineItem(this.newLineItemValues()) : null;
  }

  /** The total the Add Product form would save, or null while it is invalid. */
  get newLineTotal(): number | null {
    const v = this.newLineItemValues();
    return validateLineItem(v) ? null : lineTotal(Number(v.quantity), Number(v.unitPrice), Number(v.discount) || 0);
  }

  saveLineItem(): void {
    if (!this.newLineItem.pricebookEntryId || !this.opp) return;
    const error = this.newLineItemError;
    if (error) {
      this.messageService.add({ severity: 'warn', summary: 'Product not added', detail: error, life: 4000 });
      return;
    }
    if (this.savingProducts || !this.onServerOrSay('Product not added')) { return; }
    const v = this.newLineItemValues();
    this.savingProducts = true;
    // The server prices the line, rolls the deal's amount up and raises a discount approval for a high discount.
    this.dealProducts.add(this.opp.id, {
      pricebookEntryId: this.newLineItem.pricebookEntryId!,
      productId: this.newLineItem.productId, productName: this.newLineItem.productName, productCode: this.newLineItem.productCode,
      quantity: Number(v.quantity), unitPrice: Number(v.unitPrice), discount: Number(v.discount) || 0,
      description: this.newLineItem.description || '',
    }).pipe(finalize(() => { this.savingProducts = false; })).subscribe({
      next: () => {
        this.showAddProductModal = false;
        this.newLineItem = {};
        this.messageService.add({ severity: 'success', summary: 'Product added', life: 2500 });
        this.afterProductsChanged();
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Product not added', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /** The id of the product line being removed on the server; its button waits meanwhile. */
  removingLineId: string | null = null;

  deleteLineItem(item: OpportunityLineItem): void {
    if (!this.opp || this.removingLineId || !this.onServerOrSay('Product not removed')) return;
    this.removingLineId = item.id;
    this.dealProducts.remove(item.id).pipe(finalize(() => { this.removingLineId = null; })).subscribe({
      next: () => this.afterProductsChanged(),
      error: err => this.messageService.add({ severity: 'error', summary: 'Product not removed', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /**
   * The deal's products changed here: the quote syncing with it takes them too, on the server (sync runs both
   * ways), and the user is told which.
   */
  private followSyncedQuote(items: OpportunityLineItem[]): void {
    const id = this.opp?.id;
    if (!id) { return; }
    this.quoteService.followOpportunity(id, items).subscribe({
      next: followed => {
        if (!followed || this.opp?.id !== id) { return; }
        this.loadQuotes();
        this.messageService.add({ severity: 'info', summary: 'Synced quote updated',
          detail: `${followed.quote.quoteNumber} now has this opportunity's products.`, life: 4000 });
        if (followed.warning) {
          this.messageService.add({ severity: 'warn', summary: 'Order not updated', detail: followed.warning, life: 8000 });
        }
      },
      error: err => this.messageService.add({ severity: 'warn', summary: 'Synced quote not updated',
        detail: `The quote syncing with this opportunity could not take its products: ${catalogErrorText(err)}`, life: 7000 }),
    });
  }

  getCurrencySymbol(): string {
    return { USD: '$', EGP: 'E£', SAR: 'SR', AED: 'د.إ', EUR: '€', GBP: '£', KWD: 'KD' }
    [this.currentCurrency] ?? this.currentCurrency;
  }

  getTotalLineItems(): number {
    return rollupAmount(this.lineItems);
  }

  /** What the deal's Amount is in: its currency, else USD. */
  get amountCurrency(): string {
    return this.opp?.currencyCode || 'USD';
  }

  /** The deal's Amount for a toast, in its currency. */
  private amountText(amount: number): string {
    const code = this.opp?.currencyCode;
    return `${code ? `${code} ` : '$'}${amount.toLocaleString()}`;
  }

  /** The Amount is the server's, not typed, once the deal has products: it rolls up from them. */
  get amountLocked(): boolean {
    return this.lineItems.length > 0;
  }
  moveToStage(stage: string): void {
    if (!this.opp || this.isEditing) return;
    if (stage === 'Closed Won') { this.showCloseWonDialog = true; return; }
    const previous = { ...this.opp };
    this.opp = { ...this.opp, stage, probability: this.stageToProb[stage] ?? this.opp.probability };
    this.syncStageToServer(this.opp.id, stage, previous);
    this.showGuidance = true;
    this.messageService.add({ severity: 'success', summary: 'Stage → ' + stage, life: 2500 });
  }
  markStageComplete(): void {
    if (!this.opp || this.isWon() || this.isLost()) return;
    const idx = this.getCurrentIdx();
    const next = this.stages[idx + 1];
    if (next) this.moveToStage(next);
    else this.showCloseWonDialog = true;
  }
  confirmCloseWon(): void {
    if (!this.opp) return;
    const previous = { ...this.opp };
    this.opp = { ...this.opp, stage: 'Closed Won', probability: 100, lostReason: undefined };
    this.syncCloseToServer(this.opp.id, 'Closed Won', previous);
    this.notifyOpportunityWon(this.opp);
    this.showCloseWonDialog = false;
    this.messageService.add({ severity: 'success', summary: '🎉 Closed Won!', life: 5000 });
  }
  confirmCloseLost(): void {
    if (!this.lostReason.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Reason required', life: 3000 }); return;
    }
    if (!this.opp) return;
    const previous = { ...this.opp };
    const reason = this.lostReason.trim();
    this.opp = { ...this.opp, stage: 'Closed Lost', probability: 0, lostReason: reason };
    this.syncCloseToServer(this.opp.id, 'Closed Lost', previous, reason);
    this.showCloseLostDialog = false; this.lostReason = '';
    this.messageService.add({ severity: 'info', summary: 'Closed Lost', life: 4000 });
  }
  getStageBadgeClass(stage: string): string {
    if (stage === 'Closed' || stage === 'Closed Won') return 'badge-won';
    if (stage === 'Closed Lost') return 'badge-lost';
    if (stage === 'Qualify') return 'badge-early';
    if (stage === 'Negotiate') return 'badge-late';
    return 'badge-mid';
  }

  /** Opens the Edit Opportunity dialog on a copy of the deal: nothing on the page changes until Save is done. */
  startEdit(): void {
    if (!this.opp) return;
    this.editSubmitted = false;
    this.editError = '';
    this.savingEdit = false;
    // The date input takes YYYY-MM-DD only; the server's timestamp left it empty though the deal has a close date.
    this.editForm = { ...this.opp, closeDate: toDateInputValue(this.opp.closeDate) };
    this.isEditing = true;
    if (this.isRealOpp) { this.loadAccountOptions(); }
  }

  /** Cancel, the dialog's close or Escape: the changes are dropped. Not while a save is on its way. */
  cancelEdit(): void {
    if (this.savingEdit) { return; }
    this.isEditing = false;
    this.editForm = {};
    this.editError = '';
  }

  /** The edit is being saved on the server: the dialog stays open, its buttons disabled. */
  savingEdit = false;
  /** Why the server did not save the edit, shown in the dialog; '' when it did. */
  editError = '';
  onEditStageChange(): void {
    if (this.editForm.stage) {
      this.editForm.probability = this.stageToProb[this.editForm.stage] ?? this.editForm.probability;
    }
  }
  /** The required fields the edit form is missing, by name. */
  get editMissingFields(): string[] {
    const f = this.editForm;
    const missing: string[] = [];
    if (!f.name?.trim()) { missing.push('Opportunity Name'); }
    if (!(f.accountId || (!this.isServerRecord && f.accountName?.trim()))) { missing.push('Account Name'); }
    if (!f.stage) { missing.push('Stage'); }
    // An amount the server works out is filled in for the user.
    if (!this.amountLocked && !(Number(f.amount) > 0)) { missing.push('Amount'); }
    if (!f.closeDate) { missing.push('Close Date'); }
    return missing;
  }

  editSubmitted = false;

  saveEdit(): void {
    if (!this.opp) { return; }
    this.editSubmitted = true;
    const missing = this.editMissingFields;
    if (missing.length) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: `Please fill ${missing.join(', ')}.`, life: 4000 });
      return;
    }
    this.editSubmitted = false;
    if (this.savingEdit) { return; }

    // Amount محسوب تلقائيًا (Rollup) لو فيه منتجات مرتبطة — نتجاهل أي قيمة يدوية
    // جاية من الفورم عشان نضمن إن الرقم المعروض دايمًا بيعكس المنتجات الفعلية.
    const lockedAmount = this.getTotalLineItems();
    const finalAmount = this.amountLocked
      ? lockedAmount
      : (this.editForm.amount != null ? Number(this.editForm.amount) : this.opp.amount);

    const updatedOpp: CrmOpportunity = {
      ...this.opp,
      ...this.editForm,
      amount: finalAmount,
      probability: this.editForm.probability != null ? Number(this.editForm.probability) : this.opp.probability,
    };

    if (this.isRealOpp) {
      // The account and type pickers hold ids; the page shows names.
      updatedOpp.accountName = this.accountOptions.find(o => o.value === updatedOpp.accountId)?.label ?? updatedOpp.accountName;
      updatedOpp.type = this.typeLabel(updatedOpp.opportunityTypeId);
    }

    const pricebookChanged = this.editForm.pricebookId !== this.opp.pricebookId;

    if (pricebookChanged && this.lineItems.length > 0) {
      // Ask for confirmation first, saying which products the new book re-prices and which it removes.
      this.planSwitch(this.opp.id, this.editForm.pricebookId || '');
      this.pendingUpdatedOpp = updatedOpp;
      this.showChangePricebookConfirm = true;
      return;
    }

    this.commitSave(updatedOpp, pricebookChanged);
  }

  /**
   * Saves the edit, on the server first for a deal that is there: the dialog shows it saving, and the page takes the
   * changes only once the server has them. A refusal keeps the dialog open with the server's reason, and nothing on
   * the page changes. It used to show the edit at once and undo it when the server refused.
   */
  private commitSave(updatedOpp: CrmOpportunity, pricebookChanged: boolean): void {
    if (!this.isRealOpp) { this.applySavedEdit(updatedOpp, pricebookChanged); return; }

    const stageChanged = updatedOpp.stage !== this.opp?.stage;
    // The edit and the stage go in one update; see syncCloseToServer for why not two.
    const opportunityStageId = this.stageIdFor(updatedOpp.stage);
    if (stageChanged && !opportunityStageId) { this.warnStageNotOnServer(updatedOpp.stage); }
    // A locked amount is the server's to work out; any other is the amount entered.
    const amount = this.amountLocked ? undefined : updatedOpp.amount;

    this.savingEdit = true;
    this.editError = '';
    this.opportunitiesService.edit(updatedOpp.id, {
      description: updatedOpp.name,
      expectedCloseDate: updatedOpp.closeDate,
      note: updatedOpp.description,
      opportunityStageId,
      accountId: updatedOpp.accountId || undefined,
      opportunityTypeId: updatedOpp.opportunityTypeId || undefined,
      // Primary Campaign Source, for the campaign's ROI (Opportunity.PrimaryCampaignId).
      primaryCampaignId: updatedOpp.primaryCampaignId || undefined,
      amount: amount != null ? Number(amount) : undefined,
      probability: updatedOpp.probability != null ? Number(updatedOpp.probability) : undefined,
      leadSource: updatedOpp.leadSource || undefined,
      priceBookId: updatedOpp.pricebookId || undefined,
    }).subscribe({
      next: () => {
        this.savingEdit = false;
        this.applySavedEdit(updatedOpp, pricebookChanged);
      },
      error: (err: any) => {
        this.savingEdit = false;
        this.editError = extractApiErrorMessage(err, 'The server did not save the changes.');
        this.messageService.add({ severity: 'error', summary: 'Not saved', detail: this.editError, life: 6000 });
      },
    });
  }

  /** The saved edit on the page, the dialog closed. */
  private applySavedEdit(updatedOpp: CrmOpportunity, pricebookChanged: boolean): void {
    const wonNow = updatedOpp.stage === 'Closed Won' && this.opp?.stage !== 'Closed Won';
    const accountChanged = updatedOpp.accountId !== this.opp?.accountId;
    if (pricebookChanged) {
      // The deal's products move to the new book once its prices are read; the rest of the edit is saved then.
      this.savingEdit = true;
      this.switchPriceBook(updatedOpp.id, updatedOpp.pricebookId || '').pipe(finalize(() => { this.savingEdit = false; })).subscribe({
        next: () => this.finishSavedEdit(updatedOpp, wonNow, accountChanged, true),
        error: err => {
          this.editError = `The products could not be moved to the new price book: ${catalogErrorText(err)}`;
          this.messageService.add({ severity: 'error', summary: 'Products not moved', detail: this.editError, life: 6000 });
          this.afterProductsChanged();
        },
      });
      return;
    }
    this.finishSavedEdit(updatedOpp, wonNow, accountChanged);
  }

  private finishSavedEdit(updatedOpp: CrmOpportunity, wonNow: boolean, accountChanged: boolean, productsMoved = false): void {
    this.opp = { ...updatedOpp };
    if (wonNow) {
      this.notifyOpportunityWon(updatedOpp);
    }

    // Moved to another book: the products as the server holds them now, the amount it rolled up and the synced quote following.
    if (productsMoved) { this.afterProductsChanged(); } else { this.loadLineItems(); this.refreshAmount(); }
    this.loadStageHistory();
    if (accountChanged) { this.loadAccountPeople(); }
    this.isEditing = false;
    this.editForm = {};
    this.editError = '';
    this.messageService.add({
      severity: 'success',
      summary: 'Opportunity saved',
      detail: `${updatedOpp.name}${updatedOpp.amount ? ' — ' + this.amountText(Number(updatedOpp.amount)) : ''}`,
      life: 3000,
    });
  }

  confirmPricebookChange(): void {
    // The plan is still being read: confirming waits for it.
    if (!this.pendingUpdatedOpp || this.planningSwitch) return;
    this.commitSave(this.pendingUpdatedOpp, true);
    this.pendingUpdatedOpp = null;
    this.showChangePricebookConfirm = false;
  }

  cancelPricebookChange(): void {
    // Revert the Price Book selection in the edit form; stay in edit mode.
    if (this.opp) this.editForm.pricebookId = this.opp.pricebookId;
    this.pendingUpdatedOpp = null;
    this.showChangePricebookConfirm = false;
  }
  openOutlook(): void {
    if (this.isOpeningOutlook) return;
    this.isOpeningOutlook = true;

    let contactEmail = '';
    let contactName = '';

    // The account's first contact with an email, as read from the server (loadAccountPeople).
    const related = this.accountContacts.find(c => c.email) ?? this.accountContacts[0];
    if (related) {
      contactEmail = related.email || '';
      contactName = `${related.firstName || ''} ${related.lastName || ''}`.trim();
    }
    contactEmail ||= this.accountEmail || '';

    const subject = encodeURIComponent(`Regarding: ${this.opp?.name || ''}`);
    const body = encodeURIComponent(`Dear ${contactName || this.opp?.accountName || ''},\n\n`);

    // ✅ فتح Outlook Web مباشرة بـ New Mail جاهز
    const outlookUrl = `https://outlook.office.com/mail/deeplink/compose?to=${contactEmail}&subject=${subject}&body=${body}`;

    window.open(outlookUrl, '_blank');

    setTimeout(() => this.isOpeningOutlook = false, 2000);
  }
  // ── Send Email, Log a Call, New Task, New Event (crm-activity-dialogs, shared by every record page) ──
  @ViewChild('activityDialogs') activityDialogs?: CrmActivityDialogsComponent;
  /** Whether the dialog's activity is being saved on the server. */
  savingActivity = false;
  private readonly activityAccess = inject(ActivityAccessService);

  /** What the activities are about (this opportunity), and its account's contacts a call or task can be with. */
  get activityContext(): ActivityDialogContext {
    const name = this.opp?.name || 'This opportunity';
    return {
      recordType: 'opportunity', recordName: name,
      what: { id: this.opp?.id ?? null, name },
      whoOptions: this.accountContacts
        .filter(c => c?.id)
        .map(c => ({ id: c.id, name: c.name })),
      mergeFields: {
        // The email goes to the account's first contact with an address (openEmailDialog).
        'Recipient.FirstName': this.emailContact?.firstName || '',
        'Recipient.Name': this.emailContact ? `${this.emailContact.firstName || ''} ${this.emailContact.lastName || ''}`.trim() : '',
        'Record.Name': name, 'Account.Name': this.opp?.accountName || '',
      },
    };
  }

  /** The contact an email from this opportunity is addressed to: the account's first with an address. */
  private get emailContact() {
    return this.accountContacts.find(c => !!c?.email) ?? null;
  }

  /** The account's own address first, then its first contact with one; the subject names the deal. */
  openEmailDialog(): void {
    const contactEmail = cleanEmails(this.accountContactEmails)[0] || '';
    const related = this.accountContacts.find(c => !!contactEmail && c.email.toLowerCase() === contactEmail.toLowerCase());
    const contactName = related ? related.name : '';
    this.activityDialogs?.open('email', {
      to: contactEmail,
      subject: `Regarding: ${this.opp?.name ?? ''}`,
      body: `<p>Dear ${contactName || this.opp?.accountName || ''},</p><p><br></p>`,
    });
  }

  openCallDialog(): void { this.activityDialogs?.open('call'); }
  openTaskDialog(): void { this.activityDialogs?.open('task'); }
  openEventDialog(): void { this.activityDialogs?.open('meeting'); }

  onActivitySave(draft: ActivityDraft): void {
    this.followUpParentId = draft.parentId;
    switch (draft.kind) {
      case 'email': return this.sendEmail(draft);
      case 'call': return this.saveCall(draft);
      case 'task': return this.saveTask(draft);
      case 'meeting': return this.saveEvent(draft);
    }
  }

  /** Recorded on the opportunity and its account first, then opened in the user's mail app. */
  private sendEmail(d: EmailDraft): void {
    if (!this.opp) { return; }
    const act: OppActivity = {
      id: Date.now().toString(), type: 'email',
      subject: d.subject, date: new Date(),
      notes: `To: ${d.to}`,
      status: 'done', toEmail: d.to,
      ...this.threadLink(),
    };
    this.saveOnServer(act, this.emailLog.recordAndOpen({
      subject: d.subject, body: d.body, to: d.to, cc: d.cc,
      opportunityId: this.opp.id, accountId: this.opp.accountId, parentTaskId: act.parentServerId,
    }, mailtoLink(d)), 'Email recorded and opened in your mail app', () => this.emailLog.lastFailure);
  }

  /**
   * A call or task with one of the account's contacts is logged on that contact (WhoId) and this
   * opportunity (WhatId); otherwise on the opportunity, with its account.
   */
  private activityRef(whoId: string | null): { ref: RecordRef; related: { type: 'account' | 'opportunity'; id: string } | null } {
    const oppId = this.opp!.id;
    if (whoId) { return { ref: { contactId: whoId }, related: { type: 'opportunity', id: oppId } }; }
    return { ref: { opportunityId: oppId }, related: this.opp?.accountId ? { type: 'account', id: this.opp.accountId } : null };
  }

  private saveCall(d: CallDraft): void {
    if (!this.opp) { return; }
    const act: OppActivity = {
      id: Date.now().toString(), type: 'call',
      subject: d.subject, date: d.when, notes: callDisposition(d), status: 'done',
      callResult: d.callResult || undefined, callDuration: d.durationMinutes ? String(d.durationMinutes) : undefined,
      ...this.threadLink(),
    };
    const { ref, related } = this.activityRef(d.whoId);
    act.assignedToId = d.assignedTo;
    this.saveOnServer(act, this.recordTimeline.logCall(ref, {
      subject: d.subject, result: callDisposition(d), date: d.when, parentTaskId: act.parentServerId, related, assignedTo: d.assignedTo,
    }), 'Call logged');
  }

  private saveTask(d: TaskDraft): void {
    if (!this.opp) { return; }
    const due = d.dueDate || new Date();
    const act: OppActivity = {
      id: Date.now().toString(), type: 'task',
      subject: d.subject, date: due, dueDate: due,
      notes: d.comments, status: d.status === 'Completed' ? 'done' : 'upcoming', serverStatus: d.status, priority: d.priority,
      assignedTo: d.assignedTo, assignedToId: d.assignedTo, assignedName: userDisplayName(d.assignedTo) || undefined,
      ...this.threadLink(),
    };
    const { ref, related } = this.activityRef(d.whoId);
    this.saveOnServer(act, this.recordTimeline.logTask(ref, {
      ...taskServerFields(d),
      subject: d.subject, dueDate: new Date(due), status: d.status, assignedTo: d.assignedTo, parentTaskId: act.parentServerId, related,
    }), 'Task created');
  }

  private saveEvent(d: MeetingDraft): void {
    if (!this.opp) { return; }
    const act: OppActivity = {
      id: Date.now().toString(), type: 'meeting',
      subject: d.subject, date: d.start, notes: meetingAgenda(d),
      status: 'upcoming', startTime: d.start, endTime: d.end, location: d.location || undefined,
      ...this.threadLink(),
    };
    this.saveOnServer(act, this.recordTimeline.logMeeting({ opportunityId: this.opp.id }, {
      subject: d.subject, start: d.start, end: d.end, parentTaskId: act.parentServerId, ...meetingServerFields(d),
    }), 'Event created');
  }

  /**
   * Saved on the server first: the activity shows once the server has it, and the dialog stays open
   * with the server's reason when it does not.
   */
  private saveOnServer(act: OppActivity, request: Observable<string | null>, done: string,
    failure: () => string | null = () => this.recordTimeline.lastFailure): void {
    const oppId = this.opp!.id;
    this.savingActivity = true;
    request.subscribe(serverId => {
      this.savingActivity = false;
      if (!serverId) {
        this.activityDialogs?.fail(failure() || 'The server did not save it. Try again.');
        return;
      }
      act.serverId = serverId;
      // Shown at once with the server's id; the server's copy replaces it when the timeline is read again.
      if (this.opp?.id === oppId) { this.activities = [act, ...this.activities]; }
      this.activityDialogs?.close();
      this.followUpParentId = null;
      this.messageService.add({ severity: 'success', summary: done, detail: act.subject, life: 3000 });
      // Saved, but not all of it (a task's description): said mildly.
      if (act.type !== 'email' && this.recordTimeline.lastWarning) {
        this.messageService.add({ severity: 'warn', summary: this.recordTimeline.lastWarning, detail: act.subject, life: 6000 });
      }
    });
  }

  /** Subject for a new Outlook message and topic for a Teams group chat about this opportunity. */
  get communicationSubject(): string {
    return `Regarding ${this.opp?.name || 'opportunity'}`;
  }

  /** The account's email and its contacts' emails: who the Email, Outlook and Teams actions reach. */
  get accountContactEmails(): string[] {
    return [this.accountEmail, ...this.accountContacts.map(c => c.email)];
  }

  openTeams(): void {
    const contact = this.accountContacts[0];
    openTeamsChat(contact?.email || '', `Regarding ${this.opp?.name || 'opportunity'}`);
  }
  get upcomingActivities() { return this.activities.filter(a => a.status === 'upcoming').sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()); }
  get pastActivities() { return this.activities.filter(a => a.status === 'done').sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()); }

  /** The activity a new call, task, meeting or email follows up on ("Follow-up of"). */
  followUpParentId: string | null = null;

  /** The new activity's link to the one it follows up on, and who logged it. */
  private threadLink(): Pick<OppActivity, 'parentId' | 'parentServerId' | 'loggedBy' | 'createdById'> {
    return {
      parentId: this.followUpParentId ?? undefined,
      parentServerId: parentServerId(this.activities, this.followUpParentId) ?? null,
      loggedBy: currentUserName() || undefined,
      createdById: currentUserId() || undefined,
    };
  }

  /** "Assigned to" a task, a call or an event (named when shown), "Sent by" an email: activityByLine. */
  private byLine(a: OppActivity): { byLabel: string; byName: string } {
    return activityByLine(a);
  }

  // ── Shared Activity Timeline mapping — normalizes OppActivity into the shape
  // <crm-activity-timeline> renders the same way on every record detail page. ──
  /** Who a converted lead was, for its history's origin. */
  private readonly leadNames = inject(LeadNamesService);
  private readonly leadNameOf = (id: string) => this.leadNames.name(id);

  private toTimelineActivity(a: OppActivity): CrmTimelineActivity {
    const statusLabel = a.serverStatus;
    return {
      id: a.id,
      kind: a.type, statusLabel,
      origin: activityOrigin(a.originLinks, 'opportunity', this.leadNameOf),
      title: a.subject,
      date: a.status === 'upcoming' && a.dueDate ? a.dueDate : a.date,
      notes: a.notes,
      ownerAlias: a.assignedTo || this.opp?.ownerAlias,
      parentId: findParent(this.activities, a)?.id,
      ...this.byLine(a),
      priority: a.priority,
      // Completing is a change: the assignee, whoever logged it, or a CRM administrator.
      canComplete: (a.type === 'task' || a.type === 'meeting') && a.status === 'upcoming' && this.activityAccess.canManage(a),
      // Deleting is a change too; the timeline asks first and the server checks again.
      canDelete: !!fullRecordLink(a.type, a.serverId) && this.activityAccess.canManage(a),
      whatId: this.opp?.id,
      whatName: this.opp?.name,
      whatType: this.opp?.id ? 'Opportunity' : undefined,
      // Open Full Record, as on the lead page: the server's task, call or meeting.
      routerLink: fullRecordLink(a.type, a.serverId),
    };
  }
  get timelineUpcoming(): CrmTimelineActivity[] { return this.upcomingActivities.map(a => this.toTimelineActivity(a)); }
  get timelinePast(): CrmTimelineActivity[] { return this.pastActivities.map(a => this.toTimelineActivity(a)); }

  /** Completed on the server first: it moves to Past Activity once the server has it, and says why when not. */
  completeTask(completion: CrmActivityCompletion): void {
    const outcomeNotes = [completion.outcome, completion.notes].filter(Boolean).join(' — ');
    const current = this.activities.find(a => a.id === completion.activity.id);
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
        a.id === current.id ? { ...a, status: 'done' as const, date: new Date(), notes: outcomeNotes || a.notes } : a);
      this.messageService.add({ severity: 'success', summary: 'Activity completed', detail: current.subject, life: 2500 });
    });
  }

  /** Prefills the existing Task/Event composer with the follow-up's suggested subject and due
   *  date — Related To stays auto-locked to this opportunity exactly like every other composer open. */
  onFollowUp(req: CrmFollowUpRequest): void {
    // The task or meeting saved next continues the activity it was started from.
    this.activityDialogs?.open(req.kind === 'event' ? 'meeting' : 'task',
      { subject: req.subject, date: req.dueDate, parentId: req.sourceActivity?.id ?? null });
  }

  // ── Computed ──────────────────────────────────────────────────────
  get weightedValue(): number {
    if (!this.opp) return 0;
    return ((this.opp.amount ?? 0) * (this.opp.probability ?? 0)) / 100;
  }
  get daysToClose(): number {
    if (!this.opp?.closeDate) return 0;
    return Math.ceil((new Date(this.opp.closeDate).getTime() - Date.now()) / 86400000);
  }

  /** Says where Back goes: the record or list the deal was opened from, or its account when opened directly. */
  get backLabel(): string {
    if (this.openedFrom === null) {
      return this.opp?.accountId ? 'Back to Account' : 'Back to Opportunities';
    }
    const from = BACK_LABELS.find(([pattern]) => pattern.test(this.openedFrom!));
    return from ? from[1] : 'Back';
  }

  /**
   * Back to the page this deal was opened from (an account, a contact, the dashboard, the list), as the
   * browser's Back would, so that page keeps its tab and filters. Opened directly (a pasted link, a
   * reload), up to the deal's account, else the opportunity list, instead of leaving the app.
   */
  goBack(): void {
    if (this.openedFrom !== null) {
      this.location.back();
      return;
    }
    this.router.navigate(this.opp?.accountId ? ['/crm/leads/account-detail', this.opp.accountId] : ['/crm/leads/opportunities-list']);
  }

  /**
   * Where a deleted deal leaves to: back to the account, contact or dashboard it was opened from, which
   * still stand; anywhere else (one of its own quotes, say, deleted with it) to the opportunity list.
   */
  private leaveDeleted(): void {
    if (this.openedFrom !== null && /\/(account-detail|contact-detail)\/|\/dashboard(?:[/?#]|$)/.test(this.openedFrom)) {
      this.location.back();
      return;
    }
    this.router.navigate(['/crm/leads/opportunities-list']);
  }

  deleteOpp(): void {
    if (!this.opp) return;
    const finish = () => {
      this.showDeleteDialog = false;
      this.messageService.add({ severity: 'warn', summary: 'Deleted', life: 2000 });
      setTimeout(() => this.leaveDeleted(), 1600);
    };
    if (this.isRealOpp) {
      this.opportunitiesService.delete(this.opp.id).subscribe({
        next: finish,
        error: () => this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete opportunity.' })
      });
    } else {
      finish();
    }
  }
}
