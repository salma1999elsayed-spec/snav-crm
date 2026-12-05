import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../../api/crm-get-all';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../../crm-payload.util';
import { isCurrentUser, userDisplayName } from '../../shared/user-display.util';

export interface TaskComment {
  id: string;
  comment: string;
  author: string;
  /** Only the author can delete a comment. */
  isMine: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

/** A task's comment thread (CRMTaskComments): oldest first, the author and time set by the server. */
@Injectable({ providedIn: 'root' })
export class TaskCommentService {

  constructor(private http: HttpClient) { }

  /** Empty for an id that is not a server id, or when the server cannot answer. */
  list(taskId: string): Observable<TaskComment[]> {
    if (!GUID_PATTERN.test(taskId)) { return of([]); }
    return postGetAll(this.http, 'TaskComments', { taskId }).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      catchError(err => {
        console.warn('[CRM] Could not load the task\'s comments.', describeApiError(err));
        return of([]);
      }),
    );
  }

  add(taskId: string, comment: string): Observable<TaskComment> {
    return this.http.post<unknown>(getUrl('TaskComments'), { taskId, comment: comment.trim() }).pipe(
      map(body => fromServer(unwrapEnvelope<any>(body))),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('TaskComments') + id).pipe(
      map(body => {
        const status = (body as any)?.status;
        if (typeof status === 'number' && status >= 400) {
          throw { error: { title: (body as any).title ?? null, errors: (body as any).errors ?? null } };
        }
      }),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }
}

function fromServer(row: any): TaskComment {
  return {
    id: row?.id ?? '',
    comment: row?.comment ?? '',
    author: userDisplayName(row?.createdBy) || 'Unknown user',
    isMine: isCurrentUser(row?.createdBy),
    createdAt: serverTimestamp(row?.createdAt) ?? new Date().toISOString(),
  };
}

function describe(err: any): string {
  if (err instanceof HttpErrorResponse) { return describeApiError(err); }
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    return Object.values(errors).map(v => Array.isArray(v) ? v.join(' ') : String(v)).join(' ');
  }
  return err?.error?.title || err?.message || 'The server did not accept the comment.';
}
