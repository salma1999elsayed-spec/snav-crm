import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { newestFirst } from '../shared/newest-first.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ActivityChangesService } from '../shared/activity-changes.service';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, finalize, map, takeUntil } from 'rxjs/operators';
import { Router, ActivatedRoute } from '@angular/router';
import { ActivitiesService } from 'src/app/pages/CRM/activities/activities.service';
import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';
import { ActivityAccessService } from '../shared/activity-access.service';
import { DorpdownItem } from 'src/app/core/model/dorpdown-item';
import { AccountsService, extractApiErrorMessage } from '../accounts/accounts.service';
import { unwrapEnvelope } from '../api/crm-api.contract';
import { currentUserId, userDisplayName } from '../shared/user-display.util';
import { CrmUser, CrmUsersService } from '../shared/crm-users.service';
import { codeForUpdate, parseServerTimestamp, serverTimestamp } from '../crm-payload.util';
import { CrmPageApi, ServerFilter, ServerPageQuery } from '../shared/server-paging';
import { quietUnlessUnavailable } from 'src/app/shared/missing-endpoint';
import { TableLazyLoadEvent } from 'primeng/table';

type QuickFilter = 'all' | 'overdue' | 'today' | 'completed';
/** New Task's Type: a to-do, or a call to make. */
type TaskKind = 'todo' | 'call';

/** An activity type for a call ("Call", "Phone Call", "Outbound Call"). */
export function isCallType(label: unknown): boolean {
  return typeof label === 'string' && /\bcall\b/i.test(label);
}

/**
 * Master List View for /crm/activities (SLDS Activity Management).
 *
 * Rewritten to stop routing away to full pages for row actions — the previous version used the
 * generic <app-custom-grid2> wrapper wired to router.navigate() on every row click, including a
 * mis-wired "+" action that opened /crm/activities/tasks/:id using the ACTIVITY's id (that route
 * expects a real Task id, so it always 404'd into a blank page). Viewing/editing a row now opens
 * an inline right-hand drawer instead, so there is no more full-page navigation loop to chase.
 * Data loads once via a plain subscribe (no PrimeNG [lazy] onLazyLoad re-fire chain) and is
 * unsubscribed on destroy.
 */
@Component({
  selector: 'app-activities',
  templateUrl: './activities.component.html',
  styleUrls: ['./activities.component.css'],
})
export class ActivitiesComponent implements OnInit, OnDestroy {
  private destroyed$ = new Subject<void>();

  loading = true;
  /** Set when the last fetch failed, so the empty state can offer a Retry instead of implying there's simply no data. */
  loadError = false;
  /** Set when the last fetch came back 401/403 — a distinct empty state ("please sign in") from a generic failure. */
  isUnauthorized = false;
  pagePermissions: any;

  rows: any[] = [];
  filteredRows: any[] = [];
  /** Bound to <p-table>'s [(first)], reset to 0 whenever a filter changes so a narrowed result
   *  set never leaves the table stuck on a page index past the end (renders as a blank body). */
  tableFirst = 0;
  activeFilter: QuickFilter = 'all';
  searchText = '';

  statusOptions: DorpdownItem[] = [];
  typeOptions: DorpdownItem[] = [];
  priorityOptions: DorpdownItem[] = [];
  /** Task priorities (TaskPrioritys), which a task's taskPriorityId points at. */
  taskPriorityOptions: DorpdownItem[] = [];
  accountOptions: DorpdownItem[] = [];
  /** Who a new task can be assigned to (HR employees with a user account); the task keeps the user id. */
  users: CrmUser[] = [];

  // ── Advanced filters (Type / Related Entity / Assigned To / Date range) ──
  typeFilterValue: string | null = null;
  accountFilterValue: string | null = null;
  assignedToFilterText = '';
  dateFrom: Date | null = null;
  dateTo: Date | null = null;

  // ── Drawer (slide-out) — replaces the old full-page "view task" route ──
  drawerOpen = false;
  drawerLoading = false;
  drawerSaving = false;
  selectedRow: any = null;
  drawerForm: any = null;

