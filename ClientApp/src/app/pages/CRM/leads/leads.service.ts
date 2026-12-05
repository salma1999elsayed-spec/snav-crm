import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable, of, switchMap, catchError, tap, throwError, finalize, shareReplay } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { getUrl } from 'src/environments/environment';
import { ChangeLeadStateDto, ConvertLeadToOpportunityDto, CrmApiResponse, LeadDto, AccountDto, OpportunityDto } from '../crm-api.models';
import { AccountsService } from '../accounts/accounts.service';
import { toSelectOptions } from '../crm-lookup.util';
import { ContactService } from '../contacts/contact.service';
import { DEFAULT_OPPORTUNITY_STAGE, findStageId, stageForId, stageProbability } from '../opportunities/opportunity-stage.util';
import { OpportnitiesService } from '../opportunities/opportnities.service';
import { ImportResult, ImportAction, ImportRowMatch } from '../shared/data-import-wizard/import-schema';
import { commitImportRows, resolveLookupId, matchImportRows, matchPhone } from '../shared/data-import-wizard/crm-import.util';
import { forkJoin } from 'rxjs';
import { CrmApiClient } from '../api/crm-api-client.service';
import { describeApiError, unwrapItems, LIST_FETCH_SIZE } from '../api/crm-api.contract';
import { isLeadConverted, leadStatusPhase, missingAdvancedFields } from './lead-status-workflow';
import { userDisplayName } from '../shared/user-display.util';
import { extractApiErrorMessage } from '../accounts/accounts.service';

/** A row from POST CRM/Currencies/v1/all — camelCase as the BFF serializes it. */
interface CurrencyLookupDto {
  id: string;
  code: string;
  name: string;
  symbol?: string;
  isActive: boolean;
}

export interface LeadStateLookupItem {
  id?: string;
  // `lookup/all` returns the label here; code/description belong to the fuller entity
  // shape the non-lookup list endpoints return.
  text?: string;
  code?: string;
  description?: string;
}

// Bodies go out flat. No schema in this BFF's contract declares a `req` property
// (all 73 checked), and staging settled it: a flat body comes back with per-field
// binding errors naming real fields, so it is being read field by field. The wrapper
// never got that far — the deserializer bound top-level `id`, dropped the unknown
// `req` object wholesale, and every field arrived empty, which is why client-side
// changes to the payload had no effect at all while it was in place.
//
// "The req field is required." is not a request to nest the payload — it is what
// ASP.NET reports when the [FromBody] parameter (named `req`) fails to bind, and it
// arrives alongside the real per-field errors, not instead of them.

/** The Convert dialogs' choice to make an account and a contact only (LeadConversionParams.createOpp false). */
export const NO_OPPORTUNITY_LABEL = 'Do not create a new Opportunity upon conversion';

export interface LeadConversionParams {
  leadId: string;
  /**
   * The Record Owner (a user id): the owner of each record the conversion creates. An account,
   * contact or opportunity it links to instead keeps its own owner.
   */
  ownerId?: string;
  accountMode: 'new' | 'existing';
  existingAccountId?: string | null;
  accountData?: Partial<AccountDto>;
  contactMode: 'new' | 'existing';
  existingContactId?: string | null;
  contactData?: {
    salutation?: string;
    firstName?: string;
    lastName?: string;
    title?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    phoneExtension?: string;
    fax?: string;
    mobile?: string;
    position?: string;
    mailingStreet?: string;
    mailingCity?: string;
    mailingState?: string;
    mailingZip?: string;
    mailingCountry?: string;
  };
  createOpp: boolean;
  oppMode?: 'new' | 'existing';
  existingOpportunityId?: string | null;
  opportunityData?: Partial<OpportunityDto>;
}

/** A lead source's name, whether the server sends it as text or as a lookup object. */
export function leadSourceNameOf(source: unknown): string {
  if (typeof source === 'string') { return source.trim(); }
  if (source && typeof source === 'object') {
    const s = source as { description?: string; text?: string; name?: string };
    return (s.description || s.text || s.name || '').trim();
  }
  return '';
}

/**
 * What a conversion copies from the lead onto the records it creates. Both convert dialogs build
 * their request from this, so they carry the same fields: they used to send only the name, phone,
 * email and street, and the account came out without industry, employees, revenue or billing
 * address, the contact without its address, and the opportunity without the amount. The server
 * fills the same fields again from the lead once the conversion is recorded, where a record has
 * none, so this is what shows straight away and the server is what keeps it.
 */
export function conversionDataFromLead(lead: any): Required<Pick<LeadConversionParams, 'accountData' | 'contactData' | 'opportunityData'>> {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? undefined : Number(v));
  const company = text(lead.company) || text(lead.lastName) || 'Unnamed Account';
  const address = [lead.street, lead.city, lead.state, lead.zip, lead.country].map(text).filter(Boolean).join(', ');
  return {
    accountData: {
      name: company,
      description: company,
      phone: text(lead.phone),
      email: text(lead.email) || undefined,
      url: text(lead.website) || undefined,
      address: address || undefined,
      totalEmployees: num(lead.noOfEmployees ?? lead.employees),
      annualRevenue: num(lead.annualRevenue ?? lead.revenue),
    },
    contactData: {
      salutation: text(lead.salutation) || undefined,
      firstName: text(lead.firstName),
      lastName: text(lead.lastName),
      title: text(lead.title) || undefined,
      email: text(lead.email) || undefined,
      phone: text(lead.phone) || undefined,
      mailingStreet: text(lead.street) || undefined,
      mailingCity: text(lead.city) || undefined,
      mailingState: text(lead.state) || undefined,
      mailingZip: text(lead.zip) || undefined,
      mailingCountry: text(lead.country) || undefined,
    },
    opportunityData: {
      amount: num(lead.amount),
      assignTo: text(lead.assignTo) || undefined,
      currencyId: text(lead.currencyId ?? lead.currency) || undefined,
    },
  };
}

