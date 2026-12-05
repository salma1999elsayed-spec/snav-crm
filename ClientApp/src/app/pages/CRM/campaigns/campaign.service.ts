import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, concatMap, defer, from, map, of, reduce, switchMap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { CrmPageApi } from '../shared/server-paging';
import { campaignAcceptsMembers, closedCampaignReason } from '../shared/campaigns/campaign-member-status';

/**
 * A campaign as the screens show it: the server's CampaignResponse. `type` is the server's `campaignType`.
 */
export interface CampaignDto {
  id: string;
  name: string;
  type?: string;
  status: string;
  description?: string;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  parentCampaignId?: string | null;
  budgetedCost?: number | null;
  actualCost?: number | null;
  expectedRevenue?: number | null;
  numSent?: number | null;
  isActive?: boolean;
  /** When the campaign was created (CampaignResponse.CreatedAt), for the newest-first list. */
  createdDate?: Date | null;
  /** Member roll-ups the server counts from the campaign's members whenever it is read. */
  numberOfLeads?: number | null;
  numberOfConvertedLeads?: number | null;
  numberOfContacts?: number | null;
  numberOfResponses?: number | null;
}

/** A lead or contact in a campaign: the server's CampaignMemberResponse. `contactId` is the lead's or contact's id. */
export interface CrmCampaignMember {
  id: string;
  campaignId: string;
  campaignName: string;
  contactId: string;
  contactName: string;
  memberType: 'Lead' | 'Contact';
  status: string;
  addedDate: Date;
}

/** What Add to Campaign did for each record it was given. */
export interface AddToCampaignResult {
  added: CrmCampaignMember[];
  /** Already members: their status was overwritten, or kept as asked. */
  updated: number;
  kept: number;
  failed: { name: string; reason: string }[];
}

/** A record being added to a campaign. */
export interface CampaignMemberTarget {
  id: string;
  name: string;
  type: 'Lead' | 'Contact';
}

/** Which members to read: a campaign's (or several), or a lead's or contact's memberships. */
export interface CampaignMemberQuery {
  campaignIds?: string[];
  leadIds?: string[];
  contactIds?: string[];
}

/** Why a lead or contact was not added: it is in the campaign already (rule: once per campaign). */
export const ALREADY_A_MEMBER = 'This record is already a member of the selected campaign.';
/** Why a record the server does not hold cannot join a campaign. */
const NOT_ON_SERVER = 'It is not on the server, so it cannot join a campaign.';

/**
 * How many members one read takes: the largest page the server serves. A campaign (or a hierarchy) with more shows
 * the newest this many.
 */
export const CAMPAIGN_MEMBERS_PAGE = 2000;

/** The server's reason for a refused or failed campaign call, in words. */
export function campaignFailureText(err: any, fallback: string): string {
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    const messages = Object.entries(errors).filter(([k]) => k !== 'rootCause')
      .map(([, v]) => (Array.isArray(v) ? v.join(' ') : String(v)).trim()).filter(Boolean);
    if (messages.length) { return [...new Set(messages)].join(' '); }
  }
  if (err?.status === 0) { return 'The server could not be reached.'; }
  return err?.error?.detail || err?.error?.title || (typeof err?.error === 'string' ? err.error : '')
    || (err instanceof Error ? err.message : '') || describeApiError(err) || fallback;
}

/**
 * Campaigns and their members, on the server only (CRMCampaigns, CRMCampaignMembers). Every screen reads what it
 * shows when it opens and writes go to the server first; a failure reaches the caller with the server's reason.
 * Nothing is kept on this device.
 */
