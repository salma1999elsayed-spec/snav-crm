import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap, tap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { contractDeclares, describeApiError, hasContract, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, generatedCode, serverTimestamp } from '../crm-payload.util';
import { currentUserId, userDisplayName } from './user-display.util';
import { postWithThread } from './post-with-thread';
import { taskUpdateBody } from './task-update';
import { activityUpdateBody } from './activity-update';
import { ActivityChangesService } from './activity-changes.service';
import { attendeesNotAttached } from './communication/activity-drafts';
import { ActivityOriginLinks, originLinksOf } from './communication/activity-origin';

/** The one record a task, call or timeline belongs to. */
export type RecordRef = { leadId: string } | { contactId: string } | { accountId: string } | { opportunityId: string } | { caseId: string };

/** A task, call or meeting the server holds for a record. */
export interface TimelineItem {
  id: string;
  kind: 'task' | 'call' | 'meeting';
  subject: string;
  /** ISO timestamp: the due date of an open task, when it was done otherwise, a meeting's start. */
  date: string;
  done: boolean;
  /** A call's result. */
  callResult: string;
  /** The server id of the task, call, meeting or email this one follows up on. */
  parentId: string | null;
  /** Who logged it, and who a task is assigned to: names, when the users are known. */
  createdBy: string;
  assignedTo: string;
  /** The same two as user ids, for who may change the activity (activity-access.service). */
  createdById: string;
  assignedToId: string;
  /** A meeting's agenda. */
  agenda: string;
  /**
   * A task's description (its notes): ArabicDescription on the server, as the task's own page
   * saves it, since the server's Description is the task's subject.
   */
  description: string;
  /** Its status on the server: a task's (Not Started, In Progress, Completed...), a meeting's state. */
  status: string;
  /** The records it is linked to, for where it came from (activity-origin.ts). */
  links?: ActivityOriginLinks;
}

/** Task.Description is 3–50 characters on the server. */
const SUBJECT_MAX = 50;

/**
 * Tasks and calls logged on a record page, kept on the server as CRMTasks linked to the record
 * (lead, contact, account or opportunity), and the record's timeline read back
 * (Tasks GetActivityTimeline) — so what one user logs, the others see.
 *
 * Fire and forget for the page: each call resolves to null, or an empty list, when the record is
 * has no server id or the server cannot answer, and the page keeps showing what it logged.
 */
@Injectable({ providedIn: 'root' })
export class RecordTimelineService {

  /** Why the last task or call did not reach the server, in the server's words, for the page to show. */
  lastFailure: string | null = null;

  /** What the last save could not do beside the record it saved (an attendee not attached). */
  lastWarning: string | null = null;

  constructor(private http: HttpClient, private changes: ActivityChangesService) { }

  /** Creates an open task, or a completed one. Resolves to the server's id. */
  logTask(ref: RecordRef, task: { subject: string; dueDate: Date; done?: boolean; status?: string } & TaskExtras): Observable<string | null> {
    return this.add(ref, {
      deliveryDate: task.dueDate.toISOString(),
      status: task.status || (task.done ? 'Completed' : 'Not Started'),
      callDisposition: '',
      ...extraFields(task),
    }, task.subject, task.priority);
  }

  /** Records a call that took place. A call is a completed task with a disposition on the server. */
  logCall(ref: RecordRef, call: { subject: string; result?: string; date?: Date } & TaskExtras): Observable<string | null> {
    return this.add(ref, {
      deliveryDate: (call.date ?? new Date()).toISOString(),
      status: 'Completed',
      callDisposition: (call.result || 'Logged').slice(0, 100),
      ...extraFields(call),
    }, call.subject);
  }

