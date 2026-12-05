import { caseDetailLink } from '../../cases/case-routes';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { ActivitiesService } from '../activities.service';
import { TaskRequestDto } from '../activity-task';
import { openTeamsChat } from '../../../../shared/communication.utils';
import { TaskComment, TaskCommentService } from './task-comment.service';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { unwrapEnvelope } from '../../api/crm-api.contract';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { AccountsService } from '../../accounts/accounts.service';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { LeadsService } from '../../leads/leads.service';
import { ContactService } from '../../contacts/contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { ActivityChangesService } from '../../shared/activity-changes.service';
import { currentUserId } from '../../shared/user-display.util';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

/** What a task is as the standard TaskSubtype: a call, or a to-do. */
export type TaskKind = 'Call' | 'Task';

/** A record the task is about, with its name and the page it opens on. */
export interface RecordLink {
  type: string;
  id: string;
  name: string;
  link: any[] | null;
}

/** The task as this page edits it. */
interface TaskView {
  id: string;
  kind: TaskKind;
  subject: string;
  /** A call's comments (its result on the server), a task's description. */
  notes: string;
  status: string;
  priority: string;
  /** yyyy-MM-dd, local: a call's date, a task's due date. */
  date: string;
  /** HH:mm, local: when the call took place. */
  time: string;
  assignedTo: string;
}

const EMPTY_TASK: TaskView = {
  id: '', kind: 'Task', subject: '', notes: '', status: 'Not Started', priority: '', date: '', time: '', assignedTo: '',
};

/** The server keeps up to 100 characters of a call's result, 200 of a task's description. */
const CALL_NOTES_MAX = 100;
const TASK_NOTES_MAX = 200;

/**
 * The full record of a task or a call (a task with a call result on the server). It says which it
 * is, shows who it is about (the lead or contact) and what (the account, opportunity or case) as
 * links, the call's date and time or the task's due date, and the activity it follows up on.
 */
@Component({
  selector: 'app-task-detail',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, FormsModule, RouterModule, ButtonModule, DropdownModule, InputTextModule, InputTextareaModule, ToastModule],
  providers: [MessageService],
  templateUrl: './task-detail.component.html',
  styleUrl: './task-detail.component.css'
})
export class TaskDetailComponent implements OnInit {
  task: TaskView = { ...EMPTY_TASK };
  loading = true;
  saving = false;
  readonly statusOptions = ['Not Started', 'In Progress', 'Completed', 'Deferred'];

  /** Who it is about (WhoId): the lead or contact. */
  who: RecordLink | null = null;
  /** What it is about (Related To): the account, opportunity or case. */
  what: RecordLink | null = null;
  /** The activity it follows up on (ParentTaskId). */
  parent: RecordLink | null = null;

  /** The server's copy of the task, which a save is merged onto. */
  private server: any = null;
  users: CrmUser[] = [];
  /** Whether this page was opened from another page of the app, which Back returns to. */
  private readonly openedFromApp: boolean;
  private readonly destroyRef = inject(DestroyRef);
  private readonly activityChanges = inject(ActivityChangesService);
  private readonly activityAccess = inject(ActivityAccessService);

  /** Whether the signed-in user may change this task: its assignee, whoever logged it, or a CRM administrator. */
  get canEdit(): boolean {
    return !this.server || this.activityAccess.canManage({ assignedToId: guid(this.server.assignedTo), createdById: guid(this.server.createdBy) });
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private location: Location,
    private activitiesService: ActivitiesService,
    private commentService: TaskCommentService,
    private messageService: MessageService,
    private crmUsers: CrmUsersService,
    private leadsService: LeadsService,
    private contactService: ContactService,
    private accountsService: AccountsService,
    private opportunitiesService: OpportnitiesService,
  ) {
    this.openedFromApp = !!this.router.getCurrentNavigation()?.previousNavigation;
  }

