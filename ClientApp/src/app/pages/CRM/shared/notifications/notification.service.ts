import { caseDetailLink } from '../../cases/case-routes';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, catchError, map, of } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../../api/crm-get-all';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../../api/crm-api.contract';
import { serverTimestamp } from '../../crm-payload.util';

/** A notification the CRM server raised for the signed-in user. */
export interface CrmNotification {
  id: string;
  title: string;
  body: string;
  /** "Lead", "Opportunity", "Case"... */
  targetEntityName: string;
  targetEntityId: string;
  isRead: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

/**
 * The signed-in user's CRM notifications (CRMNotifications): raised by the server when a lead is
 * routed to one of their queues, a case of theirs is escalated or breaches its SLA, or their
 * discount request is decided. The server answers for the signed-in user only.
 *
 * Quiet on failure: a gateway without the routes shows no notifications rather than errors.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {

  private readonly unread = new BehaviorSubject<number>(0);
  /** How many notifications the user has not read. */
  readonly unreadCount$ = this.unread.asObservable();

  constructor(private http: HttpClient) { }

  /** Set when the gateway has no Notifications route (404/405), so the bell stops asking for the session. */
  private routeMissing = false;

  refreshUnreadCount(): void {
    if (this.routeMissing) { return; }
    this.http.post<unknown>(getUrl('Notifications') + 'GetUnreadNotificationCount', { userId: '' }).pipe(
      map(body => Number(unwrapEnvelope<any>(body)?.count ?? 0)),
      catchError(err => {
        if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 405)) { this.routeMissing = true; }
        return of(null);
      }),
    ).subscribe(count => { if (count !== null && Number.isFinite(count)) { this.unread.next(count); } });
  }

  /** Newest first. */
  list(unreadOnly = false): Observable<CrmNotification[]> {
    return postGetAll(this.http, 'Notifications', { userId: '', unreadOnly }).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      catchError(err => {
        console.warn('[CRM] Could not load notifications.', describeApiError(err));
        return of([]);
      }),
    );
  }

  markRead(notification: CrmNotification): void {
    if (notification.isRead) { return; }
    notification.isRead = true;
    this.unread.next(Math.max(0, this.unread.value - 1));
    this.http.post<unknown>(getUrl('Notifications') + 'MarkNotificationAsRead', { id: notification.id }).subscribe({
      next: body => { try { unwrapEnvelope(body); } catch { this.refreshUnreadCount(); } },
      error: () => this.refreshUnreadCount(),
    });
  }
}

function fromServer(row: any): CrmNotification {
  return {
    id: row?.id ?? '',
    title: row?.title ?? '',
    body: row?.body ?? '',
    targetEntityName: row?.targetEntityName ?? '',
    targetEntityId: row?.targetEntityId ?? '',
    isRead: row?.isRead === true,
    createdAt: serverTimestamp(row?.createdAt) ?? new Date().toISOString(),
  };
}

/** The page a notification's record opens on, or null when the CRM has no page for it. */
export function notificationLink(n: Pick<CrmNotification, 'targetEntityName' | 'targetEntityId'>): string[] | null {
  if (!n.targetEntityId) { return null; }
  switch (n.targetEntityName.toLowerCase()) {
    case 'lead': return ['/crm/leads/detail', n.targetEntityId];
    case 'opportunity': return ['/crm/leads/opportunity-detail', n.targetEntityId];
    case 'account': return ['/crm/leads/account-detail', n.targetEntityId];
    case 'contact': return ['/crm/leads/contact-detail', n.targetEntityId];
    case 'case': return caseDetailLink(n.targetEntityId);
    default: return null;
  }
}
