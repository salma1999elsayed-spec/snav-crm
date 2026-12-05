import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay, switchMap, tap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { toPageRequestBody } from '../shared/server-paging';
import { GUID_PATTERN, generatedCode, serverTimestamp } from '../crm-payload.util';
import { isTeamsLink } from '../shared/communication/communication-links';
import { taskSubject } from '../shared/record-timeline.service';
import { currentUserId, userDisplayName } from '../shared/user-display.util';
import type { CalendarEvent } from './calendar.component';
import { taskUpdateBody } from '../shared/task-update';

/** "mine": the signed-in user's calendar. "team": theirs and everyone reporting to them. */
export type CalendarScope = 'mine' | 'team';

export interface CalendarPage {
  events: CalendarEvent[];
  /** The users the calendar may show: the signed-in user first, then their reports. */
  teamUserIds: string[];
}

/** The lines an Activity's agenda carries for what it has no column for. */
const AGENDA_LINES = { location: 'Location: ', attendees: 'Attendees: ', teams: 'Teams: ' };

/**
 * The calendar kept on the server: tasks and calls (CRMTasks), meetings (Activities, and the
 * Meeting records the Meetings page keeps), read through Tasks GetCalendar.
 *
 * Tasks and calls are saved as CRMTasks. A scheduled call is a task with the disposition
 * "Scheduled", so it comes back as a call. Meetings and events are saved as Activities; an
 * Activity has no location, attendees or meeting link, so those go in its agenda as labelled
 * lines and are read back from there.
 */
@Injectable({ providedIn: 'root' })
export class CalendarService {

  /**
   * Set when the last load failed because the gateway has no Tasks GetCalendar route (404, or 405
   * when it reads the name as a record id): the gateway needs the CRM protos redeployed.
   */
  gatewayLacksCalendar = false;

  /** The most records of each kind the fallback reads for the dates shown. */
  private static readonly FALLBACK_PAGE_SIZE = 500;

  /** The server's activity states, read once. A failed read is not kept, so the next save asks again. */
  private activityStates$?: Observable<any[]>;

  constructor(private http: HttpClient) { }

  /** The calendar between two dates. Null when the server cannot answer. */
  load(from: Date, to: Date, scope: CalendarScope, ownerId?: string): Observable<CalendarPage | null> {
    // A gateway already known to lack the route is not asked again on every move of the calendar.
    if (this.gatewayLacksCalendar) { return this.loadFromPages(from, to, scope, ownerId); }
    return this.http.post<unknown>(getUrl('Tasks') + 'GetCalendar', {
      startDate: from.toISOString(),
      endDate: to.toISOString(),
      ownerId: ownerId || null,
      scope,
    }).pipe(
      map(res => fromCalendar(unwrapEnvelope<any>(res))),
      catchError(err => {
        this.gatewayLacksCalendar = err instanceof HttpErrorResponse && (err.status === 404 || err.status === 405);
        console.warn('[CRM] Could not load the calendar.', describeApiError(err));
        // The staging gateway has no route for GetCalendar (405), so the calendar showed nothing the
        // server holds. Its tasks, meetings and Meetings-page records are read page by page instead.
        return this.gatewayLacksCalendar ? this.loadFromPages(from, to, scope, ownerId) : of(null);
      }),
    );
  }