  get isCall(): boolean { return this.task.kind === 'Call'; }
  /** A call that took place: Completed. A call still to make is due, like a task. */
  get isLoggedCall(): boolean { return this.isCall && this.task.status === 'Completed'; }
  get dateLabel(): string { return this.isLoggedCall ? 'Call Date' : 'Due Date'; }
  /** Description; "Comments" is the discussion further down. */
  get notesLabel(): string { return 'Description'; }
  get notesMax(): number { return this.isCall ? CALL_NOTES_MAX : TASK_NOTES_MAX; }
  get kindIcon(): string { return this.isCall ? 'pi pi-phone' : 'pi pi-check-square'; }

  ngOnInit(): void {
    this.crmUsers.users().subscribe(list => this.users = list);
    // A follow-up link opens another task on this same page, so the id is followed, not read once.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => this.load(params.get('id') ?? ''));
  }

  private load(id: string): void {
    this.loading = true;
    this.server = null;
    this.task = { ...EMPTY_TASK };
    this.who = this.what = this.parent = null;
    this.loadComments(id);
    this.activitiesService.taskForPage(id).subscribe({
      next: response => {
        let server: any;
        try { server = unwrapEnvelope<any>(response); } catch { server = null; }
        this.server = server && server.id ? server : null;
        if (this.server) { this.showServerTask(this.server); }
        this.loading = false;
      },
      error: () => { this.loading = false; },
    });
  }

  private showServerTask(server: any): void {
    this.task = taskFromServer(server);
    this.resolveLinks(server);
  }

  /**
   * Who, what and the parent, by name. The server names them on GetById; until the gateway passes
   * those names on, each is read from its own record.
   */
  private resolveLinks(t: any): void {
    const leadId = guid(t.leadId), contactId = guid(t.contactId);
    const accountId = guid(t.accountId), opportunityId = guid(t.opportunityId), caseId = guid(t.caseId);
    if (leadId) {
      this.named('Lead', leadId, ['/crm/leads/detail', leadId], t.leadName,
        () => this.leadsService.getById(leadId).pipe(map((l: any) => [l?.firstName, l?.lastName].filter(Boolean).join(' ') || l?.company)))
        .subscribe(link => this.who = link);
    } else if (contactId) {
      this.named('Contact', contactId, ['/crm/leads/contact-detail', contactId], t.contactName,
        () => this.contactService.getContactById(contactId).pipe(map((c: any) => c?.fullName || [c?.firstName, c?.lastName].filter(Boolean).join(' '))))
        .subscribe(link => this.who = link);
    }
    if (opportunityId) {
      this.named('Opportunity', opportunityId, ['/crm/leads/opportunity-detail', opportunityId], t.opportunityName,
        () => this.opportunitiesService.getById(opportunityId).pipe(map((o: any) => o?.name || o?.description)))
        .subscribe(link => this.what = link);
    } else if (accountId) {
      this.named('Account', accountId, ['/crm/leads/account-detail', accountId], t.accountName,
        () => this.accountsService.getById(accountId).pipe(map((a: any) => a?.name || a?.description)))
        .subscribe(link => this.what = link);
    } else if (caseId) {
      this.what = { type: 'Case', id: caseId, name: 'Case', link: caseDetailLink(caseId) };
    }
    const parentId = guid(t.parentTaskId);
    if (parentId) {
      this.parentOf(parentId, t.parentSubject, t.parentType).subscribe(link => this.parent = link);
    }
  }

  /** A link to a record, with the name the server gave, or else the one its own record has. */
  private named(type: string, id: string, link: any[], known: string | null | undefined, read: () => Observable<string | null | undefined>): Observable<RecordLink> {
    const name$ = known?.trim() ? of(known.trim()) : read().pipe(catchError(() => of(null)));
    return name$.pipe(map(name => ({ type, id, name: (name || '').trim() || `${type} record`, link })));
  }