/** "No Primary Campaign Source" on an update, where a blank keeps the stored one. */
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

/** How long a lead lookup list (types, sources, states) read from the server is reused. */
const LOOKUP_REUSE_MS = 60_000;

export interface LeadConversionResult {
  accountId?: string;
  contactId?: string;
  opportunityId?: string;
}

/**
 * Why a conversion did not finish, with the records it had already created on the server. The
 * lead stays open on the server; converting it again with reuseCreatedRecords links these instead
 * of creating them a second time. Nothing of it is kept on the device: the dialog holds it while open.
 */
export interface LeadConversionFailure {
  error: { title: string };
  created: LeadConversionResult;
}

/** Whether a conversion error carries records it created (LeadConversionFailure). */
export function conversionCreated(err: unknown): LeadConversionResult | null {
  const created = (err as Partial<LeadConversionFailure> | null)?.created;
  return created && (created.accountId || created.contactId || created.opportunityId) ? created : null;
}

/**
 * The conversion request with the records an earlier, failed attempt already created linked as
 * existing ones, so converting again does not create a second account, contact or opportunity.
 */
export function reuseCreatedRecords(params: LeadConversionParams, created: LeadConversionResult | null): LeadConversionParams {
  if (!created) { return params; }
  return {
    ...params,
    ...(created.accountId ? { accountMode: 'existing' as const, existingAccountId: created.accountId } : {}),
    ...(created.contactId ? { contactMode: 'existing' as const, existingContactId: created.contactId } : {}),
    ...(created.opportunityId && params.createOpp ? { oppMode: 'existing' as const, existingOpportunityId: created.opportunityId } : {}),
  };
}

/**
 * A deal name without the hyphen, dash or punctuation left at either end ("Acme -" reads "Acme"),
 * with doubled separators ("Acme -- Renewal") and runs of spaces brought down to one.
 */
export function cleanOpportunityName(name: string | null | undefined): string {
  return (name || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*[-–—_]{2,}\s*/gu, ' - ')
    .trim()
    .replace(/^[\s\-–—_.,:;/|]+/u, '')
    .replace(/[\s\-–—_.,:;/|]+$/u, '')
    .trim();
}

/** The name a converted lead's opportunity starts with: its company, else the person's name. */
export function defaultOpportunityName(lead: any): string {
  return cleanOpportunityName([lead?.company, lead?.lastName, lead?.firstName, lead?.code]
    .map((v: unknown) => (typeof v === 'string' ? v.trim() : ''))
    .find(Boolean)) || 'New Opportunity';
}

/** The statuses a lead moves through, in the order the Lead Status dropdown lists them. */
export const DEFAULT_LEAD_STATUSES = ['New', 'Contacted', 'Nurturing', 'Qualified', 'Unqualified'];

export interface LeadStatusOption {
  label: string;
  /** The status label, or null for --None--. The Kanban, filters and lead page work in labels, not ids. */
  value: string | null;
  /** The tenant's LeadStates id for this status, when the tenant has a state by that name. */
  stateId?: string;
}

/** The Lead Status dropdown as specified: --None--, then the standard lead statuses. */
export const LEAD_STATUS_OPTIONS: readonly LeadStatusOption[] = [
  { label: '--None--', value: null },
  ...DEFAULT_LEAD_STATUSES.map(label => ({ label, value: label })),
];

/**
 * An edit the server saved. A refusal, or a server that cannot be reached, is an error with the reason;
 * nothing of the edit is kept on the device.
 */
export type LeadEditOutcome = { saved: 'server' };

/** A status change the server saved. A tenant without the state, a refusal or no server is an error with the reason. */
export type LeadStatusOutcome = { saved: 'server' };

function leadStateName(state: LeadStateLookupItem | null | undefined): string {
  return (state?.text || state?.description || state?.code || '').trim();
}

/** A reference the read DTOs return either as a plain string or as a { id, text } lookup. */
function lookupText(value: unknown): string {
  if (typeof value === 'string') { return value.trim(); }
  if (value && typeof value === 'object') {
    const ref = value as { text?: unknown; description?: unknown };
    const label = typeof ref.text === 'string' ? ref.text
      : typeof ref.description === 'string' ? ref.description : '';
    return label.trim();
  }
  return '';
}

/**
 * The tenant state for a status label. Exact (case-insensitive) only: a partial match would
 * take "Unqualified" for "Qualified".
 */
export function findLeadState(states: LeadStateLookupItem[], label: string): LeadStateLookupItem | undefined {
  const target = (label || '').toLowerCase().trim();
  return target ? states.find(s => leadStateName(s).toLowerCase() === target) : undefined;
}