@Injectable({ providedIn: 'root' })
export class CampaignApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi) {}

  // ── Campaigns ─────────────────────────────────────────────────────────────

  /** Every campaign, in the server's order (newest first). */
  listCampaigns(): Observable<CampaignDto[]> {
    return this.http.post<any>(getUrl('Campaigns') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body).map(this.fromServer)),
    );
  }

  /** One campaign; fails with a 404 when the server has none by this id. */
  getCampaign(id: string): Observable<CampaignDto> {
    return defer(() => {
      if (!GUID_PATTERN.test(id || '')) { throw { status: 404, error: { title: 'No campaign exists with this id.' } }; }
      return this.http.get<any>(getUrl('Campaigns') + id);
    }).pipe(map(body => {
      const row = unwrapEnvelope<any>(body);
      if (!row?.id) { throw { status: 404, error: { title: 'No campaign exists with this id.' } }; }
      return this.fromServer(row);
    }));
  }

  /** The campaigns with these ids (Campaigns/getallbyids). */
  campaignsByIds(ids: string[]): Observable<CampaignDto[]> {
    const unique = [...new Set(ids.filter(id => GUID_PATTERN.test(id || '')))];
    if (!unique.length) { return of([]); }
    return this.http.post<any>(getUrl('Campaigns') + 'getallbyids', { ids: unique }).pipe(
      map(body => unwrapItems<any>(body).map(this.fromServer)),
    );
  }

  /** Creates a campaign; resolves to the server's campaign. */
  createCampaign(input: Omit<CampaignDto, 'id'> & { id?: string }): Observable<CampaignDto> {
    return this.http.post<any>(getUrl('Campaigns'), this.toServer(input as CampaignDto)).pipe(
      map(body => {
        const saved = this.fromServer(unwrapEnvelope<any>(body));
        if (!saved.id) { throw new Error('The server did not return the new campaign.'); }
        return saved;
      }),
    );
  }

  /**
   * Saves an edit; resolves to the server's campaign. The parent goes with it: UpdateCampaignRequest takes
   * ParentCampaignId, where "" keeps the stored parent, so a cleared parent is sent as the empty Guid.
   */
  saveCampaign(input: CampaignDto): Observable<CampaignDto> {
    return this.http.put<any>(getUrl('Campaigns'), {
      ...this.toServer(input),
      id: input.id,
      parentCampaignId: input.parentCampaignId || EMPTY_GUID,
    }).pipe(map(res => {
      const saved = unwrapEnvelope<any>(res);
      return saved?.id ? this.fromServer(saved) : { ...input };
    }));
  }

  /** Deletes a campaign. */
  removeCampaign(id: string): Observable<void> {
    return this.http.delete<any>(getUrl('Campaigns') + id).pipe(map(body => { ensureOk(body); }));
  }

  // ── Campaign members ──────────────────────────────────────────────────────

  /**
   * Members as the server holds them, newest first: of some campaigns, or a lead's or contact's memberships
   * (CampaignMembers/page, filtered on the server: its GetAll ignores filters and returns every member).
   */
  members(query: CampaignMemberQuery): Observable<CrmCampaignMember[]> {
    const ids = (list?: string[]) => [...new Set((list ?? []).filter(id => GUID_PATTERN.test(id || '')))];
    const campaignIds = ids(query.campaignIds);
    const leadIds = ids(query.leadIds);
    const contactIds = ids(query.contactIds);
    if (!campaignIds.length && !leadIds.length && !contactIds.length) { return of([]); }
    const filter = (list: string[]) => list.length ? { value: list.join(','), op: 'in' as const } : null;
    return this.pageApi.page<any>('CampaignMembers', 1, CAMPAIGN_MEMBERS_PAGE, {
      filters: { CampaignId: filter(campaignIds), LeadId: filter(leadIds), ContactId: filter(contactIds) },
    }).pipe(map(page => page.items.map(row => this.memberFromServer(row))));
  }

  /** Adds a lead or a contact; resolves to the member the server made, with its id. */
  createMember(member: Omit<CrmCampaignMember, 'id' | 'addedDate'>): Observable<CrmCampaignMember> {
    return this.http.post<any>(getUrl('CampaignMembers'), {
      campaignId: member.campaignId,
      // The server takes a lead id OR a contact id, never both.
      leadId: member.memberType === 'Lead' ? member.contactId : '',
      contactId: member.memberType === 'Contact' ? member.contactId : '',
      status: member.status,
    }).pipe(map(body => this.memberFromServer({
      ...unwrapEnvelope<any>(body), memberType: member.memberType,
      campaignNameFallback: member.campaignName, contactNameFallback: member.contactName,
    })));
  }

  /** A member's status in its campaign (Sent → Responded, ...). */
  updateMemberStatus(memberId: string, status: string): Observable<CrmCampaignMember> {
    return this.http.put<any>(getUrl('CampaignMembers'), { id: memberId, status })
      .pipe(map(body => this.memberFromServer(unwrapEnvelope<any>(body))));
  }

  deleteMember(memberId: string): Observable<void> {
    return this.http.delete<any>(getUrl('CampaignMembers') + memberId).pipe(map(body => { ensureOk(body); }));
  }

  /**
   * Adds leads or contacts to a campaign, one membership each, on the server: the campaign's members among them are
   * read first, so one already in it keeps its status (or takes the new one with `overwriteStatus`). A record the
   * server refuses (a converted lead, say) is reported with its reason; nothing is kept on this device.
   */
  addMembers(
    campaign: { id: string; name: string; status?: string | null }, targets: CampaignMemberTarget[], status: string,
    options: { overwriteStatus?: boolean } = {},
  ): Observable<AddToCampaignResult> {
    const empty = (): AddToCampaignResult => ({ added: [], updated: 0, kept: 0, failed: [] });
    // An aborted or completed campaign takes no new members (the server refuses them too).
    if (!campaignAcceptsMembers(campaign.status)) {
      const reason = closedCampaignReason(campaign.status);
      return of({ ...empty(), failed: targets.map(t => ({ name: t.name, reason })) });
    }
    const leads = targets.filter(t => t.type === 'Lead').map(t => t.id);
    const contacts = targets.filter(t => t.type === 'Contact').map(t => t.id);
    const existing$ = forkJoinMembers(this, campaign.id, leads, contacts);
    return existing$.pipe(
      switchMap(existing => from(targets).pipe(
        concatMap(target => {
          const member = existing.find(m => m.contactId === target.id);
          if (member) {
            if (!options.overwriteStatus || member.status === status) { return of({ kind: 'kept' as const }); }
            return this.updateMemberStatus(member.id, status).pipe(
              map(() => ({ kind: 'updated' as const })),
              catchError(err => of({ kind: 'failed' as const, name: target.name, reason: campaignFailureText(err, 'The status was not changed.') })),
            );
          }
          if (!GUID_PATTERN.test(target.id)) { return of({ kind: 'failed' as const, name: target.name, reason: NOT_ON_SERVER }); }
          return this.createMember({
            campaignId: campaign.id, campaignName: campaign.name, contactId: target.id, contactName: target.name,
            memberType: target.type, status,
          }).pipe(
            map(saved => ({ kind: 'added' as const, member: saved })),
            catchError(err => {
              // Someone else added it meanwhile: it is a member, which is what was asked.
              if (err?.status === 409 && /already/i.test(campaignFailureText(err, ''))) { return of({ kind: 'kept' as const }); }
              return of({ kind: 'failed' as const, name: target.name, reason: campaignFailureText(err, 'The server did not add it.') });
            }),
          );
        }),
        reduce((result: AddToCampaignResult, step: any) => {
          if (step.kind === 'added') { result.added.push(step.member); }
          if (step.kind === 'updated') { result.updated++; }
          if (step.kind === 'kept') { result.kept++; }
          if (step.kind === 'failed') { result.failed.push({ name: step.name, reason: step.reason }); }
          return result;
        }, empty()),
      )),
      // The campaign's members could not be read: nothing was sent, and each record says why.
      catchError(err => {
        const reason = campaignFailureText(err, 'The campaign\'s members could not be read.');
        return of({ ...empty(), failed: targets.map(t => ({ name: t.name, reason })) });
      }),
    );
  }

  // ── wire ↔ UI ─────────────────────────────────────────────────────────────

  /** CampaignDto -> the server's request body (same names bar `type` -> `campaignType`). */
  private toServer(input: CampaignDto): Record<string, unknown> {
    return {
      name: (input.name || '').trim(),
      campaignType: input.type || '',
      status: input.status || 'Planned',
      startDate: toIso(input.startDate),
      endDate: toIso(input.endDate),
      description: input.description || '',
      // Empty-string guid is what the server treats as "no parent" on a create (String_To_guid_OrNull).
      parentCampaignId: input.parentCampaignId ?? '',
      budgetedCost: input.budgetedCost ?? null,
      actualCost: input.actualCost ?? null,
      expectedRevenue: input.expectedRevenue ?? null,
      numSent: input.numSent ?? null,
      isActive: input.isActive !== false,
    };
  }

  /** A server campaign as the campaign screens read it. Arrow so it keeps `this` bound when passed to .map. */
  fromServer = (row: any): CampaignDto => ({
    id: row?.id ?? '',
    name: row?.name ?? '',
    type: row?.campaignType ?? '',
    status: row?.status ?? 'Planned',
    description: row?.description ?? '',
    startDate: row?.startDate ?? null,
    endDate: row?.endDate ?? null,
    parentCampaignId: row?.parentCampaignId || null,
    budgetedCost: row?.budgetedCost ?? null,
    actualCost: row?.actualCost ?? null,
    expectedRevenue: row?.expectedRevenue ?? null,
    numSent: row?.numSent ?? null,
    isActive: row?.isActive !== false,
    createdDate: validDate(serverTimestamp(row?.createdAt)),
    numberOfLeads: row?.numberOfLeads ?? null,
    numberOfConvertedLeads: row?.numberOfConvertedLeads ?? null,
    numberOfContacts: row?.numberOfContacts ?? null,
    numberOfResponses: row?.numberOfResponses ?? null,
  });

  private memberFromServer = (row: any): CrmCampaignMember => ({
    id: row?.id ?? '',
    campaignId: row?.campaignId ?? '',
    // The server names the campaign; a caller that knows it passes it for an answer without it.
    campaignName: row?.campaignName || row?.campaignNameFallback || '',
    contactId: (row?.leadId || row?.contactId) ?? '',
    contactName: row?.contactName
      || [row?.lead?.firstName, row?.lead?.lastName].filter(Boolean).join(' ').trim()
      || [row?.contact?.firstName, row?.contact?.lastName].filter(Boolean).join(' ').trim()
      || row?.contactNameFallback
      || '',
    memberType: row?.memberType ?? (row?.leadId ? 'Lead' : 'Contact'),
    // A row without a status was never sent anything.
    status: row?.status || 'Planned',
    // When it joined the campaign.
    addedDate: validDate(serverTimestamp(row?.createdAt)) ?? new Date(),
  });
}

