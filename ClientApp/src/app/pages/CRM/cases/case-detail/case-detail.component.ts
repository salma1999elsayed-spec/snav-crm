import { CommonModule } from '@angular/common';
import { CrmPageApi } from '../../shared/server-paging';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { inject, Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MenuItem, MessageService } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { crmRowMenu } from '../../shared/record-actions/crm-record-actions';
import { BulkStatusOption, CrmBulkStatusDialogComponent } from '../../shared/record-actions/crm-bulk-status-dialog.component';
import { CaseAccessService, CaseDeleteDialogComponent } from '../case-delete-dialog/case-delete-dialog.component';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, Subscription, catchError, finalize, map, of, tap, throwError } from 'rxjs';
import { ContactService } from '../../contacts/contact.service';
import {
  CaseActivityRecord, CaseActivityType, CaseApiService, CaseChange, CrmCase, caseErrorText, caseOwnerName,
} from '../case-api.service';
import { AttachedArticle, CaseArticleService } from '../case-articles.service';
import { CaseEscalationRow, CaseEscalationService } from '../case-escalation.service';
import { CrmKnowledgeArticle } from '../../leads/knowlegde/knowledge-article-api.service';
import { QueueAdminService, QueueUser } from '../../queues/queue-admin.service';
import { RecordTimelineService } from '../../shared/record-timeline.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { CrmActivityDialogsComponent } from '../../shared/communication/crm-activity-dialogs.component';
import {
  ActivityDialogContext, ActivityDraft, CallDraft, TaskDraft, callDisposition, taskServerFields,
} from '../../shared/communication/activity-drafts';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { userDisplayName } from '../../shared/user-display.util';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';

/** The Status/Priority/Origin options mirror the New Case dialog on the Cases list. */
const STATUS_OPTIONS = [
  { label: 'New', value: 'New' },
  { label: 'Working', value: 'Working' },
  { label: 'Waiting on Customer', value: 'Waiting on Customer' },
  { label: 'Escalated', value: 'Escalated' },
  { label: 'Closed', value: 'Closed' },
];
const PRIORITY_OPTIONS = [
  { label: 'High', value: 'High' },
  { label: 'Medium', value: 'Medium' },
  { label: 'Low', value: 'Low' },
];
const ORIGIN_OPTIONS = [
  { label: '--None--', value: '' },
  { label: 'Email', value: 'Email' },
  { label: 'Phone', value: 'Phone' },
  { label: 'Web', value: 'Web' },
  // Cases opened from a conversation take its channel (Conversations/v1 create-case).
  { label: 'WhatsApp', value: 'WhatsApp' },
  { label: 'Facebook', value: 'Facebook' },
  { label: 'Instagram', value: 'Instagram' },
  { label: 'LinkedIn', value: 'LinkedIn' },
];

/**
 * Case Detail at /crm/leads/service/cases/:id. Everything on it is the server's, read when the page opens: the case
 * (CaseApiService), its attached and suggested articles (CaseArticleService), its calls and tasks (Tasks by CaseId)
 * and its escalations (CaseEscalationService). Each part shows a loader while it waits and says why with Try again
 * when it cannot be read; a change goes to the server first and the page shows the server's answer.
 */
@Component({
  selector: 'app-case-detail',
  standalone: true,
  imports: [CrmDatePipe,
    CommonModule, FormsModule, RouterModule, ButtonModule, DialogModule, DropdownModule,
    InputTextModule, InputTextareaModule, ToastModule, TooltipModule, CrmRecordNotesComponent, CrmRecordFilesComponent,
    CrmActivityDialogsComponent, CrmDescriptionComponent, MenuModule, CrmBulkStatusDialogComponent, CaseDeleteDialogComponent,
  ],
  providers: [MessageService],
  templateUrl: './case-detail.component.html',
  styleUrls: ['./case-detail.component.scss'],
})
export class CaseDetailComponent implements OnInit, OnDestroy {
  private readonly pageApi = inject(CrmPageApi);