@Injectable({
  providedIn: 'root'
})
export class LeadsService implements ICustomGridService {
  /** The tenant's lead states once loaded, so a read DTO carrying only leadStateId can be named. */
  private leadStates: LeadStateLookupItem[] = [];

  /** Conversions still running, by lead id. A second submit joins the running one instead of starting another. */
  private conversions = new Map<string, Observable<LeadConversionResult>>();

  constructor(
    private api: CrmApiClient,
    private accountsService: AccountsService,
    private opportunitiesService: OpportnitiesService,
    private contactService: ContactService,
    private http: HttpClient,
  ) {
  }

  /**
   * The Lead Status dropdown's options: **the tenant's own lead states**, each carrying the id
   * that setLeadStatus() sends.
   *
   * It used to offer a fixed standard list regardless of what the tenant has, so picking
   * "New" or "Contacted" on a tenant whose states are named otherwise saved nothing and answered
   * "this tenant has no 'Contacted' lead state" — a dropdown offering choices it then refuses.
   * Only a state the tenant actually has can be saved, so only those are offered.
   *
   * DEFAULT_LEAD_STATUSES remains the fallback for when the states cannot be loaded at all:
   * better a dropdown that mostly works than an empty one, and the save still says what happened.
   */
  getLeadStatusOptions(): Observable<LeadStatusOption[]> {
    const withStateIds = (states: LeadStateLookupItem[]): LeadStatusOption[] => LEAD_STATUS_OPTIONS.map(option =>
      option.value ? { ...option, stateId: findLeadState(states, option.value)?.id } : { ...option });
    const fromTenant = (states: LeadStateLookupItem[]): LeadStatusOption[] => [
      { label: '--None--', value: null },
      ...states
        .map(state => ({ label: leadStateName(state), value: leadStateName(state), stateId: state.id }))
        .filter(option => !!option.value),
    ];
    return this.getLeadStatesLookup().pipe(
      tap(states => this.leadStates = states),
      map(states => (states.length ? fromTenant(states) : withStateIds(states))),
      catchError(() => of(this.leadStates.length ? fromTenant(this.leadStates) : withStateIds(this.leadStates))),
    );
  }

  /**
   * Moves a lead to a status. Create/UpdateLeadRequest have no status field, so the only way a
   * status reaches the server is ChangeLeadState with the tenant's LeadStates id for it, and the
   * lead's status is the state the server returns (LeadResponse.LeadStateId / LeadState).
   *
   * A tenant with no state by that name, states that cannot be read, and a refusal from the server
   * are errors with the reason: nothing is kept on the device.
   */
  setLeadStatus(leadId: string, status: string): Observable<LeadStatusOutcome> {
    const label = (status || '').trim();
    // Converted comes with the Account, Contact and Opportunity the lead becomes; the server refuses it too.
    if (leadStatusPhase(label) === 'converted') {
      return throwError(() => new Error('A lead becomes Converted only by converting it. Use Convert instead.'));
    }
    return this.getLeadStatesLookup().pipe(
      tap(states => this.leadStates = states),
      catchError(err => this.leadStates.length
        ? of(this.leadStates)
        : throwError(() => ({ error: { title: `The lead states could not be read, so the status was not changed: ${describeApiError(err)}` } }))),
      switchMap((states): Observable<LeadStatusOutcome> => {
        const state = findLeadState(states, label);
        if (!state?.id) {
          return throwError(() => ({ error: { title: `This tenant has no "${label}" lead state, so the status was not changed.` } }));
        }
        return this.changeState({ id: leadId, leadStateId: state.id }).pipe(
          map((): LeadStatusOutcome => ({ saved: 'server' })),
        );
      }),
    );
  }

  /**
   * Change Status for one lead, from the leads list (one or many) and the lead's page alike: an open status,
   * or Unqualified. A converted lead is read-only, and a status that needs the deal's amount and close date
   * the lead lacks is refused with what to fill in, rather than saved without them. (Why a lead was closed as
   * Unqualified has no server field, so it is not asked for.)
   */
  changeLeadStatus(lead: any, status: string): Observable<LeadStatusOutcome> {
    if (!lead?.id) { return throwError(() => new Error('The lead is no longer here.')); }
    if (isLeadConverted(lead)) { return throwError(() => new Error('A converted lead is read-only.')); }
    const missing = missingAdvancedFields(lead, status);
    if (missing.length) {
      const fields = missing.map(m => m.label).join(' and ');
      return throwError(() => new Error(`"${status}" needs ${fields}: fill them in on the lead first.`));
    }
    return this.setLeadStatus(lead.id, status);
  }

