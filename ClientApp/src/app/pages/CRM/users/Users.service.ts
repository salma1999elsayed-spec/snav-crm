import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { catchError, map, Observable, of, throwError } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { DtoMappingOptions, getMappedListData } from 'src/app/shared/lookup-select/http-response.model';
import { IMapperDtoModel } from 'src/app/shared/api-base.service';
import { unwrapEnvelope } from '../api/crm-api.contract';


@Injectable({
  providedIn: 'root'
})
export class UsersService implements ICustomGridService {

  protected mapFromApiDto?: IMapperDtoModel<any, any>;

  dataId:any  
  

  constructor(private httpClient: HttpClient) {

   
 }
 
     LoadDate(event: LazyLoadEvent): Observable<DataResult<any>> {
           return this.httpClient.post<any>(getUrl("UserManagements")+"page",event).pipe(
        map(response => {
              let data = getMappedListData(
                          response,
                          getOptions(
                            "UserManagements",
                            "CRM",
                            "V1",
                            this.mapFromApiDto
                          )
                        );

            return {
              Data: data.items,
              // A page comes flat ({ items, pageInfo }) from MyCRM, or wrapped in { data } (old gateway).
                TotalCount: Number((response?.data ?? response)?.pageInfo?.totalItems ?? data.items.length)
            };
        })
    );
     
    }


     
     add(item : any ){
       return this.httpClient.post<any>(getUrl("UserManagements"),item);   
           }
    
    delete(id: any): Observable<any> {
      return this.httpClient.delete<any>(getUrl("UserManagements")+id).pipe(
        map(response => {
            const items = response;
            return items})
    );
     
    }
  
      getById(id: any): Observable<any> {
        return this.httpClient.get<any>(getUrl("UserManagements")+id,{}).pipe(
          map(response => {
              const items = response.data;
              return items})
      );
      }
  
      edit(id: string,Account:any): Observable<any> {
        Account.id=id;
        return this.httpClient.put<any>(getUrl("UserManagements"),Account); 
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
 



          function getOptions(
            entity: string,
            module: string,
            verison: string,
            mapper?: any
          ): DtoMappingOptions {
            return new DtoMappingOptions(
              !['module:entity:version'].includes(`${module}:${entity}${verison}`),
              mapper
                ? mapper.hasOwnProperty('Map')
                  ? mapper
                  : {
                      Map: mapper,
                    }
                : undefined
            );
          }