  /**
   * Schedules a meeting (an Activity) on the record. An account or opportunity is a column on
   * the meeting; a contact is invited as an attendee once the meeting exists. Leads keep theirs
   * through the lead page's own sync, and cases have no meetings on the server. Resolves to the
   * server's id, or null.
   */
  logMeeting(ref: RecordRef, meeting: {
    subject: string; start: Date; end?: Date | null; agenda?: string; parentTaskId?: string | null;
    location?: string; reminderAt?: Date | null; reminderMinutesBefore?: number | null; related?: TaskExtras['related'];
    assignedTo?: string | null;
  }): Observable<string | null> {
    this.lastFailure = null;
    this.lastWarning = null;
    const link = refBody(ref);
    if (!link || 'caseId' in link || ('leadId' in link && !meetingCarriesWho('leadId'))) { return of(null); }
    // Where it takes place: its own field once the gateway takes it, else a line of the agenda.
    const location = (meeting.location || '').trim();
    const locationOnMeeting = !!location && activityServerTakes('meeting', 'location');
    const agendaText = [meeting.agenda || '', location && !locationOnMeeting ? `Location: ${location}` : '']
      .map(p => p.trim()).filter(Boolean).join('\n');
    meeting = { ...meeting, agenda: agendaText };
    const start = meeting.start;
    const end = meeting.end && meeting.end > start ? meeting.end : new Date(start.getTime() + 3600000);
    const subject = (meeting.subject || '').trim().slice(0, 200) || 'Meeting';
    const describedAs = (meeting.agenda || '').trim() || subject;
    const description = (describedAs.length >= 3 ? describedAs : `Meeting: ${describedAs}`).slice(0, 200);
    // Who the meeting is with, on the meeting itself once the gateway takes it (ActivityRequest
    // ContactId): then a contact's meetings are saved and found without the attendee route.
    const contactId: string | undefined = (link as any).contactId;
    const whoOnMeeting = !!contactId && meetingCarriesWho('contactId');
    const leadId: string | undefined = (link as any).leadId;
    const body = {
      ...(whoOnMeeting ? { contactId } : {}),
      ...(leadId ? { leadId } : {}),
      ...(locationOnMeeting ? { location } : {}),
      ...meetingExtraFields(meeting),
      code: generatedCode('MTG'),
      description, arabicDescription: description,
      activityTypeId: '', activityStateId: '', activityPriorityId: '',
      accountId: (link as any).accountId ?? relatedId(meeting.related, 'account'),
      opportunityId: (link as any).opportunityId ?? relatedId(meeting.related, 'opportunity'),
      startDateTime: start.toISOString(), endDateTime: end.toISOString(), allDay: false,
      nextIntermediateDate: start.toISOString(),
      subject, agenda: (meeting.agenda || '').trim(),
      summary: '', result: '', interest: '', nextSteps: '', actionPoints: '',
      parentTaskId: threadParent(meeting.parentTaskId),
    };
    return postWithThread<any>(this.http, getUrl('Activitys'), body).pipe(
      map(saved => saved?.id ?? null),
      switchMap((id: string | null) => {
        if (!id || !contactId) { return of(id); }
        // The contact is on the meeting already: no attendee row (the gateway has no such route).
        if (whoOnMeeting) { return of(id); }
        return this.http.post<unknown>(getUrl('ActivityContactAttendees'), { activityId: id, contactId }).pipe(
          map(body => { unwrapEnvelope(body); return id; }),
          catchError(err => {
            // The meeting is saved: the attendee never holds it back, the page says it was not attached.
            this.lastWarning = attendeesNotAttached([]);
            console.warn('[CRM] The meeting was saved, but the contact was not attached to it.', failureText(err));
            return of(id);
          }),
        );
      }),
      tap(id => { if (id) { this.changes.serverChanged(); } }),
      catchError(err => {
        this.lastFailure = failureText(err);
        console.warn('[CRM] Could not record the meeting on the server.', this.lastFailure);
        return of(null);
      }),
    );
  }

  /**
   * Marks an activity done on the server: a task or call is Completed (Tasks), a meeting takes the
   * tenant's completed state (Activitys). Resolves to true once the server has it, or false with the
   * reason in lastFailure; the record pages move it to Past Activity only on true.
   */
  completeActivity(kind: string, serverId: string | null | undefined): Observable<boolean> {
    this.lastFailure = null;
    if (!serverId || !GUID_PATTERN.test(serverId)) {
      this.lastFailure = 'This activity is not on the server yet, so it cannot be completed.';
      return of(false);
    }
    const saved$ = kind === 'meeting' || kind === 'event' ? this.completeMeeting(serverId) : this.completeTask(serverId);
    return saved$.pipe(
      map(body => { unwrapEnvelope(body); this.changes.serverChanged(); return true; }),
      catchError(err => {
        this.lastFailure = failureText(err);
        console.warn('[CRM] Could not complete the activity on the server.', this.lastFailure);
        return of(false);
      }),
    );
  }

