// C:\Users\4S\Desktop\CRM\CRMFE\src\app\shared\lookup-select\lookup-list.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, map, Observable, of, throwError } from 'rxjs';
import { isEndpointKnownMissing, isMissingEndpoint, markEndpointMissing } from '../missing-endpoint';
import { LookupList, GNavList, GNavResponse } from './http-response.model';
import { environment, getBaseUrl, getUrl } from 'src/environments/environment';
import { LookupsApiService } from 'src/app/pages/CRM/leads/lookups-api.service';

/** A person's row with no name still has to be told apart in a list: by the first thing it does have. */
function unnamed(row: any, ...others: unknown[]): string {
  const other = others.map(v => String(v ?? '').trim()).find(Boolean);
  return `(No name) ${other || String(row?.id ?? '').slice(0, 8)}`;
}

/**
 * What a row is shown as when its list has no description. A contact's description and code are not its name
 * ("BusinessPartnerContacts", "CON-000001"), and an employee has neither, so both came out as those or as a blank row.
 */
const ROW_LABELS: Record<string, (row: any) => string> = {
  Contacts: row => String(row?.fullName ?? '').trim()
    || [row?.firstName, row?.lastName].filter(Boolean).join(' ').trim()
    || unnamed(row, row?.email, row?.mobile, row?.phone, row?.code),
  // The workspace's users (Users/v1/all): by name, else e-mail.
  Users: row => String(row?.name ?? '').trim() || unnamed(row, row?.email),
};

@Injectable({
  providedIn: 'root',
})
export class LookupListService {
  constructor(
    private _httpClient: HttpClient,
    private _lookupsApi: LookupsApiService
    //private _tenant: GNavTenantService
  ) {}

  getLookupLists<T = LookupList>(
    entity: string,
    session: boolean = true,
    module: string = 'GNavSharedData',
    version: string = 'v1.2',
    query: any = null
  ): Observable<GNavResponse<GNavList<T>>> {
    // Old base URL construction kept commented out for safety:
    // const url = `${getBaseUrl()}/api/default/${module}/${entity}/${version}/lookup/all`;

    const mod = module === 'GNavSharedData' ? 'CRM' : module;
    let url = getUrl(entity, mod);


    if (entity === 'LeadSources') {
      return this._lookupsApi.getLeadSources().pipe(
        map(items => ({
          data: {
            items: items.map(i => ({ ...i, text: (i as any).description ?? (i as any).text ?? '' }))
          }
        } as any))
      );
    }
    if (entity === 'LeadTypes') {
      return this._lookupsApi.getLeadTypes().pipe(
        map(items => ({
          data: {
            items: items.map(i => ({ ...i, text: (i as any).description ?? (i as any).text ?? '' }))
          }
        } as any))
      );
    }
    if (entity === 'Accounts') {
      return this._lookupsApi.getAccounts().pipe(
        map(items => ({
          data: {
            items: items.map(i => ({ ...i, text: (i as any).description ?? (i as any).text ?? '' }))
          }
        } as any))
      );
    }

    url = getUrl(entity, mod) + 'all';

    if (session) {
      const seesionData = sessionStorage.getItem(entity);
      if (seesionData) {
        const data: GNavResponse<GNavList<T>> = JSON.parse(seesionData);
        return of(data);
      }
    }
    if (isEndpointKnownMissing(url)) {
      return of({ data: { items: [] }, items: [] } as any);
    }
    return this._httpClient
      .post<any>(url, query ?? {})
      .pipe(
        map((response: any) => {
          const rawItems = response?.data?.items || response?.items || (Array.isArray(response) ? response : []);
          const normalized = {
            data: {
              items: rawItems.map((item: any) => ({
                id: item.id || item.code || '',
                text: item.description || item.arabicDescription || item.code || item.name || item.text || '',
                ...item,
                ...(ROW_LABELS[entity] ? { text: ROW_LABELS[entity](item) } : {}),
              }))
            }
          };
          const seesionData = JSON.stringify(normalized);
          sessionStorage.setItem(entity, seesionData);
          return normalized;
        }),
        catchError<any, any>((err: any) => {
          // Not served here : empty, quietly, and not asked again this session.
          if (isMissingEndpoint(err)) { markEndpointMissing(url); }
          else { console.warn(`Lookup list for ${entity} error:`, err); }
          return of({ data: { items: [] }, items: [] });
        })
      );
  }

}
