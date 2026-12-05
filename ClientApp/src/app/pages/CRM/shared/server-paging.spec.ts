import { Observable, Subject, of, throwError } from 'rxjs';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { CrmPageApi, ServerPage, ServerPaging, pageOfRows, toPageRequestBody, withListView } from './server-paging';

describe('ServerPaging', () => {
  type Row = { id: string };
  const rows = (from: number, count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `s${from + i}` }));

  /** A server of `total` rows that records what it was asked for. */
  function server(total: number) {
    const asked: { pageIndex: number; pageSize: number }[] = [];
    const fetch = (pageIndex: number, pageSize: number): Observable<ServerPage<Row>> => {
      asked.push({ pageIndex, pageSize });
      const start = (pageIndex - 1) * pageSize;
      return of({ items: rows(start + 1, Math.max(0, Math.min(pageSize, total - start))), total });
    };
    return { asked, fetch };
  }

  it('shows the page the server sends and its total', () => {
    const s = server(60);
    const paging = new ServerPaging<Row>(s.fetch);
    paging.load();
    expect(s.asked).toEqual([{ pageIndex: 1, pageSize: 25 }]);
    expect(paging.items.length).toBe(25);
    expect(paging.total).toBe(60);
    expect(paging.totalPages).toBe(3);
    expect([paging.firstRow, paging.lastRow]).toEqual([1, 25]);
  });

  it('asks the server for another page, and for page 1 again when the page size changes', () => {
    const s = server(60);
    const paging = new ServerPaging<Row>(s.fetch);
    paging.load();
    paging.goToPage(3);
    expect(s.asked[1]).toEqual({ pageIndex: 3, pageSize: 25 });
    expect(paging.items.map(r => r.id)).toEqual(rows(51, 10).map(r => r.id));
    expect([paging.firstRow, paging.lastRow]).toEqual([51, 60]);
    expect(paging.isLastPage).toBeTrue();

    paging.pageSize = 50;
    paging.onPageSizeChange();
    expect(s.asked[2]).toEqual({ pageIndex: 1, pageSize: 50 });
    expect(paging.currentPage).toBe(1);
  });

  it('does not ask for a page past the end, or for the page it is on', () => {
    const s = server(10);
    const paging = new ServerPaging<Row>(s.fetch);
    paging.load();
    paging.goToPage(2);
    paging.goToPage(1);
    expect(s.asked.length).toBe(1);
  });

  it('puts records the server does not have yet at the top of page 1 only, and counts them', () => {
    const s = server(30);
    const unsent: Row[] = [{ id: 'local-1' }];
    const paging = new ServerPaging<Row>(s.fetch, () => unsent);
    paging.load();
    expect(paging.items[0].id).toBe('local-1');
    expect(paging.total).toBe(31);
    paging.goToPage(2);
    expect(paging.items.some(r => r.id === 'local-1')).toBeFalse();
  });

  it('drops the answer to an older request when a newer one was made', () => {
    const answers: Subject<ServerPage<Row>>[] = [];
    const paging = new ServerPaging<Row>(() => { const a = new Subject<ServerPage<Row>>(); answers.push(a); return a; });
    paging.load();   // e.g. typed "a"
    paging.reset();  // then "ab"
    answers[1].next({ items: [{ id: 'ab' }], total: 1 });
    answers[0].next({ items: [{ id: 'a' }], total: 1 });
    expect(paging.items.map(r => r.id)).toEqual(['ab']);
  });

  it('keeps the rows it has and says why when the server does not answer', () => {
    const s = server(5);
    let fail = false;
    const paging = new ServerPaging<Row>((i, size) => fail
      ? new Observable<ServerPage<Row>>(o => o.error(new Error('down')))
      : s.fetch(i, size));
    paging.load();
    fail = true;
    paging.reset();
    expect(paging.items.length).toBe(5);
    expect(paging.error).toBe('down');
    expect(paging.loading).toBeFalse();
  });
});