  private completeTask(taskId: string): Observable<unknown> {
    return this.http.get<unknown>(getUrl('Tasks') + taskId).pipe(
      map(body => unwrapEnvelope<any>(body)),
      switchMap(current => this.http.put<unknown>(getUrl('Tasks'), taskUpdateBody(current, {
        id: taskId, status: 'Completed', completedDateTime: new Date().toISOString(),
      }))),
    );
  }

  /** The meeting as the server has it, with the tenant's completed state (ActivityStates). */
  private completeMeeting(activityId: string): Observable<unknown> {
    return forkJoin([
      this.http.get<unknown>(getUrl('Activitys') + activityId).pipe(map(body => unwrapEnvelope<any>(body))),
      this.http.post<unknown>(getUrl('ActivityStates') + 'all', {}).pipe(map(body => unwrapItems<any>(body))),
    ]).pipe(switchMap(([current, states]) => {
      const name = (r: any) => String(r?.description ?? r?.name ?? r?.text ?? r?.code ?? '');
      const completed = states.find(r => /complet/i.test(name(r))) ?? states.find(r => /clos|done/i.test(name(r)));
      if (!completed?.id) {
        return throwError(() => ({ error: { title: 'The tenant has no Completed meeting state (Activity States).' } }));
      }
      return this.http.put<unknown>(getUrl('Activitys'), activityUpdateBody({ ...current, id: activityId, activityStateId: completed.id }));
    }));
  }

  /**
   * The record's tasks, calls and meetings on the server, failing with the server's answer: for a page that shows a
   * loader while it waits and the reason with Try again. GetActivityTimeline, or the Tasks and Activitys pages where
   * the gateway has no route for it (404/405).
   */
  read(ref: RecordRef): Observable<TimelineItem[]> {
    const body = refBody(ref);
    if (!body) { return throwError(() => new Error('This record is not on the server.')); }
    return this.http.post<unknown>(getUrl('Tasks') + 'GetActivityTimeline', body).pipe(
      map(res => fromTimeline(unwrapEnvelope<any>(res))),
      catchError(err => routeMissing(err) ? this.timelineFromPages(body, true) : throwError(() => err)),
    );
  }

  /** The record's tasks, calls and meetings on the server; emails come from EmailLogService. */
  timeline(ref: RecordRef): Observable<TimelineItem[]> {
    const body = refBody(ref);
    if (!body) { return of([]); }
    return this.http.post<unknown>(getUrl('Tasks') + 'GetActivityTimeline', body).pipe(
      map(res => fromTimeline(unwrapEnvelope<any>(res))),
      // The staging gateway has no route for GetActivityTimeline (405), so a record page showed
      // none of its server activities. They are read from the routes it does have instead.
      catchError(err => {
        console.warn('[CRM] GetActivityTimeline is unavailable; reading the record\'s activities page by page.', describeApiError(err));
        return this.timelineFromPages(body);
      }),
    );
  }

