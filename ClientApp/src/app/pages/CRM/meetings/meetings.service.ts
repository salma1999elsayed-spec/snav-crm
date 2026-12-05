import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable, of } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { parseServerTimestamp } from '../crm-payload.util';

@Injectable({
  providedIn: 'root'
})
export class MeetingsService implements ICustomGridService {


  dataId:any  
  

  constructor(private httpClient: HttpClient) {

   
 }
 
     LoadDate(event: LazyLoadEvent): Observable<DataResult<any>> {
           return this.httpClient.post<any>(getUrl("Meetings")+"page",event).pipe(
        map(response => {
            // A page comes flat ({ items, pageInfo }) from MyCRM, or wrapped in { data } (old gateway).
            const page = response?.data ?? response ?? {};
            const items: any[] = Array.isArray(page.items) ? page.items : [];
            
            items.forEach((item: any) => {
                if (item.from && typeof item.from === 'string') {
                    item.from = this.formatDate(item.from);
                }
                
                if (item.to && typeof item.to === 'string') {
                    item.to = this.formatDate(item.to);
                }
            });
            
            return {
                Data: items,
                TotalCount: Number(page.pageInfo?.totalItems ?? items.length)
            };
        })
    );
     
    }

    private formatDate(dateString: string): string {
        return meetingLocalDay(dateString);
    }

     add(item : any ){
       return this.httpClient.post<any>(getUrl("Meetings"),item);   
           }
    
    delete(id: any): Observable<any> {
      return this.httpClient.delete<any>(getUrl("Meetings")+id).pipe(
        map(response => {
            const items = response;
            return items})
    );
     
    }
  
      getById(id: any): Observable<any> {
        return this.httpClient.get<any>(getUrl("Meetings")+id,{}).pipe(
          map(response => {
              const items = response.data;
              return items})
      );
      }
  
      edit(id: string,Account:any): Observable<any> {
        Account.id=id;
        return this.httpClient.put<any>(getUrl("Meetings"),Account); 
      }
    
 
      getCurrency(){
        return of([{
          label:"Saudia Riyals",value:
          "E15A1E12-865A-42A6-CA0D-08DD46A65363"},
          {label:"US Dollars",
          value:"F72B499E-50DE-4545-2F1A-08DD46A65311"}])
        
        }
     

  viewLeads(data:any): Observable<any> {
      return of(data)
    }

    // editLeads(editId : any,id:any): Observable<any> {
    //   return of("")
    // }
   
    // getLeadsById(id:any){
    //   return of(this.data.find(a=>a.id==id))
    // }


      getLeadType(){
        return of([{label:"Goverment",value:"1"},{label:"Private",value:"2"},{label:"Both",value:"3"}])
        
        }
        getLeadSource(){
          return of([{label:"Advertisement",value:"1"},{label:"Employee Referral",value:"2"},{label:"External Refferral",value:"3"},
          {label:"Partner",value:"4"},{label:"Public Relations",value:"5"},{label:"Seminar - Internal",value:"6"}
          ,{label:"Seminar - Partner",value:"7"},{label:"Trade Show",value:"8"},{label:"Web",value:"9"}
          ,{label:"Word Of Mouth",value:"10"},{label:"Other",value:"11"}
          

        ])
          
          }
          getState(){
            return of([{label:"Unqualified",value:"1"},{label:"Qualified",value:"2"},{label:"Contracted",value:"3"},{label:"Open",value:"4"}])
            
            }
          
     
          }
 



/**
 * The day a meeting's From or To falls on where the viewer is (yyyy-mm-dd). The server holds them in
 * UTC and sends either an ISO time or its own culture's text with no zone ("10/24/2026 10:00:00 PM"),
 * which parseServerTimestamp reads. Both used to be cut to their UTC day, which put a meeting early
 * in the morning in Riyadh or Cairo on the day before.
 */
export function meetingLocalDay(value: string): string {
    if (!value) { return value; }
    const at = parseServerTimestamp(value);
    if (!at) { return value.split('T')[0]; }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