  /**
   * A lead's status label, as the server holds it: its state as a { id, text } object, a name
   * (LeadResponse.LeadState), or a leadStateId the loaded states can name. New for a lead the server
   * gives no state.
   */
  leadStatusOf(dto: any): string {
    const fromServer = (dto?.leadState && typeof dto.leadState === 'object' ? leadStateName(dto.leadState) : '')
      || (typeof dto?.leadState === 'string' ? dto.leadState.trim() : '')
      || (dto?.leadStateId ? leadStateName(this.leadStates.find(s => s.id === dto.leadStateId)) : '')
      || (typeof dto?.status === 'string' ? dto.status : '');
    return fromServer || 'New';
  }
  LoadDate(event: LazyLoadEvent): Observable<DataResult<LeadDto>> {
    // The lead states are loaded once, before the first page, so a DTO that carries only a
    // leadStateId is mapped to its status label. A failed lookup does not hold the page back.
    const states$ = this.leadStates.length
      ? of(this.leadStates)
      : this.getLeadStatesLookup().pipe(tap(states => this.leadStates = states), catchError(() => of([])));
    return states$.pipe(switchMap(() => this.api.page<LeadDto>('Leads', event))).pipe(
      map(page => ({
        // Copied rather than changed in place.
        Data: page.items.map(item => typeof item.expectedCloseDate === 'string'
          ? { ...item, expectedCloseDate: item.expectedCloseDate.split('T')[0] }
          : item),
        TotalCount: page.pageInfo.totalItems,
      }))
    );
  }
  /**
   * POST Leads/v1 with a CreateLeadRequest body built from the Swagger contract — declared
   * fields only, each in its declared type, blanks omitted — so a form value can no longer
   * turn into the 400/500 binding errors this endpoint used to return.
   */
  add(item: LeadDto): Observable<CrmApiResponse<LeadDto>> {
    return this.api.create<LeadDto>('Leads', item);
  }
  delete(id: string): Observable<CrmApiResponse<LeadDto>> {
    return this.api.remove<LeadDto>('Leads', id);
  }
  changeState(item: ChangeLeadStateDto): Observable<CrmApiResponse<LeadDto>> {
    return this.api.command<LeadDto>('Leads', 'ChangeLeadState', item);
  }
  getById(id: string): Observable<LeadDto> {

    return this.api.getById<LeadDto>('Leads', id, { suppressAuthRedirect: true });
  }
  /**
   * PUT Leads/v1 on the bare URL (the /{id} route is GET/DELETE only). UpdateLeadRequest
   * replaces the whole record, so this merges into the server's copy: fields absent from
   * `lead` keep their value, blank ones are cleared.
   */
  edit(id: string, lead: LeadDto): Observable<CrmApiResponse<LeadDto>> {
    return this.api.update<LeadDto>('Leads', id, lead);
  }

  /**
   * Saves the Edit Lead form. The request is PUT Leads/v1 with the id in the body: the contract
   * has no PUT /{id} route. Its body is UpdateLeadRequest only, which has no status field (status
   * moves through ChangeLeadState), so the form's status is never part of it.
   *
   * A refusal reaches the caller with the server's reason, and the form keeps what was typed while
   * it is open; nothing of a refused edit is kept on the device.
   */
  saveLeadEdit(id: string, lead: any): Observable<LeadEditOutcome> {
    return this.edit(id, this.toLeadDto(lead)).pipe(
      map((): LeadEditOutcome => ({ saved: 'server' })),
    );
  }
  /**
   * Tenant currencies for the currency dropdown.
   *
   * Goes through the BFF's standard lookup route CRM/Currencies/v1/all (the CRMCurrencies gRPC
   * service), exactly like getAllLookup for LeadTypes/LeadSources/LeadStates. The old call hit
   * the CRM service's own GetAllCurrency REST controller, which the BFF does not route, so it
   * 404'd whether sent as GET or POST. The body is a CommonGetAllReqDto ({}); the response is
   * the unwrapped { items: [...] } envelope. We still degrade to an empty list on failure so the
   * lead list / edit / conversion screens keep loading (currencyId is optional on the conversion
   * payload, so an empty currency list does not block a conversion).
   */
  getCurrency(): Observable<{ label: string; value: string }[]> {
    return this.http.post<unknown>(`${getUrl('Currencies')}all`, {}).pipe(
      map(body => unwrapItems<CurrencyLookupDto>(body).map(c => ({ label: c.name, value: c.id }))),
      catchError(() => of([] as { label: string; value: string }[])),
    );
  }
  /** POST Leads/v1/ConvLeadToOpport with a ConvertDtToOpportunity body. */
  convert(item: ConvertLeadToOpportunityDto): Observable<CrmApiResponse<LeadDto>> {
    return this.api.command<LeadDto>('Leads', 'ConvLeadToOpport', item);
  }
  moveDataLeads(item: ConvertLeadToOpportunityDto): Observable<CrmApiResponse<LeadDto>> {
    return this.api.command<LeadDto>('Leads', 'ConvLeadToOpport', item);
  }
  viewLeads(data: LeadDto): Observable<LeadDto> {
    return of(data)
  }
  /** Each lookup list read lately, shared: a lead page and the form on it ask for the same lists at once. */
  private readonly lookupReads = new Map<string, { at: number; list$: Observable<LeadStateLookupItem[]> }>();

