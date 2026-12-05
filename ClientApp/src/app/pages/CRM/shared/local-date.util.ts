/**
 * Calendar dates (a close date, a due date) as the BFF takes them: YYYY-MM-DD.
 *
 * `date.toISOString().split('T')[0]` gives the UTC date, which east of UTC is the day before the
 * one picked: midnight on Aug 25 in Riyadh is 21:00 on Aug 24 UTC.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The date as the viewer's calendar shows it, as YYYY-MM-DD. */
export function toLocalDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Reads YYYY-MM-DD as a local calendar date (not UTC midnight); anything else as the Date constructor does. */
export function parseLocalDate(value: string | Date | null | undefined): Date | null {
  if (!value) { return null; }
  if (value instanceof Date) { return isNaN(value.getTime()) ? null : value; }
  const dateOnly = DATE_ONLY.exec(value.trim());
  let date: Date;
  if (dateOnly) {
    // setFullYear, not new Date(y, m, d): that one reads the year 0001 (.NET's "no date") as 1901.
    date = new Date(2000, 0, 1);
    date.setFullYear(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  } else {
    date = new Date(value);
  }
  // A placeholder "no date" (0001-01-01, 1900-01-01) is no date.
  return isNaN(date.getTime()) || date.getFullYear() < 1902 ? null : date;
}

/**
 * A stored date as an <input type="date"> takes it: YYYY-MM-DD, or '' for none. The server answers a calendar date
 * as a timestamp ("2026-10-14T00:00:00", "...Z"), which the input does not take and shows empty; its date part is
 * the date that was picked, so it is kept as is rather than moved into the viewer's time zone (a day early west of UTC).
 */
export function toDateInputValue(value: string | Date | null | undefined): string {
  if (!value) { return ''; }
  if (typeof value === 'string') {
    const datePart = /^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/.exec(value.trim());
    if (datePart) { return parseLocalDate(datePart[1]) ? datePart[1] : ''; }
  }
  const date = parseLocalDate(value);
  return date ? toLocalDateString(date) : '';
}

/** Days a new opportunity is given to close when nothing better is known. */
export const DEFAULT_CLOSE_DAYS = 30;

/**
 * The close date for a new opportunity: `preferred` when it is today or later, otherwise
 * DEFAULT_CLOSE_DAYS from today, so a new deal never starts out overdue.
 */
export function defaultCloseDate(preferred?: string | Date | null, today: Date = new Date()): string {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const date = parseLocalDate(preferred);
  if (date && date >= startOfToday) { return toLocalDateString(date); }
  return toLocalDateString(new Date(startOfToday.getFullYear(), startOfToday.getMonth(), startOfToday.getDate() + DEFAULT_CLOSE_DAYS));
}
