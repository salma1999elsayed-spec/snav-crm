import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { MonoTypeOperatorFunction, Observable, Subscription, forkJoin, from, of, throwError } from 'rxjs';
import { catchError, finalize, map, mergeMap, switchMap, toArray } from 'rxjs/operators';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../../pages/CRM/api/crm-api.contract';
import { GUID_PATTERN } from '../../pages/CRM/crm-payload.util';
import { catalogErrorText, idGroups } from '../../pages/CRM/products/catalog.service';
import { CrmPageApi } from '../../pages/CRM/shared/server-paging';
import { isMissingEndpoint } from '../missing-endpoint';

/** A label: a name and a colour. The server has no Update for a label, so both are set when it is made. */
export interface CrmLabel {
  id: string;
  name: string;
  color: string;
}

/** The records a label can be put on: the server's LabelAssignment has a column for each, and for nothing else. */
export type LabelRecordType = 'lead' | 'contact' | 'account' | 'opportunity';

/** One label on one record (a record can carry several): a LabelAssignment on the server. */
export interface CrmLabelAssignment {
  id: string;
  labelId: string;
  recordType: LabelRecordType;
  recordId: string;
  /** The label as the assignment names it, when the server sends it along. */
  label?: CrmLabel;
}

/** What came of Save: the labels given to or taken from at least one record, and why the rest did not go through. */
export interface LabelChangeOutcome {
  added: string[];
  removed: string[];
  /** The server's reasons, each once; empty when every write went through. */
  failures: string[];
}

/** The LabelAssignment field (and filter) for each record type. */
export const LABEL_RECORD_FIELDS: Readonly<Record<LabelRecordType, 'LeadId' | 'ContactId' | 'AccountId' | 'OpportunityId'>> = {
  lead: 'LeadId', contact: 'ContactId', account: 'AccountId', opportunity: 'OpportunityId',
};

/** The colours a new label takes, in turn. */
// Label colours are data: saved with the label and shown wherever it appears, so they stay literal hex (not brand tokens).
export const LABEL_PALETTE: readonly string[] = ['#DC2626', '#F97316', '#3B82F6', '#7C3AED', '#16A34A', '#0EA5E9', '#DB2777', '#9CA3AF'];

/** A label the server sent without a colour. */
export const DEFAULT_LABEL_COLOR = '#64748B';

/** The largest page the server serves: the assignments of up to 200 records are read in one. */
const ASSIGNMENTS_PAGE = 2000;

/** Assign / take off, so many at once when Save changes many records. */
const WRITE_CONCURRENCY = 4;

/** Why a label call failed, in the server's words. */
export function labelErrorText(err: unknown): string {
  return catalogErrorText(err, 'The server did not answer.');
}

export function labelFromServer(s: any): CrmLabel {
  return { id: String(s?.id ?? ''), name: String(s?.name ?? ''), color: s?.color || DEFAULT_LABEL_COLOR };
}

/** A LabelAssignmentResponse; null when it names none of the record type's records. */
export function assignmentFromServer(s: any, recordType: LabelRecordType): CrmLabelAssignment | null {
  const field = LABEL_RECORD_FIELDS[recordType];
  const recordId = s?.[field.charAt(0).toLowerCase() + field.slice(1)] ?? s?.[field];
  if (!s?.id || !s?.labelId || !recordId) { return null; }
  const name = s.labelName ?? s.label?.name;
  return {
    id: String(s.id), labelId: String(s.labelId), recordType, recordId: String(recordId),
    label: name ? { id: String(s.labelId), name: String(name), color: s.labelColor ?? s.label?.color ?? DEFAULT_LABEL_COLOR } : undefined,
  };
}

/** Each record's labels, in the order they were given; an assignment whose label is gone is skipped. */
export function labelsByRecord(recordIds: string[], labels: CrmLabel[], assignments: CrmLabelAssignment[]): Record<string, CrmLabel[]> {
  const byId = new Map(labels.map(l => [l.id.toLowerCase(), l]));
  const byRecord = new Map<string, CrmLabel[]>();
  assignments.forEach(a => {
    const label = byId.get(a.labelId.toLowerCase()) ?? a.label;
    if (!label) { return; }
    const list = byRecord.get(a.recordId.toLowerCase()) ?? [];
    if (!list.some(l => l.id === label.id)) { list.push(label); }
    byRecord.set(a.recordId.toLowerCase(), list);
  });
  const result: Record<string, CrmLabel[]> = {};
  recordIds.forEach(id => { result[id] = byRecord.get(id.toLowerCase()) ?? []; });
  return result;
}

