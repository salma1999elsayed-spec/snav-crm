import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concat, forkJoin, map, of, switchMap, throwError, toArray } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { extractApiErrorMessage } from '../accounts/accounts.service';
import { catalogErrorText } from '../products/catalog.service';
import { CrmPageApi, ServerPage, ServerPageQuery } from '../shared/server-paging';
import { taskUpdateBody } from '../shared/task-update';
import { userDisplayName } from '../shared/user-display.util';
import { CaseArticleService } from './case-articles.service';

/** A case as the screens show it: the server's CaseResponse, with its number worked out from its id. */
export interface CrmCase {
  id: string;
  /** CS- and the first 8 characters of the id: the server keeps no case number (caseNumberOf). */
  caseNumber: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  origin: string;
  /** '' when the case is on no account. */
  accountId: string;
  accountName: string;
  contactId: string;
  contactName: string;
  /** The owner's user id ('' for none); caseOwnerName names them. */
  ownerId: string;
  /** The queue the case waits in ('' for none) and its name. */
  queueId: string;
  queueName: string;
  /** ISO; '' when the server sent none. */
  createdDate: string;
  slaDueDate: string | null;
  isEscalated: boolean;
}

/** A call or task logged on a case: a server Task with the case's CaseId. */
export interface CaseActivityRecord {
  id: string;
  caseId: string;
  type: 'Call' | 'Task';
  subject: string;
  /** A task's notes, or a call's result. */
  body: string;
  /** Who logged it, by name. */
  author: string;
  /** Who a call or task is assigned to, a user id. */
  assignedToId: string;
  /** ISO: when a call took place, when a task is due or was done. */
  date: string;
}

export type CaseActivityType = CaseActivityRecord['type'];

/** A queue a case can be put in (active, taking cases). */
export interface CaseQueueOption {
  id: string;
  name: string;
}

/** A case to open on the server: what CreateCaseRequest takes, and the names the screen already knows. */
export interface NewServerCase {
  subject: string;
  description?: string;
  priority: string;
  status: string;
  origin?: string;
  accountId?: string | null;
  contactId?: string | null;
  ownerId?: string | null;
  /** A queue whose Supported Objects include cases; none when empty. */
  queueId?: string | null;
  /** Not sent: shown on the new case until the server is read again (its answer to a create names neither). */
  accountName?: string;
  contactName?: string;
}

/** What an edit of a case can change (UpdateCaseRequest); the rest of the case goes back as the server has it. */
export type CaseChange = Partial<Pick<CrmCase, 'subject' | 'description' | 'priority' | 'status' | 'origin' | 'ownerId' | 'queueId'>>;

/** How many of a record's cases a related list reads: the first ones, newest first. */
const RELATED_CASES_PAGE = 100;
/** How many of a case's calls and tasks the Activity panel reads, newest first. */
const CASE_ACTIVITIES_PAGE = 100;

/** A server id (a Guid that is not the empty one). */
function realId(id: unknown): id is string {
  return typeof id === 'string' && GUID_PATTERN.test(id) && /[1-9a-f]/i.test(id.replace(/-/g, ''));
}

