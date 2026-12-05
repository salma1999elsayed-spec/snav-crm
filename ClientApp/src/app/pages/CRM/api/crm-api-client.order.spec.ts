import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { getUrl } from 'src/environments/environment';
import { CrmApiClient } from './crm-api-client.service';

const OLD = '10000000-0000-4000-8000-000000000001';
const MID = '10000000-0000-4000-8000-000000000002';
const NEW = '10000000-0000-4000-8000-000000000003';

describe('CrmApiClient list order', () => {
  let api: CrmApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(CrmApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Loads the Leads list, answering with these records. */
  function listIds(items: object[]): string[] {
    let ids: string[] = [];
    api.page<any>('Leads', { first: 0, rows: 10 }).subscribe(page => ids = page.items.map((item: any) => item.id));
    // Flat, not wrapped in { data: ... } — confirmed live against the BFF.
    http.expectOne(getUrl('Leads') + 'page').flush({ items, pageInfo: { totalItems: items.length } });
    return ids;
  }

  function create(id: string): void {
    api.create('Leads', { lastName: 'Fresh' }).subscribe();
    http.expectOne(getUrl('Leads')).flush({ id });
  }

  it('lists records newest first by when they were created', () => {
    expect(listIds([
      { id: OLD, createdDate: '2026-01-01T00:00:00Z' },
      { id: NEW, createdDate: '2026-09-01T00:00:00Z' },
      { id: MID, createdDate: '2026-05-01T00:00:00Z' },
    ])).toEqual([NEW, MID, OLD]);
  });

  it('keeps the server order for records that do not say when they were created', () => {
    expect(listIds([{ id: OLD }, { id: MID }])).toEqual([OLD, MID]);
  });

  it('lists a record just created where the server dates it, with nothing remembered on the device', () => {
    create(NEW);
    expect(listIds([
      { id: OLD, createdDate: '2026-01-01T00:00:00Z' },
      { id: NEW, createdDate: '2026-09-01T00:00:00Z' },
    ])).toEqual([NEW, OLD]);
    // A record the server does not date keeps the server's place, even one created a moment ago.
    expect(listIds([{ id: OLD }, { id: NEW }])).toEqual([OLD, NEW]);
  });
});