  // ── + New Task dialog ──
  showNewTaskDialog = false;
  savingTask = false;
  newTask = { subject: '', dueDate: null as Date | null, priority: '', assignedTo: '', accountId: '', kind: 'todo' as TaskKind };
  /** New Task's Type: a to-do, or a call to make (an open task, unlike Log a Call). */
  readonly taskKindOptions: { label: string; value: TaskKind }[] = [{ label: 'To-Do', value: 'todo' }, { label: 'Call', value: 'call' }];

  // ── + New Event dialog ──
  showNewEventDialog = false;
  savingEvent = false;
  newEvent = { subject: '', startDateTime: null as Date | null, activityType: '', activityPriority: '', accountId: '' };

  // ── + Log a Call dialog ──
  showLogCallDialog = false;
  savingCall = false;
  newCall = { subject: 'Call', comments: '', accountId: '' };
  /** When the call being logged took place: now, when the dialog opened. */
  callLoggedAt = new Date();

  constructor(
    public dataService: ActivitiesService,
    private accountsService: AccountsService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private router: Router,
    private route: ActivatedRoute,
    private permissionService: PermissionService,
    private crmUsers: CrmUsersService,
  ) {}

  async ngOnInit() {
    // Permission resolution must never be able to block the data load below — if it throws or
    // hangs, the table would otherwise be left under [loading]="loading" forever with nothing
    // ever flipping it back to false, exactly the "permanent gray mask" bug this fixes.
    try {
      const [canView, canUpdate, canAdd, canDelete, canAddTask] = await Promise.all([
        this.permissionService.hasPermission(CRM_PERMISSIONS.ACTIVITIES.GET),
        this.permissionService.hasPermission(CRM_PERMISSIONS.ACTIVITIES.UPDATE),
        this.permissionService.hasPermission(CRM_PERMISSIONS.ACTIVITIES.ADD),
        this.permissionService.hasPermission(CRM_PERMISSIONS.ACTIVITIES.DELETE),
        this.permissionService.hasPermission(CRM_PERMISSIONS.TASKS.ADD),
      ]);
      this.pagePermissions = { canView, canUpdate, canAdd, canDelete, canAddTask };
    } catch (error) {
      console.error('Could not resolve Activities page permissions — defaulting to read-only.', error);
      this.pagePermissions = { canView: true, canUpdate: false, canAdd: false, canDelete: false, canAddTask: false };
    }

    this.loadLookups();
    this.crmUsers.users().pipe(takeUntil(this.destroyed$)).subscribe(list => {
      this.users = list;
      // The names are known now, so assigned task rows read as names.
      this.rows = this.rows.map(r => r.kind === 'task' ? { ...r, assignedTo: userDisplayName(r.assignedToId) } : r);
      this.filteredRows = this.rows;
    });
    // The lazy table asks for its first page itself (onLazyLoad).
  }

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  loadingLookups = false;

  private loadLookups(): void {
    this.loadingLookups = true;
    // Every source below catches its own errors so one bad lookup (most plausibly the real
    // HTTP call to Accounts, if the dev auth bypass has no token) can't sink the whole
    // forkJoin — a forkJoin errors as soon as ANY inner observable errors, taking every other
    // still-pending source down with it and leaving forkJoin's own subscribe() (below) with
    // nothing to call. The state/type/priority sources are local `of(...)` today, not real
    // HTTP, but are wrapped the same way on the assumption that's an implementation detail
    // liable to change, not a guarantee to rely on.
    forkJoin({
      state: this.dataService.getActivityState().pipe(
        catchError((err) => { quietUnlessUnavailable('[Activities] Could not load activity states.', err); return of([] as DorpdownItem[]); }),
      ),
      type: this.dataService.getActivityType().pipe(
        catchError((err) => { quietUnlessUnavailable('[Activities] Could not load activity types.', err); return of([] as DorpdownItem[]); }),
      ),
      taskPriority: this.dataService.getTaskPriority().pipe(
        catchError((err) => { quietUnlessUnavailable('[Activities] Could not load task priorities.', err); return of([] as DorpdownItem[]); }),
      ),
      priority: this.dataService.getActivityPriority().pipe(
        catchError((err) => { quietUnlessUnavailable('[Activities] Could not load activity priorities.', err); return of([] as DorpdownItem[]); }),
      ),
    }).pipe(
      takeUntil(this.destroyed$),
      // Belt-and-suspenders alongside the per-source catchError above: guarantees
      // loadingLookups can never get stuck true even if forkJoin itself somehow errors.
      finalize(() => { this.loadingLookups = false; }),
    ).subscribe({
      next: (res) => {
        this.statusOptions = res.state;
        this.typeOptions = res.type;
        this.priorityOptions = res.priority;
        this.taskPriorityOptions = res.taskPriority;
        // Rows come with their account's name (GetActivityPage); the account fields search the server.
      },
      error: (err) => {
        console.error('[Activities] Could not load filter/dropdown options.', err);
      },
    });
  }

