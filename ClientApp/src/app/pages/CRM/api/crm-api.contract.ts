import { HttpErrorResponse } from '@angular/common/http';
import { GUID_PATTERN, toIsoTimestamp } from '../crm-payload.util';
import {
  CRM_API_ROUTES,
  CRM_REQUEST_CONTRACTS,
  ContractFieldKind,
  CrmRequestContractKey,
} from './crm-api.contract.generated';

export { CRM_API_ROUTES, CRM_REQUEST_CONTRACTS };
export type { ContractFieldKind, CrmRequestContractKey };

/**
 * Runtime rules for talking to the CRM BFF, driven by the generated contract.
 *
 * Every request body binds straight into a plain C# record with additionalProperties: false
 * (System.Text.Json), field by field. That makes three kinds of mistake fatal rather than
 * ignored, and each has reached staging as a 400 or 500:
 *
 *   - a key the record does not declare ("Error setting value to 'salutation' on
 *     ...CreateContactRequest");
 *   - "" or a display name for a Guid reference (FormatException from Guid.Parse);
 *   - the wrong JSON type: 12.5 for an int32, a number for a string, "false" for a bool, or
 *     an object (the earlier, incorrect { seconds, nanos } protobuf-Timestamp shape this
 *     file used to send) for a DateTime — "The JSON value could not be converted to
 *     CRM.Opportunity.Features.CreatingOpportunity.V1.CreateOpportunity. Path:
 *     $.expectedCloseDate", confirmed live. Dates are plain ISO 8601 strings.
 *
 * toContractPayload() is the single gate every body passes through: it keeps only declared
 * fields, converts each to its declared type, and omits whatever cannot be sent. Omitting is
 * always safe here — an absent field is the type's default, which is what "" would have been.
 */

/** The CRM entities whose records the app reads and writes through the BFF. */
export type CrmRecordEntity = 'Leads' | 'Accounts' | 'Contacts' | 'Opportunitys';

export const CRM_RECORD_ENTITIES: readonly CrmRecordEntity[] = ['Leads', 'Accounts', 'Contacts', 'Opportunitys'];

const SINGULAR: Record<CrmRecordEntity, string> = {
  Leads: 'lead', Accounts: 'account', Contacts: 'contact', Opportunitys: 'opportunity',
};

export function singularOf(entity: CrmRecordEntity): string {
  return SINGULAR[entity];
}

// ── field coercion ───────────────────────────────────────────────────────────

const INT32_MAX = 2147483647;

export function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') { return Number.isFinite(value) ? value : undefined; }
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/[,\s]/g, ''));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/**
 * Converts one value to what the contract declares for its field, or returns undefined when
 * it cannot be sent. Lookup objects ({ id, text }), which read DTOs return for references,
 * are accepted wherever a Guid is expected.
 */
export function coerceContractValue(kind: ContractFieldKind, value: unknown): unknown {
  if (isBlank(value)) { return undefined; }
  switch (kind) {
    case 'guid': {
      const raw = typeof value === 'object' ? ((value as any).id ?? (value as any).value) : value;
      if (typeof raw !== 'string') { return undefined; }
      const id = raw.trim();
      // Guid.Empty is how a read DTO reports an unset reference. Sent back in an update it names a
      // row that does not exist, which the BFF answers with a 400 ("... does not exist").
      return GUID_PATTERN.test(id) && id.replace(/[0-]/g, '') ? id : undefined;
    }
    case 'string':
      if (typeof value === 'string') { return value; }
      if ((typeof value === 'number' && Number.isFinite(value)) || typeof value === 'boolean') { return String(value); }
      return undefined;
    case 'int32':
    case 'int64': {
      const parsed = toFiniteNumber(value);
      if (parsed === undefined) { return undefined; }
      const whole = Math.round(parsed);
      const inRange = kind === 'int32' ? Math.abs(whole) <= INT32_MAX : Number.isSafeInteger(whole);
      return inRange ? whole : undefined;
    }
    case 'float':
    case 'double':
      return toFiniteNumber(value);
    case 'bool':
      if (typeof value === 'boolean') { return value; }
      if (typeof value === 'string' && /^(true|false)$/i.test(value.trim())) { return value.trim().toLowerCase() === 'true'; }
      if (value === 0 || value === 1) { return value === 1; }
      return undefined;
    case 'timestamp':
      return toIsoTimestamp(value);
    case 'object':
      if (Array.isArray(value)) { return value.length ? value : undefined; }
      return typeof value === 'object' && Object.keys(value as object).length ? value : undefined;
  }
}

