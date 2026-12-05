import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { catchError, EMPTY, expand, map, Observable, of, reduce, switchMap } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';

import { activities } from './activities';
import { getUrl } from 'src/environments/environment';
import { TaskRequestDto } from './activity-task';
import { CrmApiClient } from '../api/crm-api-client.service';
import { CrmLookupItem, toSelectOptions } from '../crm-lookup.util';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { AccountsService } from '../accounts/accounts.service';
import { taskSubject } from '../shared/record-timeline.service';
import { postWithThread } from '../shared/post-with-thread';
import { taskUpdateBody } from '../shared/task-update';
import { activityUpdateBody } from '../shared/activity-update';

export { activityUpdateBody };

/** LoadDate's normal result, plus what kind of failure (if any) it fell back from. */
export type ActivitiesPageResult = DataResult<any> & { error?: 'unauthorized' | 'network' };



@Injectable({
  providedIn: 'root'
})
export class ActivitiesService implements ICustomGridService {



  data: activities[] = [];
  dataId:any


  constructor(private httpClient: HttpClient, private api: CrmApiClient, private accountsService: AccountsService) {

 }

 LoadDate(event: LazyLoadEvent): Observable<ActivitiesPageResult> {
      // Flat { items, pageInfo }, not wrapped in { data: ... } — confirmed live against the
      // running backend, same as every other entity's page endpoint in this app.
      return this.httpClient.post<any>(getUrl("Activitys")+"page",event).pipe(
    map(response => {
        // Staging has answered 2xx with a body that has no pageInfo; reading
        // response.pageInfo.totalItems then threw and emptied the list. Accept a { data: ... }
        // wrapper too, and log any other shape so the real body shows up in the console.
        const page = response?.pageInfo ? response : response?.data;
        if (!page || !Array.isArray(page.items)) {
          console.error('[Activities] Unexpected Activitys/page response — showing an empty list.', response);
          return { Data: [], TotalCount: 0, error: 'network' as const };
        }
        return {
            Data: page.items,
            TotalCount: page.pageInfo?.totalItems ?? page.items.length
        };
    }),
    // A 401/403 here is the server's answer (AuthInterceptor has already tried a refresh for a
    // 401) — handled the same way as other failures: fall back to an empty page
    // rather than leave the caller's table stuck under a permanent loading mask.
    catchError((err: HttpErrorResponse) => {
      const unauthorized = err.status === 401 || err.status === 403;
      console.error(
        unauthorized
          ? '[Activities] Request rejected as unauthorized (401/403) — falling back to an empty list.'
          : '[Activities] Could not load activities — falling back to an empty list.',
        err,
      );
      return of<ActivitiesPageResult>({ Data: [], TotalCount: 0, error: unauthorized ? 'unauthorized' : 'network' });
    }),
);

}
    
    /**
     * Every meeting and event (Activitys), read page by page. The Activities page read the first 200
     * only, so once a tenant had more, the oldest logged anywhere were missing from it.
     */
    loadAllActivities(): Observable<ActivitiesPageResult> {
      return this.allRows('Activitys').pipe(
        map(items => ({ Data: items, TotalCount: items.length })),
        catchError((err: HttpErrorResponse) => {
          const unauthorized = err?.status === 401 || err?.status === 403;
          console.error('[Activities] Could not load meetings and events — falling back to an empty list.', err);
          return of<ActivitiesPageResult>({ Data: [], TotalCount: 0, error: unauthorized ? 'unauthorized' : 'network' });
        }),
      );
    }

    /** All the rows of {entity}/page, 200 a page, up to 10,000. */
    private allRows(entity: string): Observable<any[]> {
      const size = 200, maxPages = 50;
      const pageOf = (index: number) => this.httpClient.post<any>(getUrl(entity) + 'page', {
        pageIndex: index, pageSize: size, orders: {}, filters: {}, search: '',
      }).pipe(map(body => {
        const page = body?.pageInfo ? body : (body?.data?.pageInfo ? body.data : unwrapEnvelope<any>(body));
        if (!page || !Array.isArray(page.items)) { throw new Error(`Unexpected ${entity}/page response.`); }
        return { index, items: page.items as any[], total: Number(page.pageInfo?.totalItems ?? page.items.length) };
      }));
      return pageOf(1).pipe(
        expand(p => p.items.length === size && p.index * size < p.total && p.index < maxPages ? pageOf(p.index + 1) : EMPTY),
        reduce((all, p) => all.concat(p.items), [] as any[]),
      );
    }

    add(item : any ){
      return this.httpClient.post<any>(getUrl("Activitys"),item);   
          }
    addTask(item: TaskRequestDto){
      return this.httpClient.post<any>(getUrl("Tasks"),item);
          }