  /**
   * POST CRM/{Entity}/v1/all on the BFF — returns the full rows ({ id, code, description, ... }).
   * The service's own GetAll{X} REST controllers are not routed through the BFF, so calling
   * them from the browser 404s. The body must be a CommonGetAllReqDto; unknown fields are rejected.
   * A list read in the last minute is reused (LOOKUP_REUSE_MS); one that failed is read again.
   */
  private getAllLookup(routeEntity: string): Observable<LeadStateLookupItem[]> {
    const recent = this.lookupReads.get(routeEntity);
    if (recent && Date.now() - recent.at < LOOKUP_REUSE_MS) { return recent.list$; }
    const list$ = this.http.post<unknown>(`${getUrl(routeEntity)}all`, {}).pipe(
      map(body => unwrapItems<LeadStateLookupItem>(body)),
      catchError(error => {
        if (this.lookupReads.get(routeEntity)?.list$ === list$) { this.lookupReads.delete(routeEntity); }
        return throwError(() => error);
      }),
      shareReplay(1),
    );
    this.lookupReads.set(routeEntity, { at: Date.now(), list$ });
    return list$;
  }
  getLeadTypesLookup(): Observable<LeadStateLookupItem[]> {
    return this.getAllLookup('LeadTypes');
  }
  getLeadType() {
    // Real ids from LeadTypes/v1/all — leadTypeId is a Guid-reference field on the
    // backend, so a placeholder numeric value like "1" throws Guid.Parse on save.
    // No catchError here: a failure must reach the caller so it can surface a visible
    // error instead of silently rendering an empty dropdown with no explanation.
    return this.getLeadTypesLookup().pipe(map(toSelectOptions));
  }
  getLeadSourcesLookup(): Observable<LeadStateLookupItem[]> {
    return this.getAllLookup('LeadSources');
  }
  getLeadSource() {
    // Same reasoning as getLeadType(): leadSourceId is a Guid-reference field.
    // No catchError here either — see getLeadType().
    return this.getLeadSourcesLookup().pipe(map(toSelectOptions));
  }
  getLeadStatesLookup(): Observable<LeadStateLookupItem[]> {
    return this.getAllLookup('LeadStates');
  }
  /**
   * State options valued by LeadStates id, for callers that send the choice straight to
   * ChangeLeadState. The fallback used to be made-up entries ("Contracted", "Open") with ids
   * "1"–"4", which the BFF can never accept; now it is the tenant states already loaded, and
   * with none loaded the error reaches the caller.
   */
  getState() {
    return this.getLeadStatesLookup().pipe(
      tap(states => this.leadStates = states),
      catchError(error => this.leadStates.length ? of(this.leadStates) : throwError(() => error)),
      map(toSelectOptions),
    );
  }

  toLeadDto(lead: any): LeadDto {
    const resolvedStateId = lead.leadStateId || lead.leadState || lead.stateId || findLeadState(this.leadStates, lead.status)?.id;
    return {
      id: lead.id,
      // The lead's name line: built from the names when it is made, then sent back as the server has it.
      // What the user writes in Description is the note, never this.
      description: lead.description || `${lead.firstName || ''} ${lead.lastName || ''}`.trim(),
      firstName: lead.firstName,
      lastName: lead.lastName,
      company: lead.company || lead.account,
      salutation: lead.salutation,
      title: lead.title,
      website: lead.website,
      phone: lead.phone,
      email: lead.email,
      street: lead.street,
      city: lead.city,
      stateProvince: lead.state,
      // "--None--" is the empty choice of the country list, never a country.
      country: lead.country === '--None--' ? '' : lead.country,
      zipPostalCode: lead.zip,
      industry: lead.industry,
      // Form field is "noOfEmployees" (see lead-list's newLead model) — this used to
      // read "employees", which the modal never set, so the value was silently dropped.
      numberOfEmployees: lead.noOfEmployees ?? lead.employees,
      annualRevenue: lead.annualRevenue ?? lead.revenue,
      amount: lead.amount,
      // The Description box. A cleared box is '' and stays '': only a caller with no box falls back to the note.
      note: lead.desc ?? lead.note,
      // Serialized as an ISO 8601 string by CrmApiClient's contract layer.
      expectedCloseDate: lead.expectedCloseDate,
      assignTo: lead.assignTo || undefined,
      leadSourceId: lead.leadSourceId || lead.leadSource || lead.leadSources,
      leadStateId: resolvedStateId,
      currencyId: lead.currencyId || lead.currency,
      accountId: lead.accountId,
      leadTypeId: lead.leadTypeId || lead.leadType,
      // Remaining CreateLeadRequest/UpdateLeadRequest fields. The form does not collect
      // these yet, but mapping them means a value is sent the moment one does, rather
      // than being dropped silently the way expectedCloseDate was.
      code: lead.code,
      arabicDescription: lead.arabicDescription,
      emailOptOut: lead.emailOptOut,
      // A lead that carries the field sends it: one with none chosen sends the empty Guid, which
      // removes a stored one (a blank would keep it). Dropped until the contract declares it.
      ...('primaryCampaignId' in lead ? { primaryCampaignId: lead.primaryCampaignId || EMPTY_GUID } : {}),
    };
  }

