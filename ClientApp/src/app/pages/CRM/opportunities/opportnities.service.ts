import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { ChangeOpportunityStateDto, CrmApiResponse, OpportunityDto } from '../crm-api.models';
import { CrmLookupItem } from '../crm-lookup.util';
import { ImportResult, ImportAction, ImportRowMatch } from '../shared/data-import-wizard/import-schema';
import { commitImportRows, importNumber, resolveLookupId, matchImportRows } from '../shared/data-import-wizard/crm-import.util';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { throwError } from 'rxjs';
import { GUID_PATTERN } from '../crm-payload.util';
import { currentUserId } from '../shared/user-display.util';
import { DEFAULT_OPPORTUNITY_STAGE, findStageId, stageProbability } from './opportunity-stage.util';
import { AccountsService } from '../accounts/accounts.service';
import { CrmApiClient } from '../api/crm-api-client.service';
import { unwrapItems, LIST_FETCH_SIZE } from '../api/crm-api.contract';

@Injectable({
  providedIn: 'root'
})
export class OpportnitiesService implements ICustomGridService {

  constructor(private api: CrmApiClient, private accountsService: AccountsService, private http: HttpClient) { }

  /**
   * POST CRM/{Entity}/v1/all on the BFF — returns the full rows ({ id, code, description, ... }).
   * The service's own GetAll{X} REST controllers are not routed through the BFF, so calling
   * them from the browser 404s. The body must be a CommonGetAllReqDto; unknown fields are rejected.
   */
  private getAllLookup(routeEntity: string): Observable<CrmLookupItem[]> {
    return this.http.post<unknown>(`${getUrl(routeEntity)}all`, {}).pipe(
      map(body => unwrapItems<CrmLookupItem>(body)),
    );
  }

  LoadDate(event: LazyLoadEvent): Observable<DataResult<OpportunityDto>> {
    return this.api.page<OpportunityDto>('Opportunitys', event).pipe(
      map(page => ({
        // Copied rather than changed in place.
        Data: page.items.map((dto: any) => ({
          ...dto,
          // The page returns assignTo as a lookup ({ id, text }); the lists show the name.
          assignTo: dto.assignTo && typeof dto.assignTo === 'object' && dto.assignTo.text ? dto.assignTo.text : dto.assignTo,
          // "2025-04-16T00:00:00Z" -> "2025-04-16"
          expectedCloseDate: typeof dto.expectedCloseDate === 'string' ? dto.expectedCloseDate.split('T')[0] : dto.expectedCloseDate,
        })),
        TotalCount: page.pageInfo.totalItems || 0,
      })),
    );
  }

  /**
   * Builds the create/update request from an opportunity form's values.
   *
   * The name is carried in `description` — the backend's own `name` column is separate and
   * nothing in the UI collects it — and the form's free text goes to `note`. Stage, probability,
   * forecast category and pricebook are not here because they are not fields of this request:
   * the stage is a separate lookup written through edit(), and the rest have their own saves.
   *
   * `accounts` is the id/name lookup the caller already holds, because the forms collect an
   * account by name. It lives here rather than in a page so the Opportunities list and the CRM
   * home page build the same request instead of two copies that can drift apart.
   */
  toOpportunityDto(o: any, accounts: { id: string; name: string }[]): OpportunityDto {
    const account = accounts.find(a => a.name.toLowerCase().trim() === (o.accountName || '').toLowerCase().trim());
    return {
      description: o.name,
      accountId: account?.id ?? o.accountId,
      expectedCloseDate: o.closeDate,
      assignTo: o.ownerAlias,
      note: o.description,
    };
  }

  /**
   * Creates an opportunity. The server requires its stage (OpportunityStageId) and takes the
   * owner as a user id; the New Opportunity forms on the account, contact, list and home pages
   * sent neither (the stage only as a name, the owner as a display name or 'SAli'), and every
   * create was refused. A missing stage is resolved here from stageName (Qualify by default),
   * with that stage's probability, and an owner that is not a user id becomes the signed-in user.
   */
  add(item: OpportunityDto, stageName?: string | null): Observable<CrmApiResponse<OpportunityDto>> {
    const owner = [item.assignTo, currentUserId()].find(id => GUID_PATTERN.test(String(id || '')));
    const dto: OpportunityDto = { ...item, assignTo: owner || undefined };
    // A deal is on an account. Without one the server stored an empty id and answered with a bare 500.
    if (!String(dto.accountId || '').trim()) {
      return throwError(() => ({ error: { title: 'Choose the account the opportunity is for.' } }));
    }
    if (dto.opportunityStageId) { return this.api.create<OpportunityDto>('Opportunitys', dto); }
    const stage = (stageName || '').trim() || DEFAULT_OPPORTUNITY_STAGE;
    return this.getOpportunityStagesLookup().pipe(
      catchError(() => of([] as CrmLookupItem[])),
      map(stages => findStageId(stages, stage) ?? stages[0]?.id),
      switchMap(opportunityStageId => opportunityStageId
        ? this.api.create<OpportunityDto>('Opportunitys', {
          ...dto, opportunityStageId, probability: dto.probability ?? stageProbability(stage),
        })
        : throwError(() => ({ error: { title: 'The opportunity stages could not be read, so the opportunity was not created.' } }))),
    );
  }

