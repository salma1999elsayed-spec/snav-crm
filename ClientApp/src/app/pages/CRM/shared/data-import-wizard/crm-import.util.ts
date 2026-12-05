import { Observable, from, of } from 'rxjs';
import { catchError, map, mergeMap, toArray } from 'rxjs/operators';
import { ImportAction, ImportResult, ImportRowMatch } from './import-schema';

/** Keeps the import from opening one connection per row on a large file. */
const IMPORT_CONCURRENCY = 4;

/** Cap on how many per-row failures or skips are reported back, to keep the summary readable. */
const MAX_REPORTED = 20;

// ── matching ─────────────────────────────────────────────────────────────────

/** One way a row can match an existing record, e.g. by Email. */
export interface ImportMatchRule<TRecord = any> {
  /** As the user sees it: "Email". */
  label: string;
  row: (row: any) => unknown;
  record: (record: TRecord) => unknown;
  /** Turns a value into what is compared. Defaults to matchText. An empty result never matches. */
  normalize?: (value: string) => string;
}

/** Compared ignoring case and repeated or surrounding spaces. */
export function matchText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Compared on digits only, and on the last 9 of them, so "+966 50 123 4567" and "050-123-4567"
 * are the same number. Fewer than 7 digits is not a phone number and matches nothing.
 */
export function matchPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}

/**
 * Finds the existing record each row matches, trying the rules in order: the first rule whose
 * value the row has and an existing record shares decides.
 *
 * A value shared by several existing records is not a match (ambiguous), since picking one would
 * update the wrong record. A row whose value repeats an earlier row of the same import is marked
 * as a duplicate of it, so the file cannot add the same record twice.
 */
export function matchImportRows<TRecord extends { id?: string | null }>(
  rows: any[],
  existing: TRecord[],
  rules: ImportMatchRule<TRecord>[],
): ImportRowMatch[] {
  const keyOf = (rule: ImportMatchRule<TRecord>, value: unknown) =>
    (rule.normalize ?? matchText)(value === null || value === undefined ? '' : String(value));

  const indexes = rules.map(rule => {
    const byKey = new Map<string, Set<string>>();
    existing.forEach(record => {
      const id = record?.id;
      const key = id ? keyOf(rule, rule.record(record)) : '';
      if (!key) { return; }
      if (!byKey.has(key)) { byKey.set(key, new Set()); }
      byKey.get(key)!.add(id!);
    });
    return byKey;
  });
  const seenInFile = rules.map(() => new Map<string, number>());

  return rows.map((row, i): ImportRowMatch => {
    const keys = rules.map(rule => keyOf(rule, rule.row(row)));

    const repeated = keys.findIndex((key, r) => !!key && seenInFile[r].has(key));
    if (repeated >= 0) {
      return { existingId: null, matchedOn: rules[repeated].label, duplicateOf: seenInFile[repeated].get(keys[repeated])! };
    }
    keys.forEach((key, r) => { if (key) { seenInFile[r].set(key, i); } });

    for (let r = 0; r < rules.length; r++) {
      const ids = keys[r] ? indexes[r].get(keys[r]) : undefined;
      if (!ids?.size) { continue; }
      if (ids.size > 1) { return { existingId: null, matchedOn: rules[r].label, ambiguous: ids.size }; }
      return { existingId: [...ids][0], matchedOn: rules[r].label };
    }
    return { existingId: null };
  });
}

export type ImportOutcome = 'add' | 'update' | 'skip';

/** What an action does with one row, given what it matched. */
export function importOutcome(match: ImportRowMatch | undefined, action: ImportAction): ImportOutcome {
  if (match?.ambiguous || match?.duplicateOf !== undefined) { return 'skip'; }
  if (match?.existingId) { return action === 'add' ? 'skip' : 'update'; }
  return action === 'update' ? 'skip' : 'add';
}

// ── commit ───────────────────────────────────────────────────────────────────

export interface CommitOptions<TDto> {
  rows: any[];
  action: ImportAction;
  /** One per row, from matchImportRows. A row without one counts as new. */
  matches: ImportRowMatch[];
  /** The entity in skip notes: "lead". */
  singular: string;
  toDto: (row: any) => TDto;
  add: (dto: TDto) => Observable<unknown>;
  edit: (id: string, dto: TDto) => Observable<unknown>;
  /** How a row is named in a message, e.g. "Ada Lovelace" or "Row 4". */
  describe: (row: any, index: number) => string;
}

