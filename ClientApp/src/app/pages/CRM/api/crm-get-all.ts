import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, of, tap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { isUnavailableEndpoint } from 'src/app/shared/missing-endpoint';

type GetAllRoute = 'GetAll' | 'all';

/** The route each gateway answered on, per HttpClient (one per app, and a fresh one per test). */
const learned = new WeakMap<HttpClient, GetAllRoute>();

/**
 * POST a service's GetAll rpc with its own request (taskId, opportunityId, a record's id...).
 *
 * Gateways route it differently: one serves it at `{Entity}/v1/GetAll`, another at `{Entity}/v1/all` and answers
 * the other path with 404/405. The first is tried, the other on 404/405, and the one that answered is kept for
 * every later read.
 *
 * Neither route at all (the standalone backend serves some entities over gRPC only: Notes, Attachments,
 * RecordHistories, OpportunityProducts…): the read answers `{ items: [] }`, so the panel shows its empty state
 * instead of an error. A real failure (500, 401, offline, a handler's own 404) still fails with the first answer.
 */
export function postGetAll<T = unknown>(http: HttpClient, entity: string, body: unknown): Observable<T> {
  const first = learned.get(http) ?? 'GetAll';
  const other: GetAllRoute = first === 'GetAll' ? 'all' : 'GetAll';
  return http.post<T>(getUrl(entity) + first, body).pipe(
    tap(() => learned.set(http, first)),
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || (err.status !== 404 && err.status !== 405)) { return throwError(() => err); }
      return http.post<T>(getUrl(entity) + other, body).pipe(
        tap(() => learned.set(http, other)),
        // Neither route: nothing to show when the server has no such endpoint; otherwise the first answer says why.
        catchError((second: unknown) => isUnavailableEndpoint(err) && isUnavailableEndpoint(second)
          ? of({ items: [] } as unknown as T)
          : throwError(() => err)),
      );
    }),
  );
}
