
import { LazyLoadEvent } from "primeng/api";
import { Observable } from "rxjs";

export interface ICustomGridService{
    LoadDate(event: LazyLoadEvent):Observable<DataResult<any>>;
}
export interface DataResult<T>{
Data:T[],
TotalCount:number
}
