import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';

import { ServerFilter, ServerFilterOp, pageOfRows } from '../shared/server-paging';

/** The server's CommonCondOpValue numbers back to the operators the screens ask for. */
const OPS: Record<number, ServerFilterOp> = { 0: 'eq', 2: 'gte', 3: 'in', 5: 'lte', 6: 'ne', 8: 'like' };

/** What each entity's page searches, as its GetPage handler does. */
const SEARCH: Record<string, string[]> = {
  Cases: ['Subject', 'Description', 'Status', 'AccountDescription', 'ContactFirstName', 'ContactLastName'],
  KnowledgeArticles: ['Title', 'ArticleNumber', 'Summary', 'Category'],
};

export interface GatewayCall {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  entity: string;
  suffix: string;
  body: any;
}

const ok = (data: unknown) => of({ status: 200, title: null, errors: null, data });

/**
 * For specs: the CRM gateway the case screens talk to, answering at once from tables in memory, with the server's
 * rules where the screens rely on them: an escalation moves its case to Escalated and is refused on a closed case,
 * only a published article is attached to a case and only once, and deleting a case takes its links with it and
 * unlinks its tasks. Give it to a TestBed as the HttpClient (`{ provide: HttpClient, useValue: server.http }`), so the
 * real API services and screens run against it. Any other entity answers with nothing.
 */
export class CaseServerStub {
  tables: Record<string, any[]> = {};
  readonly calls: GatewayCall[] = [];
  /** `METHOD Entity` (e.g. `PUT Cases`) → the reason the server refuses it with. */
  refusals: Record<string, string> = {};
  /** Entities whose reads fail as a server fault would. */
  readonly failingReads = new Set<string>();
  private n = 0;
  private clock = Date.parse('2026-10-05T09:00:00Z');

  guid(): string {
    return `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`;
  }

  table(entity: string): any[] {
    return (this.tables[entity] ??= []);
  }

  /** A row already on the server; it gets an id and a creation time unless it has them. */
  seed(entity: string, row: Record<string, any> = {}): any {
    this.clock += 60000;
    const saved = { id: this.guid(), createdAt: new Date(this.clock).toISOString(), ...row };
    this.table(entity).push(saved);
    return saved;
  }

  seedCase(over: Record<string, any> = {}): any {
    return this.seed('Cases', { subject: 'Printer jam', status: 'New', priority: 'Medium', origin: '', description: '', ...over });
  }

  seedArticle(over: Record<string, any> = {}): any {
    return this.seed('KnowledgeArticles', {
      title: 'Article', body: '', summary: '', articleNumber: `KA-${String(this.n + 1).padStart(8, '0')}`,
      publicationStatus: 'Published', isPublished: true, validationStatus: 'Not Validated', visibleInternal: true,
      visibleCustomer: false, viewCount: 0, owner: '', ...over,
    });
  }

  row(entity: string, id: string): any {
    return this.table(entity).find(r => String(r.id).toLowerCase() === String(id).toLowerCase());
  }

  /** What was written, in order: creates, updates and deletes. */
  writes(): GatewayCall[] {
    return this.calls.filter(c => c.method !== 'GET' && !(c.method === 'POST' && this.isRead(c.suffix)));
  }

  readonly http = {
    get: (url: string): Observable<unknown> => this.answer('GET', url, null),
    post: (url: string, body: any): Observable<unknown> => this.answer('POST', url, body),
    put: (url: string, body: any): Observable<unknown> => this.answer('PUT', url, body),
    delete: (url: string): Observable<unknown> => this.answer('DELETE', url, null),
  };

  private isRead(suffix: string): boolean {
    return ['page', 'all', 'GetAll', 'lookup/page', 'lookup/all', 'lookup/getallbyids', 'GetActivityTimeline'].includes(suffix);
  }