  /**
   * The record's tasks and calls from Tasks/page, filtered by the record's link (leadId, contactId,
   * accountId or opportunityId), and an account's or opportunity's meetings from Activitys/page.
   * A lead's or contact's meetings are linked through attendee tables the gateway does not route.
   * A server that does not apply the filter returns every record's rows, so only this record's
   * are kept here either way.
   */
  private timelineFromPages(link: Record<string, string>, strict = false): Observable<TimelineItem[]> {
    const [key, id] = Object.entries(link)[0];
    // conOp 0 = EQ, logOp 0 = AND (CommonPropFilterItemDto).
    const filters = { [key]: { value: id, conOp: 0, logOp: 0 } };
    const rowsOf = (entity: string): Observable<any[]> => this.http.post<unknown>(getUrl(entity) + 'page', {
      pageIndex: 1, pageSize: 200, orders: {}, filters, search: '',
    }).pipe(
      map(res => {
        const page: any = (res as any)?.pageInfo ? res : unwrapEnvelope<any>(res);
        const items: any[] = Array.isArray(page?.items) ? page.items : [];
        return items.filter(r => String(r?.[key] ?? '').toLowerCase() === id.toLowerCase());
      }),
      catchError(err => {
        if (strict) { return throwError(() => err); }
        console.warn(`[CRM] Could not read ${entity} for the record's timeline.`, describeApiError(err));
        return of([] as any[]);
      }),
    );
    // A contact's or lead's meetings say who they are with once the gateway carries it.
    const meetingsHaveKey = key === 'accountId' || key === 'opportunityId' || meetingCarriesWho(key as 'contactId' | 'leadId');
    const meetings$ = meetingsHaveKey ? rowsOf('Activitys') : of([] as any[]);
    return forkJoin([rowsOf('Tasks'), meetings$]).pipe(map(([tasks, meetings]) => {
      const asTask = (t: any) => ({ ...t, dueDate: t?.dueDate ?? t?.deliveryDate });
      const done = (t: any) => t?.status === 'Completed';
      const past = (e: any) => meetingDone(e);
      return fromTimeline({
        upcomingTasks: tasks.filter(t => !done(t)).map(asTask),
        historyTasksAndCalls: tasks.filter(done).map(asTask),
        upcomingEvents: meetings.filter(e => !past(e)),
        historyEvents: meetings.filter(past),
      });
    }));
  }

  private priorities$?: Observable<{ id: string; name: string }[]>;

  /**
   * The tenant's task priority id for High, Normal or Low ("" when it has none by that name).
   * The priority picked on a task used to be written into its notes only, never on the task.
   */
  private priorityId(name: string | null | undefined): Observable<string> {
    if (!name) { return of(''); }
    this.priorities$ ??= this.http.post<unknown>(getUrl('TaskPrioritys') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body)
        .map(p => ({ id: String(p?.id ?? ''), name: String(p?.description ?? p?.name ?? p?.code ?? '').trim().toLowerCase() }))
        .filter(p => GUID_PATTERN.test(p.id) && p.name)),
      catchError(() => of([] as { id: string; name: string }[])),
      shareReplay(1),
    );
    const wanted = name.toLowerCase();
    const alias = wanted === 'normal' ? ['normal', 'medium'] : [wanted];
    return this.priorities$.pipe(map(list => list.find(p => alias.includes(p.name))?.id ?? ''));
  }

  private add(ref: RecordRef, fields: Record<string, string | number>, subject: string, priority?: string | null): Observable<string | null> {
    const link = refBody(ref);
    if (!link) { return of(null); }
    if (priority) {
      return this.priorityId(priority).pipe(
        switchMap(id => this.add(ref, id ? { ...fields, taskPriorityId: id } : fields, subject)));
    }
    const description = taskSubject(subject);
    const body: Record<string, unknown> = {
      // Assigned to the user logging it unless another is chosen (extraFields): never unassigned.
      code: '', description, arabicDescription: '', assignedTo: currentUserId(), taskPriorityId: '', activityId: '',
      attachedFile: '', attachedFileName: '',
      leadId: '', contactId: '', accountId: '', opportunityId: '', caseId: '', ...link, ...fields,
    };
    this.lastWarning = null;
    return postWithThread<any>(this.http, getUrl('Tasks'), body).pipe(
      // A server from before CreateTask took descriptions of any length (3 to 80 characters only)
      // refuses the whole task over it: the task is saved without its description, and said so.
      catchError(err => {
        if (!body['arabicDescription'] || !(err?.status === 400 || err?.error?.status === 400)) { return throwError(() => err); }
        this.lastWarning = 'The task was saved, but the server did not take its description. Add it on the task\'s page.';
        return postWithThread<any>(this.http, getUrl('Tasks'), { ...body, arabicDescription: '' });
      }),
      map(saved => saved?.id ?? null),
      tap(id => { if (id) { this.changes.serverChanged(); } }),
      catchError(err => {
        this.lastFailure = failureText(err);
        console.warn('[CRM] Could not record the activity on the server.', this.lastFailure);
        return of(null);
      }),
    );
  }
}