/**
 * Runs an import row by row. There is no bulk endpoint on the CRM BFF — every entity
 * exposes only add/edit — so this fans out individual calls with a small concurrency
 * cap and collects per-row outcomes rather than failing the whole run on one bad row.
 *
 * Each row is added, updated or skipped as importOutcome decides for the action. Skipped rows
 * are counted and explained in `notes`; failed ones in `errors`.
 *
 * Partial success is the normal case: the observable emits a result, it does not error,
 * unless the caller's own setup (a lookup fetch) failed before any row was attempted.
 */
export function commitImportRows<TDto>(opts: CommitOptions<TDto>): Observable<ImportResult> {
  const { rows, action, matches, singular, toDto, add, edit, describe } = opts;

  if (!rows.length) {
    return of({ imported: 0, updated: 0, skipped: 0, failed: 0, errors: [], notes: [] });
  }

  type RowOutcome = { outcome: 'imported' | 'updated' | 'skipped' | 'failed'; message: string };

  return from(rows.map((row, i) => ({ row, i }))).pipe(
    mergeMap(({ row, i }): Observable<RowOutcome> => {
      const match = matches[i];
      const outcome = importOutcome(match, action);
      if (outcome === 'skip') {
        return of({ outcome: 'skipped', message: `${describe(row, i)}: ${skipReason(match, singular, rows)}` });
      }

      let dto: TDto;
      try {
        dto = toDto(row);
      } catch (e: any) {
        return of({ outcome: 'failed', message: `${describe(row, i)}: ${e?.message || 'could not be prepared for import.'}` });
      }

      const call = outcome === 'update' ? edit(match!.existingId!, dto) : add(dto);
      return call.pipe(
        map((): RowOutcome => ({ outcome: outcome === 'update' ? 'updated' : 'imported', message: '' })),
        catchError((err: any) => of<RowOutcome>({ outcome: 'failed', message: `${describe(row, i)}: ${extractRowError(err)}` })),
      );
    }, IMPORT_CONCURRENCY),
    toArray(),
    map(results => {
      const errors = results.filter(r => r.outcome === 'failed').map(r => r.message);
      const notes = results.filter(r => r.outcome === 'skipped').map(r => r.message);
      return {
        imported: results.filter(r => r.outcome === 'imported').length,
        updated: results.filter(r => r.outcome === 'updated').length,
        skipped: notes.length,
        failed: errors.length,
        errors: capped(errors),
        notes: capped(notes),
      };
    }),
  );
}

function skipReason(match: ImportRowMatch | undefined, singular: string, rows: any[]): string {
  if (match?.duplicateOf !== undefined) {
    const first = rows[match.duplicateOf];
    return `skipped, it has the same ${match.matchedOn} as row ${first?.__row ?? match.duplicateOf + 2} of the file.`;
  }
  if (match?.ambiguous) {
    return `skipped, its ${match.matchedOn} matches ${match.ambiguous} existing ${singular} records, so it is not clear which one to update.`;
  }
  if (match?.existingId) {
    return `skipped, it matches an existing ${singular} by ${match.matchedOn}.`;
  }
  return `skipped, no existing ${singular} matches it.`;
}

function capped(messages: string[]): string[] {
  return messages.length > MAX_REPORTED
    ? [...messages.slice(0, MAX_REPORTED), `...and ${messages.length - MAX_REPORTED} more.`]
    : messages;
}

/**
 * Pulls something readable out of a CRM BFF error. Protobuf binding failures arrive as
 * a per-field map under `errors`, which is far more useful than the generic title.
 */
function extractRowError(err: any): string {
  const body = err?.error;
  if (body?.errors && typeof body.errors === 'object') {
    const messages = Object.entries(body.errors)
      // "req" is ASP.NET reporting the [FromBody] parameter failed to bind; the real
      // per-field reasons sit alongside it and are what the user needs to see.
      .filter(([field]) => field !== 'req')
      .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(' ') : msgs}`);
    if (messages.length) { return messages.join('; '); }
  }
  return body?.title || body?.message || err?.message || 'the server rejected this row.';
}

/** A lookup option's id for a label (case-insensitive), or for the option's own id. */
export function resolveLookupId(
  options: { label: string; value: string }[] | undefined,
  text: string,
): string | undefined {
  if (!text || !options?.length) { return undefined; }
  const needle = String(text).toLowerCase().trim();
  return options.find(o => (o.label || '').toLowerCase().trim() === needle)?.value
    ?? options.find(o => (o.value || '').toLowerCase() === needle)?.value;
}

/** A number column's value ("1,200.50", "$4.50", "35%"), as the wizard's check reads it; undefined when blank or not a number. */
export function importNumber(value: unknown): number | undefined {
  const cleaned = String(value ?? '').replace(/[$€£¥%,\s]/g, '');
  return cleaned && !isNaN(Number(cleaned)) ? Number(cleaned) : undefined;
}
