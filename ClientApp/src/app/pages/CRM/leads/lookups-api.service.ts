// src/app/pages/CRM/leads/lookups-api.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, catchError, of } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { unwrapItems } from '../api/crm-api.contract';

export interface LookupResult {
  id: string;
  code?: string | null;
  description: string;
  arabicDescription?: string | null;
  [key: string]: any;
}

@Injectable({ providedIn: 'root' })
export class LookupsApiService {
  constructor(private http: HttpClient) {}

  // BFF routes: POST CRM/{Entity}/v1/all. The body is a CommonGetAllReqDto — no `ids`.
  // The rows come back inside the BFF envelope, at data.items, so unwrapItems reads them.
  getLeadSources(): Observable<LookupResult[]> {
    return this.http.post<unknown>(`${getUrl('LeadSources')}all`, {})
      .pipe(map(body => unwrapItems<LookupResult>(body)));
  }

  getLeadTypes(): Observable<LookupResult[]> {
    return this.http.post<unknown>(`${getUrl('LeadTypes')}all`, {})
      .pipe(map(body => unwrapItems<LookupResult>(body)));
  }

  getLeadStates(): Observable<LookupResult[]> {
    return this.http.post<unknown>(`${getUrl('LeadStates')}all`, {})
      .pipe(map(body => unwrapItems<LookupResult>(body)));
  }

  getAccounts(): Observable<LookupResult[]> {
    // Correct endpoint: POST /CRM/Accounts/v1/all
    return this.http.post<unknown>(`${getUrl('Accounts')}all`, {}).pipe(
      map(body => unwrapItems<LookupResult>(body)),
      catchError(() =>
        // Fallback to page endpoint
        this.http.post<any>(`${getUrl('Accounts')}page`, {
          search: '',
          grpcReq: { pageIndex: 1, pageSize: 100, filters: {}, orders: {} }
        }).pipe(
          map(res => {
            const items = res?.data?.items || res?.items || [];
            return items;
          }),
          catchError(() => of([]))
        )
      )
    );
  }
}