/** A user id the server gave, as a string or as { id }. */
function idOf(value: any): string {
  return String((typeof value === 'object' ? value?.id : value) ?? '').trim();
}

/** A failure in words: the server's validation messages, its title, or the HTTP status. */
function failureText(err: any): string {
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    const messages = Object.values(errors).flat().map(String).filter(Boolean);
    if (messages.length) { return messages.join(' '); }
  }
  return err?.error?.title || describeApiError(err);
}

/** The gateway has no route for the call. */
function routeMissing(err: any): boolean {
  const status = typeof err?.status === 'number' ? err.status : err?.error?.status;
  return status === 404 || status === 405;
}

function refBody(ref: RecordRef): Record<string, string> | null {
  const [key, id] = Object.entries(ref)[0] as [string, string];
  return id && GUID_PATTERN.test(id) ? { [key]: id } : null;
}

/** A meeting's state as the server names it (Open, Completed...), or "" when it has none. */
function meetingState(e: any): string {
  const state = e?.activityState;
  return String((typeof state === 'object' ? state?.text ?? state?.description : state) ?? '').trim();
}

/**
 * Whether a meeting is past activity: marked completed; one without a state, once it has ended. An
 * open meeting whose time has passed stays in Upcoming & Overdue, overdue, until it is completed.
 */
export function meetingDone(e: any, now: number = Date.now()): boolean {
  const state = meetingState(e);
  if (state) { return /complet/i.test(state); }
  return (Date.parse(serverTimestamp(e?.endDateTime ?? e?.startDateTime) ?? '') || 0) < now;
}

/** The server keeps 3–50 characters. */
/**
 * Whether the gateway takes who a meeting is with (ActivityRequest ContactId / LeadId). It refuses
 * a whole request with a field it does not declare, so the field is sent only once it does.
 */
export function meetingCarriesWho(field: 'contactId' | 'leadId'): boolean {
  const key: string = 'POST Activitys';
  return hasContract(key) && contractDeclares(key, field);
}

export function taskSubject(subject: string): string {
  const text = (subject || '').trim() || 'Task';
  return (text.length >= 3 ? text : `${text} task`).slice(0, SUBJECT_MAX);
}

function fromTimeline(data: any): TimelineItem[] {
  const task = (t: any): TimelineItem => {
    const done = t?.status === 'Completed';
    const kind = t?.itemType === 'Call' || t?.callDisposition ? 'call' : 'task';
    // A call's date is when it took place (its delivery date); a done task's, when it was done.
    const when = kind === 'task' && done ? [t?.completedDateTime, t?.dueDate] : [t?.dueDate, t?.completedDateTime];
    return {
      id: t?.id ?? '',
      kind,
      subject: t?.description ?? '',
      date: serverTimestamp(when[0]) ?? serverTimestamp(when[1]) ?? new Date().toISOString(),
      done,
      callResult: t?.callDisposition ?? '',
      parentId: t?.parentTaskId || null,
      createdBy: userDisplayName(t?.createdBy) || '',
      assignedTo: userDisplayName(t?.assignedTo) || '',
      createdById: idOf(t?.createdBy),
      assignedToId: idOf(t?.assignedTo),
      agenda: '',
      description: t?.arabicDescription ?? '',
      status: t?.status || (done ? 'Completed' : 'Not Started'),
      links: originLinksOf(t),
    };
  };
  const event = (e: any, done: boolean): TimelineItem => ({
    id: e?.id ?? '', kind: 'meeting', subject: e?.subject ?? '',
    date: serverTimestamp(e?.startDateTime) ?? new Date().toISOString(), done, callResult: '',
    parentId: e?.parentTaskId || null, createdBy: userDisplayName(e?.createdBy) || '', assignedTo: userDisplayName(e?.assignedTo) || '',
    createdById: idOf(e?.createdBy), assignedToId: idOf(e?.assignedTo),
    agenda: [e?.agenda ?? '', e?.location ? `Location: ${e.location}` : ''].filter(Boolean).join('\n'),
    description: '',
    status: meetingState(e) || (done ? 'Completed' : 'Open'),
    links: originLinksOf(e),
  });
  return [
    ...(data?.upcomingTasks ?? []).map(task),
    ...(data?.historyTasksAndCalls ?? []).map(task),
    ...(data?.upcomingEvents ?? []).map((e: any) => event(e, false)),
    ...(data?.historyEvents ?? []).map((e: any) => event(e, true)),
  ];
}

