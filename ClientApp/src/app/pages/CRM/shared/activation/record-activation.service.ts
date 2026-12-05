import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { contractDeclares, unwrapEnvelope } from '../../api/crm-api.contract';
import { CrmApiClient } from '../../api/crm-api-client.service';
import { serverTimestamp } from '../../crm-payload.util';
import { userDisplayName } from '../user-display.util';

/** The server keeps up to 250 characters. */
export const DEACTIVATION_REASON_MAX = 250;

export const ACCOUNT_DEACTIVATION_REASONS = [
  'No longer a customer', 'Moved to a competitor', 'Out of business', 'Merged or acquired', 'Duplicate record', 'Other',
];

export const CONTACT_DEACTIVATION_REASONS = [
  'Left the company', 'Asked not to be contacted', 'Wrong or outdated details', 'Duplicate record', 'Other',
];

/** Why and since when a record is inactive, as the server reports it. */
export interface Deactivation {
  reason: string;
  /** ISO timestamp. */
  at: string | null;
  /** The name of the user who deactivated it. */
  by: string;
  /** Optional details given with the reason (a contact's StatusDetails). */
  details?: string;
}

/** A record's deactivation from a server row, or null when it is active. */
export function deactivationOf(row: any, active: boolean): Deactivation | null {
  if (active) { return null; }
  return {
    reason: row?.deactivationReason || '',
    at: serverTimestamp(row?.deactivatedAt) ?? null,
    by: userDisplayName(row?.deactivatedBy),
    ...(row?.statusDetails ? { details: row.statusDetails } : {}),
  };
}

/**
 * The reason as it is sent: the chosen one, or for "Other" the text typed, or the chosen one with
 * the details typed after it. Null when nothing usable was given.
 */
export function deactivationReason(choice: string, details: string): string | null {
  const text = (details || '').trim();
  const reason = choice === 'Other' ? text : [choice, text].filter(Boolean).join(': ');
  return reason ? reason.slice(0, DEACTIVATION_REASON_MAX) : null;
}

/**
 * Deactivates accounts and contacts on the server, with the reason, and brings them back
 * (Accounts/Contacts SetActive). Each call resolves to the server's updated row and fails with
 * the server's message.
 */
@Injectable({ providedIn: 'root' })
export class RecordActivationService {

  constructor(private http: HttpClient, private api: CrmApiClient) { }

  /**
   * The gateway has no route for Accounts/v1/SetActive (405), so an account could never be
   * deactivated and "Show inactive accounts" had nothing to show. UpdateAccountRequest carries
   * Status / StatusReason (gnav-protos f3feb155): once the gateway's contract declares them the
   * change goes through Accounts PUT. Until then SetActive is tried, and its 404/405 says why.
   */
  setAccountActive(id: string, active: boolean, reason: string | null = null): Observable<any> {
    if (contractDeclares('PUT Accounts', 'status')) {
      return this.api.update<any>('Accounts', id, { status: active ? 'Active' : 'Inactive', statusReason: active ? '' : reason })
        .pipe(map(res => res.data));
    }
    return this.http.post<unknown>(getUrl('Accounts') + 'SetActive', { id, active, reason: active ? null : reason }).pipe(
      map(body => unwrapEnvelope<any>(body)),
      catchError(err => throwError(() => err?.status === 404 || err?.status === 405
        ? new Error('Not saved: the gateway does not pass the account\'s Active / Inactive state to the server yet. It needs the gateway update.')
        : err)),
    );
  }

  /** Deactivates as Inactive, or as Left Company, with optional details next to the reason. */
  setContactActive(id: string, active: boolean, reason: string | null = null, leftCompany = false, details: string | null = null): Observable<any> {
    return this.http.post<unknown>(getUrl('Contacts') + 'SetActive', {
      id, active, reason: active ? null : reason, leftCompany: !active && leftCompany,
      ...(!active && details ? { details } : {}),
    }).pipe(map(body => unwrapEnvelope<any>(body)));
  }
}
