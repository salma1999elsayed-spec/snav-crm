import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { inbox } from './inbox';
import { getUrl } from 'src/environments/environment';

@Injectable({
  providedIn: 'root'
})
export class InboxService implements ICustomGridService {


  data: inbox[] = [];
  dataId:any
  

  constructor(private httpClient: HttpClient) {


 }
 LoadDate(event: LazyLoadEvent): Observable<DataResult<any>> {
  // 
      return this.httpClient.post<any>(getUrl("Mails")+"page",event).pipe(
    map(response => {
        // MyCRM answers a page flat ({ items, pageInfo }); the old gateway wrapped it in { data }.
        const page = response?.data ?? response ?? {};
        const items = Array.isArray(page.items) ? page.items : [];
        return {
            Data: items,
            TotalCount: Number(page.pageInfo?.totalItems ?? items.length)
        };
    })
);
 
}
      
      add(item : any ){
        return this.httpClient.post<any>(getUrl("Mails"),item);   
            }
     
     delete(id: any): Observable<any> {
       return this.httpClient.delete<any>(getUrl("Mails")+id).pipe(
         map(response => {
             const items = response;
             return items})
     );
      
     }
   
      
   
       getById(id: any): Observable<any> {
         return this.httpClient.get<any>(getUrl("Mails")+id,{}).pipe(
           map(response => {
               const items = response.data;
               return items})
       );
       }
   
       /**
        * Sends only what Update takes from this page, and nothing empty: the gateway refuses null on
        * the row's other fields (acceptedBy, finishedBy, the dates), so the whole row could never save.
        */
       edit(id: string, mail: any): Observable<any> {
         const { subject, taskId, toUserId, isFinished } = mail;
         const body = Object.entries({ id, subject, taskId, toUserId, isFinished })
           .filter(([, value]) => value !== null && value !== undefined && value !== '');
         return this.httpClient.put<any>(getUrl("Mails"), Object.fromEntries(body));
       }

       accept(id: string): Observable<any> {
         // Dedicated backend action (CRM/Mails/v1/AcceptMail) — never wired up before,
         // which is why "Accept" had no effect on this grid.
         return this.httpClient.post<any>(getUrl("Mails") + "AcceptMail", { id });
       }

       // The Mail DTO (App.Grpc.Protobuf.CRM.Mail.v1.DTO.UpdateMailRequest6, confirmed via
       // swagger, additionalProperties: false) only has: id, taskId, subject, fromUserId,
       // toUserId, isAccepted, acceptedBy, acceptDate, isFinished, finishedBy, finishDate.
       // There is no field for a snooze/remind-later date or a tag/category — those need a
       // backend change before they can be built here. Assign/Reassign (toUserId) and a
       // finished/not-finished status (isFinished) ARE real backend fields, so those two are
       // wired for real below rather than mocked client-side.
       getAssignableUsers(): Observable<{ label: string; value: string }[]> {
         return this.httpClient.post<any>(getUrl("Users") + "all", {}).pipe(
           // The workspace's users (Users/v1/all), by name.
           map(response => ((response?.items ?? response?.data?.items ?? []) as any[])
             .filter(u => u?.id && u?.isActive !== false).map(u => ({ label: String(u.name || u.email || u.id), value: String(u.id) })))
         );
       }
      }