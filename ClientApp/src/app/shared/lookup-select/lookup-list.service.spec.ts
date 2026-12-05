import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { LookupListService } from './lookup-list.service';
import { forgetMissingEndpoints } from '../missing-endpoint';
import { LookupSelectComponent } from './lookup-select.component';
import { LookupSelectModule } from './lookup-select.module';

describe('LookupListService', () => {
  let service: LookupListService;
  let http: HttpTestingController;
  const page = (items: unknown[]) => ({ status: 200, data: { items } });

  beforeEach(() => {
    sessionStorage.clear();
    forgetMissingEndpoints();
    TestBed.configureTestingModule({
      imports: [LookupSelectModule],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LookupListService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  const labels = (entity: string, module: string, rows: unknown[]): string[] => {
    let items: any[] = [];
    service.getLookupLists<any>(entity, false, module, 'v1').subscribe(res => items = res.data.items);
    http.expectOne(r => r.url.endsWith(`${entity}/v1/all`)).flush(page(rows));
    return items.map(i => i.text);
  };

  it('shows a contact by its full name, not its description or code', () => {
    expect(labels('Contacts', 'CRM', [
      { id: 'c1', fullName: 'Omar Saleh', description: 'BusinessPartnerContacts', code: 'CON-000001' },
      { id: 'c2', firstName: 'Mary', lastName: 'Buyer', fullName: '', code: 'CON-000002' },
    ])).toEqual(['Omar Saleh', 'Mary Buyer']);
  });

  it('tells a contact with no name apart by what it does have, never a blank row', () => {
    expect(labels('Contacts', 'CRM', [
      { id: 'c1', email: 'mary@veynor.example', code: 'CON-000001' },
      { id: 'c2', fullName: ' ', mobile: '0100', code: 'CON-000002' },
      { id: 'c3', code: 'CON-000003' },
      { id: 'c4c4c4c4-c4c4-44c4-84c4-c4c4c4c4c4c4' },
    ])).toEqual(['(No name) mary@veynor.example', '(No name) 0100', '(No name) CON-000003', '(No name) c4c4c4c4']);
  });

  it('shows a workspace user (Users/v1/all) by name, else by e-mail', () => {
    expect(labels('Users', 'CRM', [
      { id: 'u1', name: 'Mona Adel', email: 'mona@example.com', isActive: true },
      { id: 'u2', name: '', email: 'omar@example.com', isActive: true },
    ])).toEqual(['Mona Adel', '(No name) omar@example.com']);
  });

  it('reads users and currencies from the server: no built-in placeholder rows', () => {
    let users: any[] = [];
    service.getLookupLists<any>('Users', false, 'CRM', 'v1').subscribe(res => users = res.data.items);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('CRM/Users/v1/all')).flush({ items: [{ id: 'u1', name: 'Mona Adel' }] });
    expect(users.map(u => [u.id, u.text])).toEqual([['u1', 'Mona Adel']]);
    let currencies: any[] = [];
    service.getLookupLists<any>('Currencies', false, 'CRM', 'v1').subscribe(res => currencies = res.data.items);
    http.expectOne(r => r.url.endsWith('CRM/Currencies/v1/all')).flush([{ id: 'c1', code: 'SAR', name: 'Saudi Riyal' }]);
    expect(currencies.map(c => c.id)).toEqual(['c1']);
  });

  it('gives an empty list, quietly and once, for a lookup this backend does not serve (404)', () => {
    const warn = spyOn(console, 'warn');
    let items: any;
    service.getLookupLists<any>('Retired', false, 'CRM', 'v1').subscribe(res => items = res.data.items);
    http.expectOne(r => r.url.endsWith('CRM/Retired/v1/all')).flush({ title: 'Not Found', status: 404 }, { status: 404, statusText: 'Not Found' });
    expect(items).toEqual([]);
    expect(warn).not.toHaveBeenCalled();

    items = undefined;
    service.getLookupLists<any>('Retired', false, 'CRM', 'v1').subscribe(res => items = res.data.items);
    http.expectNone(r => r.url.endsWith('CRM/Retired/v1/all'));
    expect(items).toEqual([]);

    // Another failure still says so, and is asked again next time.
    service.getLookupLists<any>('Department', false, 'CRM', 'v1').subscribe(res => items = res.data.items);
    http.expectOne(r => r.url.endsWith('Department/v1/all')).flush('boom', { status: 500, statusText: 'Server Error' });
    expect(items).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    service.getLookupLists<any>('Department', false, 'CRM', 'v1').subscribe();
    http.expectOne(r => r.url.endsWith('Department/v1/all')).flush(page([]));
  });

  it('leaves the other lists as they were', () => {
    expect(labels('Department', 'CRM', [{ id: 'd1', name: 'Sales' }])).toEqual(['Sales']);
    expect(labels('LeadStates', 'CRM', [{ id: 's1', description: 'Open', code: 'LS-1' }])).toEqual(['Open']);
  });

  it('gives the contact picker its name, for a saved meeting too', () => {
    const fixture = TestBed.createComponent(LookupSelectComponent);
    Object.assign(fixture.componentInstance, { entity: 'Contacts', module: 'CRM', version: 'v1' });
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('Contacts/v1/all'))
      .flush(page([{ id: 'c1', fullName: 'Omar Saleh', description: 'BusinessPartnerContacts' }]));
    fixture.componentInstance.writeValue('c1');
    expect(fixture.componentInstance.getOptionName()).toBe('Omar Saleh');
  });
});
