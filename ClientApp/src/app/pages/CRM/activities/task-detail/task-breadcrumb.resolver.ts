import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, ResolveFn } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { unwrapEnvelope } from '../../api/crm-api.contract';
import { ActivitiesService } from '../activities.service';
import { kindOf } from './task-detail.component';

/**
 * The breadcrumb of a task's full record: "Call Details" for a call, "Task Details" for a task. The
 * shell's breadcrumb reads the route's data when the navigation ends, so the label is resolved
 * before it. The task read here is kept for the page, which then does not read it again.
 */
export const taskBreadcrumbResolver: ResolveFn<string> = (route: ActivatedRouteSnapshot) => {
  const service = inject(ActivitiesService);
  const id = route.paramMap.get('id') ?? '';
  return service.getTaskById(id).pipe(
    map(body => {
      service.primeTask(id, body);
      const task = unwrapEnvelope<any>(body);
      return task?.id ? `${kindOf(task)} Details` : 'Activity Details';
    }),
    catchError(() => of('Activity Details')),
  );
};
