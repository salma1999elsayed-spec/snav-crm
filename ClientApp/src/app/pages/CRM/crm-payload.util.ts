// Shared rules for building request bodies for this BFF.
//
// The controllers bind these bodies straight into plain C# records via System.Text.Json
// ([FromBody] CreateOpportunity request, etc.) — not into protobuf-generated classes — so
// two things follow:
//
//   1. Scalar setters can take null directly, but a Guid-reference field sent as "" or a
//      display name (rather than omitted) fails FluentValidation or Guid.Parse, so those
//      are still omitted rather than sent as null.
//
//   2. Date fields are plain nullable DateTime properties, so they must serialize as an
//      ISO 8601 string. Sending { seconds, nanos } (the shape this file used to produce,
//      under the earlier — incorrect — assumption of a protobuf gateway) fails
//      deserialization outright: "The JSON value could not be converted to
//      CRM.Opportunity.Features.CreatingOpportunity.V1.CreateOpportunity. Path:
//      $.expectedCloseDate", confirmed live against the running backend.

export const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A server id: a Guid that is not the empty one. */
export function isServerId(id: unknown): id is string {
  return typeof id === 'string' && GUID_PATTERN.test(id) && /[1-9a-f]/i.test(id.replace(/-/g, ''));
}

/** @deprecated The legacy protobuf { seconds, nanos } shape, still read from a DTO that carries it; toIsoTimestamp() is what new code should call. */
export interface ProtoTimestamp {
  seconds: number;
  nanos: number;
}

/**
 * Converts a Date, an ISO-ish string, or a legacy { seconds, nanos } value to the ISO 8601 string
 * the backend expects.
 */
export function toIsoTimestamp(value: any): string | undefined {
  if (value === null || value === undefined || value === '') { return undefined; }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000 + Math.floor((value.nanos ?? 0) / 1e6)).toISOString();
  }
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** An ISO date and time with no zone: "2026-10-21T15:08:00", with or without fractions. */
const ZONELESS_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/** The server's culture text, with no zone: "11/19/2026 21:00:00", "10/24/2026 10:00:00 PM", or a date only, "10/4/2026". */
const CULTURE_DATE_TIME = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?)?$/i;

/**
 * The years a "no date" comes back as: .NET's DateTime.MinValue (0001-01-01), SQL Server's
 * datetime and smalldatetime floors (1753, 1900), and a two-digit year read as 1900-something
 * (`new Date(1, 0, 1)` is Jan 1, 1901). No CRM record is that old.
 */
const FIRST_REAL_YEAR = 1902;

/** Whether a date is a stand-in for "no date" (see FIRST_REAL_YEAR) rather than a real one. */
/** The longest code an edit may send back: the server's update rules allow 10 characters. */
export const RECORD_CODE_MAX = 10;

/**
 * A code for a record the page makes (a meeting's MTG-…): the prefix, "-" and the time in base 36,
 * 10 characters in all. MTG- with the whole base-36 time was 12, which the create took and every
 * edit then refused ("must be 10 characters or fewer. You entered 12 characters").
 */
export function generatedCode(prefix: string): string {
  const head = `${prefix}-`;
  return head + Date.now().toString(36).toUpperCase().slice(-(RECORD_CODE_MAX - head.length));
}

/** The code an edit sends back: the saved one, trimmed, when it fits; a new one in place of a longer one. */
export function codeForUpdate(code: string | null | undefined, prefix = 'MTG'): string {
  const saved = (code || '').trim();
  if (!saved) { return ''; }
  return saved.length <= RECORD_CODE_MAX ? saved : generatedCode(prefix);
}

export function isPlaceholderDate(date: Date): boolean {
  return date.getUTCFullYear() < FIRST_REAL_YEAR;
}

/**
 * A timestamp the server sent, as the moment it names; null when there is none.
 * - The server keeps every timestamp in UTC, so an ISO time with no zone ("2026-10-21T15:08:00")
 *   is UTC. Read as the browser's local time, it showed 3:08 PM for a 6:08 PM (UTC+3) save.
 * - Its culture text with no zone ("11/19/2026 21:00:00") is UTC too: a meeting's From and To come
 *   as that, and read as local time they moved back by the viewer's offset on every save.
 * - A protobuf `{ seconds, nanos }`, with the int64 seconds as a number or a string.
 * - A date only ("2026-10-21") is that calendar day, at local midnight.
 * - A missing, unreadable or placeholder date (0001-01-01 and the like) is null, never Jan 1, 1901.
 */