/**
 * A read whose endpoint the server does not have (404: this standalone backend serves Labels over gRPC only and has no
 * LabelAssignments page) answers `empty`: no labels, and no "Labels not loaded" error. Any other failure still fails.
 */
export function emptyWhenNotFound<T>(empty: T): MonoTypeOperatorFunction<T> {
  return catchError(err => isMissingEndpoint(err) ? of(empty) : throwError(() => err));
}

const byName = (a: CrmLabel, b: CrmLabel) => a.name.localeCompare(b.name);
const lower = (id: string) => id.toLowerCase();
const unique = (values: string[]) => [...new Set(values)];

/**
 * Labels and the labels on records, on the CRM server (CRMLabels, CRMLabelAssignments): read when a screen needs them
 * and written to it directly; nothing is kept on the device. A label is only made and listed here (the server has no
 * Update for one, so its name and colour stay as they were made); a record's labels are assigned and taken off one
 * LabelAssignment at a time. Leads, contacts, accounts and opportunities carry labels: the server has no other kind.
 */
@Injectable({ providedIn: 'root' })
export class LabelApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi) { }

  /** Every label (Labels/v1/all), by name; none when the server has no such endpoint (404). */
  labels(): Observable<CrmLabel[]> {
    return this.http.post<unknown>(getUrl('Labels') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body).map(labelFromServer).filter(l => GUID_PATTERN.test(l.id)).sort(byName)),
      emptyWhenNotFound<CrmLabel[]>([]),
    );
  }

  /**
   * The labels on these records: one LabelAssignments page per 200 of them (LeadId / ContactId / ... in their ids).
   * An id that is not a server id is left out: the server ignores a filter it cannot read, which would list every
   * assignment there is.
   */
  assignmentsOf(recordType: LabelRecordType, recordIds: string[]): Observable<CrmLabelAssignment[]> {
    const field = LABEL_RECORD_FIELDS[recordType];
    const groups = idGroups(recordIds.filter(id => GUID_PATTERN.test(id)));
    if (!groups.length) { return of([]); }
    const wanted = new Set(recordIds.map(lower));
    return forkJoin(groups.map(ids => this.pageApi.page('LabelAssignments', 1, ASSIGNMENTS_PAGE, {
      filters: { [field]: { value: ids.join(','), op: 'in' } },
    }).pipe(map(page => page.items), emptyWhenNotFound<any[]>([])))).pipe(map(pages => pages
      .flat()
      .map(row => assignmentFromServer(row, recordType))
      .filter((a): a is CrmLabelAssignment => !!a && wanted.has(lower(a.recordId)))));
  }

  /** Each record's labels: the labels and the records' assignments, read together. */
  labelsOf(recordType: LabelRecordType, recordIds: string[]): Observable<Record<string, CrmLabel[]>> {
    return forkJoin([this.labels(), this.assignmentsOf(recordType, recordIds)])
      .pipe(map(([labels, assignments]) => labelsByRecord(recordIds, labels, assignments)));
  }

  /** A new label, in the colour given (it cannot be changed afterwards). */
  create(name: string, color: string): Observable<CrmLabel> {
    return this.http.post<unknown>(getUrl('Labels'), { name: name.trim(), color, isActive: true }).pipe(map(body => {
      const label = labelFromServer(unwrapEnvelope<any>(body));
      if (!GUID_PATTERN.test(label.id)) { throw new Error('The server answered without the new label.'); }
      return label;
    }));
  }

  /** The label with this name (any case), read from the server; made, in the next colour, when there is none. */
  findOrCreate(name: string): Observable<CrmLabel> {
    const wanted = name.trim();
    return this.labels().pipe(switchMap(labels => {
      const found = labels.find(l => l.name.trim().toLowerCase() === wanted.toLowerCase());
      return found ? of(found) : this.create(wanted, LABEL_PALETTE[labels.length % LABEL_PALETTE.length]);
    }));
  }

  /** Puts a label on one record. */
  assign(recordType: LabelRecordType, recordId: string, labelId: string): Observable<CrmLabelAssignment> {
    const field = LABEL_RECORD_FIELDS[recordType];
    const body = { labelId, [field.charAt(0).toLowerCase() + field.slice(1)]: recordId };
    return this.http.post<unknown>(getUrl('LabelAssignments'), body).pipe(map(res => {
      const saved = assignmentFromServer(unwrapEnvelope<any>(res), recordType);
      if (!saved) { throw new Error('The server answered without the new label assignment.'); }
      return saved;
    }));
  }

  /** Takes one label off one record; the label itself stays. */
  unassign(assignmentId: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('LabelAssignments') + assignmentId).pipe(map(body => { unwrapEnvelope(body); }));
  }

  /**
   * Gives every record the labels in `add` (one it already carries is left as it is) and takes those in `remove` off
   * them, the rest of what they carry staying. `current` is what they carried when the user looked (assignmentsOf): a
   * removal deletes those assignments. Every write is sent, a few at a time; one refused does not stop the others.
   */
  saveChanges(recordType: LabelRecordType, recordIds: string[], current: CrmLabelAssignment[], add: string[], remove: string[]): Observable<LabelChangeOutcome> {
    const targets = new Set(recordIds.map(lower));
    const removing = new Set(remove);
    const mine = current.filter(a => a.recordType === recordType && targets.has(lower(a.recordId)));
    const carried = new Set(mine.map(a => `${lower(a.recordId)}|${a.labelId}`));
    const writes: { kind: 'add' | 'remove'; labelId: string; send: () => Observable<unknown> }[] = [
      ...mine.filter(a => removing.has(a.labelId))
        .map(a => ({ kind: 'remove' as const, labelId: a.labelId, send: () => this.unassign(a.id) })),
      ...recordIds.flatMap(recordId => add
        .filter(labelId => !removing.has(labelId) && !carried.has(`${lower(recordId)}|${labelId}`))
        .map(labelId => ({ kind: 'add' as const, labelId, send: () => this.assign(recordType, recordId, labelId) }))),
    ];
    if (!writes.length) { return of({ added: [], removed: [], failures: [] }); }
    return from(writes).pipe(
      mergeMap(w => w.send().pipe(map(() => ({ w, error: '' })), catchError(err => of({ w, error: labelErrorText(err) }))), WRITE_CONCURRENCY),
      toArray(),
      map(results => ({
        added: unique(results.filter(r => !r.error && r.w.kind === 'add').map(r => r.w.labelId)),
        removed: unique(results.filter(r => !r.error && r.w.kind === 'remove').map(r => r.w.labelId)),
        failures: unique(results.filter(r => r.error).map(r => r.error)),
      })),
    );
  }
}