  fromLeadDto(dto: any): any {
    const lead = {
      id: dto.id,
      // The server's name line, kept so an edit sends it back; the user's Description is the note.
      description: dto.description,
      desc: dto.note ?? '',
      // LeadResponse carries Company; the account's name (Account) is the fallback for a lead with
      // none. It comes back as a lookup on some routes, so its text is read rather than "[object Object]".
      company: dto.company || lookupText(dto.account),
      account: lookupText(dto.account) || dto.company,
      firstName: dto.firstName,
      lastName: dto.lastName,
      salutation: dto.salutation,
      title: dto.title,
      website: dto.website,
      phone: dto.phone,
      email: dto.email,
      street: dto.street,
      city: dto.city,
      state: dto.stateProvince,
      country: dto.country,
      zip: dto.zipPostalCode,
      industry: dto.industry,
      employees: dto.numberOfEmployees,
      annualRevenue: dto.annualRevenue,
      leadType: dto.leadTypeId ?? null,
      currency: dto.currencyId ?? null,
      leadSources: dto.leadSourceId ?? null,
      // The source's name as the server returns it (a string or a { description } lookup), so the
      // page can show it before, or without, the tenant's list of sources.
      source: leadSourceNameOf(dto.leadSource),
      // Unread By Owner (LeadResponse.IsUnreadByOwner): the lead was assigned and its owner has not
      // opened it yet. Unknown when the server does not send it.
      isUnreadByOwner: typeof dto.isUnreadByOwner === 'boolean' ? dto.isUnreadByOwner : undefined,
      leadStateId: dto.leadStateId || (typeof dto.leadState === 'object' ? dto.leadState?.id : undefined),
      status: this.leadStatusOf(dto),
      // assignTo is the owner's user id; owner is how it reads. It used to default to "Admin", which
      // named someone who was never assigned.
      assignTo: (typeof dto.assignTo === 'object' ? dto.assignTo?.id : dto.assignTo) || '',
      owner: (typeof dto.assignTo === 'object' ? dto.assignTo?.text : userDisplayName(dto.assignTo)) || '',
      // Left null when the server did not send one, never defaulted to today. The lead read DTO
      // carries no created date (the column exists on the table; LeadResult and LeadResponse both
      // drop it), so `?? new Date()` gave every lead the current timestamp and the Age column
      // read "0d" for all of them, however old they were. A dash says "not known", which is true;
      // "0d" said "created today", which was not.
      createdDate: dto.createdDate ?? dto.createdAt ?? null,
      // Read-only audit trail for the History panel. The response schema for Leads (like
      // every entity on this BFF) isn't documented, so these read whichever shape the server
      // actually sends — a { id, text } lookup object (the same shape assignTo uses) or a
      // plain string — and fall back to null rather than an empty string, so the template can
      // tell "no data" apart from "empty name" and show a real fallback instead of "()".
      createdBy: dto.createdBy?.text ?? (userDisplayName(dto.createdBy) || null),
      modifiedBy: dto.modifiedBy?.text ?? dto.lastModifiedBy?.text ?? dto.modifiedBy ?? dto.lastModifiedBy ?? null,
      modifiedDate: dto.lastModifiedDate ?? dto.modifiedDate ?? dto.updatedDate ?? null,
      // Real backend fields (confirmed in swagger's CreateLeadRequest6/UpdateLeadRequest6)
      // that were never surfaced to the UI — Leads carry a deal-value estimate, but
      // Opportunities have no equivalent monetary field once converted.
      amount: typeof dto.amount === 'number' ? dto.amount : null,
      expectedCloseDate: dto.expectedCloseDate ?? null,
      // Carried through untouched so an edit doesn't blank them. The form doesn't show
      // these, and a field this mapper doesn't read is a field the next save clears:
      // code is the business key, and accountId is the lead's link to its Account.
      code: dto.code,
      arabicDescription: dto.arabicDescription,
      accountId: dto.accountId,
      emailOptOut: dto.emailOptOut,
      note: dto.note,
      // The server's conversion: a converted lead is read-only, and its AccountId is the account it
      // became (ConvLeadToOpport sets it). The contact and opportunity it became are not returned
      // (LeadResponse has no ConvertedContactId / ConvertedOpportunityId).
      isConverted: !!dto.isConverted,
      convertedAccountId: dto.isConverted ? (dto.accountId || null) : null,
      // The Primary Campaign Source's id (LeadResponse.PrimaryCampaignId); the pages name it from the campaigns.
      primaryCampaignId: dto.primaryCampaignId || null,
    };
    return lead;
  }