  readonly statusOptions = STATUS_OPTIONS;
  readonly priorityOptions = PRIORITY_OPTIONS;
  readonly originOptions = ORIGIN_OPTIONS;
  /** The path bar walks the same real statuses the Status dropdown and Cases list use. */
  readonly statusPath = STATUS_OPTIONS;

  caseId = '';
  record: CrmCase | null = null;
  form: Partial<CrmCase> = {};
  /** The case was asked of the server and it answered (with the case, or with none). */
  loaded = false;
  loading = false;
  loadError = '';
  /** A change to the case is on its way to the server: the buttons that change it wait. */
  saving = false;

  // ── Activity (Log a Call / New Task) ────────────────────────────────────
  // The standard dialogs every record page uses (crm-activity-dialogs), Assigned To and all. Saved on the server as
  // Tasks with the case's id, and read back from there.
  @ViewChild('activityDialogs') activityDialogs?: CrmActivityDialogsComponent;
  savingActivity = false;
  feedEntries: CaseActivityRecord[] = [];
  activitiesLoading = false;
  activitiesError = '';

  /** The view or the edit form of the case's fields (Edit in the header). */
  editing = false;

  private contacts: { id?: string | null; email?: string | null; firstName?: string; lastName?: string; accountId?: string | null }[] = [];
  private sub = new Subscription();
  private loadSub?: Subscription;
  private partSubs = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private caseApi: CaseApiService,
    private messageService: MessageService,
    private caseArticles: CaseArticleService,
    private escalationService: CaseEscalationService,
    private queueAdmin: QueueAdminService,
    private recordTimeline: RecordTimelineService,
    private contactService: ContactService,
    private crmUsers: CrmUsersService,
  ) { }

  ngOnInit(): void {
    this.sub.add(this.route.paramMap.subscribe(params => {
      this.caseId = params.get('id') || '';
      this.load();
    }));
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    this.loadSub?.unsubscribe();
    this.partSubs.unsubscribe();
  }

  /** Reads the case from the server, then what hangs off it. A failure says why and offers Try again. */
  load(): void {
    this.loadSub?.unsubscribe();
    this.partSubs.unsubscribe();
    this.partSubs = new Subscription();
    this.loading = true;
    this.loadError = '';
    this.editing = false;
    const id = this.caseId;
    this.loadSub = this.caseApi.get(id).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: found => {
        this.loaded = true;
        this.show(found);
        if (!found) { return; }
        this.loadLinkedContact(found);
        this.loadActivities();
        this.loadArticles();
        this.loadEscalations();
        // Opened with Edit from a Cases list (?edit=1): the edit form opens at once.
        if (this.route.snapshot?.queryParamMap?.get('edit') === '1') { this.startEdit(); }
      },
      error: err => {
        this.record = null;
        this.loadError = caseErrorText(err);
      },
    });
  }

  /** Shows the case as the server answered it. */
  private show(c: CrmCase | null): void {
    this.record = c;
    this.form = c ? { ...c } : {};
  }

  /** The case owner's name. */
  get ownerName(): string {
    return caseOwnerName(this.record) || '—';
  }

  // ── The header's ▾, as on every record page: Change Owner, Change Status, — Escalate, — Delete ──
  private readonly router = inject(Router);
  private readonly caseAccess = inject(CaseAccessService);
  showStatusDialog = false;
  showDeleteCase = false;
  readonly statusDialogOptions: BulkStatusOption[] = STATUS_OPTIONS.map(o => ({ label: o.label, value: o.value }));

  get moreActions(): MenuItem[] {
    const kase = this.record;
    if (!kase) { return []; }
    const closed = kase.status === 'Closed';
    return crmRowMenu({
      records: 'cases',
      changeOwner: { run: () => this.openChangeOwner() },
      changeStatus: { run: () => { this.showStatusDialog = true; }, allowed: !closed, hint: 'Reopen the case to change its status.' },
      delete: { run: () => { this.showDeleteCase = true; }, allowed: this.caseAccess.canDelete(kase),
        hint: 'Only the case owner or an administrator can delete this case.' },
      more: [{ label: 'Escalate', icon: 'pi pi-arrow-up', disabled: closed, command: () => this.openEscalation() }],
    });
  }

  get statusDialogNames(): Record<string, string> {
    return this.record ? { [this.record.id]: this.record.caseNumber || this.record.subject || 'This case' } : {};
  }

  /** The case's status, saved on the server, and shown once it has it. */
  readonly applyStatusFromDialog = (_id: string, status: string): Observable<unknown> => {
    const record = this.record;
    if (!record) { return throwError(() => new Error('The case is no longer here.')); }
    return this.caseApi.update(record, { status }).pipe(tap(saved => { if (this.record?.id === saved.id) { this.show(saved); } }));
  };

  /** A deleted case leaves its page for the Cases list. */
  onCaseDeleted(): void {
    this.router.navigate(['/crm/leads/service']);
  }

  /**
   * Saves a change on the server first; the page shows the case as the server answered, or says why it did not take
   * it. `done` runs once it is saved.
   */
  private saveChange(change: CaseChange, done?: (saved: CrmCase) => void): void {
    const record = this.record;
    if (!record || this.saving) { return; }
    this.saving = true;
    this.caseApi.update(record, change).pipe(finalize(() => { this.saving = false; })).subscribe({
      next: saved => {
        if (this.record?.id !== saved.id) { return; }
        this.show(saved);
        this.messageService.add({ severity: 'success', summary: 'Case saved', life: 2000 });
        done?.(saved);
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Case not saved', detail: caseErrorText(err), life: 6000 }),
    });
  }

  // ── Edit ───────────────────────────────────────────────────────────────

  startEdit(): void {
    if (!this.record) { return; }
    this.form = { ...this.record };
    this.loadQueueOptions(this.record);
    this.editing = true;
  }

  /**
   * The edit form's queues: "None", the active queues that take cases, and the case's own queue even when it no longer
   * would (so opening Edit never drops it). Read each time Edit opens.
   */
  queueOptions: { label: string; value: string }[] = [{ label: 'None', value: '' }];

  private loadQueueOptions(c: CrmCase): void {
    const own = c.queueId ? [{ label: c.queueName || 'Current queue', value: c.queueId }] : [];
    this.queueOptions = [{ label: 'None', value: '' }, ...own];
    this.partSubs.add(this.caseApi.caseQueues().subscribe({
      next: queues => {
        const options = queues.map(q => ({ label: q.name, value: q.id }));
        const keepOwn = own.filter(o => !options.some(q => q.value === o.value));
        this.queueOptions = [{ label: 'None', value: '' }, ...keepOwn, ...options];
      },
      error: () => { /* the case's own queue and None stay choosable */ },
    }));
  }

  cancelEdit(): void {
    this.form = this.record ? { ...this.record } : {};
    this.editing = false;
  }

  saveEdit(): void {
    if (!this.record) { return; }
    const subject = (this.form.subject || '').trim();
    if (!subject) {
      this.messageService.add({
        severity: 'warn', summary: 'Subject required',
        detail: 'Please enter a subject before saving.', life: 3500,
      });
      return;
    }
    const wasEditing = this.form;
    this.saveChange({
      subject, description: wasEditing.description ?? '', status: wasEditing.status, priority: wasEditing.priority,
      origin: wasEditing.origin ?? '', queueId: wasEditing.queueId ?? '',
    }, () => { this.editing = false; });
  }

  // ── Contact Information links ──────────────────────────────────────────

  /** The case's contact, read by its id: its email is what an email to it is sent to. */
  private loadLinkedContact(c: CrmCase): void {
    this.contacts = [];
    if (!c.contactId) { return; }
    this.partSubs.add(this.pageApi.page('Contacts', 1, 6, { filters: { Id: c.contactId } }).pipe(
      map(page => page.items.map((dto: any) => this.contactService.toView(dto))),
      catchError(() => of([])),
    ).subscribe(list => { this.contacts = list as any[]; }));
  }

  private get linkedContact() {
    const id = this.record?.contactId;
    return id ? this.contacts.find(c => (c.id || '').toLowerCase() === id.toLowerCase()) ?? null : null;
  }

  get contactLinkId(): string | null {
    return this.record?.contactId || null;
  }

  get contactLabel(): string {
    const c = this.linkedContact;
    return this.record?.contactName || (c ? `${c.firstName || ''} ${c.lastName || ''}`.trim() : '') || (this.contactLinkId ? 'View contact' : '');
  }

  get accountLinkId(): string | null {
    return this.record?.accountId || null;
  }

  get accountLabel(): string {
    return this.record?.accountName || (this.accountLinkId ? 'View account' : '');
  }

  // ── Close Case ─────────────────────────────────────────────────────────

  /** Closes the case on the server: its status becomes Closed. */
  closeCase(): void {
    if (!this.record || this.record.status === 'Closed') { return; }
    this.saveChange({ status: 'Closed' }, () => { this.editing = false; });
  }

  // ── Change Owner ───────────────────────────────────────────────────────
  // A user, as on the Cases list: the server keeps the owner's user id.

  showChangeOwner = false;
  newOwnerId: string | null = null;
  ownerUsers: CrmUser[] = [];
  loadingOwners = false;

  openChangeOwner(): void {
    if (!this.record) { return; }
    this.newOwnerId = this.record.ownerId || null;
    this.showChangeOwner = true;
    if (!this.ownerUsers.length) {
      this.loadingOwners = true;
      this.crmUsers.users().pipe(finalize(() => { this.loadingOwners = false; }))
        .subscribe(list => { this.ownerUsers = list; });
    }
  }

  confirmChangeOwner(): void {
    const owner = this.ownerUsers.find(o => o.id === this.newOwnerId);
    if (!this.record || !owner) { return; }
    this.saveChange({ ownerId: owner.id }, () => {
      this.showChangeOwner = false;
      this.messageService.add({ severity: 'success', summary: 'Owner changed', detail: `Now owned by ${owner.name}.`, life: 3000 });
    });
  }

  // ── Knowledge ──────────────────────────────────────────────────────────
  // Articles attached to the case, and published ones matching its subject and description, read from the server.

  attachedArticles: AttachedArticle[] = [];
  suggestedArticles: CrmKnowledgeArticle[] = [];
  articlesLoading = false;
  articlesError = '';
  /** An article being attached or detached: the Attach and Detach buttons wait for the server. */
  articleBusy = false;
  /** The article whose summary and body are shown. */
  openArticleId: string | null = null;

  /** Reads the case's attached articles, then the suggestions that leave them out. */
  loadArticles(): void {
    const record = this.record;
    if (!record) { return; }
    this.articlesLoading = true;
    this.articlesError = '';
    this.partSubs.add(this.caseArticles.forCase(record.id).pipe(finalize(() => { this.articlesLoading = false; })).subscribe({
      next: list => {
        if (this.record?.id !== record.id) { return; }
        this.attachedArticles = list;
        this.loadSuggestions();
      },
      error: err => { this.attachedArticles = []; this.suggestedArticles = []; this.articlesError = caseErrorText(err); },
    }));
  }

  private loadSuggestions(): void {
    const record = this.record;
    if (!record) { return; }
    const attached = this.attachedArticles.map(a => a.link.articleId);
    this.partSubs.add(this.caseArticles.suggestionsFor(record.subject, record.description, attached).subscribe({
      next: list => { if (this.record?.id === record.id) { this.suggestedArticles = list; } },
      // Suggestions are a help, not the case's own: none are shown when they cannot be read.
      error: () => { this.suggestedArticles = []; },
    }));
  }

  trackByLink(_: number, a: AttachedArticle): string {
    return a.link.id;
  }

  /** Opens or closes an article's summary and body. Nothing is sent: the view count is the server's. */
  toggleArticle(articleId: string): void {
    this.openArticleId = this.openArticleId === articleId ? null : articleId;
  }

  attachArticle(article: CrmKnowledgeArticle): void {
    const record = this.record;
    if (!record || this.articleBusy) { return; }
    this.articleBusy = true;
    this.caseArticles.attach(record.id, article).pipe(finalize(() => { this.articleBusy = false; })).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Article attached', detail: article.title, life: 2000 });
        this.loadArticles();
      },
      error: err => this.messageService.add({ severity: 'warn', summary: 'Not attached', detail: caseErrorText(err), life: 5000 }),
    });
  }

  detachArticle(attached: AttachedArticle): void {
    if (this.articleBusy) { return; }
    this.articleBusy = true;
    this.caseArticles.detach(attached.link.id).pipe(finalize(() => { this.articleBusy = false; })).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'info', summary: 'Article detached', detail: attached.article?.title || attached.link.title, life: 2000,
        });
        this.loadArticles();
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Not detached', detail: caseErrorText(err), life: 5000 }),
    });
  }

  // ── Escalation ─────────────────────────────────────────────────────────
  // Raising the case above its owner, with a reason. The server moves it to Escalated; the case is read again to
  // show that.

  escalations: CaseEscalationRow[] = [];
  escalationsLoading = false;
  escalationsError = '';
  showEscalation = false;
  escalating = false;
  escalateTo = '';
  escalationReason = '';
  /** People the case can be escalated to, from the HR employee list; a name can also be typed. */
  escalationTargets: QueueUser[] = [];

  loadEscalations(): void {
    const id = this.record?.id;
    if (!id) { this.escalations = []; return; }
    this.escalationsLoading = true;
    this.escalationsError = '';
    this.partSubs.add(this.escalationService.forCase(id).pipe(finalize(() => { this.escalationsLoading = false; })).subscribe({
      next: list => { if (this.record?.id === id) { this.escalations = list; } },
      error: err => { this.escalations = []; this.escalationsError = caseErrorText(err); },
    }));
  }

  openEscalation(): void {
    if (!this.record || this.record.status === 'Closed') { return; }
    this.escalateTo = '';
    this.escalationReason = '';
    this.showEscalation = true;
    if (!this.escalationTargets.length) {
      this.queueAdmin.users().subscribe(users => { this.escalationTargets = users; });
    }
  }

  confirmEscalation(): void {
    const record = this.record;
    if (!record || this.escalating || !this.escalateTo.trim() || !this.escalationReason.trim()) { return; }
    this.escalating = true;
    this.escalationService.escalate(record.id, this.escalateTo.trim(), this.escalationReason.trim())
      .pipe(finalize(() => { this.escalating = false; })).subscribe({
        next: row => {
          this.showEscalation = false;
          this.messageService.add({ severity: 'success', summary: 'Case escalated', detail: `Escalated to ${row.escalatedTo}.` });
          // The server moved the case to Escalated: the case and its escalations are read again.
          this.load();
        },
        error: err => this.messageService.add({ severity: 'error', summary: 'Not escalated', detail: caseErrorText(err), life: 5000 }),
      });
  }

  // ── Status path bar ────────────────────────────────────────────────────

  get currentStatusIndex(): number {
    return this.statusPath.findIndex(s => s.value === (this.editing ? this.form.status : this.record?.status));
  }

  /**
   * A click saves the status on the server right away; Closed closes the case. While the case is being edited it only
   * sets the form's status, which Save sends with the rest of the edit.
   */
  selectStatus(status: string): void {
    if (!this.record || this.saving) { return; }
    if (this.editing) { this.form.status = status; return; }
    if (this.record.status === status) { return; }
    this.saveChange({ status });
  }

  /** Turns "Waiting on Customer" into "waiting-on-customer" for the badge/path CSS classes. */
  statusSlug(status: string | undefined): string {
    return (status ?? '').toLowerCase().replace(/\s+/g, '-');
  }

  /** Reads the case's calls and tasks from the server (Tasks by CaseId), which every user sees. */
  loadActivities(): void {
    const caseId = this.record?.id;
    if (!caseId) { return; }
    this.activitiesLoading = true;
    this.activitiesError = '';
    this.partSubs.add(this.caseApi.activities(caseId).pipe(finalize(() => { this.activitiesLoading = false; })).subscribe({
      next: list => { if (this.record?.id === caseId) { this.feedEntries = list; } },
      error: err => { this.feedEntries = []; this.activitiesError = caseErrorText(err); },
    }));
  }

  // ── Activity dialogs ───────────────────────────────────────────────────

  /** Who the activities are with (the case's contact). */
  get activityContext(): ActivityDialogContext {
    const r = this.record;
    const contactId = this.contactLinkId;
    return {
      recordType: 'case', recordName: r ? `Case ${r.caseNumber}` : 'Case',
      who: contactId ? { id: contactId, name: this.contactLabel } : null,
      emailTo: this.linkedContact?.email ?? '',
      mergeFields: {
        'Recipient.Name': this.contactLabel, 'Record.Name': r?.subject || '', 'Account.Name': r?.accountName || '',
      },
    };
  }

  openComposer(type: CaseActivityType): void {
    this.activityDialogs?.open(type === 'Call' ? 'call' : 'task');
  }

  onActivitySave(draft: ActivityDraft): void {
    switch (draft.kind) {
      case 'call': return this.saveCall(draft);
      case 'task': return this.saveTask(draft);
      default: this.activityDialogs?.close();
    }
  }

  private saveCall(d: CallDraft): void {
    this.saveOnServer(this.recordTimeline.logCall({ caseId: this.caseId }, {
      subject: d.subject, result: callDisposition(d), date: d.when, assignedTo: d.assignedTo,
    }), 'Call', d.subject);
  }

  private saveTask(d: TaskDraft): void {
    const due = d.dueDate || new Date();
    this.saveOnServer(this.recordTimeline.logTask({ caseId: this.caseId }, {
      ...taskServerFields(d), subject: d.subject, dueDate: new Date(due), status: d.status, assignedTo: d.assignedTo,
    }), 'Task', d.subject);
  }

  /** Saved on the server first, then read back; the dialog stays open with the server's reason when it is not. */
  private saveOnServer(request: ReturnType<RecordTimelineService['logTask']>, type: CaseActivityType, subject: string): void {
    if (this.savingActivity) { return; }
    this.savingActivity = true;
    this.sub.add(request.pipe(finalize(() => { this.savingActivity = false; })).subscribe(id => {
      if (!id) {
        this.activityDialogs?.fail(this.recordTimeline.lastFailure || 'The server did not save it. Try again.');
        return;
      }
      this.activityDialogs?.close();
      this.messageService.add({ severity: 'success', summary: `${this.composerLabel(type)} logged`, detail: subject, life: 2000 });
      this.loadActivities();
    }));
  }

  /** "Assigned to <name>" on a call or task. */
  feedByLine(entry: CaseActivityRecord): string {
    const name = (entry.assignedToId && userDisplayName(entry.assignedToId)) || entry.author;
    return name ? `Assigned to ${name}` : '';
  }

  composerLabel(type: CaseActivityType): string {
    return type === 'Call' ? 'Log a Call' : 'New Task';
  }

  feedIcon(type: CaseActivityType): string {
    return type === 'Call' ? 'pi pi-phone' : 'pi pi-check-square';
  }
}