/**
 * Fields MyCRM's own API takes beyond the generated gateway contract (which is regenerated from the old gateway and
 * must not be edited by hand). Each is merged into its request's fields, so it is sent like any declared field.
 */
export const MYCRM_REQUEST_FIELDS: Partial<Record<CrmRequestContractKey, Readonly<Record<string, ContractFieldKind>>>> = {
  'POST Accounts': { currencyCode: 'string' },
  'PUT Accounts': { currencyCode: 'string' },
  // MyCRM's CreateContact takes the two names (the gateway's request had FullName only, and split it itself).
  'POST Contacts': { firstName: 'string', lastName: 'string', salutation: 'string' },
  // A deal's own Name (the gateway's request named it in Description only, which the server still reads as the name).
  'POST Opportunitys': { name: 'string' },
  'PUT Opportunitys': { name: 'string' },
};

function fieldsOf(key: CrmRequestContractKey): Record<string, ContractFieldKind> {
  const own = MYCRM_REQUEST_FIELDS[key];
  const generated = CRM_REQUEST_CONTRACTS[key].fields as Record<string, ContractFieldKind>;
  return own ? { ...generated, ...own } : generated;
}

/**
 * True when the request declares the field, so it reaches the server. A field the deployed gateway
 * does not know yet is not in the contract (it would 400 the whole request), so it is not sent, and
 * not saved, until the contract is regenerated from a gateway that has it.
 */
export function contractDeclares(key: CrmRequestContractKey, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(fieldsOf(key), field);
}

/**
 * The route a service's whole list is read from. A service whose GetAll takes its own request (an opportunity's
 * products by opportunityId, a quote's lines by quoteId...) is routed as POST <Entity>/v1/GetAll, and its generic
 * /all has no rpc behind it (404); the gateway lists that route, so it is read from the routes here. Every other
 * service's GetAll is the common one, at /all.
 */
export function listRoute(entity: string): 'GetAll' | 'all' {
  return CRM_API_ROUTES[entity]?.includes('POST GetAll') ? 'GetAll' : 'all';
}

export function hasContract(key: string): key is CrmRequestContractKey {
  return Object.prototype.hasOwnProperty.call(CRM_REQUEST_CONTRACTS, key);
}

/** Builds a request body containing exactly the fields the contract declares, each correctly typed. */
export function toContractPayload<T = Record<string, any>>(
  key: CrmRequestContractKey,
  source: object | null | undefined,
): T {
  const payload: Record<string, unknown> = {};
  if (!source) { return payload as T; }
  Object.entries(fieldsOf(key)).forEach(([field, kind]) => {
    const value = coerceContractValue(kind, (source as any)[field]);
    if (value !== undefined) { payload[field] = value; }
  });
  return payload as T;
}

/**
 * The contract fields a caller is changing. `undefined` means "not touched" and is dropped;
 * a blank means "clear it" and is kept as null, which mergeForUpdate leaves out of the PUT.
 */
export function pickContractChanges(key: CrmRequestContractKey, changes: object | null | undefined): Record<string, any> {
  const picked: Record<string, any> = {};
  if (!changes) { return picked; }
  Object.keys(fieldsOf(key)).forEach(field => {
    const value = (changes as any)[field];
    if (value === undefined) { return; }
    picked[field] = isBlank(value) ? null : value;
  });
  return picked;
}

/** What the server holds for a request field, reading a nested reference ({ id, text }) for "...Id" fields. */
function serverValue(server: Record<string, any>, field: string): unknown {
  if (server[field] !== undefined) { return server[field]; }
  if (field.endsWith('Id')) {
    const nested = server[field.slice(0, -2)];
    if (nested && typeof nested === 'object') { return nested; }
  }
  return undefined;
}

