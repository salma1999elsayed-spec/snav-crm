import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer, of, throwError } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { getUrl } from 'src/environments/environment';
import { SUPPRESS_AUTH_REDIRECT } from '../../../core/interceptor/error-handler.interceptor';
import { CrmApiPage, CrmApiResponse } from '../crm-api.models';
import { GUID_PATTERN } from '../crm-payload.util';
import {
  CrmRecordEntity,
  CrmRequestContractKey,
  hasContract,
  mergeForUpdate,
  pickContractChanges,
  singularOf,
  toContractPayload,
  toPageRequest,
  unwrapEnvelope,
} from './crm-api.contract';
import { CrmRecordChangesService } from './crm-record-changes.service';
import { newestFirst } from '../shared/newest-first.util';

function notFound(entity: CrmRecordEntity, id: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 404,
    statusText: 'Not Found',
    error: { title: `No ${singularOf(entity)} with id "${id}" exists.` },
  });
}

/**
 * The one way the CRM pages talk to the BFF.
 *
 * Bodies: every request body is built from the generated Swagger contract (see
 * crm-api.contract.ts), and every update merges into the server's current record, because
 * the BFF's Update requests replace the whole record.
 *
 * Server only: every read asks the server and every write is sent to it when it is made. Nothing
 * is kept on the device, so a call the server cannot take — unreachable, a 5xx, a missing route,
 * a validation failure, a 401/403, a record that is gone — fails, and the page shows why.
 */
@Injectable({ providedIn: 'root' })
export class CrmApiClient {

  private pageIndexBase: 0 | 1 = 1;
  /** Every page showing a record hears that the server changed it (CrmRecordChangesService). */
  private readonly recordChanges = inject(CrmRecordChangesService, { optional: true });

  constructor(private http: HttpClient) { }

  // ── reads ──────────────────────────────────────────────────────────────────

  page<T>(entity: CrmRecordEntity, event: unknown): Observable<CrmApiPage<T>> {
    return defer(() => {
      const request = toPageRequest(entity, event, this.pageIndexBase);
      return this.postPage<T>(entity, request).pipe(
        switchMap(page => this.retryAsZeroBased<T>(entity, event, request, page)),
        // Newest first, by when the server says each record was created.
        map(page => ({ ...page, items: newestFirst(page.items) })),
      );
    });
  }

  getById<T>(entity: CrmRecordEntity, id: string, options: { suppressAuthRedirect?: boolean } = {}): Observable<T> {
    return defer((): Observable<T> => {
      const context = options.suppressAuthRedirect ? new HttpContext().set(SUPPRESS_AUTH_REDIRECT, true) : undefined;
      // The record travels inside the BFF's envelope — see unwrapEnvelope.
      return this.http.get<T>(this.url(entity, id), { context }).pipe(map(body => unwrapEnvelope<T>(body)));
    });
  }

  /** POST {entity}/lookup/all. */
  lookupAll<T>(entity: string): Observable<T[]> {
    return defer(() => this.http.post<{ items: T[] }>(this.url(entity, 'lookup/all'), {}).pipe(
      map(body => unwrapEnvelope<{ items: T[] }>(body)),
      map(response => response?.items ?? []),
    ));
  }

  // ── writes ─────────────────────────────────────────────────────────────────

  create<T>(entity: CrmRecordEntity, source: object): Observable<CrmApiResponse<T>> {
    return defer((): Observable<CrmApiResponse<T>> => {
      const body = toContractPayload(`POST ${entity}` as CrmRequestContractKey, source);
      // The BFF answers with its envelope, so take the record out of it (see unwrapEnvelope) and
      // wrap that, which is what every caller of create() already reads as response.data. Reading
      // the envelope itself as the record left `data.id` undefined on every create.
      return this.http.post<T>(this.url(entity), body).pipe(
        map((res): CrmApiResponse<T> => ({ data: unwrapEnvelope<T>(res) })),
        tap(response => this.recordChanges?.notify(entity, (response.data as { id?: string } | null)?.id, 'create')),
      );
    });
  }