  /** How many activities match on the server; the table holds the page shown. */
  totalRecords = 0;
  tableRows = 25;
  private readonly pageApi = inject(CrmPageApi);
  private searchTimer?: ReturnType<typeof setTimeout>;

  /** The table moved page or page size (lazy p-table): that page from the server. */
  onLazyLoad(event: TableLazyLoadEvent): void {
    this.tableFirst = event.first ?? 0;
    this.tableRows = event.rows ?? this.tableRows;
    this.loadActivities();
  }

  /** The quick filter, the advanced filters and the search, as GetActivityPage's filters. */
  private serverQuery(): ServerPageQuery {
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const iso = (d: Date) => d.toISOString();
    const filters: Record<string, ServerFilter | null> = {};
    if (this.activeFilter === 'today') {
      const start = startOfDay(new Date());
      filters['DueFrom'] = iso(start);
      filters['DueTo'] = iso(new Date(start.getTime() + 86400000 - 1));
    } else if (this.activeFilter === 'overdue') {
      filters['DueTo'] = iso(new Date());
      filters['Completed'] = 'false';
    } else if (this.activeFilter === 'completed') {
      filters['Completed'] = 'true';
    }
    if (this.dateFrom) { filters['DueFrom'] = iso(startOfDay(this.dateFrom)); }
    if (this.dateTo) { filters['DueTo'] = iso(new Date(startOfDay(this.dateTo).getTime() + 86400000 - 1)); }
    const typeLabel = this.typeOptions.find(o => o.value === this.typeFilterValue)?.label;
    if (typeLabel) { filters['ActivityType'] = typeLabel; }
    if (this.accountFilterValue) { filters['AccountId'] = this.accountFilterValue; }
    const assignee = this.assignedToFilterText.trim().toLowerCase();
    if (assignee) {
      const ids = this.users.filter(u => (u.name || '').toLowerCase().includes(assignee)).map(u => u.id);
      // No user by that name: nothing can match.
      filters['AssignedTo'] = { value: ids.length ? ids.join(',') : '00000000-0000-0000-0000-000000000000', op: 'in' };
    }
    return { search: this.searchText, filters };
  }

  /** One row of GetActivityPage as this table reads it. */
  private pageRow(r: any): any {
    return {
      id: r.id,
      kind: r.kind,
      createdAt: serverTimestamp(r.createdAt) ?? null,
      subject: r.subject || (r.kind === 'task' ? 'Task' : ''),
      activityType: r.activityType || '',
      activityTypeId: r.activityTypeId || '',
      accountId: r.accountId || '',
      account: r.accountName || '',
      deliveryDate: serverTimestamp(r.dueDate) ?? null,
      activityState: r.status || (r.kind === 'task' ? 'Not Started' : ''),
      activityPriority: r.priority || '',
      assignedToId: r.assignedTo || '',
      assignedTo: userDisplayName(r.assignedTo) || '',
      createdById: r.createdBy || '',
      description: r.description || '',
      completed: !!r.completed,
    };
  }

  /** One page of the user's meetings and events and every task and call (Tasks/GetActivityPage). */
  loadActivities(): void {
    this.loading = true;
    this.loadError = false;
    this.isUnauthorized = false;
    const pageIndex = Math.floor(this.tableFirst / this.tableRows) + 1;
    this.pageApi.action('Tasks', 'GetActivityPage', pageIndex, this.tableRows, this.serverQuery())
      .pipe(takeUntil(this.destroyed$), finalize(() => { this.loading = false; }))
      .subscribe({
        next: page => {
          this.rows = page.items.map(r => this.pageRow(r));
          this.filteredRows = this.rows;
          this.totalRecords = page.total;
        },
        error: (error: any) => {
          this.rows = [];
          this.filteredRows = [];
          this.totalRecords = 0;
          if (error?.status === 401 || error?.status === 403) {
            this.isUnauthorized = true;
          } else {
            this.loadError = true;
            this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not load activities.') });
          }
        },
      });
  }