  /**
   * The calendar from Tasks/page, Activitys/page and Meetings/page, the routes the gateway has,
   * kept to the dates shown and, for "My calendar", to the user's own (assigned to them, or made
   * by them; a Meetings-page record has no owner and is everyone's). Null when none answers.
   * Each page starts at the first date shown, earliest first, so the server reads only from there.
   */
  private loadFromPages(from: Date, to: Date, scope: CalendarScope, ownerId?: string): Observable<CalendarPage | null> {
    const rows = (entity: string, dateField: string): Observable<any[] | null> => this.http.post<unknown>(getUrl(entity) + 'page',
      toPageRequestBody(1, CalendarService.FALLBACK_PAGE_SIZE, {
        filters: { [dateField]: { value: from.toISOString(), op: 'gte' } },
        sort: { field: dateField, dir: 'asc' },
      }),
    ).pipe(
      map(res => {
        const page: any = (res as any)?.pageInfo ? res : unwrapEnvelope<any>(res);
        return Array.isArray(page?.items) ? page.items : [];
      }),
      catchError(err => {
        console.warn(`[CRM] Could not read ${entity} for the calendar.`, describeApiError(err));
        return of(null);
      }),
    );
    const me = ownerId || currentUserId() || '';
    const mine = (...people: unknown[]) => scope !== 'mine' || !me || people.some(p => personId(p) === me);
    const within = (when: unknown) => {
      const t = Date.parse(serverTimestamp(when as any) ?? '');
      return !isNaN(t) && t >= from.getTime() && t <= to.getTime();
    };
    return forkJoin([rows('Tasks', 'DeliveryDate'), rows('Activitys', 'StartDateTime'), rows('Meetings', 'From')]).pipe(
      map(([tasks, activities, meetings]) => {
        if (!tasks && !activities && !meetings) { return null; }
        const events = [
          ...(activities ?? []).filter(e => within(e?.startDateTime) && mine(e?.createdBy))
            .map(e => ({ ...e, description: e?.agenda ?? '', ownerId: personId(e?.createdBy) })),
          ...(meetings ?? []).filter(m => within(m?.from))
            .map(m => ({
              id: m?.id, itemType: 'Meeting', subject: m?.title, startDateTime: m?.from, endDateTime: m?.to,
              description: m?.description, meetingUrl: m?.meetingUrl, contactId: m?.contactId,
            })),
        ];
        const due = (t: any) => t?.dueDate ?? t?.deliveryDate;
        const taskRows = (tasks ?? []).filter(t => within(due(t)) && mine(t?.assignedTo, t?.createdBy))
          .map(t => ({ ...t, dueDate: due(t), ownerId: personId(t?.assignedTo) }));
        return fromCalendar({ events, tasks: taskRows });
      }),
    );
  }

  /** The id of the ActivityState a status is kept as: Open for scheduled, Completed for completed. */
  private activityStateId(status: CalendarEvent['status']): Observable<string> {
    if (!this.activityStates$) {
      const read$: Observable<any[]> = this.http.post<unknown>(getUrl('ActivityStates') + 'all', {}).pipe(
        map(body => unwrapItems<any>(body)),
        tap({ error: () => { if (this.activityStates$ === read$) { this.activityStates$ = undefined; } } }),
        shareReplay(1),
      );
      this.activityStates$ = read$;
    }
    const wanted = status === 'completed' ? 'Completed' : 'Open';
    return this.activityStates$.pipe(map(states => {
      const state = states.find(s => String(s?.description ?? '').trim().toLowerCase() === wanted.toLowerCase());
      if (!state?.id) { throw new Error(`The server has no "${wanted}" activity state.`); }
      return String(state.id);
    }));
  }

  /** Saves a new event and answers with it as the server keeps it; errors with the server's reason. */
  create(ev: CalendarEvent): Observable<CalendarEvent> {
    const isTask = ev.type === 'task' || ev.type === 'call';
    const body$: Observable<Record<string, any>> = isTask ? of(taskBody(ev))
      : this.activityStateId(ev.status).pipe(map(activityStateId => ({ ...activityBody(ev), activityStateId })));
    return body$.pipe(
      switchMap(body => this.http.post<unknown>(getUrl(isTask ? 'Tasks' : 'Activitys'), body)),
      map(res => {
        const id = unwrapEnvelope<any>(res)?.id;
        if (!id) { throw new Error('The server answered without the event.'); }
        return { ...ev, id, serverId: id, source: isTask ? 'task' as const : 'activity' as const };
      }),
    );
  }

  /**
   * Saves an edited event over the server's copy, keeping the fields the calendar does not show; errors with the
   * server's reason. An activity's state goes only when `statusChanged`: Tasks GetCalendar does not say what it is, so
   * the status on screen can be the clock's, and sending that back would overwrite what the server holds.
   */
  update(ev: CalendarEvent, statusChanged = false): Observable<void> {
    const route = routeOf(ev);
    if (!route || !ev.serverId) { return throwError(() => new Error('This event is not on the server.')); }
    const changes = ev.source === 'task' ? taskBody(ev) : ev.source === 'meeting' ? meetingChanges(ev) : activityBody(ev);
    const stateId$ = ev.source === 'activity' && statusChanged ? this.activityStateId(ev.status) : of('');
    return stateId$.pipe(
      switchMap(activityStateId => {
        // The create body's empty ids would wipe the record links; keep the server's.
        const mine = Object.fromEntries(Object.entries({ ...changes, ...(activityStateId ? { activityStateId } : {}) }).filter(([, v]) => v !== ''));
        delete (mine as any).code;
        return this.http.get<unknown>(getUrl(route) + ev.serverId).pipe(
          map(body => unwrapEnvelope<any>(body)),
          // The gateway refuses null on a proto string field, so the server's empty links are left out
          // (unset keeps them) rather than sent back as null.
          switchMap(current => this.http.put<unknown>(getUrl(route), route === 'Tasks'
            ? taskUpdateBody(current, { ...mine, id: ev.serverId })
            : Object.fromEntries(Object.entries({ ...current, ...mine, id: ev.serverId }).filter(([, v]) => v !== null && v !== undefined)))),
        );
      }),
      map(body => { unwrapEnvelope(body); }),
    );
  }