export function parseServerTimestamp(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') { return null; }
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number') {
    date = new Date(value);
  } else if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const { seconds, nanos } = value as { seconds: unknown; nanos?: unknown };
    date = new Date(Number(seconds) * 1000 + Math.floor(Number(nanos ?? 0) / 1e6));
  } else if (typeof value === 'string') {
    const text = value.trim();
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    const culture = CULTURE_DATE_TIME.exec(text);
    if (dateOnly) {
      // setFullYear, not new Date(y, m, d): that one reads the year 0001 as 1901.
      date = new Date(2000, 0, 1);
      date.setFullYear(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    } else if (culture) {
      date = fromCultureText(culture);
    } else {
      date = new Date(ZONELESS_DATE_TIME.test(text) ? text + 'Z' : text);
    }
  } else {
    return null;
  }
  return isNaN(date.getTime()) || isPlaceholderDate(date) ? null : date;
}

/** A match of CULTURE_DATE_TIME: a time is UTC, a date with none is that calendar day at local midnight. */
function fromCultureText([, month, day, year, hour, minute, second, ampm]: RegExpExecArray): Date {
  if (hour === undefined) {
    const date = new Date(2000, 0, 1);
    date.setFullYear(Number(year), Number(month) - 1, Number(day));
    return date;
  }
  const hours = ampm ? Number(hour) % 12 + (ampm.toUpperCase() === 'PM' ? 12 : 0) : Number(hour);
  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  date.setUTCHours(hours, Number(minute), Number(second ?? 0), 0);
  return date;
}

/**
 * A timestamp the server sent (parseServerTimestamp), as an ISO 8601 string in UTC; undefined
 * when there is none. A date only stays that day at UTC midnight, as toIsoTimestamp gives it, so
 * `.slice(0, 10)` reads the same day back.
 */
export function serverTimestamp(value: unknown): string | undefined {
  const date = parseServerTimestamp(value);
  if (!date) { return undefined; }
  const text = typeof value === 'string' ? value.trim() : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00.000Z` : date.toISOString();
}

/** @deprecated Use toIsoTimestamp() — the backend takes ISO 8601 strings, not protobuf Timestamps. */
export const toProtoTimestamp = toIsoTimestamp;

export interface ProtoPayloadOptions {
  /** Guid-reference fields beyond the "...Id" naming convention every entity here follows. */
  guidFields?: string[];
  numericFields?: string[];
  timestampFields?: string[];
}

/**
 * Drops every key the backend cannot accept and normalizes the rest in place of a null:
 * blanks are omitted, malformed Guids are omitted, numerics are coerced off strings, and
 * dates become ISO 8601 strings. `false` and `0` are real values and are kept.
 */
export function pruneProtoPayload<T = any>(source: Record<string, any>, options: ProtoPayloadOptions = {}): T {
  const { guidFields = [], numericFields = [], timestampFields = [] } = options;
  const payload: any = { ...source };

  Object.keys(payload).forEach(key => {
    const value = payload[key];

    if (value === undefined || value === null || value === '') {
      delete payload[key];
      return;
    }

    if (timestampFields.includes(key)) {
      const timestamp = toIsoTimestamp(value);
      if (timestamp === undefined) { delete payload[key]; } else { payload[key] = timestamp; }
      return;
    }

    // Not only "" — the Assign To dropdown has no real Users lookup wired up yet, so it
    // can hand back a display string like "Eng. Ahmed" that is not a Guid either.
    if (key === 'id' || key.endsWith('Id') || guidFields.includes(key)) {
      if (typeof value !== 'string' || !GUID_PATTERN.test(value)) { delete payload[key]; }
      return;
    }

    if (numericFields.includes(key)) {
      // Coerce even when already a number, so nothing leaves as the string "888", which
      // JSON.stringify would send quoted and the int/decimal binder would reject.
      const parsed = typeof value === 'number' ? value : Number(value);
      if (isNaN(parsed)) { delete payload[key]; } else { payload[key] = parsed; }
      return;
    }
  });

  return payload as T;
}