  /** Ids of what was created on this page, newest first: they lead the list until it is left. */
  private createdHere: string[] = [];

  private rememberCreated(id: string | null | undefined): void {
    if (id) { this.createdHere = [id, ...this.createdHere.filter(x => x !== id)]; }
  }

  /** A server task (a call or a to-do) as a row of this list. */
  private taskRow(t: any): any {
    const isCall = !!t.callDisposition;
    return {
      id: t.id,
      createdAt: t.createdAt ?? null,
      kind: 'task',
      subject: t.description || (isCall ? 'Call' : 'Task'),
      activityType: isCall ? 'Call' : 'Task',
      accountId: t.accountId || '',
      account: this.accountName(t.accountId),
      deliveryDate: serverTimestamp(t.deliveryDate) ?? serverTimestamp(t.completedDateTime) ?? null,
      activityState: t.status || 'Not Started',
      activityPriority: t.taskPriority || '',
      assignedToId: t.assignedTo || '',
      assignedTo: userDisplayName(t.assignedTo) || '',
      createdById: t.createdBy || '',
      description: t.callDisposition || '',
    };
  }

  private accountName(id: string | null | undefined): string {
    return (id && this.accountOptions.find(o => o.value === id)?.label) || '';
  }

  /** The shell's sign-in page (there is no /crm/login). */
  goToLogin(): void {
    this.router.navigate(['/login']);
  }

  // ── Quick filters ──────────────────────────────────────────────────
  setFilter(f: QuickFilter): void {
    this.activeFilter = f;
    this.applyFilter();
  }

  isOverdue(row: any): boolean {
    const due = this.dueDateOf(row);
    return !!due && due.getTime() < Date.now() && !this.isCompleted(row);
  }

  private isDueToday(row: any): boolean {
    const due = this.dueDateOf(row);
    if (!due) return false;
    const now = new Date();
    return due.getFullYear() === now.getFullYear() && due.getMonth() === now.getMonth() && due.getDate() === now.getDate();
  }

  isCompleted(row: any): boolean {
    return /completed/i.test(row?.activityState || '');
  }

  dueDateOf(row: any): Date | null {
    const raw = row?.nextIntermediateDate || row?.deliveryDate || row?.startDateTime;
    if (!raw) return null;
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }

  /** Rows changed here (a status ticked, a call logged, a row deleted), shown at once; the server's copy comes with the next read. */
  private showRows(): void {
    this.filteredRows = [...this.rows];
  }

  /** The filters are the server's: page 1 again. */
  applyFilter(): void {
    this.tableFirst = 0;
    this.loadActivities();
  }