  /** Deletes the server's copy. */
  remove(ev: CalendarEvent): Observable<boolean> {
    const route = routeOf(ev);
    if (!route || !ev.serverId) { return of(false); }
    return this.http.delete<unknown>(getUrl(route) + ev.serverId).pipe(
      map(body => { ensureOk(body); return true; }),
      catchError(err => {
        console.warn('[CRM] Could not delete the event on the server.', describeApiError(err));
        return of(false);
      }),
    );
  }

  /** Marks a server task or call as done; errors with the server's reason. */
  complete(ev: CalendarEvent): Observable<void> {
    return this.update({ ...ev, status: 'completed' });
  }
}

function routeOf(ev: CalendarEvent): string | null {
  if (!ev.serverId || !GUID_PATTERN.test(ev.serverId)) { return null; }
  return ev.source === 'task' ? 'Tasks' : ev.source === 'meeting' ? 'Meetings' : ev.source === 'activity' ? 'Activitys' : null;
}

/** A delete answers with an envelope even when it fails. */
function ensureOk(body: any): void {
  const status = Number(body?.status ?? 200);
  if (status >= 400) { throw { error: body }; }
}

/** The event's start and end as instants, from its date and its local start and end times. */
export function eventInstants(ev: Pick<CalendarEvent, 'date' | 'startTime' | 'endTime' | 'allDay'>): { start: Date; end: Date } {
  const at = (time: string | undefined, fallback: string) => {
    const [h, m] = (time || fallback).split(':').map(Number);
    const d = new Date(ev.date);
    d.setHours(h || 0, m || 0, 0, 0);
    return d;
  };
  const start = ev.allDay ? at('00:00', '00:00') : at(ev.startTime, '09:00');
  let end = ev.allDay ? at('23:59', '23:59') : at(ev.endTime, '10:00');
  if (end <= start) { end = new Date(start.getTime() + 30 * 60000); }
  return { start, end };
}

function taskBody(ev: CalendarEvent): Record<string, any> {
  const { start } = eventInstants(ev);
  const done = ev.status === 'completed';
  return {
    code: '', description: taskSubject(ev.title), arabicDescription: '', assignedTo: '', taskPriorityId: '', activityId: '',
    attachedFile: '', attachedFileName: '', leadId: '', contactId: '', accountId: '', opportunityId: '',
    deliveryDate: start.toISOString(),
    status: done ? 'Completed' : 'Not Started',
    completedDateTime: done ? new Date().toISOString() : '',
    callDisposition: ev.type === 'call' ? (done ? 'Logged' : 'Scheduled') : '',
  };
}

function activityBody(ev: CalendarEvent): Record<string, any> {
  const { start, end } = eventInstants(ev);
  const subject = (ev.title || 'Meeting').trim().slice(0, 200);
  const describedAs = (ev.description || '').trim() || subject;
  const description = (describedAs.length >= 3 ? describedAs : `Meeting: ${describedAs}`).slice(0, 200);
  return {
    code: generatedCode('CAL'),
    description, arabicDescription: description,
    activityTypeId: '', activityStateId: '', activityPriorityId: '', accountId: '',
    startDateTime: start.toISOString(), endDateTime: end.toISOString(), allDay: !!ev.allDay,
    nextIntermediateDate: start.toISOString(),
    subject, agenda: writeAgenda(ev),
    summary: '', result: '', interest: '', nextSteps: '', actionPoints: '',
  };
}

/** What the calendar can change on a record from the Meetings page. */
function meetingChanges(ev: CalendarEvent): Record<string, any> {
  const { start, end } = eventInstants(ev);
  return {
    title: ev.title.trim(), description: (ev.description || '').trim() || ev.title.trim(),
    from: start.toISOString(), to: end.toISOString(),
    meetingUrl: isTeamsLink(ev.teamsLink) ? ev.teamsLink!.trim() : '',
  };
}

export function writeAgenda(ev: Pick<CalendarEvent, 'description' | 'location' | 'attendees' | 'teamsLink'>): string {
  const lines = [(ev.description || '').trim()];
  const extra = [
    ev.location?.trim() ? AGENDA_LINES.location + ev.location.trim() : '',
    ev.attendees?.length ? AGENDA_LINES.attendees + ev.attendees.join(', ') : '',
    isTeamsLink(ev.teamsLink) ? AGENDA_LINES.teams + ev.teamsLink!.trim() : '',
  ].filter(Boolean);
  if (extra.length) { lines.push('', ...extra); }
  return lines.join('\n').trim();
}

