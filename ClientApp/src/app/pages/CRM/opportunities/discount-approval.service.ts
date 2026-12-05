import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../api/crm-get-all';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { serverTimestamp } from '../crm-payload.util';
import { userDisplayName } from '../shared/user-display.util';

/**
 * A line discount above this needs a manager's approval. It is the CRM service's rule
 * (CreateOpportunityProduct: `Discount > 15`), which raises the request itself, so this copy is
 * only for telling the rep before they save.
 */
export const DISCOUNT_APPROVAL_THRESHOLD = 15;

/** Cancelled: the server cancels a line's Pending request when its discount drops to the threshold or the line is removed. */
export type DiscountApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
const STATUSES: DiscountApprovalStatus[] = ['Pending', 'Approved', 'Rejected', 'Cancelled'];

export interface DiscountApprovalRequest {
  id: string;
  opportunityId: string;
  /** The deal product line the request is for; '' for a request raised before requests were kept per line. */
  opportunityProductId: string;
  discountPercent: number;
  status: DiscountApprovalStatus;
  requestedBy: string;
  approver: string;
  comments: string;
  decisionDate: string | null;
  /**
   * Whether the signed-in user may approve or reject it: the requester's manager, the head of
   * their department, or a higher role (the server decides, and refuses anyone else). Null when
   * the gateway does not send it yet; the buttons then show and the server still checks.
   */
  canDecide: boolean | null;
}

/**
 * Discount approval requests (CRMDiscountApprovals).
 *
 * The CRM service raises a request when an opportunity product is saved with a discount above
 * DISCOUNT_APPROVAL_THRESHOLD, and moves the opportunity's approval state to pending. Deciding
 * the request moves it to Open (approved) or Rejected and notifies the requester.
 */
@Injectable({ providedIn: 'root' })
export class DiscountApprovalService {

  constructor(private http: HttpClient) { }

  /**
   * The requests raised on one opportunity, newest decision last. Null when the gateway does not
   * have the route yet, so the page can leave the section out instead of showing "none".
   */
  forOpportunity(opportunityId: string): Observable<DiscountApprovalRequest[] | null> {
    return postGetAll(this.http, 'DiscountApprovals', { opportunityId }).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      catchError(err => isUnreachable(err) ? of(null) : throwError(() => new Error(describe(err)))),
    );
  }

  /** Approves or rejects a pending request. Errors with the server's reason when it refuses. */
  /** The server records the signed-in user as the approver. */
  decide(id: string, approve: boolean, comments: string): Observable<DiscountApprovalRequest> {
    return this.http.post<unknown>(getUrl('DiscountApprovals') + 'DecideDiscountApproval', {
      id, approve, comments: comments || '',
    }).pipe(
      map(body => fromServer(unwrapEnvelope<any>(body))),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }
}

function fromServer(row: any): DiscountApprovalRequest {
  return {
    id: row?.id ?? '',
    opportunityId: row?.opportunityId ?? '',
    opportunityProductId: row?.opportunityProductId ?? '',
    discountPercent: Number(row?.discountPercent) || 0,
    status: STATUSES.includes(row?.status) ? row.status : 'Pending',
    requestedBy: row?.requestedBy ? userDisplayName(row.requestedBy) : '',
    approver: row?.approverId ? userDisplayName(row.approverId) : '',
    comments: row?.comments ?? '',
    decisionDate: serverTimestamp(row?.decisionDate) ?? null,
    canDecide: typeof row?.canDecide === 'boolean' ? row.canDecide : null,
  };
}

function isUnreachable(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status === 404 || err.status === 405);
}

function describe(err: any): string {
  if (err instanceof HttpErrorResponse) { return describeApiError(err); }
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    return Object.values(errors).map(v => Array.isArray(v) ? v.join(' ') : String(v)).join(' ');
  }
  return err?.error?.title || err?.message || 'The server did not accept the decision.';
}