  /** Searches on the server once typing pauses. */
  onSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applyFilter(), 300);
  }

  clearAdvancedFilters(): void {
    this.typeFilterValue = null;
    this.accountFilterValue = null;
    this.assignedToFilterText = '';
    this.dateFrom = null;
    this.dateTo = null;
    this.applyFilter();
  }

  priorityStyle(priority: string): { background: string; color: string } {
    if (/high/i.test(priority || '')) return { background: 'var(--brand-danger-tint)', color: 'var(--brand-danger)' };
    if (/low/i.test(priority || '')) return { background: 'var(--brand-surface-subtle)', color: 'var(--brand-text-secondary)' };
    return { background: 'var(--brand-primary-tint)', color: 'var(--brand-primary)' };
  }

  // ── Row navigation: opens the drawer instead of routing away ────────
  private readonly activityAccess = inject(ActivityAccessService);
  private readonly activityChanges = inject(ActivityChangesService);

  /** Whether the signed-in user may change this row: its assignee, whoever logged it, or a CRM administrator. */
  canManageRow(row: any): boolean {
    return this.activityAccess.canManage({ assignedToId: row?.assignedToId, createdById: row?.createdById ?? row?.createdBy });
  }

  /** Says why a change was not offered, for a row the user may only read. */
  private refuseChange(row: any): boolean {
    if (this.canManageRow(row)) { return false; }
    this.messageService.add({ severity: 'warn', summary: 'Read only', detail: 'Only the assignee, whoever logged it, or a CRM administrator can change it.', life: 4000 });
    return true;
  }

  /** The drawer's meeting may be saved by the signed-in user. */
  drawerCanEdit = true;

  openDrawer(row: any): void {
    // A task or call has its own page; the drawer edits meetings and events.
    if (row?.kind === 'task') {
      this.router.navigate(['/crm/activities/tasks', row.id]);
      return;
    }
    this.selectedRow = row;
    this.drawerCanEdit = this.canManageRow(row);
    this.drawerOpen = true;
    this.drawerLoading = true;
    this.drawerForm = null;
    this.dataService.getById(row.id).pipe(takeUntil(this.destroyed$)).subscribe({
      next: (full: any) => {
        this.drawerForm = {
          id: full?.id ?? row.id,
          subject: full?.subject ?? row.subject ?? '',
          description: full?.description ?? row.description ?? '',
          arabicDescription: full?.arabicDescription ?? '',
          agenda: full?.agenda ?? '',
          summary: full?.summary ?? '',
          result: full?.result ?? '',
          interest: full?.interest ?? '',
          nextSteps: full?.nextSteps ?? '',
          actionPoints: full?.actionPoints ?? '',
          allDay: full?.allDay ?? false,
          startDateTime: parseServerTimestamp(full?.startDateTime),
          endDateTime: parseServerTimestamp(full?.endDateTime),
          nextIntermediateDate: parseServerTimestamp(full?.nextIntermediateDate),
          accountId: full?.accountId ?? '',
          activityStateId: full?.activityStateId ?? '',
          activityTypeId: full?.activityTypeId ?? '',
          activityPriorityId: full?.activityPriorityId ?? '',
          code: full?.code ?? row.code ?? '',
          opportunityId: full?.opportunityId ?? row.opportunityId ?? '',
          parentTaskId: full?.parentTaskId ?? row.parentTaskId ?? '',
        };
        this.drawerLoading = false;
      },
      error: (error: any) => {
        this.drawerLoading = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not load activity details.') });
      },
    });
  }

  closeDrawer(): void {
    this.drawerOpen = false;
    this.selectedRow = null;
    this.drawerForm = null;
  }

  saveDrawer(): void {
    if (!this.drawerForm || this.refuseChange(this.selectedRow)) return;
    this.drawerSaving = true;
    const f = this.drawerForm;
    const payload = {
      id: f.id,
      description: f.description,
      arabicDescription: f.arabicDescription,
      startDateTime: f.startDateTime,
      endDateTime: f.endDateTime,
      allDay: f.allDay,
      nextIntermediateDate: f.nextIntermediateDate,
      accountId: f.accountId,
      activityStateId: f.activityStateId,
      activityTypeId: f.activityTypeId,
      activityPriorityId: f.activityPriorityId,
      subject: f.subject,
      agenda: f.agenda,
      summary: f.summary,
      result: f.result,
      interest: f.interest,
      nextSteps: f.nextSteps,
      actionPoints: f.actionPoints,
      // The request replaces the whole meeting: its code, opportunity and thread are sent as they are,
      // or the save set the code to "string" and took the meeting off its opportunity.
      code: codeForUpdate(f.code), opportunityId: f.opportunityId, parentTaskId: f.parentTaskId,
    };
    this.dataService.edit(f.id, payload).pipe(map(body => unwrapEnvelope(body)), takeUntil(this.destroyed$)).subscribe({
      next: () => {
        this.drawerSaving = false;
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Activity updated.', life: 2500 });
        this.closeDrawer();
        this.loadActivities();
      },
      error: (error: any) => {
        this.drawerSaving = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not save changes.') });
      },
    });
  }

  // ── Quick-complete checkbox in the Status column ─────────────────────
  toggleComplete(row: any): void {
    if (this.refuseChange(row)) { return; }
    if (row?.kind === 'task') {
      const done = !this.isCompleted(row);
      const previous = row.activityState;
      row.activityState = done ? 'Completed' : 'Not Started';
      this.showRows();
      this.dataService.setTaskDone(row.id, done).pipe(takeUntil(this.destroyed$)).subscribe({
        next: () => this.messageService.add({ severity: 'success', summary: 'Updated', detail: `Marked as ${row.activityState}.`, life: 2000 }),
        error: (error: any) => {
          row.activityState = previous;
          this.showRows();
          this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not update status.') });
        },
      });
      return;
    }
    const completedOpt = this.statusOptions.find(o => /completed/i.test(o.label));
    const openOpt = this.statusOptions.find(o => /open/i.test(o.label));
    const nextOpt = this.isCompleted(row) ? openOpt : completedOpt;
    if (!nextOpt) return;

    const payload = {
      id: row.id,
      description: row.description,
      arabicDescription: row.arabicDescription,
      startDateTime: row.startDateTime,
      endDateTime: row.endDateTime,
      allDay: row.allDay,
      nextIntermediateDate: row.nextIntermediateDate,
      accountId: row.accountId,
      activityStateId: nextOpt.value,
      activityTypeId: row.activityTypeId,
      activityPriorityId: row.activityPriorityId,
      subject: row.subject,
      agenda: row.agenda,
      summary: row.summary,
      result: row.result,
      interest: row.interest,
      nextSteps: row.nextSteps,
      actionPoints: row.actionPoints,
      // The request replaces the whole meeting: its code, opportunity and thread are sent as they are,
      // or the save set the code to "string" and took the meeting off its opportunity.
      code: codeForUpdate(row.code), opportunityId: row.opportunityId, parentTaskId: row.parentTaskId,
    };
    const previousState = row.activityState;
    row.activityState = nextOpt.label;
    this.showRows();
    this.dataService.edit(row.id, payload).pipe(map(body => unwrapEnvelope(body)), takeUntil(this.destroyed$)).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: 'Updated', detail: `Marked as ${nextOpt.label}.`, life: 2000 });
      },
      error: (error: any) => {
        row.activityState = previousState;
        this.showRows();
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not update status.') });
      },
    });
  }

  // ── Delete ────────────────────────────────────────────────────────
  confirmDelete(item: any): void {
    if (this.refuseChange(item)) { return; }
    this.confirmationService.confirm({
      message: 'Are you sure you want to delete this Activity? This action cannot be undone.',
      header: 'Delete Activity',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        const delete$ = item.kind === 'task' ? this.dataService.deleteTask(item.id) : this.dataService.delete(item.id);
        delete$.subscribe({
          next: () => {
            this.rows = this.rows.filter(r => r.id !== item.id);
            this.showRows();
            // The record pages showing it read their timelines again.
            this.activityChanges.serverChanged();
            this.messageService.add({ severity: 'success', summary: 'Deleted', detail: 'The activity was deleted.' });
          },
          error: (error: any) => {
            this.messageService.add({ severity: 'error', summary: 'Could not delete', detail: extractApiErrorMessage(error, 'The activity was not deleted.') });
          },
        });
      },
    });
  }

  // ── + New Task ────────────────────────────────────────────────────
  openNewTaskDialog(): void {
    this.newTask = { subject: '', dueDate: null, priority: '', assignedTo: '', accountId: '', kind: 'todo' };
    this.showNewTaskDialog = true;
  }

  /**
   * A to-do, or a call to make: an open task (Not Started), the same record the record pages
   * create. A planned call carries the "Scheduled" disposition, as the calendar's do, which is what
   * lists it as a Call; Log a Call is the one for a call that took place. It used to send the
   * activity priority's id as a task priority, which no task priority has.
   */
  saveNewTask(): void {
    if (!this.newTask.subject.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Subject required', life: 3000 });
      return;
    }
    this.savingTask = true;
    this.dataService.createTask({
      subject: this.newTask.subject,
      status: 'Not Started',
      deliveryDate: this.newTask.dueDate,
      taskPriorityId: this.newTask.priority,
      assignedTo: this.newTask.assignedTo || '',
      accountId: this.newTask.accountId,
      ...(this.newTask.kind === 'call' ? { callDisposition: 'Scheduled' } : {}),
    }).subscribe({
      next: (id) => {
        this.rememberCreated(id);
        this.savingTask = false;
        this.showNewTaskDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Created', detail: 'Task created.', life: 2500 });
        this.loadActivities();
      },
      error: (error: any) => {
        this.savingTask = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not create task.') });
      },
    });
  }

  // ── + New Event ───────────────────────────────────────────────────
  /**
   * The types an event can have: not a call. A call saved as an event started Open, so a call that
   * was made sat in the list as an open "Phone Call"; calls go through Log a Call (done) or New
   * Task with Type Call (to make).
   */
  get eventTypeOptions(): any[] {
    return (this.typeOptions || []).filter((o: any) => !isCallType(o?.label));
  }

  openNewEventDialog(): void {
    this.newEvent = { subject: '', startDateTime: null, activityType: '', activityPriority: '', accountId: '' };
    this.showNewEventDialog = true;
  }

  saveNewEvent(): void {
    if (!this.newEvent.subject.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Subject required', life: 3000 });
      return;
    }
    this.savingEvent = true;
    const openOpt = this.statusOptions.find(o => /open/i.test(o.label));
    const when = this.newEvent.startDateTime ?? new Date();
    // The server keeps 3–200 characters in both descriptions, and an event lasts an hour unless set.
    const subject = this.newEvent.subject.trim();
    const description = (subject.length >= 3 ? subject : `Event: ${subject}`).slice(0, 200);
    const payload = {
      subject,
      description,
      arabicDescription: description,
      startDateTime: when,
      endDateTime: new Date(when.getTime() + 3600000),
      allDay: false,
      nextIntermediateDate: when,
      accountId: this.newEvent.accountId,
      activityStateId: openOpt?.value ?? '',
      activityTypeId: this.newEvent.activityType,
      activityPriorityId: this.newEvent.activityPriority,
      agenda: '', summary: '', result: '', interest: '', nextSteps: '', actionPoints: '',
      code: 'string',
    };
    // A rejected save comes back as HTTP 200 with the failure inside the envelope.
    this.dataService.add(payload).pipe(map(body => unwrapEnvelope<any>(body))).subscribe({
      next: (saved) => {
        this.rememberCreated(saved?.id);
        this.savingEvent = false;
        this.showNewEventDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Created', detail: 'Event created.', life: 2500 });
        this.loadActivities();
      },
      error: (error: any) => {
        this.savingEvent = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not create event.') });
      },
    });
  }

  // ── + Log a Call ──────────────────────────────────────────────────
  openLogCallDialog(): void {
    this.newCall = { subject: 'Call', comments: '', accountId: '' };
    this.callLoggedAt = new Date();
    this.showLogCallDialog = true;
  }

  /**
   * A call that took place: a completed task with the comments as its disposition, as the record
   * pages log it. It used to be posted as a meeting with an empty Arabic description, which the
   * server rejects (3 characters at least), so every call failed.
   */
  saveNewCall(): void {
    if (!this.newCall.subject.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Subject required', life: 3000 });
      return;
    }
    this.savingCall = true;
    // Logging a call says it took place: Completed, dated now. Never sent as an open task.
    const call = {
      subject: this.newCall.subject,
      status: 'Completed' as const,
      deliveryDate: new Date(),
      callDisposition: this.newCall.comments.trim() || 'Logged',
      accountId: this.newCall.accountId,
    };
    this.dataService.createTask(call).subscribe({
      next: (id) => {
        this.rememberCreated(id);
        this.savingCall = false;
        this.showLogCallDialog = false;
        // In the list at once, Completed (green), before the reload brings the server's copy.
        if (id) {
          this.rows = [this.taskRow({
            id, description: call.subject, callDisposition: call.callDisposition, status: call.status,
            deliveryDate: call.deliveryDate.toISOString(), completedDateTime: call.deliveryDate.toISOString(),
            accountId: call.accountId, assignedTo: currentUserId(),
          }), ...this.rows.filter(r => r.id !== id)];
          this.showRows();
        }
        this.messageService.add({ severity: 'success', summary: 'Logged', detail: 'Call logged as Completed.', life: 2500 });
        this.loadActivities();
      },
      error: (error: any) => {
        this.savingCall = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Could not log call.') });
      },
    });
  }
}
