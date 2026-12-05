import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';

export interface LabelGatewayCall {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  entity: string;
  suffix: string;
  body: any;
}

/** The record fields a LabelAssignment has (and the page filters on them), camelCase as the rows carry them. */
const RECORD_FIELDS = ['leadId', 'contactId', 'accountId', 'opportunityId'] as const;
export type LabelRecordField = typeof RECORD_FIELDS[number];

const ok = (data: unknown) => of({ status: 200, title: null, errors: null, data });

/**
 * For specs: the CRM gateway the label screens talk to (Labels, LabelAssignments), answering at once from tables in
 * memory with the server's rules: a label is only made, listed and deleted (no Update); an assignment names a label
 * the server has and one record, and the same label is not put on the same record twice; a page of assignments
 * filters by its record field (LeadId in ..., as ApplyCrmFilters does). Give it to a TestBed as the HttpClient
 * (`{ provide: HttpClient, useValue: server.http }`), so the real LabelApiService and components run against it.
 */
export class LabelServerStub {
  labels: any[] = [];
  assignments: any[] = [];
  readonly calls: LabelGatewayCall[] = [];
  /** `METHOD Entity` of a write (e.g. `POST LabelAssignments`) → the reason the server refuses it with; a function picks by body. */
  refusals: Record<string, string | ((body: any) => string | null)> = {};
  /** Entities whose reads fail as a server fault would. */
  readonly failingReads = new Set<string>();
  /** Entities the server has no endpoint for: every call answers 404 Not Found (the standalone backend's Labels). */
  readonly missingEntities = new Set<string>();
  private n = 0;

  guid(): string {
    return `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`;
  }

  seedLabel(name: string, color = '#DC2626'): any {
    const row = { id: this.guid(), name, color, isActive: true };
    this.labels.push(row);
    return row;
  }

  seedAssignment(labelId: string, field: LabelRecordField, recordId: string): any {
    const row = { id: this.guid(), labelId, [field]: recordId };
    this.assignments.push(row);
    return row;
  }

  /** The names of the labels a record carries on the server, in the order they were given. */
  labelNamesOf(field: LabelRecordField, recordId: string): string[] {
    return this.assignments.filter(a => a[field] === recordId)
      .map(a => this.labels.find(l => l.id === a.labelId)?.name ?? '?');
  }

  /** What was written, in order: creates and deletes. */
  writes(): LabelGatewayCall[] {
    return this.calls.filter(c => c.method !== 'GET' && !(c.method === 'POST' && (c.suffix === 'all' || c.suffix === 'page' || c.suffix === 'GetAll')));
  }

  readonly http = {
    get: (url: string): Observable<unknown> => this.answer('GET', url, null),
    post: (url: string, body: any): Observable<unknown> => this.answer('POST', url, body),
    put: (url: string, body: any): Observable<unknown> => this.answer('PUT', url, body),
    delete: (url: string): Observable<unknown> => this.answer('DELETE', url, null),
  };

  private answer(method: LabelGatewayCall['method'], url: string, body: any): Observable<unknown> {
    const [entity, , ...rest] = url.split('/CRM/')[1].split('/');
    const suffix = rest.join('/');
    this.calls.push({ method, entity, suffix, body });
    const isRead = method === 'GET' || (method === 'POST' && ['all', 'page', 'GetAll'].includes(suffix));
    if (this.missingEntities.has(entity)) {
      return throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found', url, error: { title: 'Not Found', status: 404 } }));
    }
    if (isRead && this.failingReads.has(entity)) {
      return throwError(() => new HttpErrorResponse({ status: 500, error: { title: `${entity} are not available right now.` } }));
    }
    const refusal = isRead ? undefined : this.refusals[`${method} ${entity}`];
    const reason = typeof refusal === 'function' ? refusal(body) : refusal;
    if (reason) { return of({ status: 400, title: reason, errors: { [entity]: [reason] }, data: null }); }

    if (entity === 'Labels') {
      if (method === 'POST' && suffix === 'all') { return ok({ items: [...this.labels] }); }
      if (method === 'POST' && suffix === '') {
        const row = { id: this.guid(), name: body.name, color: body.color ?? null, isActive: body.isActive !== false };
        this.labels.push(row);
        return ok(row);
      }
      if (method === 'DELETE') { this.labels = this.labels.filter(l => l.id !== suffix); return ok(null); }
    }
    if (entity === 'LabelAssignments') {
      if (method === 'POST' && suffix === 'page') {
        const filters = body?.filters ?? {};
        const rows = this.assignments.filter(a => Object.entries(filters).every(([key, f]: [string, any]) => {
          const field = key.charAt(0).toLowerCase() + key.slice(1);
          const values = String(f.value).split(',');
          return f.conOp === 3 ? values.includes(a[field]) : a[field] === f.value;
        }));
        return ok({ items: rows, pageInfo: { totalItems: rows.length } });
      }
      if (method === 'POST' && suffix === '') {
        if (!this.labels.some(l => l.id === body.labelId)) {
          return of({ status: 409, title: `There is NO Label with this Id (${body.labelId})`, errors: null, data: null });
        }
        const field = RECORD_FIELDS.find(f => body[f]);
        if (!field) { return of({ status: 400, title: 'LabelAssignment must be linked to at least one record.', errors: null, data: null }); }
        if (this.assignments.some(a => a.labelId === body.labelId && a[field] === body[field])) {
          return of({ status: 409, title: 'The label is already on this record.', errors: null, data: null });
        }
        const row = { id: this.guid(), labelId: body.labelId, [field]: body[field] };
        this.assignments.push(row);
        return ok(row);
      }
      if (method === 'DELETE') {
        if (!this.assignments.some(a => a.id === suffix)) { return of({ status: 404, title: 'RECORD NOT FOUND ' + suffix, errors: null, data: null }); }
        this.assignments = this.assignments.filter(a => a.id !== suffix);
        return ok(null);
      }
    }
    return throwError(() => new HttpErrorResponse({ status: 404, url }));
  }
}
