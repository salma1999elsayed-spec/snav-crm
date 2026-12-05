import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, switchMap, throwError, defer } from 'rxjs';

import { GUID_PATTERN } from '../../accounts/accounts.service';
import { CrmApiClient } from '../../api/crm-api-client.service';
import { contractDeclares } from '../../api/crm-api.contract';
import { serverTimestamp } from '../../crm-payload.util';
import { Deactivation, RecordActivationService, deactivationOf } from '../../shared/activation/record-activation.service';
import { ContactStatus, contactStatusOf } from './contact-status';

/** A contact after its status changed: what the row and the page show. */
export interface ContactStatusResult {
  status: ContactStatus;
  deactivation: Deactivation | null;
  /** ISO timestamp of the change. */
  lastModified: string;
  /** The server saved it: a change it does not take, or a server out of reach, is an error with the reason. */
  savedOn: 'server';
}

/** The error when the server has no way in for a status change: it is not saved anywhere. */
export const STATUS_ROUTE_MISSING =
  'The status was not saved: the server has no route for a contact status change yet. Try again once the server is updated.';

/**
 * Changes a contact's status (Active / Inactive / Left Company) with its reason.
 *
 * Through the standard update, PUT Contacts/v1 with status, statusReason and statusDetails (the
 * gateway declares them); Contacts/SetActive when the update leaves the status as it was. Only the
 * server keeps a contact's status: a route the gateway does not have (404/405) fails with
 * STATUS_ROUTE_MISSING, a refusal from the server (a missing reason, say) fails with its message,
 * and a contact the server does not hold fails too.
 */
@Injectable({ providedIn: 'root' })
export class ContactStatusService {

  constructor(
    private api: CrmApiClient,
    private activation: RecordActivationService,
  ) { }

  change(contactId: string, status: ContactStatus, reason: string | null, details: string | null = null): Observable<ContactStatusResult> {
    const why = status === 'Active' ? null : (reason || '').trim() || null;
    const more = status === 'Active' ? null : (details || '').trim() || null;
    if (status !== 'Active' && !why) {
      return throwError(() => ({ error: { title: `Say why the contact is ${status}.` } }));
    }
    if (!GUID_PATTERN.test(contactId)) {
      return throwError(() => ({ error: { title: 'The status was not saved: this contact is not on the server.' } }));
    }

    // Built only when used: the update is the way in, SetActive the way round a gateway that drops the status.
    const setActive$ = defer(() => this.activation.setContactActive(contactId, status === 'Active', why, status === 'Left Company', more)).pipe(
      map(row => this.fromServer(status, why, more, row)),
      catchError(err => throwError(() => routeMissing(err) ? { status: err.status, error: { title: STATUS_ROUTE_MISSING } } : err)),
    );
    if (!contractDeclares('PUT Contacts', 'status')) { return setActive$; }

    return this.api.update<any>('Contacts', contactId, { status, statusReason: why ?? '', statusDetails: more ?? '' }).pipe(
      // A gateway that dropped the field answers with the old status: SetActive is the other way in.
      switchMap(res => contactStatusOf(res.data?.status) === status && res.data?.status ? of(this.fromServer(status, why, more, res.data)) : setActive$),
    );
  }

  private fromServer(status: ContactStatus, reason: string | null, details: string | null, row: any): ContactStatusResult {
    const active = status === 'Active';
    const deactivation = deactivationOf(row, active);
    return {
      status,
      deactivation: deactivation && {
        ...deactivation, reason: deactivation.reason || reason || '', at: deactivation.at ?? new Date().toISOString(),
        ...(deactivation.details || details ? { details: deactivation.details || details || '' } : {}),
      },
      lastModified: serverTimestamp(row?.lastModifiedAt) ?? new Date().toISOString(),
      savedOn: 'server',
    };
  }
}

/** The gateway has no such route (404) or not for this method (405), as opposed to the server refusing the change. */
function routeMissing(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 404 || err.status === 405);
}