  /**
   * Converts a lead: an account (new, or an existing one linked), a contact linked to that
   * account, and optionally an opportunity on the same account starting in Qualify, then the
   * server's record of the conversion (ConvLeadToOpport), which marks the lead Converted and
   * read-only, points it at the account, copies the lead onto the records and moves its
   * activities, attachments and campaigns there.
   *
   * A lead converts once. A second submit while a conversion runs joins it, and a lead the server
   * says is converted is refused before anything is created. When a step fails, the error says
   * which records were already created (LeadConversionFailure.created); the lead stays open on the
   * server, and converting again with reuseCreatedRecords links them instead of creating more.
   */
  convertLeadFull(params: LeadConversionParams): Observable<LeadConversionResult> {
    const running = this.conversions.get(params.leadId);
    if (running) { return running; }
    const conversion$ = this.getById(params.leadId).pipe(
      switchMap(dto => (dto as { isConverted?: boolean } | null)?.isConverted
        ? throwError(() => ({ error: { title: 'This lead has already been converted.' } }))
        : this.runConversion(params)),
      finalize(() => this.conversions.delete(params.leadId)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.conversions.set(params.leadId, conversion$);
    return conversion$;
  }

  private runConversion(params: LeadConversionParams): Observable<LeadConversionResult> {
    // What this attempt has created on the server so far, named in the error when a later step fails.
    const created: LeadConversionResult = {};
    const failed = (err: unknown): Observable<never> => {
      const said = extractApiErrorMessage(err, describeApiError(err)).trim();
      const reason = /[.!?]$/.test(said) ? said : `${said}.`;
      const made = [created.accountId && 'an account', created.contactId && 'a contact', created.opportunityId && 'an opportunity']
        .filter(Boolean).join(', ');
      if (!made) { return throwError(() => err); }
      const failure: LeadConversionFailure = {
        error: { title: `The lead was not converted: ${reason} Already created for it: ${made}. Converting again links them instead of creating them twice.` },
        created: { ...created },
      };
      return throwError(() => failure);
    };

    const account$: Observable<string | undefined> =
      params.accountMode === 'existing' && params.existingAccountId
        ? of(params.existingAccountId)
        : this.accountsService.add({ ...(params.accountData || {}), ...(params.ownerId ? { ownerName: params.ownerId } : {}) }).pipe(
          map(res => res.data?.id),
          tap(accountId => { created.accountId = accountId; }),
        );

    return account$.pipe(
      // Without an account id there is nothing to link the contact and opportunity to.
      switchMap(accountId => accountId
        ? of(accountId)
        : throwError(() => ({ error: { title: 'The account was not created, so the lead was not converted.' } }))),
      switchMap(accountId => this.contactFor(params, accountId).pipe(
        tap(contactId => { if (params.contactMode !== 'existing') { created.contactId = contactId; } }),
        map((contactId): LeadConversionResult => ({ accountId, contactId })),
      )),
      switchMap(result => this.opportunityFor(params, result.accountId!).pipe(
        tap(opportunityId => { if (params.oppMode !== 'existing') { created.opportunityId = opportunityId; } }),
        map((opportunityId): LeadConversionResult => ({ ...result, opportunityId })),
      )),
      // The server's record of the conversion, sent last — once the Account, Contact and
      // Opportunity it refers to all exist. It marks the lead Converted and read-only, which is
      // what stops the same lead being converted a second time into a duplicate set of records;
      // `skipOpportunity` keeps it from adding a second Opportunity for the deal just created.
      // The records it became go with it, so the server copies the lead onto them (industry,
      // employees, addresses, amount, the contact's lead source and owner, the deal's Primary
      // Campaign Source) and moves its activities, attachments and campaigns there. A refusal
      // leaves the lead open on the server, and the error says what was created.
      switchMap(result => this.convert({
        id: params.leadId, addContact: false, skipOpportunity: true,
        accountId: result.accountId, contactId: result.contactId, opportunityId: result.opportunityId,
      }).pipe(map(() => result))),
      catchError(failed),
    );
  }

  /**
   * The contact for a conversion, linked to the account. A new one is created from the lead's
   * name, email, phone and title with accountId set; an existing one is moved to the account
   * unless it is already on it.
   */
  private contactFor(params: LeadConversionParams, accountId: string): Observable<string | undefined> {
    if (params.contactMode === 'existing') {
      const contactId = params.existingContactId;
      if (!contactId) { return of(undefined); }
      return this.contactService.getContactById(contactId).pipe(
        switchMap(contact => this.contactService.toView(contact || {}).accountId === accountId
          ? of(contactId)
          : this.contactService.edit(contactId, { accountId }).pipe(map(() => contactId))),
      );
    }
    const data = params.contactData || {};
    const parts = (data.fullName || '').trim().split(/\s+/).filter(Boolean);
    // A blank name falls back to the full name (?? used to keep the empty string): the last word is the last name.
    const lastName = (data.lastName?.trim() || parts.pop() || '').trim();
    const firstName = (data.firstName?.trim() || parts.join(' ')).trim();
    return this.contactService.createForAccount({
      accountId,
      salutation: data.salutation,
      firstName,
      lastName,
      email: data.email,
      phone: data.phone,
      title: data.title ?? data.position,
      owner: params.ownerId,
      mailingStreet: data.mailingStreet,
      mailingCity: data.mailingCity,
      mailingState: data.mailingState,
      mailingZip: data.mailingZip,
      mailingCountry: data.mailingCountry,
    }).pipe(map(res => res.data?.id));
  }

  /** The opportunity for a conversion: an existing one, or a new one on the account starting in Qualify. */
  private opportunityFor(params: LeadConversionParams, accountId: string): Observable<string | undefined> {
    if (!params.createOpp) { return of(undefined); }
    if (params.oppMode === 'existing' && params.existingOpportunityId) { return of(params.existingOpportunityId); }
    // accountId is always populated by runConversion's account$ guard before this runs; checked
    // again here so a future call site can never construct an Opportunity create with a blank
    // reference, which is the shape of payload that has null-reffed the backend before.
    if (!accountId) {
      return throwError(() => ({ error: { title: 'Cannot create an Opportunity without an Account.' } }));
    }
    const name = cleanOpportunityName((params.opportunityData as any)?.name || params.opportunityData?.description);
    if (!name) {
      return throwError(() => ({ error: { title: 'Opportunity Name is required.' } }));
    }
    // Amount and close date are required for a new deal (the close date on the server too, "Expected
    // Close Date must not be empty"): said here, before an account and contact are created for nothing.
    const amount = params.opportunityData?.amount;
    if (amount === null || amount === undefined || isNaN(Number(amount))) {
      return throwError(() => ({ error: { title: 'Amount is required to create the Opportunity.' } }));
    }
    if (!params.opportunityData?.expectedCloseDate) {
      return throwError(() => ({ error: { title: 'Expected Close Date is required to create the Opportunity.' } }));
    }
    const dto: OpportunityDto = {
      ...(params.opportunityData || {}), name, description: name, accountId,
      ...(params.ownerId ? { assignTo: params.ownerId } : {}),
    } as OpportunityDto;
    // OpportunityStageId is required on create ("'Opportunity Stage Id' must not be empty") —
    // confirmed live — so this can never come back empty. A tenant whose stage names don't
    // match "Qualify" or its known synonyms (tenants often name their first
    // stage "Prospecting", "Discovery", etc.) falls back to whichever stage the lookup lists
    // first, rather than the pages' Qualify label deciding whether the create is even legal.
    const stage$: Observable<{ id?: string; name: string }> = this.opportunitiesService.getOpportunityStagesLookup().pipe(
      map(stages => {
        const id = dto.opportunityStageId || findStageId(stages, DEFAULT_OPPORTUNITY_STAGE) || stages[0]?.id;
        return { id, name: stageForId(stages, id) };
      }),
      catchError(() => of({ id: dto.opportunityStageId || undefined, name: '' })),
    );
    return stage$.pipe(
      // The deal starts at its stage's probability (Qualify: 20%), as the opportunity pages set it.
      switchMap(({ id: opportunityStageId, name: stage }) => opportunityStageId
        ? this.opportunitiesService.add({ ...dto, opportunityStageId, probability: dto.probability ?? stageProbability(stage || DEFAULT_OPPORTUNITY_STAGE) } as OpportunityDto)
        : throwError(() => ({ error: { title: 'The tenant has no Opportunity Stage, so the opportunity was not created.' } }))),
      map(res => res.data?.id),
    );
  }

  /**
   * Commits rows from the Data Import Wizard. Rows arrive keyed by LEAD_IMPORT_SCHEMA
   * field keys; add()/edit() apply the protobuf sanitation, so this only has to map
   * fields and turn lookup labels into ids.
   *
   * leadStatus is deliberately not mapped: it is not on the create contract (state moves
   * through ChangeLeadState), which is why the schema marks it notPersisted.
   */
  importLeads(rows: any[], action: ImportAction, matches?: ImportRowMatch[]): Observable<ImportResult> {
    return forkJoin({
      sources: this.getLeadSource().pipe(catchError(() => of([] as any[]))),
      matches: matches ? of(matches) : this.matchLeads(rows).pipe(catchError(() => of(rows.map((): ImportRowMatch => ({ existingId: null }))))),
    }).pipe(
      switchMap(({ sources, matches }) => commitImportRows<LeadDto>({
        rows,
        action,
        matches,
        singular: 'lead',
        toDto: (r) => {
          let firstName = (r.firstName || '').trim();
          let lastName = (r.lastName || '').trim();
          const company = (r.company || r.fullName || '').trim() || 'Unknown Company';

          if (!firstName || !lastName || firstName === 'Unknown' || lastName === 'Unknown') {
            const rawName = (r.fullName || r.company || '').trim();
            if (rawName) {
              const parts = rawName.split(/\s+/);
              firstName = firstName && firstName !== 'Unknown' ? firstName : parts[0] || 'Unknown';
              lastName = lastName && lastName !== 'Unknown' ? lastName : (parts.length > 1 ? parts.slice(1).join(' ') : parts[0]) || 'Unknown';
            }
          }

          return {
            firstName: firstName || company,
            lastName: lastName || company,
            company,
            email: r.email ? String(r.email).trim() : undefined,
            phone: r.phone ? String(r.phone).trim() : undefined,
            street: r.street ? String(r.street).trim() : undefined,
            city: r.city ? String(r.city).trim() : undefined,
            stateProvince: r.stateProvince ? String(r.stateProvince).trim() : undefined,
            country: (r.country || '').trim() || 'Saudi Arabia',
            zipPostalCode: r.zipPostalCode ? String(r.zipPostalCode).trim() : undefined,
            title: r.title ? String(r.title).trim() : undefined,
            industry: r.industry ? String(r.industry).trim() : undefined,
            amount: r.amount ? Number(r.amount) : 0,
            leadSourceId: resolveLookupId(sources, r.leadSource),
          };
        },
        add: (dto) => this.add(dto),
        edit: (id, dto) => this.edit(id, dto),
        describe: (r, i) => {
          const comp = (r.company || '').trim();
          const name = `${r.firstName || ''} ${r.lastName || ''}`.trim();
          if (comp && name && comp !== name) {
            return `${comp} (${name})`;
          }
          return comp || name || `Row ${r.__row ?? i + 2}`;
        },
      })),
    );
  }

  /**
   * The existing lead each import row matches: by Email, then by Phone (digits only), against the
   * leads the server lists (its first 1000). A failure reaches the caller, so the wizard can say the
   * check did not happen instead of importing every row as new.
   */
  matchLeads(rows: any[]): Observable<ImportRowMatch[]> {
    return this.LoadDate({ first: 0, rows: LIST_FETCH_SIZE } as any).pipe(
      map(res => matchImportRows(rows, (res.Data || []) as any[], [
        { label: 'Email', row: r => r.email, record: d => d.email },
        { label: 'Phone', row: r => r.phone, record: d => d.phone, normalize: matchPhone },
      ])),
    );
  }

}