  delete(id: string): Observable<CrmApiResponse<OpportunityDto>> {
    return this.api.remove<OpportunityDto>('Opportunitys', id);
  }

  /**
   * Moves the approval state — stateId is an OpportunityState id (Draft, Approved, ...).
   * The pipeline stage is a different lookup (OpportunityStages) and a field of the record,
   * opportunityStageId, so it changes through edit().
   */
  changeState(item: ChangeOpportunityStateDto): Observable<CrmApiResponse<OpportunityDto>> {
    return this.api.command<OpportunityDto>('Opportunitys', 'ChangeOpportunityState', item);
  }

  getById(id: string): Observable<OpportunityDto> {
    return this.api.getById<OpportunityDto>('Opportunitys', id);
  }

  /**
   * UpdateOpportunityRequest replaces the whole record, so this merges into the server's
   * copy: fields absent from `opportunity` keep their value, blank ones are cleared. That is
   * what makes a partial change such as { closedDate } safe to send.
   */
  edit(id: string, opportunity: OpportunityDto): Observable<CrmApiResponse<OpportunityDto>> {
    return this.api.update<OpportunityDto>('Opportunitys', id, opportunity);
  }

  getOpportunityStagesLookup(): Observable<CrmLookupItem[]> {
    return this.getAllLookup('OpportunityStages');
  }

  // OpportunityState (singular) is a separate real backend entity from OpportunityStages
  // (plural, the sales-pipeline lookup above) — confirmed via swagger: ChangeOpportunityState
  // takes { id, stateId }, and stateId is this lookup, not OpportunityStages. This is the
  // approval workflow (Draft/In Progress/Approved/Rejected), distinct from pipeline position.
  getOpportunityStatesLookup(): Observable<CrmLookupItem[]> {
    return this.getAllLookup('OpportunityState');
  }

  /** The tenant's opportunity types (New Business, Renewal, ...); the label is in `text`. */
  getOpportunityTypesLookup(): Observable<CrmLookupItem[]> {
    return this.getAllLookup('OpportunityTypes');
  }

  /**
   * Commits rows from the Data Import Wizard. OpportunityDto carries the name in
   * `description` and the close date in `expectedCloseDate` (sent as a protobuf
   * Timestamp by CrmApiClient). amount, probability and leadSource are the contract's own
   * fields; a blank one is not sent, so an updated deal keeps what it has.
   */
  importOpportunities(rows: any[], action: ImportAction, matches?: ImportRowMatch[]): Observable<ImportResult> {
    return forkJoin({
      stages: this.getOpportunityStagesLookup().pipe(
        map(list => list.map(s => ({ label: s.text || s.description || '', value: s.id! }))),
        catchError(() => of([] as { label: string; value: string }[])),
      ),
      accounts: this.accountsService.getLookup().pipe(
        map(list => list.map(a => ({ label: a.description || a.code || '', value: a.id! }))),
        catchError(() => of([] as { label: string; value: string }[])),
      ),
      matches: matches ? of(matches) : this.matchOpportunities(rows).pipe(catchError(() => of(rows.map((): ImportRowMatch => ({ existingId: null }))))),
    }).pipe(
      switchMap(({ stages, accounts, matches }) => commitImportRows<OpportunityDto>({
        rows,
        action,
        matches,
        singular: 'opportunity',
        toDto: (r) => {
          const accountId = resolveLookupId(accounts, r.accountName);
          if (r.accountName && !accountId) {
            throw new Error(`no account named "${r.accountName}" exists.`);
          }
          const opportunityStageId = resolveLookupId(stages, r.stageName);
          if (r.stageName && !opportunityStageId) {
            throw new Error(`"${r.stageName}" is not one of the opportunity stages.`);
          }
          const amount = importNumber(r.amount);
          const probability = importNumber(r.probability);
          const leadSource = String(r.leadSource ?? '').trim();
          return {
            description: r.opportunityName,
            accountId,
            opportunityStageId,
            expectedCloseDate: r.closeDate ? new Date(r.closeDate).toISOString() : undefined,
            ...(amount !== undefined ? { amount } : {}),
            // The contract's probability is a whole number.
            ...(probability !== undefined ? { probability: Math.round(probability) } : {}),
            ...(leadSource ? { leadSource } : {}),
          };
        },
        add: (dto) => this.add(dto),
        edit: (id, dto) => this.edit(id, dto),
        describe: (r, i) => r.opportunityName || `Row ${r.__row ?? i + 2}`,
      })),
    );
  }

  /**
   * The existing opportunity each import row matches: by Opportunity ID, then Name, against the
   * opportunities the server lists (its first 1000). A failure reaches the caller.
   */
  matchOpportunities(rows: any[]): Observable<ImportRowMatch[]> {
    return this.LoadDate({ first: 0, rows: LIST_FETCH_SIZE } as any).pipe(
      map(res => matchImportRows(rows, (res.Data || []) as any[], [
        { label: 'Opportunity ID', row: r => r.recordId, record: d => d.id },
        { label: 'Name', row: r => r.opportunityName, record: d => d.description },
      ])),
    );
  }

}
