import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope } from '../api/crm-api.contract';
import { ActivityChangesService } from './activity-changes.service';

/**
 * Deletes a task, call or meeting on the server, from any page: a task or a call is a Task there,
 * a meeting an Activity. A refusal comes back as HTTP 200 with the reason in the body, so it is
 * unwrapped to an error the page shows. Every open record page then reads its timeline again (the
 * activity can be on its account, its contact and its opportunity at once).
 */
@Injectable({ providedIn: 'root' })
export class ActivityDeleteService {
  private readonly http = inject(HttpClient);
  private readonly changes = inject(ActivityChangesService);

  delete(kind: string, serverId: string): Observable<unknown> {
    const entity = kind === 'meeting' || kind === 'event' ? 'Activitys' : 'Tasks';
    return this.http.delete<unknown>(getUrl(entity) + serverId).pipe(
      map(body => unwrapEnvelope(body)),
      tap(() => this.changes.serverChanged()),
    );
  }
}