  /** Changes a record. Only the fields in `changes` change; a blank value clears its field. */
  update<T>(entity: CrmRecordEntity, id: string, changes: object): Observable<CrmApiResponse<T>> {
    return defer((): Observable<CrmApiResponse<T>> => {
      if (!id || !GUID_PATTERN.test(id)) {
        const noun = singularOf(entity);
        return throwError(() => new Error(`Cannot update ${noun}: "${id}" is not a valid ${noun} id.`));
      }
      const key = `PUT ${entity}` as CrmRequestContractKey;
      const delta = pickContractChanges(key, changes);

      // Both the current-record GET and the PUT response come in the BFF's envelope.
      return this.http.get<Record<string, any>>(this.url(entity, id)).pipe(
        map(body => unwrapEnvelope<Record<string, any>>(body)),
        switchMap((server): Observable<CrmApiResponse<T>> => {
          if (!server) { return throwError(() => notFound(entity, id)); }
          const body = toContractPayload(key, { ...mergeForUpdate(key, server, delta), id });
          return this.http.put<T>(this.url(entity), body).pipe(
            map((res): CrmApiResponse<T> => ({ data: unwrapEnvelope<T>(res) })),
            tap(() => this.recordChanges?.notify(entity, id, 'update')),
          );
        }),
      );
    });
  }

  remove<T>(entity: CrmRecordEntity, id: string): Observable<CrmApiResponse<T>> {
    return defer(() => this.http.delete<T>(this.url(entity, id)).pipe(
      map((res): CrmApiResponse<T> => ({ data: unwrapEnvelope<T>(res) })),
      tap(() => this.recordChanges?.notify(entity, id, 'delete')),
    ));
  }

  /** POST {entity}/{action} — ChangeLeadState, ConvLeadToOpport, ChangeOpportunityState. */
  command<T>(entity: CrmRecordEntity, action: string, source: object): Observable<CrmApiResponse<T>> {
    return defer((): Observable<CrmApiResponse<T>> => {
      const key = `POST ${entity}/${action}`;
      if (!hasContract(key)) { return throwError(() => new Error(`The ${singularOf(entity)} API has no ${action} endpoint.`)); }
      const body = toContractPayload(key, source);
      return this.http.post<T>(this.url(entity, action), body).pipe(
        map((res): CrmApiResponse<T> => ({ data: unwrapEnvelope<T>(res) })),
        // A command changes the record it names (a lead converted, a deal's state moved).
        tap(() => this.recordChanges?.notify(entity, String((body as any)?.id ?? (body as any)?.leadId ?? (body as any)?.opportunityId ?? ''), 'update')),
      );
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private url(entity: string, suffix = ''): string {
    return getUrl(entity) + suffix;
  }

  private postPage<T>(entity: CrmRecordEntity, request: Record<string, any>): Observable<CrmApiPage<T>> {
    // Flat { items, pageInfo }, not wrapped in { data: ... } — confirmed live against the BFF.
    return this.http.post<any>(this.url(entity, 'page'), request).pipe(
      map(res => {
        const payload = res?.data || res;
        const items = payload?.items ?? [];
        return { items, pageInfo: { ...(payload?.pageInfo ?? {}), totalItems: payload?.pageInfo?.totalItems ?? items.length } };
      }),
    );
  }

  /** An empty first page from a server that reports records means it counts pages from 0. */
  private retryAsZeroBased<T>(entity: CrmRecordEntity, event: unknown, request: Record<string, any>, page: CrmApiPage<T>): Observable<CrmApiPage<T>> {
    const explicitIndex = typeof (event as any)?.pageIndex === 'number';
    if (explicitIndex || this.pageIndexBase === 0 || request['pageIndex'] !== 1 || page.items.length || !page.pageInfo.totalItems) {
      return of(page);
    }
    this.pageIndexBase = 0;
    return this.postPage<T>(entity, toPageRequest(entity, event, 0));
  }
}