  private answer(method: GatewayCall['method'], url: string, body: any): Observable<unknown> {
    const [before, suffix = ''] = url.split('/v1/');
    const entity = before.split('/').pop() || '';
    this.calls.push({ method, entity, suffix, body });
    const reason = this.refusals[`${method} ${entity}`];
    if (reason && !(method === 'POST' && this.isRead(suffix))) {
      return of({ status: 400, title: reason, errors: null, data: null });
    }
    if ((method === 'GET' || this.isRead(suffix)) && this.failingReads.has(entity)) {
      return throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error', error: { title: `${entity} cannot be read.` } }));
    }
    switch (method) {
      case 'GET': {
        const found = this.row(entity, suffix);
        return found ? ok({ ...found }) : throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));
      }
      case 'POST':
        if (suffix === 'page' || suffix === 'lookup/page') { return ok(this.page(entity, body)); }
        if (suffix === 'all' || suffix === 'lookup/all') { return ok({ items: this.table(entity).map(r => ({ ...r })) }); }
        if (suffix === 'GetAll') { return ok({ items: this.matching(entity, body).map(r => ({ ...r })) }); }
        if (suffix === 'GetActivityTimeline') { return ok({}); }
        return this.create(entity, body);
      case 'PUT': {
        const found = this.row(entity, body?.id);
        if (!found) { return of({ status: 404, title: `RECORD NOT FOUND ${body?.id}`, errors: null, data: null }); }
        Object.assign(found, body);
        return ok({ ...found });
      }
      case 'DELETE':
        return this.remove(entity, suffix);
    }
  }

  private page(entity: string, body: any): { items: any[]; pageInfo: { totalItems: number } } {
    const filters: Record<string, ServerFilter> = {};
    Object.entries(body?.filters ?? {}).forEach(([field, f]: [string, any]) => {
      filters[field] = { value: String(f?.value ?? ''), op: OPS[Number(f?.conOp ?? 0)] ?? 'eq' };
    });
    const orders = Object.entries(body?.orders ?? {});
    const sort = orders.length ? { field: orders[0][0], dir: orders[0][1] === 1 ? 'desc' as const : 'asc' as const } : null;
    const page = pageOfRows<any>(this.table(entity).map(r => ({ ...r })), Number(body?.pageIndex) || 1, Number(body?.pageSize) || 10,
      { search: body?.search, filters, sort }, SEARCH[entity] ?? []);
    return { items: page.items, pageInfo: { totalItems: page.total } };
  }

  /** A GetAll that takes its own request ({ caseId }, { queueId }): the rows whose fields match it. */
  private matching(entity: string, body: any): any[] {
    const keys = Object.entries(body ?? {}).filter(([, v]) => typeof v === 'string' && v);
    return this.table(entity).filter(r => keys.every(([k, v]) => String(r[k] ?? '').toLowerCase() === String(v).toLowerCase()));
  }

  private refuse(title: string): Observable<unknown> {
    return of({ status: 400, title, errors: null, data: null });
  }

  private create(entity: string, body: any): Observable<unknown> {
    if (entity === 'CaseEscalations') {
      const kase = this.row('Cases', body?.caseId);
      if (!kase) { return this.refuse(`There is NO Case with this Id (${body?.caseId})`); }
      if (kase.status === 'Closed') { return this.refuse('A closed case cannot be escalated. Reopen it first.'); }
      kase.status = 'Escalated';
      kase.isEscalated = true;
      return ok({ ...this.seed(entity, { escalatedFrom: 'me', escalatedAt: new Date(this.clock).toISOString(), ...body }) });
    }
    if (entity === 'CaseArticles') {
      const article = this.row('KnowledgeArticles', body?.knowledgeArticleId);
      if (!article) { return this.refuse(`There is NO KnowledgeArticle with this Id (${body?.knowledgeArticleId})`); }
      if (article.publicationStatus !== 'Published') { return this.refuse('Only a published article can be attached to a case.'); }
      if (this.table(entity).some(l => l.caseId === body.caseId && l.knowledgeArticleId === body.knowledgeArticleId)) {
        return this.refuse('This article is already attached to the case.');
      }
      return ok({ ...this.seed(entity, { ...body, articleTitle: article.title }) });
    }
    return ok({ ...this.seed(entity, { ...body }) });
  }

  private remove(entity: string, id: string): Observable<unknown> {
    const rows = this.table(entity);
    const at = rows.findIndex(r => String(r.id).toLowerCase() === id.toLowerCase());
    if (at < 0) { return of({ status: 404, title: `RECORD NOT FOUND ${id}`, errors: null, data: null }); }
    rows.splice(at, 1);
    if (entity === 'Cases') {
      this.tables['CaseArticles'] = this.table('CaseArticles').filter(l => l.caseId !== id);
      this.tables['CaseEscalations'] = this.table('CaseEscalations').filter(e => e.caseId !== id);
      this.table('Tasks').filter(t => t.caseId === id).forEach(t => { t.caseId = null; });
    }
    return ok(null);
  }
}