/**
 * The labels of the rows a list page shows, read from the server after the rows, each time the page changes. While
 * they are read `loading` is set and nothing older is shown; a failed read leaves the pills empty and says why once
 * (`onError`), not on every row.
 */
export class ListRowLabels {
  byRecord: Record<string, CrmLabel[]> = {};
  loading = false;
  error = '';
  private ids: string[] = [];
  private request?: Subscription;

  constructor(
    private readonly api: LabelApiService,
    private readonly recordType: LabelRecordType,
    private readonly onError?: (reason: string) => void,
  ) { }

  /** Reads the labels of these records (the page's), dropping what was read for the page before. */
  load(recordIds: string[]): void {
    this.request?.unsubscribe();
    this.ids = [...recordIds];
    this.byRecord = {};
    this.error = '';
    if (!this.ids.length) { this.loading = false; return; }
    this.loading = true;
    this.request = this.api.labelsOf(this.recordType, this.ids).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: byRecord => { this.byRecord = byRecord; },
      error: err => {
        this.error = labelErrorText(err);
        this.onError?.(this.error);
      },
    });
  }

  /** Reads the same records' labels again, after Assign Label saved. */
  reload(): void {
    this.load(this.ids);
  }

  dispose(): void {
    this.request?.unsubscribe();
  }
}