  /**
   * The activity this one follows up on: a task or call, a meeting, or an email. Only tasks and
   * meetings have a page of their own.
   */
  private parentOf(id: string, knownSubject?: string | null, knownType?: string | null): Observable<RecordLink> {
    const linkFor = (type: string) => type === 'Event' ? ['/crm/activities/detail', id]
      : type === 'Email' ? null : ['/crm/activities/tasks', id];
    if (knownSubject?.trim() && knownType) {
      return of({ type: knownType, id, name: knownSubject.trim(), link: linkFor(knownType) });
    }
    const asTask$ = this.activitiesService.getTaskById(id).pipe(map(body => {
      const t = unwrapEnvelope<any>(body);
      if (!t?.id) { throw new Error('not a task'); }
      const type = kindOf(t);
      return { type, id, name: t.description || type, link: linkFor(type) } as RecordLink;
    }));
    const asMeeting$ = this.activitiesService.getById(id).pipe(map((m: any) => {
      if (!m?.id) { throw new Error('not a meeting'); }
      return { type: 'Event', id, name: m.subject || m.description || 'Event', link: linkFor('Event') } as RecordLink;
    }));
    return asTask$.pipe(
      catchError(() => asMeeting$),
      catchError(() => of({ type: 'Email', id, name: 'An earlier email', link: null } as RecordLink)),
    );
  }

  /**
   * Saves onto the server's copy of the task: UpdateTaskRequest replaces the whole record, so
   * sending only the fields on this page would clear the records it belongs to, its status and its
   * call result. The date and time are sent as one moment; a task keeps the time it had.
   */
  save(): void {
    if (!this.task.id || !this.server) return;
    if (!this.canEdit) {
      this.messageService.add({ severity: 'warn', summary: 'Read only', detail: 'Only the assignee, whoever logged it, or a CRM administrator can change it.' });
      return;
    }
    const subject = (this.task.subject || '').trim();
    if (subject.length < 3) {
      this.messageService.add({ severity: 'warn', summary: 'Subject', detail: 'Subject needs at least 3 characters.' });
      return;
    }
    if (this.isLoggedCall && (!this.task.date || !this.task.time)) {
      this.messageService.add({ severity: 'warn', summary: 'Call Date', detail: 'A logged call needs its date and time.' });
      return;
    }
    const when = combineDateTime(this.task.date, this.isCall ? this.task.time : timeOf(this.server.deliveryDate));
    const notes = (this.task.notes || '').trim();
    const payload = {
      ...this.server,
      id: this.task.id,
      description: subject.slice(0, 200),
      status: this.task.status || this.server.status,
      assignedTo: this.task.assignedTo || ownerOf(this.server),
      deliveryDate: when ? when.toISOString() : this.server.deliveryDate,
      ...(this.isCall
        ? { callDisposition: (notes || this.server.callDisposition || 'Logged').slice(0, CALL_NOTES_MAX) }
        : { arabicDescription: notes.slice(0, TASK_NOTES_MAX) }),
    };
    this.saving = true;
    this.activitiesService.updateTask(this.task.id, payload as TaskRequestDto).subscribe({
      next: body => {
        this.saving = false;
        try {
          const saved = unwrapEnvelope<any>(body);
          // What the server kept; a field its answer leaves out keeps the value that was sent.
          this.server = { ...payload, ...(saved?.id ? withoutEmpty(saved) : {}) };
          this.showServerTask(this.server);
          this.activityChanges.changed({ id: this.task.id, subject: this.task.subject, status: this.task.status, date: this.server.deliveryDate });
          this.messageService.add({ severity: 'success', summary: 'Saved', detail: `The ${this.isCall ? 'call' : 'task'} was updated.` });
        } catch (err: any) {
          this.messageService.add({ severity: 'error', summary: 'Not saved', detail: extractApiErrorMessage(err, 'The server did not accept the change.') });
        }
      },
      error: err => {
        this.saving = false;
        this.messageService.add({ severity: 'error', summary: 'Not saved', detail: extractApiErrorMessage(err, `Could not save the ${this.isCall ? 'call' : 'task'}.`) });
      }
    });
  }

  // ── comments (CRMTaskComments) ─────────────────────────────────────────

  comments: TaskComment[] = [];
  newComment = '';
  commentError = '';
  postingComment = false;

  private loadComments(taskId: string): void {
    this.comments = [];
    this.commentService.list(taskId).subscribe(list => this.comments = list);
  }

