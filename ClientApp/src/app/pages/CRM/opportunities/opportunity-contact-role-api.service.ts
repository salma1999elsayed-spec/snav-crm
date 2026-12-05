import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../api/crm-get-all';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { extractApiErrorMessage } from '../accounts/accounts.service';
import { GUID_PATTERN } from '../crm-payload.util';
import type { OpportunityContactRole } from '../leads/crm-data.service';

/** A contact role to give on an opportunity: what CreateOpportunityContactRoleRequest takes. */
export interface NewContactRole {
  opportunityId: string;
  contactId: string;
  contactName: string;
  role: string;
  isPrimary: boolean;
}

/**
 * An opportunity's contact roles on the server (CRMOpportunityContactRoles), server first: the page
 * shows a change once the server has it. Adding, removing and making one primary used to happen on
 * this device only, so a role the server returned with the deal never moved.
 *
 * The service has no update: a role is made primary by giving it again with isPrimary, which the
 * server takes as the deal's only primary (it clears the others).
 */
@Injectable({ providedIn: 'root' })
export class OpportunityContactRoleApiService {
  private readonly http = inject(HttpClient);

  /**
   * The opportunity's contact roles (POST OpportunityContactRoles/v1/GetAll). The service's only list
   * rpc: the gateway routes no /page for it (404).
   */
  list(opportunityId: string): Observable<OpportunityContactRole[]> {
    return postGetAll(this.http, 'OpportunityContactRoles', { opportunityId }).pipe(
      map(res => unwrapItems<any>(res).map(row => roleFromServer(row, opportunityId))),
    );
  }

  /** Gives a contact a role on the opportunity (POST OpportunityContactRoles/v1). */
  add(role: NewContactRole): Observable<OpportunityContactRole> {
    return this.http.post<unknown>(getUrl('OpportunityContactRoles'), {
      opportunityId: role.opportunityId, contactId: role.contactId, role: role.role.trim(), isPrimary: !!role.isPrimary,
    }).pipe(
      map(res => {
        const saved = roleFromServer(unwrapEnvelope<any>(res), role.opportunityId, role.contactName);
        if (!GUID_PATTERN.test(saved.id)) { throw new Error('The server answered without the new contact role.'); }
        return saved;
      }),
    );
  }

  remove(roleId: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('OpportunityContactRoles') + roleId).pipe(
      map(res => { unwrapEnvelope(res); }),
    );
  }

  /**
   * Gives a contact the deal's primary role (Decision Maker) unless it already has a role there: what a converted
   * lead leaves on the deal it became, as the server's own conversion does. Emits the role the server holds, or null
   * when the contact already had one.
   */
  ensurePrimary(opportunityId: string, contactId: string, contactName: string): Observable<OpportunityContactRole | null> {
    if (!GUID_PATTERN.test(opportunityId) || !GUID_PATTERN.test(contactId)) { return of(null); }
    return this.list(opportunityId).pipe(
      switchMap(roles => roles.some(r => r.contactId === contactId)
        ? of(null)
        : this.add({ opportunityId, contactId, contactName, role: 'Decision Maker', isPrimary: true })),
    );
  }

  /**
   * Makes a role the opportunity's primary: removed and given again with isPrimary (there is no
   * update). If the second step is refused, the role is given back as it was, and the error is
   * the caller's.
   */
  makePrimary(role: OpportunityContactRole): Observable<OpportunityContactRole> {
    const again = (isPrimary: boolean) => this.add({ ...role, isPrimary });
    return this.remove(role.id).pipe(
      switchMap(() => again(true).pipe(
        catchError(err => again(role.isPrimary).pipe(
          catchError(() => throwError(() => err)),
          switchMap(() => throwError(() => err)),
        )),
      )),
    );
  }
}

function roleFromServer(row: any, opportunityId: string, contactName = ''): OpportunityContactRole {
  return {
    id: row?.id ?? '',
    opportunityId: row?.opportunityId || opportunityId,
    contactId: row?.contactId ?? '',
    contactName: row?.contactName || contactName || 'Contact',
    role: row?.role ?? '',
    isPrimary: !!row?.isPrimary,
  };
}

/** Why a contact role was not saved, in words for the toast. */
export function contactRoleSaveError(err: unknown, fallback = 'The contact role was not saved.'): string {
  const status = err instanceof HttpErrorResponse ? err.status : (err as any)?.status;
  if (status === 404 || status === 405) {
    return 'Contact roles cannot be saved yet: the API gateway has no OpportunityContactRoles route. Nothing was saved.';
  }
  if (status === 0) {
    return 'The server could not be reached. Nothing was saved; try again.';
  }
  const text = extractApiErrorMessage(err, fallback);
  return /already/i.test(text) ? 'This contact already has a role on this opportunity.' : text;
}

/** Why a contact role was not removed, in words for the toast. */
export function contactRoleRemoveError(err: unknown): string {
  const status = err instanceof HttpErrorResponse ? err.status : (err as any)?.status;
  if (status === 404 || status === 405) {
    return 'Contact roles cannot be removed yet: the API gateway has no OpportunityContactRoles route. Nothing was removed.';
  }
  if (status === 0) {
    return 'The server could not be reached. Nothing was removed; try again.';
  }
  return extractApiErrorMessage(err, 'The contact role was not removed.');
}
