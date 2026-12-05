import { inject, Injectable } from '@angular/core';
import { CrmPageApi, asLoadResult } from '../server-paging';
import { Observable, catchError, forkJoin, from, map, mergeMap, of, switchMap, toArray } from 'rxjs';

import { CrmApiClient } from '../../api/crm-api-client.service';
import { CrmRecordEntity } from '../../api/crm-api.contract';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { ContactService } from '../../contacts/contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { opportunitySummary, stageForId } from '../../opportunities/opportunity-stage.util';
import { LIST_FETCH_SIZE } from '../../api/crm-api.contract';
import { GUID_PATTERN } from '../../crm-payload.util';
import { CrmUser } from '../crm-users.service';

export type OwnedKind = 'lead' | 'account' | 'contact' | 'opportunity';

/** A record whose owner can change: who owns it now (a user id) and whether it is read-only. */
export interface OwnedRecord {
  id: string;
  name: string;
  ownerId?: string | null;
  /** A converted lead: its records took over, so its owner no longer changes. */
  readOnly?: boolean;
}

/** What else moves with an account ("Transfer" choices). */
export interface OwnerChangeOptions {
  transferOpenOpportunities?: boolean;
  transferContacts?: boolean;
}

export interface OwnerChangeResult {
  owner: CrmUser;
  changed: string[];
  failed: { id: string; name: string; reason: string }[];
  skipped: OwnedRecord[];
  opportunitiesMoved: number;
  contactsMoved: number;
}

/** The field each record keeps its owner's user id in. */
const OWNER_FIELD: Record<OwnedKind, string> = {
  lead: 'assignTo', opportunity: 'assignTo', account: 'ownerName', contact: 'owner',
};
const ENTITY: Record<OwnedKind, CrmRecordEntity> = {
  lead: 'Leads', account: 'Accounts', contact: 'Contacts', opportunity: 'Opportunitys',
};

/**
 * Changes who owns leads, accounts, contacts and opportunities, the same way from every list and
 * detail page.
 *
 * Each record changes on its own (a row's Change Owner touches that row only) and only its owner
 * field is sent: the API client merges it into the server's copy, so nothing else on the record
 * is cleared. The server records the change in the record's history, stamps who made it, and
 * moves the record's open tasks and calls to the new owner (OwnerChange in the CRM service).
 *
 * An account can take its open opportunities and its contacts along: those the old owner had,
 * or that nobody had as the standard transfer options do.
 */
@Injectable({ providedIn: 'root' })
export class OwnerChangeService {
  private readonly pageApi = inject(CrmPageApi);

  constructor(
    private api: CrmApiClient,
    private opportunities: OpportnitiesService,
    private contacts: ContactService,
  ) {}

  changeOwner(kind: OwnedKind, records: OwnedRecord[], owner: CrmUser, options: OwnerChangeOptions = {}): Observable<OwnerChangeResult> {
    const skipped = records.filter(r => r.readOnly);
    const editable = records.filter(r => !r.readOnly && r.ownerId !== owner.id);
    const unchanged = records.filter(r => !r.readOnly && r.ownerId === owner.id).map(r => r.id);
    const result: OwnerChangeResult = { owner, changed: [...unchanged], failed: [], skipped, opportunitiesMoved: 0, contactsMoved: 0 };
    if (!editable.length) { return of(result); }

    return from(editable).pipe(
      mergeMap(record => this.setOwner(kind, record.id, owner.id).pipe(
        map(() => ({ record, reason: null as string | null })),
        catchError(err => of({ record, reason: err instanceof Error ? err.message : extractApiErrorMessage(err, 'The server did not take the change.') })),
      ), 4),
      toArray(),
      switchMap(outcomes => {
        outcomes.forEach(o => o.reason
          ? result.failed.push({ id: o.record.id, name: o.record.name, reason: o.reason })
          : result.changed.push(o.record.id));
        const moved = outcomes.filter(o => !o.reason).map(o => o.record);
        if (kind !== 'account' || !moved.length || (!options.transferOpenOpportunities && !options.transferContacts)) {
          return of(result);
        }
        return this.transferAccountRecords(moved, owner, options).pipe(map(counts => ({ ...result, ...counts })));
      }),
    );
  }

