import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, of } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { userDisplayName } from '../shared/user-display.util';
import { postGetAll } from '../api/crm-get-all';

export interface CaseEscalationRow {
  id: string;
  caseId: string;
  escalatedFrom: string;
  escalatedTo: string;
  reason: string;
  /** ISO. */
  escalatedAt: string;
}

export function escalationFromServer(row: any): CaseEscalationRow {
  return {
    id: row?.id ?? '',
    caseId: row?.caseId ?? '',
    escalatedFrom: row?.escalatedFrom ? userDisplayName(row.escalatedFrom) : '',
    escalatedTo: row?.escalatedTo ?? '',
    reason: row?.reason ?? '',
    escalatedAt: serverTimestamp(row?.escalatedAt) ?? '',
  };
}

/**
 * A case's escalations (CRMCaseEscalations), read from and written to the server; nothing is kept on the device.
 * Escalating raises the case to someone above its owner, with a reason; the server moves the case to Escalated,
 * notifies the owner and emails the account, or refuses (a closed case) with its reason.
 */
@Injectable({ providedIn: 'root' })
export class CaseEscalationService {

  constructor(private http: HttpClient) { }

  /** Newest first (CaseEscalations/v1/GetAll { caseId }). */
  forCase(caseId: string): Observable<CaseEscalationRow[]> {
    if (!GUID_PATTERN.test(caseId)) { return of([]); }
    return postGetAll(this.http, 'CaseEscalations', { caseId }).pipe(
      map(body => unwrapItems<any>(body).map(escalationFromServer)
        .sort((a, b) => b.escalatedAt.localeCompare(a.escalatedAt))),
    );
  }

  /** Escalates the case. Errors with the server's reason when it refuses. */
  escalate(caseId: string, escalatedTo: string, reason: string): Observable<CaseEscalationRow> {
    return this.http.post<unknown>(getUrl('CaseEscalations'), { caseId, escalatedTo, reason }).pipe(
      map(body => {
        const row = unwrapEnvelope<any>(body);
        if (!row?.id) { throw new Error('The server answered without the escalation.'); }
        return escalationFromServer(row);
      }),
    );
  }
}
