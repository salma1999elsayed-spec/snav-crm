import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../api/crm-get-all';
import { CrmUsersService } from '../shared/crm-users.service';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';

/** The record types a queue can own, as the lead, case and order pages offer them. */
export const QUEUE_OBJECTS = [
  { value: 'lead', label: 'Lead' },
  { value: 'case', label: 'Case' },
  { value: 'order', label: 'Order' },
] as const;

export interface QueueMemberRow {
  id: string;
  userId: string;
}

export interface AdminQueue {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  supportedObjects: string[];
  members: QueueMemberRow[];
}

export interface QueueInput {
  name: string;
  description: string;
  isActive: boolean;
  supportedObjects: string[];
}

export interface QueueUser {
  id: string;
  name: string;
}

/**
 * Setting up queues (CRMQueues and CRMQueueMembers): every queue, active or not, with its members.
 *
 * Queues are server records the admin sets up here, read from and written to the server when
 * the page asks: nothing is kept on the device. Members are users, picked from the HR employee
 * list the Users page uses.
 */
@Injectable({ providedIn: 'root' })
export class QueueAdminService {

  constructor(private http: HttpClient, private directory: CrmUsersService) { }

  /** Every queue with its members, by name. Errors with the server's reason when they cannot be read. */
  list(): Observable<AdminQueue[]> {
    return this.http.post<unknown>(getUrl('Queues') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      switchMap(queues => !queues.length ? of(queues) : forkJoin(queues.map(q =>
        this.members(q.id).pipe(map(members => ({ ...q, members }))))).pipe(
        map(list => list.sort((a, b) => a.name.localeCompare(b.name))),
      )),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  create(input: QueueInput): Observable<AdminQueue> {
    return this.http.post<unknown>(getUrl('Queues'), body(input)).pipe(
      map(b => fromServer(unwrapEnvelope<any>(b))),
      this.refreshAfter(),
    );
  }

  update(id: string, input: QueueInput): Observable<AdminQueue> {
    return this.http.put<unknown>(getUrl('Queues'), { id, ...body(input) }).pipe(
      map(b => fromServer(unwrapEnvelope<any>(b))),
      this.refreshAfter(),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Queues') + id).pipe(
      map(b => ensureOk(b)),
      this.refreshAfter(),
    );
  }

  addMember(queueId: string, userId: string): Observable<QueueMemberRow> {
    return this.http.post<unknown>(getUrl('QueueMembers'), { queueId, userId }).pipe(
      map(b => memberFromServer(unwrapEnvelope<any>(b))),
      this.refreshAfter(),
    );
  }

  removeMember(memberId: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('QueueMembers') + memberId).pipe(
      map(b => ensureOk(b)),
      this.refreshAfter(),
    );
  }

  /** The people who can be queue members: the workspace's users, by name. */
  users(): Observable<QueueUser[]> {
    return this.directory.users().pipe(map(users => users.map(u => ({ id: u.id, name: u.name }))));
  }

  /** A queue's members (QueueMembers/v1/GetAll { queueId }); one that cannot be read fails the list, which offers Try again. */
  private members(queueId: string): Observable<QueueMemberRow[]> {
    return postGetAll(this.http, 'QueueMembers', { queueId }).pipe(
      map(b => unwrapItems<any>(b).map(memberFromServer)),
    );
  }

  /** Turns a server refusal into its reason. */
  private refreshAfter<T>() {
    return (source: Observable<T>) => source.pipe(
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }
}

function body(input: QueueInput): object {
  return {
    name: input.name.trim(),
    description: input.description.trim(),
    isActive: input.isActive,
    supportedObjects: input.supportedObjects,
  };
}

function fromServer(row: any): AdminQueue {
  return {
    id: row?.id ?? '',
    name: row?.name ?? '',
    description: row?.description ?? '',
    isActive: row?.isActive !== false,
    supportedObjects: Array.isArray(row?.supportedObjects) ? row.supportedObjects : [],
    members: [],
  };
}

function memberFromServer(row: any): QueueMemberRow {
  return { id: row?.id ?? '', userId: row?.userId ?? '' };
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

/** A delete answers with no data, so its status is read here: the gateway reports refusals as HTTP 200. */
function ensureOk(body: unknown): void {
  const status = (body as any)?.status;
  if (typeof status === 'number' && status >= 400) {
    const b = body as any;
    throw { status, error: { status, title: b.title ?? null, errors: b.errors ?? null } };
  }
}

// ── assignment rules ───────────────────────────────────────────────────────

/** The lead fields a rule can match on: the server routes by these only, comparing with Equals. */
export const RULE_FIELDS = ['Industry', 'Country', 'City'] as const;

export interface AssignmentRuleRow {
  id: string;
  name: string;
  fieldName: string;
  fieldValue: string;
  targetQueueId: string;
  targetQueueName: string;
  /** Lower runs first; the first matching rule routes the lead. */
  priority: number;
  isActive: boolean;
}

export type AssignmentRuleInput = Omit<AssignmentRuleRow, 'id' | 'targetQueueName'>;

/**
 * Lead assignment rules (CRMAssignmentRules): when a lead is created, the server checks the active
 * rules by priority and puts the lead in the target queue of the first whose field equals its
 * value (ignoring case), notifying the queue's members.
 */
@Injectable({ providedIn: 'root' })
export class AssignmentRuleService {

  constructor(private http: HttpClient) { }

  /** By priority. Null when the gateway does not have the route yet. */
  list(): Observable<AssignmentRuleRow[] | null> {
    return this.http.post<unknown>(getUrl('AssignmentRules') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body).map(ruleFromServer)
        .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))),
      catchError(err => isUnreachable(err) ? of(null) : throwError(() => new Error(describe(err)))),
    );
  }

  create(input: AssignmentRuleInput): Observable<AssignmentRuleRow> {
    return this.http.post<unknown>(getUrl('AssignmentRules'), ruleBody(input)).pipe(
      map(b => ruleFromServer(unwrapEnvelope<any>(b))),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  update(id: string, input: AssignmentRuleInput): Observable<AssignmentRuleRow> {
    return this.http.put<unknown>(getUrl('AssignmentRules'), { id, ...ruleBody(input) }).pipe(
      map(b => ruleFromServer(unwrapEnvelope<any>(b))),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('AssignmentRules') + id).pipe(
      map(b => ensureOk(b)),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }
}

function ruleBody(input: AssignmentRuleInput): object {
  return {
    name: input.name.trim(), entityType: 'Lead', fieldName: input.fieldName, operator: 'Equals',
    fieldValue: input.fieldValue.trim(), targetQueueId: input.targetQueueId,
    priority: Math.max(0, Math.round(input.priority || 0)), isActive: input.isActive,
  };
}

function ruleFromServer(row: any): AssignmentRuleRow {
  return {
    id: row?.id ?? '',
    name: row?.name ?? '',
    fieldName: row?.fieldName ?? '',
    fieldValue: row?.fieldValue ?? '',
    targetQueueId: row?.targetQueueId ?? '',
    targetQueueName: row?.targetQueueName ?? '',
    priority: Number(row?.priority ?? 0),
    isActive: row?.isActive !== false,
  };
}