/**
 * Adds server rows to a page's activity list, skipping each one the page already shows: one with
 * the same server id, or of the same kind whose subject starts the same (the server shortens it)
 * within a few minutes of the server's time.
 *
 * A row the page keeps for a server activity (same server id) takes the server's subject, date,
 * status and notes: the server is where an edit on the activity's own page lands, and the page's
 * copy kept showing the old subject. Its subject stays when the server's is only a shortened copy.
 */
export function mergeServerActivities<T extends { id: string; type: string; subject: string; date: Date | string; serverId?: string }>(
  activities: T[], items: { id: string; kind: string; subject: string; date: string }[], toActivity: (item: any) => T,
): T[] {
  const SAME_MS = 5 * 60 * 1000;
  const sameActivity = (a: T, s: { kind: string; subject: string; date: string }) => a.type === s.kind
    && a.subject.trim().toLowerCase().startsWith(s.subject.trim().toLowerCase())
    && Math.abs(new Date(a.date).getTime() - Date.parse(s.date)) < SAME_MS;
  const byServerId = new Map(items.map(s => [s.id, s]));
  const claimed = new Set(activities.map(a => a.serverId).filter((id): id is string => !!id && byServerId.has(id)));
  const current = activities.map(a => {
    if (a.serverId) {
      const s = byServerId.get(a.serverId);
      return s ? withServerCopy(a, toActivity(s)) : a;
    }
    // A row logged before its server id was kept: the server's copy of it gives it the id, so its
    // full record opens from the timeline.
    const s = items.find(i => !claimed.has(i.id) && sameActivity(a, i));
    if (!s) { return a; }
    claimed.add(s.id);
    return { ...a, serverId: s.id };
  });
  const shown = (s: { id: string; kind: string; subject: string; date: string }) => current.some(a =>
    (a.serverId && a.serverId === s.id) || sameActivity(a, s));
  const added = items.filter(s => !shown(s)).map(toActivity);
  const changed = current.some((a, i) => a !== activities[i]);
  return added.length ? [...current, ...added] : changed ? current : activities;
}

/** The fields of a server activity that its page copy follows. */
const SERVER_OWNED = ['subject', 'date', 'dueDate', 'status', 'notes'] as const;

/** The page's row with the server's subject, date, status and notes; the same row when nothing differs. */
function withServerCopy<T extends { subject: string }>(row: T, server: T): T {
  const changes: Record<string, unknown> = {};
  for (const key of SERVER_OWNED) {
    if (!(key in (row as object))) { continue; }
    const value = (server as any)[key];
    if (value === undefined || value === null || value === '') { continue; }
    if (key === 'subject') {
      const mine = (row.subject || '').trim().toLowerCase();
      const theirs = String(value).trim().toLowerCase();
      // The server keeps a shortened subject; the page's full one is the same activity's.
      if (mine === theirs || (mine.startsWith(theirs) && mine.length > theirs.length)) { continue; }
    }
    const old = (row as any)[key];
    const same = value instanceof Date && (old instanceof Date || typeof old === 'string')
      ? new Date(old).getTime() === value.getTime()
      : old === value;
    if (!same) { changes[key] = value; }
  }
  return Object.keys(changes).length ? { ...row, ...changes } : row;
}

/**
 * Who a task or call is assigned to (a user id) and the account or opportunity it is related to
 * besides the record it is logged on. A task holds all of these at once.
 */