/**
 * Fields an update sends only when the caller changes them. A contact's read gives its status but not the reason,
 * and the server wants a reason with every Inactive or Left Company status, so copying the status into an ordinary
 * edit got that edit refused. Left out, the server keeps the status.
 */
const SENT_ONLY_WHEN_CHANGED: Partial<Record<CrmRequestContractKey, readonly string[]>> = {
  'PUT Contacts': ['status', 'statusReason', 'statusDetails'],
};

/**
 * Update requests replace the whole record: a field left out of the PUT is cleared on the
 * server. So an update is the server's current record with the caller's changes on top.
 *
 *   - a field the caller did not pass keeps the server's value;
 *   - a field the caller blanked is cleared;
 *   - a field whose new value cannot be sent (a display name for a Guid reference, say)
 *     keeps the server's value rather than silently clearing it.
 */
export function mergeForUpdate(
  key: CrmRequestContractKey,
  server: Record<string, any> | null | undefined,
  changes: Record<string, any> | null | undefined,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  Object.entries(fieldsOf(key)).forEach(([field, kind]) => {
    const change = changes?.[field];
    if (change !== undefined) {
      if (isBlank(change)) { return; }
      if (coerceContractValue(kind, change) !== undefined) {
        merged[field] = change;
        return;
      }
    }
    if (server && !SENT_ONLY_WHEN_CHANGED[key]?.includes(field)) {
      const value = serverValue(server, field);
      if (value !== undefined) { merged[field] = value; }
    }
  });
  const cleared = clearedFieldsOf(key, server, changes);
  if (cleared.length) { merged['clearedFields'] = cleared; }
  return merged;
}

/**
 * The text fields a change empties that the server holds a value for. A request that declares
 * clearedFields (UpdateLeadRequest) needs them named: a blank field alone reads as "not sent", and
 * the server kept the old value, so an emptied city or postal code came back.
 */
export function clearedFieldsOf(
  key: CrmRequestContractKey,
  server: Record<string, any> | null | undefined,
  changes: Record<string, any> | null | undefined,
): string[] {
  const fields = fieldsOf(key);
  if (!('clearedFields' in fields) || !server || !changes) { return []; }
  return Object.entries(fields)
    .filter(([field, kind]) => kind === 'string' && field in changes && isBlank(changes[field]) && !isBlank(serverValue(server, field)))
    .map(([field]) => field);
}

// ── paging ───────────────────────────────────────────────────────────────────

export const DEFAULT_PAGE_SIZE = 10;

/**
 * How many rows a list screen asks for when it wants "all of them".
 *
 * The screens fetch their records in one request and then search, filter and page that array,
 * so they ask for a large page rather than one screenful. They used to ask for 1000 — and got
 * 10, every time, on every screen.
 *
 * The server does not clamp an oversized page, it discards it. Every GetPage handler runs
 *
 *     pageSize = requested > MinPageSize && requested < MaxPageSize ? requested : DefaultPageSize
 *
 * with Min 5, Max 250 and Default 10 (Services/CRM/Settings.cs). 1000 is not below 250, so the
 * condition failed and the handler fell back to 10 — silently, with pageInfo.totalItems still
 * reporting the true count, which is why the lists looked complete at first.
 *
 * 1000 is the number these screens are being taken to. The server's MaxPageSize was raised from
 * 250 to 2000 to accept it, and its handlers now clamp an oversized request instead of throwing
 * it away, so this can no longer fail the same silent way.
 *
 * Roughly a megabyte on the wire for Leads, against gRPC's 4MB default. The tables only draw a
 * page of 25 whatever this is, so the cost is the request, not the rendering.
 *
 * This is still a ceiling, not paging. Past it a screen has to page on the server, which is a
 * larger change: the searches and the filter panels read the loaded array as the complete set.
 * The pager says "first 1000 of N" when a tenant goes beyond it, rather than quietly showing
 * the first page as though it were all of them.
 */
export const LIST_FETCH_SIZE = 1000;

/**
 * The body for POST {Entity}/page (CommonGetPageReqDto). Accepts either the platform grid's
 * request, which is already { pageIndex, pageSize, ... }, or a PrimeNG LazyLoadEvent
 * ({ first, rows, sortField, sortOrder, globalFilter }), whose keys the contract rejects.
 *
 * pageIndex is 1-based, as snav-library's custom grid sends it; CrmApiClient switches to
 * 0-based if the server answers page 1 with nothing while reporting records.
 */