export function readAgenda(agenda: string | null | undefined): Pick<CalendarEvent, 'description' | 'location' | 'attendees' | 'teamsLink'> {
  const out: Pick<CalendarEvent, 'description' | 'location' | 'attendees' | 'teamsLink'> = {};
  const rest: string[] = [];
  for (const line of (agenda || '').split('\n')) {
    if (line.startsWith(AGENDA_LINES.location)) { out.location = line.slice(AGENDA_LINES.location.length).trim(); }
    else if (line.startsWith(AGENDA_LINES.attendees)) {
      out.attendees = line.slice(AGENDA_LINES.attendees.length).split(',').map(s => s.trim()).filter(Boolean);
    } else if (line.startsWith(AGENDA_LINES.teams)) { out.teamsLink = line.slice(AGENDA_LINES.teams.length).trim(); }
    else { rest.push(line); }
  }
  const description = rest.join('\n').trim();
  if (description) { out.description = description; }
  return out;
}

/** A user reference as its id: a plain id, or a lookup ({ id, text }). */
function personId(value: unknown): string {
  return typeof value === 'object' && value ? String((value as any).id ?? '') : String(value ?? '');
}

function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function related(row: any): Pick<CalendarEvent, 'relatedType' | 'relatedId' | 'relatedTo'> {
  const links: [CalendarEvent['relatedType'], string][] = [
    ['opportunity', row?.opportunityId], ['lead', row?.leadId], ['account', row?.accountId], ['contact', row?.contactId],
  ];
  const found = links.find(([, id]) => !!id && GUID_PATTERN.test(id));
  if (!found) { return {}; }
  const [type, id] = found;
  return { relatedType: type, relatedId: id, relatedTo: type!.charAt(0).toUpperCase() + type!.slice(1) };
}

/** What an activity's stored state says; undefined when the row carries none, as Tasks GetCalendar's do not. */
function storedStatus(row: any): CalendarEvent['status'] | undefined {
  const state = String(row?.activityState?.description ?? row?.activityState ?? '').trim().toLowerCase();
  return state === 'completed' ? 'completed' : state === 'open' ? 'scheduled' : undefined;
}

export function fromCalendar(data: any): CalendarPage {
  const now = Date.now();
  const events: CalendarEvent[] = (data?.events ?? []).map((e: any): CalendarEvent => {
    const start = new Date(serverTimestamp(e?.startDateTime) ?? Date.now());
    const endIso = serverTimestamp(e?.endDateTime);
    const end = endIso ? new Date(endIso) : new Date(start.getTime() + 3600000);
    const isMeetingRecord = e?.itemType === 'Meeting';
    const notes = isMeetingRecord
      ? { description: e?.description || undefined, teamsLink: e?.meetingUrl || undefined }
      : readAgenda(e?.description);
    return {
      id: e?.id ?? '', serverId: e?.id ?? '', source: isMeetingRecord ? 'meeting' : 'activity',
      title: e?.subject || 'Meeting', type: 'meeting',
      date: start, endDate: end, startTime: hhmm(start), endTime: hhmm(end), allDay: !!e?.allDay,
      ownerId: e?.ownerId || undefined, assignedTo: userDisplayName(e?.ownerId),
      status: storedStatus(e) ?? (end.getTime() < now ? 'completed' : 'scheduled'),
      ...notes, ...related(e),
    };
  });
  const tasks: CalendarEvent[] = (data?.tasks ?? []).map((t: any): CalendarEvent => {
    const due = new Date(serverTimestamp(t?.dueDate) ?? Date.now());
    const isCall = t?.itemType === 'Call' || !!t?.callDisposition;
    const done = t?.status === 'Completed';
    return {
      id: t?.id ?? '', serverId: t?.id ?? '', source: 'task',
      title: t?.description || (isCall ? 'Call' : 'Task'), type: isCall ? 'call' : 'task',
      date: due, startTime: hhmm(due), endTime: hhmm(new Date(due.getTime() + 30 * 60000)),
      ownerId: t?.ownerId || t?.assignedTo || undefined, assignedTo: userDisplayName(t?.ownerId || t?.assignedTo),
      status: done ? 'completed' : 'scheduled',
      description: isCall && t?.callDisposition && t.callDisposition !== 'Scheduled' ? `Result: ${t.callDisposition}` : undefined,
      ...related(t),
    };
  });
  return {
    events: [...events, ...tasks].sort((a, b) => a.date.getTime() - b.date.getTime()),
    teamUserIds: (data?.teamUserIds ?? []).filter((id: unknown) => typeof id === 'string' && id),
  };
}
