import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable, of } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { DtoMappingOptions, getMappedListData } from 'src/app/common/model/http-response.model';
import { IMapperDtoModel } from 'src/app/shared/api-base.service';

/** GetSummaryRequest: every filter is optional; dates are ISO strings, the rest ids (the country its name). */
export interface DashboardSummaryFilters {
  dateFrom?: string | null;
  dateTo?: string | null;
  sectorId?: string | null;
  ownerId?: string | null;
  opportunityStageId?: string | null;
  leadStateId?: string | null;
  country?: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class DashboardService {
  constructor(private httpClient: HttpClient) {
  }
  getDashboardData(params?: { startDate?: string; endDate?: string }) {
    // GetChartRequest6 (swagger) only accepts startDate/endDate — additionalProperties: false.
    return this.httpClient.post<any>(getUrl("Dashboard") + "GetDashboard", params || {});
  }

  /** The dashboard's totals, counted on the server over the records the user's lists show (Dashboard/GetSummary). */
  getSummary(filters: DashboardSummaryFilters) {
    return this.httpClient.post<any>(getUrl("Dashboard") + "GetSummary", filters);
  }
}