    /**
     * Creates a CRMTask — a call (completed, with a disposition) or a to-do — the same record the
     * Lead, Account, Contact and Opportunity pages log, so it shows on that record's timeline too.
     * Every field the request declares is sent; a rejected save (HTTP 200 with status 400 in the
     * envelope) fails instead of reading as saved.
     */
    createTask(task: {
      subject: string; status: 'Completed' | 'Not Started'; deliveryDate: Date | null;
      callDisposition?: string; accountId?: string; taskPriorityId?: string; assignedTo?: string;
    }): Observable<string | null> {
      return postWithThread<any>(this.httpClient, getUrl('Tasks'), {
        code: '', description: taskSubject(task.subject), arabicDescription: '',
        assignedTo: task.assignedTo || '', taskPriorityId: task.taskPriorityId || '', activityId: '',
        attachedFile: '', attachedFileName: '',
        deliveryDate: task.deliveryDate ? task.deliveryDate.toISOString() : undefined,
        status: task.status, callDisposition: (task.callDisposition || '').slice(0, 100),
        leadId: '', contactId: '', accountId: task.accountId || '', opportunityId: '', caseId: '',
      }).pipe(map(saved => saved?.id ?? null));
    }

    /** The tenant's tasks and calls; an empty list when the server cannot answer. */
    loadTasks(): Observable<any[]> {
      // Every page: a task or call logged on any record page is in the list, not only the newest 200.
      return this.allRows('Tasks').pipe(
        catchError(err => {
          console.error('[Activities] Could not load tasks — showing meetings and events only.', err);
          return of([]);
        }),
      );
    }

    /** Marks a task done, or open again, keeping everything else it holds. */
    setTaskDone(id: string, done: boolean): Observable<unknown> {
      return this.httpClient.get<unknown>(getUrl('Tasks') + id).pipe(
        map(body => unwrapEnvelope<any>(body)),
        switchMap(current => this.httpClient.put<unknown>(getUrl('Tasks'), taskUpdateBody(current, {
          id,
          status: done ? 'Completed' : 'Not Started',
          completedDateTime: done ? new Date().toISOString() : undefined,
        }))),
        map(body => unwrapEnvelope(body)),
      );
    }

    deleteTask(id: string): Observable<unknown> {
      return this.httpClient.delete<unknown>(getUrl('Tasks') + id).pipe(map(body => unwrapEnvelope(body)));
    }

    /** Task priorities are their own lookup (TaskPrioritys), not the activity ones. */
    getTaskPriority() {
      return this.getAllLookup('TaskPrioritys').pipe(map(items => toSelectOptions(items)));
    }

    getTaskById(id: string) {
      return this.httpClient.get<any>(getUrl("Tasks") + id);
    }

    /** A task read for the breadcrumb, handed once to the page that opens it. */
    private primed: { id: string; body: unknown } | null = null;
    primeTask(id: string, body: unknown): void { this.primed = { id, body }; }
    /** The task primed for this id (once), else a read of it. */
    taskForPage(id: string): Observable<any> {
      const primed = this.primed;
      this.primed = null;
      return primed && primed.id === id ? of(primed.body) : this.getTaskById(id);
    }

    updateTask(id: string, task: TaskRequestDto) {
      return this.httpClient.put<any>(getUrl("Tasks"), taskUpdateBody(null, { ...task, id }));
    }
 
   /** A refusal comes back as HTTP 200 with the reason in the body: unwrapped to an error the page shows. */
   delete(id: any): Observable<any> {
     return this.httpClient.delete<any>(getUrl("Activitys")+id).pipe(map(body => unwrapEnvelope(body)));
    
   }
 
    
 
     getById(id: any): Observable<any> {
       // Through the gateway the record comes in the { status, data } envelope; read straight off
       // the body it had no subject, so every meeting opened as "Untitled Activity".
       // unwrapEnvelope passes a flat record through unchanged.
       return this.httpClient.get<any>(getUrl("Activitys")+id,{}).pipe(
         map(body => unwrapEnvelope<any>(body) ?? null),
         catchError((err: HttpErrorResponse) => {
           console.error('[Activities] Could not load activity details.', err);
           return of(null);
         }),
     );
     }
 
    /** PUT Activitys/v1 with an UpdateActivityRequest body (activityUpdateBody). */
    edit(id: string, activity: any): Observable<any> {
      return this.httpClient.put<any>(getUrl('Activitys'), activityUpdateBody({ ...activity, id }));
    }
   

    // editActivitiesTask(id: string,ActivityTask:ActivityTask): Observable<any> {
    //   const url = `${this.baseUrl+"/ActivityTask"}/${id}`;
    //   return this.httpClient.put<any>(url, ActivityTask);
    // }
    

    /** One account's name, read by its id. */
    getAccountName(id: string): Observable<string> {
      return this.accountsService.getById(id).pipe(map(a => a?.name || a?.description || a?.code || 'Unnamed Account'));
    }
      /**
       * POST CRM/{Entity}/v1/all on the BFF — returns the full rows ({ id, code, description, ... }).
       * The service's own GetAll{X} REST controllers are not routed through the BFF, so calling
       * them from the browser 404s. The body must be a CommonGetAllReqDto; unknown fields are rejected.
       */
      private getAllLookup(routeEntity: string): Observable<CrmLookupItem[]> {
        return this.httpClient.post<unknown>(`${getUrl(routeEntity)}all`, {}).pipe(
          map(body => unwrapItems<CrmLookupItem>(body)),
        );
      }

      getActivityState(){
        return this.getAllLookup('ActivityStates').pipe(map(items => toSelectOptions(items)));
        }
        getActivityType(){
          return this.getAllLookup('ActivityTypes').pipe(map(items => toSelectOptions(items)));
          }

          getActivityPriority(){
            return this.getAllLookup('ActivityPrioritys').pipe(map(items => toSelectOptions(items)));
            }
   
 
}