export interface TaskExtras {
  assignedTo?: string | null;
  related?: { type: 'none' | 'account' | 'opportunity' | 'contract' | 'case'; id: string | null } | null;
  /** The server id of the activity this one follows up on (activity-thread.util parentServerId). */
  parentTaskId?: string | null;
  /** High, Normal or Low: the tenant's TaskPrioritys id is sent. */
  priority?: string | null;
  /** Set Reminder: when, and how long before the due date that was. */
  reminderAt?: Date | null;
  reminderMinutesBefore?: number | null;
  /** A task's description (what was written in New Task): sent as its ArabicDescription. */
  notes?: string | null;
}

/** The server keeps 200 characters of a task's description (the task page's limit too). */
const TASK_DESCRIPTION_MAX = 200;

/**
 * Whether the gateway takes a field on a new task or meeting (its contract declares it): the
 * gateway refuses a whole request carrying a field it does not know, so such a field is sent only
 * once it does.
 */
export function activityServerTakes(kind: 'task' | 'meeting', field: string): boolean {
  const key: string = kind === 'task' ? 'POST Tasks' : 'POST Activitys';
  return hasContract(key) && contractDeclares(key, field as any);
}

/** The id of the record of this type an activity is related to, or "". */
function relatedId(related: TaskExtras['related'], type: string): string {
  return related?.type === type && related.id && GUID_PATTERN.test(related.id) ? related.id : '';
}

/** Set Reminder, and a contract or case it is related to, on a meeting: each once the gateway takes it. */
function meetingExtraFields(m: { reminderAt?: Date | null; reminderMinutesBefore?: number | null; related?: TaskExtras['related']; assignedTo?: string | null }): Record<string, string | number> {
  const fields: Record<string, string | number> = {};
  // Who the event is assigned to; until the gateway takes it, the event is its creator's.
  if (m.assignedTo && GUID_PATTERN.test(m.assignedTo) && activityServerTakes('meeting', 'assignedTo')) { fields['assignedTo'] = m.assignedTo; }
  const contract = relatedId(m.related, 'contract');
  const kase = relatedId(m.related, 'case');
  if (contract && activityServerTakes('meeting', 'contractId')) { fields['contractId'] = contract; }
  if (kase && activityServerTakes('meeting', 'caseId')) { fields['caseId'] = kase; }
  if (m.reminderAt && m.reminderMinutesBefore !== null && m.reminderMinutesBefore !== undefined && activityServerTakes('meeting', 'reminderAt')) {
    fields['reminderAt'] = m.reminderAt.toISOString();
    fields['reminderMinutesBefore'] = m.reminderMinutesBefore;
  }
  return fields;
}

/** The parent id to send: a server id, or "" for none (the server keeps none). */
function threadParent(id: string | null | undefined): string {
  return id && GUID_PATTERN.test(id) ? id : '';
}

function extraFields(extras: TaskExtras): Record<string, string | number> {
  const fields: Record<string, string | number> = {};
  // A task's description, where its own page keeps it (ArabicDescription).
  if (extras.notes?.trim()) { fields['arabicDescription'] = extras.notes.trim().slice(0, TASK_DESCRIPTION_MAX); }
  if (extras.assignedTo && GUID_PATTERN.test(extras.assignedTo)) { fields['assignedTo'] = extras.assignedTo; }
  if (threadParent(extras.parentTaskId)) { fields['parentTaskId'] = threadParent(extras.parentTaskId); }
  const related = extras.related;
  if (related?.id && GUID_PATTERN.test(related.id)) {
    if (related.type === 'account') { fields['accountId'] = related.id; }
    if (related.type === 'opportunity') { fields['opportunityId'] = related.id; }
    if (related.type === 'case') { fields['caseId'] = related.id; }
    if (related.type === 'contract' && activityServerTakes('task', 'contractId')) { fields['contractId'] = related.id; }
  }
  if (extras.reminderAt && extras.reminderMinutesBefore !== null && extras.reminderMinutesBefore !== undefined
    && activityServerTakes('task', 'reminderAt')) {
    fields['reminderAt'] = extras.reminderAt.toISOString();
    fields['reminderMinutesBefore'] = extras.reminderMinutesBefore;
  }
  return fields;
}
