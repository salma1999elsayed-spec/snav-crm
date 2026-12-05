import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, throwError } from 'rxjs';
import { unwrapEnvelope } from '../api/crm-api.contract';

/**
 * Posts a task, meeting or email with the activity it follows up on (`parentTaskId`), and saves
 * it without that link when the gateway refuses the field.
 *
 * The gateway compiles its own copy of the protos and 400s a whole request that carries a field
 * its copy does not declare. Until it is redeployed with parent_task_id, every follow-up was
 * rejected — and with "Follow-up of" filled in by default, that was nearly every activity. The
 * activity matters more than its link, so the link is dropped rather than the record. No link
 * is sent at all when there is none.
 *
 * Resolves to the saved record (the envelope's `data`); a rejection inside the envelope fails.
 */
export function postWithThread<T = any>(http: HttpClient, url: string, body: Record<string, unknown>): Observable<T> {
  const { parentTaskId, ...withoutLink } = body;
  const post = (payload: Record<string, unknown>) =>
    http.post<unknown>(url, payload).pipe(map(res => unwrapEnvelope<T>(res)));
  if (!parentTaskId) { return post(withoutLink); }
  return post(body).pipe(
    catchError(err => {
      if (!isBadRequest(err)) { return throwError(() => err); }
      console.warn('[CRM] The server did not take the "Follow-up of" link; saving the activity without it.');
      return post(withoutLink);
    }),
  );
}

function isBadRequest(err: any): boolean {
  return err?.status === 400 || err?.error?.status === 400;
}