describe('pageOfRows (pages made from GetAll, for services with no GetPage)', () => {
  const rows = [
    { id: '1', subject: 'Printer down', status: 'New', priority: 'High', ownerId: 'u1', createdAt: '2026-10-01T08:00:00Z' },
    { id: '2', subject: 'Invoice wrong', status: 'Closed', priority: 'Low', ownerId: 'u2', createdAt: '2026-10-03T08:00:00Z' },
    { id: '3', subject: 'Printer jam', status: 'Working', priority: 'Medium', ownerId: 'u1', createdAt: '2026-10-02T08:00:00Z' },
  ];
  const ids = (p: ServerPage<any>) => p.items.map(r => r.id);

  it('lists newest first by default, a page at a time, with the total of every match', () => {
    const page = pageOfRows(rows, 1, 2);
    expect(ids(page)).toEqual(['2', '3']);
    expect(page.total).toBe(3);
    expect(ids(pageOfRows(rows, 2, 2))).toEqual(['1']);
  });

  it('applies the search and the filters with the server operators, by the PascalCase field names', () => {
    expect(ids(pageOfRows(rows, 1, 10, { search: 'printer' }, ['Subject']))).toEqual(['3', '1']);
    expect(ids(pageOfRows(rows, 1, 10, { filters: { Status: { value: 'Closed', op: 'ne' }, OwnerId: 'u1' } }))).toEqual(['3', '1']);
    expect(ids(pageOfRows(rows, 1, 10, { filters: { Priority: { value: 'High,Low', op: 'in' } } }))).toEqual(['2', '1']);
    expect(ids(pageOfRows(rows, 1, 10, { filters: { CreatedAt: { value: '2026-10-02T00:00:00Z', op: 'gte' } } }))).toEqual(['2', '3']);
    expect(ids(pageOfRows(rows, 1, 10, { filters: { Status: null, Priority: '' } }))).toEqual(['2', '3', '1']);
  });

  it('sorts by the field asked, either way', () => {
    expect(ids(pageOfRows(rows, 1, 10, { sort: { field: 'Subject', dir: 'asc' } }))).toEqual(['2', '1', '3']);
    expect(ids(pageOfRows(rows, 1, 10, { sort: { field: 'Subject', dir: 'desc' } }))).toEqual(['3', '1', '2']);
  });

  it('pageFromAll reads the service GetAll (/all) and pages it here', () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ status: 200, data: { items: rows } }));
    const api = new CrmPageApi({ post } as unknown as HttpClient);
    let page: ServerPage<any> | undefined;
    api.pageFromAll('Cases', 1, 10, { filters: { Status: 'New' } }, ['Subject']).subscribe(p => page = p);
    expect(post.calls.mostRecent().args[0]).toMatch(/Cases\/v1\/all$/);
    expect(ids(page!)).toEqual(['1']);
  });

  it('reads an endpoint the server does not have (a missing route) as an empty page, a real failure as a failure', () => {
    const missing = new HttpErrorResponse({ status: 404, statusText: 'Not Found', error: { title: 'Not Found', status: 404, detail: 'Not Found' } });
    const notAllowed = new HttpErrorResponse({ status: 405, statusText: 'Method Not Allowed', error: null });
    const realNotFound = new HttpErrorResponse({ status: 404, error: { title: 'NotFound', detail: 'No account a1.' } });
    const serverError = new HttpErrorResponse({ status: 500, error: null });
    const answer = (err: HttpErrorResponse) => {
      const api = new CrmPageApi({ post: () => throwError(() => err) } as unknown as HttpClient);
      const seen: { page?: ServerPage<any>; status?: number }[] = [];
      api.page('Quotes', 1, 10).subscribe({ next: p => seen.push({ page: p }), error: e => seen.push({ status: e.status }) });
      api.count('Orders').subscribe({ next: n => seen.push({ page: { items: [], total: n } }), error: e => seen.push({ status: e.status }) });
      api.pageFromAll('Cases', 1, 10, {}, []).subscribe({ next: p => seen.push({ page: p }), error: e => seen.push({ status: e.status }) });
      return seen;
    };
    for (const err of [missing, notAllowed]) {
      expect(answer(err)).toEqual([{ page: { items: [], total: 0 } }, { page: { items: [], total: 0 } }, { page: { items: [], total: 0 } }]);
    }
    expect(answer(realNotFound)).toEqual([{ status: 404 }, { status: 404 }, { status: 404 }]);
    expect(answer(serverError)).toEqual([{ status: 500 }, { status: 500 }, { status: 500 }]);
  });
});

describe('withListView', () => {
  it('adds the view\'s filters to the list\'s own', () => {
    expect(withListView({ Company: { value: 'Acme', op: 'like' }, AssignTo: null }, { IsConverted: 'false' }))
      .toEqual({ IsConverted: 'false', Company: { value: 'Acme', op: 'like' } });
  });

  it('keeps the list\'s own filter on a column both set: the server takes one filter per column', () => {
    expect(withListView({ AssignTo: 'chosen' }, { AssignTo: 'me', IsUnreadByOwner: 'true' }))
      .toEqual({ AssignTo: 'chosen', IsUnreadByOwner: 'true' });
  });

  it('reaches the server with its operator', () => {
    const body = toPageRequestBody(1, 25, { filters: withListView({}, { CreatedAt: { value: '2026-11-06T00:00:00.000Z', op: 'gte' } }) });
    expect(body['filters']).toEqual({ CreatedAt: { value: '2026-11-06T00:00:00.000Z', conOp: 2 } });
  });
});