/** The campaign's members among these leads and contacts. */
function forkJoinMembers(api: CampaignApiService, campaignId: string, leadIds: string[], contactIds: string[]): Observable<CrmCampaignMember[]> {
  const reads: Observable<CrmCampaignMember[]>[] = [];
  if (leadIds.some(id => GUID_PATTERN.test(id))) { reads.push(api.members({ campaignIds: [campaignId], leadIds })); }
  if (contactIds.some(id => GUID_PATTERN.test(id))) { reads.push(api.members({ campaignIds: [campaignId], contactIds })); }
  if (!reads.length) { return of([]); }
  return from(reads).pipe(concatMap(r => r), reduce((all: CrmCampaignMember[], list) => [...all, ...list], []));
}

/** "No parent campaign" on an update, where an empty string keeps the stored one. */
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

/** A delete answers with no data, so its status is read here: the gateway reports refusals as HTTP 200. */
function ensureOk(body: unknown): void {
  const status = (body as any)?.status;
  if (typeof status === 'number' && status >= 400) {
    throw { status, error: { status, title: (body as any)?.title ?? null, errors: (body as any)?.errors ?? null } };
  }
}

/** A server date, or null for none (or the zero date the server sends for one it never kept). */
function validDate(value: unknown): Date | null {
  if (!value) { return null; }
  const d = new Date(value as string);
  return isNaN(d.getTime()) || d.getFullYear() < 2000 ? null : d;
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) { return null; }
  if (value instanceof Date) { return value.toISOString(); }
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d.toISOString();
}
