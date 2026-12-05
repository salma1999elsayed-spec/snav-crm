import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, ReplaySubject, catchError, map, of, tap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { postGetAll } from '../api/crm-get-all';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { userDisplayName } from './user-display.util';
import { RecordRef, mergeServerActivities } from './record-timeline.service';
import { postWithThread } from './post-with-thread';
import { ActivityOriginLinks, originLinksOf } from './communication/activity-origin';

export interface EmailToLog {
  subject: string;
  body?: string;
  to: string;
  cc?: string;
  leadId?: string;
  contactId?: string;
  accountId?: string;
  opportunityId?: string;
  /** The server id of the activity this email follows up on. */
  parentTaskId?: string | null;
}

/** An email the server holds for a record, as the record pages show it. */
export interface LoggedEmail {
  id: string;
  subject: string;
  body: string;
  from: string;
  to: string;
  cc: string;
  /** ISO timestamp. */
  sentAt: string;
  /** The server id of the activity this email follows up on. */
  parentTaskId: string | null;
  /** The records it is linked to, for where it came from (activity-origin.ts). */
  links?: ActivityOriginLinks;
}

/** The one record whose emails to list. */
/** Emails have no case column on the server. */
export type EmailRecordRef = Exclude<RecordRef, { caseId: string }>;

/**
 * Records an email sent from a record page on the CRM server (CRMEmailMessages), so the record's
 * email history is kept beyond this browser. The email itself opens in the user's mail app; the
 * server stores what was sent, with the signed-in user as the sender.
 *
 * Fire and forget: a record without a server id, or a gateway without the route, leaves
 * the email in the page's own activity list, which is where it was shown already.
 */
@Injectable({ providedIn: 'root' })
export class EmailLogService {

  /** Why the last email was not recorded, in the server's words, for the page to show. */
  lastFailure: string | null = null;

  /** Opens the email in the user's mail app (a mailto link); replaced in tests. */
  openMailApp = (mailto: string): void => { window.location.href = mailto; };

  constructor(private http: HttpClient) { }

  /**
   * Server first, as the record pages save every activity: the email is recorded on the server,
   * and opens in the user's mail app only once it is. Resolves to the server's id, or null with
   * the reason in lastFailure (nothing opens, so the user can correct it and send again).
   */
  recordAndOpen(email: EmailToLog, mailto: string): Observable<string | null> {
    return this.log(email).pipe(tap(id => { if (id) { this.openMailApp(mailto); } }));
  }

  /**
   * Records the email; the result is the server's id for it (null when it was not recorded), so
   * the page can keep it on the email and a later follow-up can point at it. It is sent whether
   * or not anyone subscribes.
   */
  log(email: EmailToLog): Observable<string | null> {
    const result = new ReplaySubject<string | null>(1);
    this.lastFailure = null;
    const ids = {
      leadId: serverId(email.leadId), contactId: serverId(email.contactId),
      accountId: serverId(email.accountId), opportunityId: serverId(email.opportunityId),
    };
    if (!Object.values(ids).some(Boolean) || !email.to?.trim() || !email.subject?.trim()) {
      this.lastFailure = Object.values(ids).some(Boolean)
        ? 'The email needs a To address and a Subject.'
        : 'This record is not on the server yet, so the email cannot be recorded on it.';
      result.next(null); result.complete();
      return result.asObservable();
    }
    postWithThread<any>(this.http, getUrl('EmailMessages'), {
      subject: email.subject.trim().slice(0, 250),
      body: email.body || '',
      toAddress: email.to.trim(),
      ccAddress: email.cc?.trim() || '',
      ...Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v ?? ''])),
      parentTaskId: serverId(email.parentTaskId ?? undefined) ?? '',
    }).subscribe({
      next: saved => { result.next(saved?.id ?? null); result.complete(); },
      error: err => {
        this.lastFailure = failureText(err);
        console.warn('[CRM] Could not record the email on the server.', this.lastFailure);
        result.next(null); result.complete();
      },
    });
    return result.asObservable();
  }

  /**
   * The emails the server recorded for a record, newest first — including those sent by other
   * users or from another device. Empty for a record without a server id or when the server
   * cannot answer, so the page keeps showing what it has.
   */
  forRecord(ref: EmailRecordRef): Observable<LoggedEmail[]> {
    const [key, id] = Object.entries(ref)[0] as [string, string];
    if (!serverId(id)) { return of([]); }
    return postGetAll(this.http, 'EmailMessages', { [key]: id }).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      catchError(err => {
        console.warn('[CRM] Could not load the record\'s emails.', describeApiError(err));
        return of([]);
      }),
    );
  }
}

/** Said when the gateway has no route to the email service (404/405) or the service is down. */
export const EMAIL_SERVICE_UNAVAILABLE = 'Email service is currently unavailable on this server. Nothing was sent; try again later.';

/**
 * A failure in words: the server's validation messages, or its title. A missing route or a service
 * that is down is said plainly instead of the raw "404: Not Found".
 */
function failureText(err: any): string {
  // The HTTP status, or the one inside the gateway's envelope (failures come back as HTTP 200).
  const status = typeof err?.status === 'number' ? err.status
    : typeof err?.error?.status === 'number' ? err.error.status : undefined;
  if ((status !== undefined && [404, 405, 501, 502, 503, 504].includes(status))
    || /^\s*not found\s*$/i.test(String(err?.error?.title ?? ''))) {
    return EMAIL_SERVICE_UNAVAILABLE;
  }
  if (status === 0) { return 'The server could not be reached. Check your connection and send the email again.'; }
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    const messages = Object.values(errors).flat().map(String).filter(Boolean);
    if (messages.length) { return messages.join(' '); }
  }
  return err?.error?.title || describeApiError(err);
}

function fromServer(row: any): LoggedEmail {
  return {
    id: row?.id ?? '',
    subject: row?.subject ?? '',
    body: row?.body ?? '',
    from: row?.fromAddress ? userDisplayName(row.fromAddress) : '',
    to: row?.toAddress ?? '',
    cc: row?.ccAddress ?? '',
    sentAt: serverTimestamp(row?.sentDateTime) ?? new Date().toISOString(),
    parentTaskId: row?.parentTaskId || null,
    links: originLinksOf(row),
  };
}

/**
 * Adds the server's emails to a page's activity list, skipping each one the page already shows
 * (an email this page logged: same subject within a few minutes of the server's time).
 */
export function mergeServerEmails<T extends { id: string; type: string; subject: string; date: Date | string }>(
  activities: T[], emails: LoggedEmail[], toActivity: (email: LoggedEmail) => T,
): T[] {
  return mergeServerActivities(activities,
    emails.map(email => ({ id: email.id, kind: 'email', subject: email.subject, date: email.sentAt, email })),
    item => toActivity(item.email));
}

function serverId(id: string | undefined): string | undefined {
  return id && GUID_PATTERN.test(id) ? id : undefined;
}

/** A mailto: link for a composed email; the rich-text body goes as plain text, which mail apps expect. */
export function mailtoLink(email: { to: string; subject: string; body?: string; cc?: string }): string {
  const text = htmlToText(email.body || '');
  const params = [`subject=${encodeURIComponent(email.subject)}`, `body=${encodeURIComponent(text)}`];
  if (email.cc?.trim()) { params.push(`cc=${encodeURIComponent(email.cc.trim())}`); }
  return `mailto:${encodeURIComponent(email.to.trim())}?${params.join('&')}`;
}

function htmlToText(html: string): string {
  if (!/[<&]/.test(html)) { return html; }
  const withBreaks = html.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