  /**
   * Sets one record's owner, and counts it changed only once the server holds it: the record is
   * read back after the update, and an owner other than the new one fails the change with that
   * said, instead of showing "Owner Changed" for a change a refresh would undo. A server that
   * cannot be reached fails the change.
   */
  private setOwner(kind: OwnedKind, id: string, ownerId: string): Observable<unknown> {
    const field = OWNER_FIELD[kind];
    return this.api.update<any>(ENTITY[kind], id, { [field]: ownerId }).pipe(
      switchMap(() => this.api.getById<any>(ENTITY[kind], id)),
      map(saved => {
        const kept = ownerOf(saved, field);
        // A record whose reply carries no owner at all cannot be checked; one that names another owner was not saved.
        if (kept !== undefined && !sameUser(kept, ownerId)) {
          throw new Error(`The server answered the update but still has ${kept ? 'the previous owner' : 'no owner'}, so the change was not saved. Try again; if it persists, the server is not storing the owner.`);
        }
        return saved;
      }),
    );
  }

  /**
   * The open opportunities and the contacts of the accounts that changed owner, when asked:
   * those the account's old owner had, or nobody had.
   */
  private transferAccountRecords(accounts: OwnedRecord[], owner: CrmUser, options: OwnerChangeOptions)
    : Observable<{ opportunitiesMoved: number; contactsMoved: number }> {
    const previous = new Map(accounts.map(a => [a.id, (a.ownerId || '').toLowerCase()]));
    const takes = (accountId: string, currentOwner: string | null | undefined) => {
      if (!previous.has(accountId)) { return false; }
      const now = (currentOwner || '').toLowerCase();
      return !now || now === previous.get(accountId);
    };
    // The list carries the stage's id, often without its name, so the stage is named from the
    // lookup. A deal whose stage cannot be named is not known to be open, and stays where it is:
    // moving a Closed Won deal to a new owner is the mistake this must not make.
    const opportunities$ = !options.transferOpenOpportunities ? of([] as string[]) :
      forkJoin({
        // The opportunities of the accounts that changed owner only.
        page: asLoadResult(this.pageApi.page('Opportunitys', 1, 2000, { filters: { AccountId: { value: [...previous.keys()].join(','), op: 'in' } } })),
        stages: this.opportunities.getOpportunityStagesLookup().pipe(catchError(() => of([]))),
      }).pipe(
        map(({ page, stages }) => (page.Data || []).map((dto: any) => {
          const o = opportunitySummary(dto);
          return { ...o, stage: stageForId(stages, dto.opportunityStageId) || o.stage };
        })
          .filter((o: any) => GUID_PATTERN.test(o.id) && isOpenStage(o.stage)
            && takes(o.accountId, typeof o.assignTo === 'object' ? o.assignTo?.id : o.assignTo))
          .map((o: any) => o.id as string)),
        catchError(() => of([] as string[])),
      );
    const contacts$ = !options.transferContacts ? of([] as string[]) :
      asLoadResult(this.pageApi.page('Contacts', 1, 2000, { filters: { AccountId: { value: [...previous.keys()].join(','), op: 'in' } } })).pipe(
        map(res => (res.Data || []).map((c: any) => this.contacts.toView(c))
          .filter((c: any) => GUID_PATTERN.test(c.id) && takes(c.accountId, (c as any).owner))
          .map((c: any) => c.id as string)),
        catchError(() => of([] as string[])),
      );
    const move = (kind: OwnedKind, ids: string[]) => ids.length
      ? forkJoin(ids.map(id => this.setOwner(kind, id, owner.id).pipe(map(() => 1), catchError(() => of(0)))))
        .pipe(map(done => done.reduce((a, b) => a + b, 0)))
      : of(0);
    return forkJoin({ opps: opportunities$, contacts: contacts$ }).pipe(
      switchMap(({ opps, contacts }) => forkJoin({
        opportunitiesMoved: move('opportunity', opps),
        contactsMoved: move('contact', contacts),
      })),
    );
  }
}

/**
 * The owner a record read from the server names: a user id, '' for none, or undefined when the
 * reply has no owner field at all. A lead's or opportunity's assignee may come as { id }.
 */
function ownerOf(record: any, field: string): string | undefined {
  if (!record || typeof record !== 'object' || !(field in record)) { return undefined; }
  const value = record[field];
  if (value && typeof value === 'object') { return String(value.id ?? ''); }
  return value == null ? '' : String(value);
}

function sameUser(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** A stage that is named and not Closed Won or Closed Lost. */
function isOpenStage(stage: string | null | undefined): boolean {
  const name = (stage || '').trim();
  return !!name && !/^closed/i.test(name);
}