/** A case's number: CS- and the first 8 characters of its id. The server numbers no case, so this is for showing only. */
export function caseNumberOf(id: string): string {
  return `CS-${(id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** Who owns a case, by name ('' for no owner). */
export function caseOwnerName(c: Pick<CrmCase, 'ownerId'> | null | undefined): string {
  return userDisplayName(c?.ownerId);
}

/** A CaseResponse as the case screens read it. A page row names the account and contact; a write's answer may not. */
export function caseFromServer(s: any): CrmCase {
  const id = String(s?.id ?? '');
  const contactName = [s?.contactFirstName, s?.contactLastName].filter(Boolean).join(' ').trim();
  return {
    id,
    caseNumber: caseNumberOf(id),
    subject: s?.subject ?? '',
    description: s?.description ?? '',
    status: s?.status || 'New',
    priority: s?.priority || 'Medium',
    origin: s?.origin ?? '',
    accountId: realId(s?.accountId) ? s.accountId : '',
    accountName: s?.accountDescription || s?.$names?.account || s?.accountCode || '',
    contactId: realId(s?.contactId) ? s.contactId : '',
    contactName: contactName || s?.$names?.contact || '',
    ownerId: String(s?.ownerId ?? '').trim(),
    queueId: realId(s?.queueId) ? s.queueId : '',
    queueName: realId(s?.queueId) ? s?.queueName ?? '' : '',
    createdDate: serverTimestamp(s?.createdAt) ?? '',
    slaDueDate: serverTimestamp(s?.slaDueDate) ?? null,
    isEscalated: !!s?.isEscalated,
  };
}

/** A TaskResponse on a case as its Activity panel shows it: a call when it carries a call result, else a task. */
export function caseActivityFromTask(t: any, caseId: string): CaseActivityRecord {
  const disposition = String(t?.callDisposition ?? '').trim();
  const isCall = !!disposition || t?.taskSubtype === 'Call';
  const done = t?.status === 'Completed';
  // A call's date is when it took place (its delivery date); a done task's, when it was done.
  const when = !isCall && done ? [t?.completedDateTime, t?.deliveryDate] : [t?.deliveryDate, t?.completedDateTime];
  const result = isCall && disposition !== 'Logged' ? disposition : '';
  return {
    id: String(t?.id ?? ''),
    caseId,
    type: isCall ? 'Call' : 'Task',
    subject: t?.description ?? '',
    body: String(t?.arabicDescription ?? '').trim() || result,
    author: userDisplayName(t?.createdBy),
    assignedToId: String(t?.assignedTo ?? '').trim(),
    date: serverTimestamp(when[0]) ?? serverTimestamp(when[1]) ?? serverTimestamp(t?.createdAt) ?? '',
  };
}

/**
 * Cases on the CRM server (CRMCases), read when a screen needs them and written to it directly: nothing is kept on
 * the device. A failed call errors with the server's reason (caseErrorText reads it), so the screen says why instead
 * of showing an old copy.
 */
@Injectable({ providedIn: 'root' })
export class CaseApiService {
  private readonly http = inject(HttpClient);
  private readonly pageApi = inject(CrmPageApi);
  private readonly caseArticles = inject(CaseArticleService);

  /** A case by id (GET Cases/v1/{id}, which names its account and contact). Null when the server has none. */
  get(id: string): Observable<CrmCase | null> {
    if (!realId(id)) { return of(null); }
    return this.http.get<unknown>(getUrl('Cases') + id).pipe(
      map(body => {
        const data = unwrapEnvelope<any>(body);
        return realId(data?.id) ? caseFromServer(data) : null;
      }),
      catchError(err => notFound(err) ? of(null) : throwError(() => err)),
    );
  }

  /** One page of cases (Cases/v1/page), searched, filtered and sorted on the server. */
  page(pageIndex: number, pageSize: number, query: ServerPageQuery = {}): Observable<ServerPage<CrmCase>> {
    return this.pageApi.page('Cases', pageIndex, pageSize, query)
      .pipe(map(page => ({ items: page.items.map(caseFromServer), total: page.total })));
  }

  /** An account's or a contact's cases, newest first: the first page, and how many there are. */
  forRecord(ref: { accountId: string } | { contactId: string }, pageSize = RELATED_CASES_PAGE): Observable<ServerPage<CrmCase>> {
    const [field, id] = 'accountId' in ref ? ['AccountId', ref.accountId] : ['ContactId', ref.contactId];
    if (!realId(id)) { return of({ items: [], total: 0 }); }
    return this.page(1, pageSize, { filters: { [field]: id } });
  }

  /** The newest open, High-priority case of an account, the one a sales rep is warned about; null for none. */
  openHighPriorityFor(accountId: string): Observable<CrmCase | null> {
    if (!realId(accountId)) { return of(null); }
    return this.page(1, 1, {
      filters: { AccountId: accountId, Status: { value: 'Closed', op: 'ne' }, Priority: 'High' },
    }).pipe(map(page => page.items[0] ?? null));
  }

  /** Opens a case on the server (POST Cases/v1). Errors with the server's reason when it does not take it. */
  create(c: NewServerCase): Observable<CrmCase> {
    const text = (v: string | null | undefined) => (v || '').trim() || undefined;
    const ref = (v: string | null | undefined) => (realId(v) ? v : undefined);
    // Only what is set: the gateway refuses a null on a proto string field.
    const body = compact({
      subject: c.subject.trim(), description: text(c.description), priority: c.priority, status: c.status,
      origin: text(c.origin), accountId: ref(c.accountId), contactId: ref(c.contactId), ownerId: ref(c.ownerId),
      queueId: ref(c.queueId),
    });
    return this.http.post<unknown>(getUrl('Cases'), body).pipe(map(res => {
      const saved = caseFromServer(savedRow(unwrapEnvelope<any>(res)));
      return {
        ...saved,
        accountName: saved.accountName || (saved.accountId ? c.accountName || '' : ''),
        contactName: saved.contactName || (saved.contactId ? c.contactName || '' : ''),
      };
    }));
  }

  /**
   * Saves a change to a case (PUT Cases/v1). The server replaces every field it takes, so the rest goes back as the
   * case has it (its owner too: one left out would be cleared). Its answer names neither the account nor the contact,
   * which an edit cannot change: the case keeps the names it shows.
   */
  update(current: CrmCase, change: CaseChange): Observable<CrmCase> {
    const next = { ...current, ...change };
    const body = compact({
      id: current.id, subject: (next.subject || '').trim(), description: next.description ?? '', priority: next.priority,
      status: next.status, origin: next.origin ?? '', ownerId: (next.ownerId || '').trim() || undefined,
      // Always sent: '' takes the case out of its queue.
      queueId: realId(next.queueId) ? next.queueId : '',
    });
    return this.http.put<unknown>(getUrl('Cases'), body).pipe(map(res => {
      const saved = caseFromServer(unwrapEnvelope<any>(res) ?? body);
      return {
        ...saved,
        id: saved.id || current.id,
        caseNumber: caseNumberOf(saved.id || current.id),
        accountId: saved.accountId || current.accountId,
        accountName: saved.accountName || current.accountName,
        contactId: saved.contactId || current.contactId,
        contactName: saved.contactName || current.contactName,
        createdDate: saved.createdDate || current.createdDate,
      };
    }));
  }

  /**
   * Deletes a case on the server (DELETE Cases/v1/{id}). Only the case goes: the server keeps its contact and
   * account, and the activities logged on it, unlinked.
   */
  /**
   * The queues a case can wait in (Queues/v1/all): active ones whose Supported Objects include cases, by name. The
   * server refuses any other (inactive, or not taking cases).
   */
  caseQueues(): Observable<CaseQueueOption[]> {
    return this.http.post<unknown>(getUrl('Queues') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body)
        .filter(q => q?.isActive !== false && Array.isArray(q?.supportedObjects)
          && q.supportedObjects.some((o: unknown) => String(o).toLowerCase() === 'case'))
        .map(q => ({ id: String(q.id), name: String(q.name ?? '') }))
        .sort((a, b) => a.name.localeCompare(b.name))),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Cases') + id).pipe(map(res => { unwrapEnvelope<unknown>(res); }));
  }

  /** The calls and tasks logged on a case (Tasks/v1/page by CaseId), newest first. */
  activities(caseId: string): Observable<CaseActivityRecord[]> {
    if (!realId(caseId)) { return of([]); }
    return this.taskRows(caseId).pipe(map(rows => rows.map(t => caseActivityFromTask(t, caseId))
      .sort((a, b) => Date.parse(b.date || '0') - Date.parse(a.date || '0'))));
  }

  /**
   * Merges duplicate cases into the one kept, on the server: the kept case takes the origin it lacks and notes each
   * duplicate in its description, the duplicates' calls and tasks move to it, their articles are attached to it (an
   * article it has already is not attached twice), and the duplicates are deleted. One step after another; the first
   * the server refuses stops the rest and errors with its reason.
   */
  merge(master: CrmCase, duplicates: CrmCase[]): Observable<CrmCase> {
    if (!duplicates.length) { return of(master); }
    const notes = duplicates.map(d => `Merged from case ${d.caseNumber} (${d.subject})${d.description ? `: ${d.description}` : ''}`);
    const change: CaseChange = {
      description: [master.description, ...notes].filter(Boolean).join('\n\n'),
      origin: master.origin || duplicates.find(d => d.origin)?.origin || '',
    };
    return forkJoin({
      kept: this.caseArticles.links(master.id),
      moving: forkJoin(duplicates.map(d => forkJoin({ tasks: this.taskRows(d.id), links: this.caseArticles.links(d.id) }))),
    }).pipe(switchMap(({ kept, moving }) => {
      const attached = new Set(kept.map(l => l.articleId));
      const articleIds = moving.flatMap(m => m.links.map(l => l.articleId))
        .filter(id => !attached.has(id) && !!attached.add(id));
      const steps: Observable<unknown>[] = [
        ...moving.flatMap(m => m.tasks).map(t => this.http.put<unknown>(getUrl('Tasks'), taskUpdateBody(t, { id: t.id, caseId: master.id }))
          .pipe(map(res => unwrapEnvelope(res)))),
        ...articleIds.map(articleId => this.caseArticles.attachById(master.id, articleId)),
        ...duplicates.map(d => this.delete(d.id)),
      ];
      return this.update(master, change).pipe(switchMap(saved => concat(...steps).pipe(toArray(), map(() => saved))));
    }));
  }

  /** A case's tasks as the server lists them (Tasks/page by CaseId); only that case's are kept. */
  private taskRows(caseId: string): Observable<any[]> {
    return this.pageApi.page('Tasks', 1, CASE_ACTIVITIES_PAGE, { filters: { CaseId: caseId } }).pipe(
      map(page => page.items.filter((t: any) => String(t?.caseId ?? '').toLowerCase() === caseId.toLowerCase())),
    );
  }
}

/** The fields that hold a value: the gateway refuses a null on a proto string field. */
function compact(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null));
}

/** A created row, which must carry the server's id. */
function savedRow(row: any): any {
  if (!realId(row?.id)) { throw new Error('The server answered without the new case.'); }
  return row;
}

function notFound(err: unknown): boolean {
  const status = err instanceof HttpErrorResponse ? err.status : (err as { status?: number } | null)?.status;
  return status === 404;
}

/** Why a case could not be read or saved, in the server's words. */
export function caseErrorText(err: unknown, fallback = 'The server did not answer.'): string {
  return catalogErrorText(err, fallback);
}

/** Why a case was not deleted, in words for the toast. */
export function caseDeleteError(err: unknown): string {
  const status = err instanceof HttpErrorResponse ? err.status : (err as any)?.status;
  if (status === 403) {
    return 'Only the case owner, the user who opened it, or an administrator can delete this case.';
  }
  if (status === 404 || status === 405) {
    return 'The case could not be deleted: the server has no such case, or no Delete route for Cases.';
  }
  if (status === 0) {
    return 'The server could not be reached. The case was not deleted; try again.';
  }
  return extractApiErrorMessage(err, 'The case was not deleted.');
}

/** Why a case was not created, in words for the toast. */
export function caseSaveError(err: unknown): string {
  const status = err instanceof HttpErrorResponse ? err.status : (err as any)?.status;
  if (status === 404 || status === 405) {
    return 'Cases cannot be saved yet: the API gateway has no Cases route. Nothing was saved.';
  }
  if (status === 0) {
    return 'The server could not be reached. Nothing was saved; try again.';
  }
  return extractApiErrorMessage(err, 'The case was not created.');
}
