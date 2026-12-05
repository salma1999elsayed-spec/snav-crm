import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable, tap } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { CrmApiClient } from '../api/crm-api-client.service';
import { toSelectOptions, LookupSelectOption } from '../crm-lookup.util';
import { unwrapItems } from '../api/crm-api.contract';

export interface LookupOption {
  id: string;
  // The label is in description; text/code are secondary fallbacks toSelectOptions() tries.
  text?: string;
  code?: string;
  description?: string;
}

export { LookupSelectOption } from '../crm-lookup.util';

@Injectable({
  providedIn: 'root'
})
export class AccountLookupsService {

  /**
   * True once the gateway has answered one of the account lookups below (Industries,
   * AccountClassifications, AccountLifecycleStatuses). The same deploy is what teaches it the
   * account fields that name them, so AccountsService only sends those fields from then on:
   * the deployed gateway rejects a body with a field it does not know.
   */
  lookupsAvailable = false;

  constructor(private api: CrmApiClient, private http: HttpClient) { }

  /**
   * POST CRM/{Entity}/v1/all on the BFF — returns the full rows ({ id, code, description, ... }).
   * The service's own GetAll{X} REST controllers are not routed through the BFF, so calling
   * them from the browser 404s. The body must be a CommonGetAllReqDto; unknown fields are rejected.
   */
  private getAllLookup(routeEntity: string): Observable<LookupOption[]> {
    return this.http.post<unknown>(`${getUrl(routeEntity)}all`, {}).pipe(
      map(body => unwrapItems<LookupOption>(body)),
    );
  }

  getAccountTypes(): Observable<LookupSelectOption[]> {
    return this.getAllLookup('AccountTypes').pipe(map(items => toSelectOptions(items)));
  }

  getSectors(): Observable<LookupSelectOption[]> {
    return this.getAllLookup('Sectors').pipe(map(items => toSelectOptions(items)));
  }

  /** The account Industry picklist (CRMIndustries). Sector is a separate field: government or private. */
  getIndustries(): Observable<LookupSelectOption[]> {
    return this.accountLookup('Industries');
  }

  /** The account Rating — Hot, Warm, Cold (CRMAccountClassifications). */
  getAccountClassifications(): Observable<LookupSelectOption[]> {
    return this.accountLookup('AccountClassifications');
  }

  /** Where the account stands with us — Prospect, Active Customer, ... (CRMAccountLifecycleStatuses). */
  getAccountLifecycleStatuses(): Observable<LookupSelectOption[]> {
    return this.accountLookup('AccountLifecycleStatuses');
  }

  private accountLookup(entity: string): Observable<LookupSelectOption[]> {
    return this.getAllLookup(entity).pipe(
      tap(() => this.lookupsAvailable = true),
      map(items => toSelectOptions(items)),
    );
  }
}