  addComment(): void {
    const text = this.newComment.trim();
    const taskId = this.task.id || this.route.snapshot.paramMap.get('id') || '';
    if (!text || !taskId || this.postingComment) { return; }
    this.postingComment = true;
    this.commentService.add(taskId, text).subscribe({
      next: comment => {
        this.comments = [...this.comments, comment];
        this.newComment = '';
        this.commentError = '';
        this.postingComment = false;
      },
      error: (err: Error) => { this.commentError = err.message; this.postingComment = false; },
    });
  }

  deleteComment(comment: TaskComment): void {
    this.commentService.delete(comment.id).subscribe({
      next: () => { this.comments = this.comments.filter(c => c.id !== comment.id); this.commentError = ''; },
      error: (err: Error) => this.commentError = err.message,
    });
  }

  /** The assignee's email, from the user list (assignedTo is their user id). */
  get assigneeEmail(): string {
    const id = this.task.assignedTo || '';
    return this.users.find(u => u.id === id)?.email || (id.includes('@') ? id : '');
  }
  get isAssigneeEmail(): boolean {
    return !!this.assigneeEmail;
  }

  openTeams(): void {
    if (this.isAssigneeEmail) {
      openTeamsChat(this.assigneeEmail, `Regarding ${this.isCall ? 'call' : 'task'}: ${this.task.subject || ''}`);
    }
  }

  /**
   * Back to the page this one was opened from; opened directly (a pasted link, a reload), to the
   * record the task is about, else the Activities list. It used to build "/crm/Call on Lead/{id}",
   * a route that does not exist.
   */
  goBack(): void {
    if (this.openedFromApp) {
      this.location.back();
      return;
    }
    const home = this.who?.link ?? this.what?.link;
    this.router.navigate(home ?? ['/crm/activities']);
  }
}

/** The task as this page edits it. A task's subject is its description on the server; a call's comments are its result. */
function taskFromServer(t: any): TaskView {
  const kind = kindOf(t);
  return {
    id: t.id,
    kind,
    subject: t.description || '',
    notes: (kind === 'Call' ? t.callDisposition : t.arabicDescription) || '',
    status: t.status || 'Not Started',
    priority: t.taskPriority?.text || (typeof t.taskPriority === 'string' ? t.taskPriority : '') || t.priority || '',
    date: dateOf(t.deliveryDate),
    time: timeOf(t.deliveryDate),
    assignedTo: ownerOf(t),
  };
}

/**
 * Who a task or call is assigned to. An activity always has one: with none chosen it is
 * the user who created it, else the user signed in.
 */
export function ownerOf(t: any): string {
  const assigned = guid(t?.assignedTo);
  if (assigned) { return assigned; }
  return guid(t?.createdBy) || currentUserId();
}

/** Call or Task: the server's subtype, else a call result makes it a call. */
export function kindOf(t: any): TaskKind {
  const subtype = String(t?.taskSubtype || t?.itemType || '').toLowerCase();
  if (subtype === 'call') { return 'Call'; }
  if (subtype === 'task') { return 'Task'; }
  return t?.callDisposition ? 'Call' : 'Task';
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function guid(value: unknown): string | null {
  const id = typeof value === 'object' && value ? (value as any).id : value;
  return typeof id === 'string' && GUID.test(id) && !/^0{8}-/.test(id) ? id : null;
}

function asDate(value: unknown): Date | null {
  if (!value) { return null; }
  const d = typeof value === 'object' && 'seconds' in (value as any)
    ? new Date(Number((value as any).seconds) * 1000)
    : new Date(value as string);
  return isNaN(d.getTime()) ? null : d;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** yyyy-MM-dd in local time (toISOString gave the UTC day, a day off for early-morning calls). */
export function dateOf(value: unknown): string {
  const d = asDate(value);
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
}

/** HH:mm in local time. */
export function timeOf(value: unknown): string {
  const d = asDate(value);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
}

/** The local moment of a date and an optional time. */
export function combineDateTime(date: string, time: string): Date | null {
  if (!date) { return null; }
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = (time || '00:00').split(':').map(Number);
  const result = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  return isNaN(result.getTime()) ? null : result;
}

/** The answer's fields that carry a value, so an empty one does not blank what was sent. */
function withoutEmpty(row: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined && v !== ''));
}
