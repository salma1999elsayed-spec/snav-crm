import { formatDate } from '@angular/common';
import { Inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';

import { parseServerTimestamp } from '../crm-payload.util';

/** What a missing date shows as. */
export const NO_DATE = '—';

/**
 * A date or time on a CRM page, in the viewer's own time zone. Use it in place of `date`:
 *
 *   {{ file.uploadedAt | crmDate:'medium' }}
 *
 * - Takes whatever the server sends (parseServerTimestamp): an ISO string with or without a
 *   zone (a zone-less time is UTC, as the server keeps it), a Date, or `{ seconds, nanos }`.
 * - Shows it in the browser's time zone, so a 15:08 UTC save shows as 6:08 PM in Riyadh.
 * - A missing, unreadable or placeholder date (0001-01-01, which rendered as Jan 1, 1901) shows
 *   `fallback`, "—" unless told otherwise.
 * Same formats as Angular's DatePipe ('medium', 'mediumDate', 'short', 'MMM d, y, h:mm a', ...).
 */
@Pipe({ name: 'crmDate', standalone: true })
export class CrmDatePipe implements PipeTransform {
  constructor(@Inject(LOCALE_ID) private locale: string) { }

  transform(value: unknown, format = 'mediumDate', fallback: string = NO_DATE): string {
    return formatCrmDate(value, format, this.locale, fallback);
  }
}

/** crmDate outside a template. */
export function formatCrmDate(value: unknown, format = 'mediumDate', locale = 'en-US', fallback: string = NO_DATE): string {
  const date = parseServerTimestamp(value);
  return date ? formatDate(date, format, locale) : fallback;
}

/**
 * How long ago something happened, as a feed says it: "Just now", "5m ago", "3h ago",
 * "Yesterday at 4:10 PM", then the date ("Oct 12 at 9:05 AM", with the year when it is not this
 * one). All in the viewer's time zone; a missing date shows the fallback.
 */
export function timeAgo(value: unknown, now: Date = new Date(), locale = 'en-US', fallback: string = NO_DATE): string {
  const date = parseServerTimestamp(value);
  if (!date) { return fallback; }
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  // A moment in the (near) future, as a clock a little ahead gives it, is "just now" too.
  if (seconds < 60) { return 'Just now'; }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) { return `${minutes}m ago`; }
  const hours = Math.floor(minutes / 60);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (date >= startOfToday) { return `${hours}h ago`; }
  const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const time = formatDate(date, 'h:mm a', locale);
  if (date >= startOfYesterday) { return `Yesterday at ${time}`; }
  const day = formatDate(date, date.getFullYear() === now.getFullYear() ? 'MMM d' : 'MMM d, y', locale);
  return `${day} at ${time}`;
}

/**
 * `timeAgo` in a template: {{ post.createdAt | crmTimeAgo }}. Not pure, so "5m ago" moves on as
 * the page is used; put the full date in a title beside it.
 */
@Pipe({ name: 'crmTimeAgo', standalone: true, pure: false })
export class CrmTimeAgoPipe implements PipeTransform {
  private last?: { value: unknown; minute: number; text: string };

  constructor(@Inject(LOCALE_ID) private locale: string) { }

  transform(value: unknown, fallback: string = NO_DATE): string {
    const now = new Date();
    const minute = Math.floor(now.getTime() / 60000);
    // Worked out once a minute per value, not on every change detection.
    if (this.last && this.last.value === value && this.last.minute === minute) { return this.last.text; }
    const text = timeAgo(value, now, this.locale, fallback);
    this.last = { value, minute, text };
    return text;
  }
}
