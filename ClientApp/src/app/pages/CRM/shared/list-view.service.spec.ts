import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ListViewService, SavedListView, listViewFromServer } from './list-view.service';

const MINE = '00000000-0000-4000-8000-0000000003a1';
const SHARED = '00000000-0000-4000-8000-0000000003a2';

describe('ListViewService', () => {
  let service: ListViewService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ListViewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const envelope = (data: unknown) => ({ status: 200, title: null, errors: null, data });
  const view = (over: Partial<SavedListView> = {}): SavedListView => ({
    id: MINE, name: 'Hot leads', entityType: 'lead', visibility: 'OnlyMe', filters: { filterStatus: 'Working' }, columns: [], sort: null, isMine: true, ...over,
  });

  it("reads a record type's views from the server, the caller's own first, with the filters they keep", () => {
    let views: SavedListView[] = [];
    service.forType('lead').subscribe(v => views = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('ListViews/v1/GetAll'));
    expect(req.request.body).toEqual({ entityType: 'lead' });
    req.flush(envelope({ items: [
      { id: SHARED, name: 'A team view', entityType: 'lead', visibility: 'AllUsers', filtersJson: '{"filterOwner":"Sara"}', isMine: false },
      { id: MINE, name: 'Hot leads', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{"filterStatus":"Working"}', isMine: true },
    ] }));
    expect(views).toEqual([view(), view({ id: SHARED, name: 'A team view', visibility: 'AllUsers', filters: { filterOwner: 'Sara' }, isMine: false })]);
  });

  it('reads a view whose filters cannot be read as one with none, and another user\'s as shared when the answer leaves IsMine out', () => {
    expect(listViewFromServer({ id: MINE, name: 'Broken', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{not json' }).filters).toEqual({});
    expect(listViewFromServer({ id: SHARED, name: 'Team', entityType: 'lead', visibility: 'AllUsers', ownerId: 'someone-else' }).isMine).toBeFalse();
  });

  it('creates a view with its filters as FiltersJson, and shows what the server answered', () => {
    let saved: SavedListView | undefined;
    service.create('lead', ' Hot leads ', 'OnlyMe', { filterStatus: 'Working' }).subscribe(v => saved = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('ListViews/v1/'));
    expect(req.request.body).toEqual({
      name: 'Hot leads', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{"filterStatus":"Working"}',
      columns: [], sortField: '', sortDirection: null,
    });
    req.flush(envelope({ id: MINE, name: 'Hot leads', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{"filterStatus":"Working"}', isMine: true }));
    expect(saved).toEqual(view());
  });

  it('sends the columns in order and the sort with a new view, and reads them back', () => {
    let saved: SavedListView | undefined;
    service.create('lead', 'Hot leads', 'OnlyMe', {}, { columns: ['company', 'name'], sort: { field: 'company', direction: 'desc' } })
      .subscribe(v => saved = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('ListViews/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({ columns: ['company', 'name'], sortField: 'company', sortDirection: 'desc' }));
    req.flush(envelope({ id: MINE, name: 'Hot leads', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{}', isMine: true,
      columns: ['company', 'name'], sortField: 'company', sortDirection: 'desc' }));
    expect(saved?.columns).toEqual(['company', 'name']);
    expect(saved?.sort).toEqual({ field: 'company', direction: 'desc' });
  });

  it('reads a view saved before views kept columns as the page defaults', () => {
    const old = listViewFromServer({ id: MINE, name: 'Old', entityType: 'lead', visibility: 'OnlyMe', filtersJson: '{}' });
    expect(old.columns).toEqual([]);
    expect(old.sort).toBeNull();
    expect(listViewFromServer({ id: MINE, columns: ['a', 3, ''], sortField: 'a', sortDirection: 'up' }).columns).toEqual(['a']);
    expect(listViewFromServer({ id: MINE, sortField: 'a', sortDirection: 'up' }).sort).toEqual({ field: 'a', direction: 'asc' });
  });

  it("reads and pins the caller's default view of a record type", () => {
    let key: string | null | undefined;
    service.defaultView('lead').subscribe(k => key = k);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('ListViews/v1/default/lead')).flush({ entityType: 'lead', viewKey: 'builtin:all' });
    expect(key).toBe('builtin:all');

    service.setDefaultView('lead', MINE).subscribe(k => key = k);
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('ListViews/v1/default'));
    expect(put.request.body).toEqual({ entityType: 'lead', viewKey: MINE });
    put.flush({ entityType: 'lead', viewKey: MINE });
    expect(key).toBe(MINE);

    service.setDefaultView('lead', null).subscribe(k => key = k);
    http.expectOne(r => r.method === 'PUT' && r.url.endsWith('ListViews/v1/default')).flush({ entityType: 'lead', viewKey: null });
    expect(key).toBeNull();
  });

  it('sends the name, sharing, filters, columns and sort on every update, since the server replaces them', () => {
    let saved: SavedListView | undefined;
    service.update(view(), { visibility: 'AllUsers' }).subscribe(v => saved = v);
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('ListViews/v1/'));
    expect(req.request.body).toEqual({
      id: MINE, name: 'Hot leads', visibility: 'AllUsers', filtersJson: '{"filterStatus":"Working"}',
      columns: [], sortField: '', sortDirection: null,
    });
    req.flush(envelope({ ...req.request.body, entityType: 'lead', isMine: true }));
    expect(saved?.visibility).toBe('AllUsers');
  });

  it('fails with the server\'s reason when it refuses a change', () => {
    let reason: any;
    service.delete(SHARED).subscribe({ error: e => reason = e });
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`ListViews/v1/${SHARED}`))
      .flush({ status: 403, title: 'Forbidden', errors: { ListView: ['Only the owner of a list view can delete it.'] }, data: null });
    expect(reason.error.errors.ListView).toEqual(['Only the owner of a list view can delete it.']);
  });
});