export function toPageRequest(entity: CrmRecordEntity, event: unknown, pageIndexBase: 0 | 1 = 1): Record<string, any> {
  const e: any = event || {};
  let request: Record<string, unknown>;
  if (typeof e.pageIndex === 'number' || typeof e.pageSize === 'number') {
    request = { ...e };
  } else {
    const rows = typeof e.rows === 'number' && e.rows > 0 ? e.rows : DEFAULT_PAGE_SIZE;
    const first = typeof e.first === 'number' && e.first > 0 ? e.first : 0;
    request = {
      pageIndex: Math.floor(first / rows) + pageIndexBase,
      pageSize: rows,
      search: typeof e.globalFilter === 'string' ? e.globalFilter : undefined,
      // CommonPropOrderValue: 0 = ascending (ASEC), 1 = descending, as toPageRequestBody (server-paging.ts) sends it.
      orders: e.sortField ? { [e.sortField]: e.sortOrder === -1 ? 1 : 0 } : undefined,
    };
  }
  return toContractPayload(`POST ${entity}/page` as CrmRequestContractKey, request);
}

// ── errors ───────────────────────────────────────────────────────────────────

/**
 * The BFF answers with an envelope — `{ status, title, data, errors, lookupsV2 }` — and carries the
 * real outcome inside it: a rejected write comes back as HTTP 200 with `status: 400` and the
 * messages in `errors`. Callers want the record and want a failure to fail, so unwrap `data` and
 * turn a non-2xx `status` into an error.
 *
 * Confirmed live: `POST Accounts/v1` returns the created account under `data`, with its id at
 * `data.id`. Reading the envelope as if it were the record left `id` undefined, which read as "the
 * account was not created" and stopped lead conversion after the account the server had in fact
 * created — hence an Account with no Contact and no Opportunity.
 *
 * A body that is not an envelope is passed through untouched, since not every route uses one.
 */
export function unwrapEnvelope<T>(body: unknown): T {
  if (!body || typeof body !== 'object' || Array.isArray(body)) { return body as T; }
  const envelope = body as Record<string, unknown>;
  if (!('data' in envelope) || !('status' in envelope || 'errors' in envelope)) { return body as T; }

  const status = typeof envelope['status'] === 'number' ? envelope['status'] as number : 200;
  if (status >= 400) {
    throw {
      status,
      error: { status, title: envelope['title'] ?? null, errors: envelope['errors'] ?? null },
    };
  }
  return envelope['data'] as T;
}

/**
 * The rows of a `POST CRM/{Entity}/v1/all` lookup, taken out of the BFF envelope first.
 *
 * Reading `body.items` straight off the response finds nothing, because the rows are at
 * `body.data.items`. It fails quietly — `?? []` turns the miss into an empty list — so the
 * dropdown just comes up empty and the page blames the tenant: "the lead states could not be
 * loaded", and, in lead conversion, "the tenant has no Opportunity Stage, so the opportunity was
 * not created" — with the stages sitting in the response all along.
 *
 * A response that is already a bare `{ items }` or a bare array still works, so a route that
 * does not use the envelope is unaffected.
 */
export function unwrapItems<T>(body: unknown): T[] {
  const payload = unwrapEnvelope<{ items?: T[] } | T[] | null>(body);
  if (Array.isArray(payload)) { return payload; }
  return payload?.items ?? [];
}

/** A short, human-readable reason for a failed call. */
export function describeApiError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error;
    const errors = body?.errors;
    if (errors && typeof errors === 'object') {
      const messages = Object.values(errors).map(v => Array.isArray(v) ? v.join(' ') : String(v)).filter(Boolean);
      if (messages.length) { return `${error.status}: ${messages.join(' ')}`; }
    }
    const detail = body?.title || body?.detail || (typeof body === 'string' ? body : '') || error.statusText;
    return error.status ? `${error.status}${detail ? ': ' + detail : ''}` : 'The server could not be reached.';
  }
  return error instanceof Error ? error.message : 'Unknown error.';
}
