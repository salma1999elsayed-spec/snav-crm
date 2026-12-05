import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../../api/crm-api.contract';

export type AttendeeKind = 'lead' | 'contact';

/** A lead or contact invited to an activity (a meeting, on the CRM server). */
export interface ActivityAttendee {
  id: string;
  kind: AttendeeKind;
  personId: string;
  name: string;
  detail: string;
}

/** Someone who can be invited: a lead or a contact the server knows. */
export interface AttendeeCandidate {
  kind: AttendeeKind;
  id: string;
  name: string;
  detail: string;
}

const ENTITY: Record<AttendeeKind, string> = { lead: 'ActivityLeadAttendees', contact: 'ActivityContactAttendees' };

/**
 * The leads and contacts invited to an activity: CRMActivityLeadAttendees and
 * CRMActivityContactAttendees (list by activity, add, remove). The activity's employees are a
 * third list the server already had (ActivityEmployeeAttendees).
 */
@Injectable({ providedIn: 'root' })
export class ActivityAttendeeService {

  constructor(private http: HttpClient) { }

  /** Everyone invited to an activity, leads first. Null when the gateway has neither route yet. */
  forActivity(activityId: string): Observable<ActivityAttendee[] | null> {
    const body = { filters: { ActivityId: { value: activityId } } };
    const read = (kind: AttendeeKind) => this.http.post<unknown>(getUrl(ENTITY[kind]) + 'all', body).pipe(
      map(b => unwrapItems<any>(b).map(row => fromServer(kind, row))),
      catchError(err => isUnreachable(err) ? of(null) : throwError(() => new Error(describe(err)))),
    );
    return forkJoin([read('lead'), read('contact')]).pipe(
      map(([leads, contacts]) => leads === null && contacts === null ? null : [...(leads ?? []), ...(contacts ?? [])]),
    );
  }

  add(activityId: string, candidate: AttendeeCandidate): Observable<ActivityAttendee> {
    const body = candidate.kind === 'lead'
      ? { activityId, leadId: candidate.id }
      : { activityId, contactId: candidate.id };
    return this.http.post<unknown>(getUrl(ENTITY[candidate.kind]), body).pipe(
      map(b => ({ ...fromServer(candidate.kind, unwrapEnvelope<any>(b)), name: candidate.name, detail: candidate.detail })),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  /**
   * Invites several leads and contacts to a meeting (one that already has its own lead or contact on it, `except`).
   * Resolves to the names of those the server did not attach, with each one's reason logged; the meeting stays either way.
   */
  inviteAll(activityId: string, people: { kind: string; id: string; name?: string; detail?: string }[], except?: { kind: AttendeeKind; id: string }): Observable<string[]> {
    const invites = people
      .filter(p => (p.kind === 'lead' || p.kind === 'contact') && !!p.id && !(except && p.kind === except.kind && p.id === except.id))
      .map(p => this.add(activityId, { kind: p.kind as AttendeeKind, id: p.id, name: p.name || '', detail: p.detail || '' }).pipe(
        map(() => [] as string[]),
        catchError(err => {
          console.warn(`[CRM] Could not invite ${p.name || p.id} to the meeting.`, err?.message ?? err);
          return of([String(p.name || p.id)]);
        }),
      ));
    return invites.length ? forkJoin(invites).pipe(map(lists => lists.flat())) : of([]);
  }

  remove(attendee: ActivityAttendee): Observable<void> {
    return this.http.delete<unknown>(getUrl(ENTITY[attendee.kind]) + attendee.id).pipe(
      map(b => { unwrapEnvelope(b); }),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  /** The leads and contacts on the server, for the invite picker. Either list may fail alone. */
  candidates(): Observable<AttendeeCandidate[]> {
    const all = (entity: string) => this.http.post<unknown>(getUrl(entity) + 'all', {}).pipe(
      map(b => unwrapItems<any>(b)),
      catchError(() => of([] as any[])),
    );
    return forkJoin([all('Leads'), all('Contacts')]).pipe(map(([leads, contacts]) => [
      ...leads.map(l => ({
        kind: 'lead' as const, id: l.id,
        name: [l.firstName, l.lastName].filter(Boolean).join(' ') || l.description || l.company || 'Lead',
        detail: l.company || l.email || '',
      })),
      ...contacts.map(c => ({
        kind: 'contact' as const, id: c.id,
        name: c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || 'Contact',
        detail: c.position || c.email || '',
      })),
    ].filter(c => !!c.id).sort((a, b) => a.name.localeCompare(b.name))));
  }
}

function fromServer(kind: AttendeeKind, row: any): ActivityAttendee {
  if (kind === 'lead') {
    return {
      id: row?.id ?? '', kind, personId: row?.leadId ?? '',
      name: [row?.leadFirstName, row?.leadLastName].filter(Boolean).join(' ') || 'Lead',
      detail: row?.leadCompany ?? '',
    };
  }
  return {
    id: row?.id ?? '', kind, personId: row?.contactId ?? '',
    name: row?.contactFullName || row?.contactEmail || 'Contact',
    detail: row?.contactTitle ?? '',
  };
}

function isUnreachable(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status === 404 || err.status === 405);
}

function describe(err: any): string {
  if (err instanceof HttpErrorResponse) { return describeApiError(err); }
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    return Object.values(errors).map(v => Array.isArray(v) ? v.join(' ') : String(v)).join(' ');
  }
  return err?.error?.title || err?.message || 'The server did not accept the change.';
}
