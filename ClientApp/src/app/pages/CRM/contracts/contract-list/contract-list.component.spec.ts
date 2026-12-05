import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { provideAllPermissions } from '../../permission/permission.testing';

import { Contract } from '../contract.models';
import { ContractService, fromServer, withStatus } from '../contract.service';
import { toLocalDateString } from '../../shared/local-date.util';
import { PermissionService } from '../../permission/permission.service';
import { ServerPage, ServerPageQuery } from '../../shared/server-paging';
import { ContractListComponent } from './contract-list.component';
import { ContractDetailComponent } from '../contract-detail/contract-detail.component';
import { rememberUserNames } from '../../shared/user-display.util';
import { ActivityAccessService } from '../../shared/activity-access.service';

const contract = (over: Partial<Contract>): Contract => ({
  id: 'ctr-1', contractNumber: 'CTR-0001', accountId: 'a1', accountName: 'Acme', opportunityId: '', opportunityName: '',
  status: 'Draft', startDate: '2030-01-01', termMonths: 12, endDate: '2030-12-31', contractValue: 1000,
  renewalTerms: '', description: '', owner: 'Me', activatedDate: null, history: [{ date: '2030-01-01T00:00:00Z', action: 'Created' }],
  createdDate: '2030-01-01T00:00:00Z', lastModifiedDate: '2030-01-01T00:00:00Z', displayStatus: 'Draft', daysToEnd: 300,
  ...over,
});

const CONTRACTS: Contract[] = [
  contract({ id: 'c1', contractNumber: 'CTR-1', status: 'Draft', displayStatus: 'Draft' }),
  contract({ id: 'c2', contractNumber: 'CTR-2', status: 'Activated', displayStatus: 'Activated', daysToEnd: 12 }),
  contract({ id: 'c3', contractNumber: 'CTR-3', status: 'Activated', displayStatus: 'Activated', daysToEnd: 200, accountId: 'a2', accountName: 'Globex' }),
  contract({ id: 'c4', contractNumber: 'CTR-4', status: 'Activated', displayStatus: 'Expired', daysToEnd: -3 }),
];

/** A day relative to today, as the server sends a contract's dates. */
const day = (offset: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return toLocalDateString(d); };

/** The same four contracts as the server sends them: c2 ends within the warning days, c4 has ended. */
const SERVER_ROWS = [
  { id: 'c1', contractNumber: 'CTR-1', accountId: 'a1', accountName: 'Acme', status: 'Draft', startDate: day(-30), endDate: day(300) },
  { id: 'c2', contractNumber: 'CTR-2', accountId: 'a1', accountName: 'Acme', status: 'Activated', startDate: day(-30), endDate: day(12) },
  { id: 'c3', contractNumber: 'CTR-3', accountId: 'a2', accountName: 'Globex', status: 'Activated', startDate: day(-30), endDate: day(200) },
  { id: 'c4', contractNumber: 'CTR-4', accountId: 'a1', accountName: 'Acme', status: 'Activated', startDate: day(-400), endDate: day(-3) },
];

/** A filter's value, whichever way it was written. */
const valueOf = (filter: any): string => (filter && typeof filter === 'object' ? filter.value : filter) ?? '';

/**
 * Contracts/page as GetPageContracts answers it: the account (any case of its id), the status with Activated and Expired
 * worked out from the end date, the period the term overlaps, the end date and the search.
 */
function contractsMatching(query: ServerPageQuery = {}): Contract[] {
  const filters = query.filters ?? {};
  const account = valueOf(filters['AccountId']).toLowerCase();
  const status = valueOf(filters['Status']);
  const [from, to, endsBy] = [valueOf(filters['From']), valueOf(filters['To']), valueOf(filters['EndDate'])];
  const search = (query.search ?? '').trim().toLowerCase();
  const today = day(0);
  return SERVER_ROWS
    .filter(r => !account || account === r.accountId.toLowerCase())
    .filter(r => !status
      || (status === 'Expired' ? r.status === 'Activated' && r.endDate < today
        : status === 'Activated' ? r.status === 'Activated' && r.endDate >= today : r.status === status))
    .filter(r => !from || (r.startDate <= to && r.endDate >= from))
    .filter(r => !endsBy || r.endDate <= endsBy)
    .filter(r => !search || [r.contractNumber, r.accountName].some(v => v.toLowerCase().includes(search)))
    .map(r => withStatus(fromServer({ ...r }, r.accountName)));
}

function setup<T>(component: new (...args: any[]) => T, query: Record<string, string>, params: Record<string, string>, granted: (key: string) => boolean,
  read: (query: ServerPageQuery) => Observable<ServerPage<Contract>> = q => { const items = contractsMatching(q); return of({ items, total: items.length }); }) {
  // The address's query, which the list follows while it stays open.
  const query$ = new BehaviorSubject(convertToParamMap(query));
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
      provideAllPermissions(),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) }, queryParamMap: query$, paramMap: of(convertToParamMap(params)) } },
    ],
  });
  const service = TestBed.inject(ContractService);
  const page = spyOn(service, 'page').and.callFake((_index, _size, q = {}) => read(q));
  const count = spyOn(service, 'count').and.callFake((q = {}) => of(contractsMatching(q).length));
  spyOn(service, 'getById').and.callFake((id: string) => of(CONTRACTS.find(c => c.id === id) ?? null));
  spyOn(TestBed.inject(PermissionService), 'hasPermission').and.callFake(async (key: string) => granted(key));
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, service, query$, page, count };
}

describe('ContractListComponent', () => {
  const all = () => true;

  it('asks the server for the page, with the status, account, period and search as its filters', async () => {
    const { fixture, component, page } = setup(ContractListComponent, { account: 'a2', status: 'Draft' }, {}, all);
    await fixture.whenStable();
    component.searchTerm = 'acme';
    component.dateRange = [new Date(2030, 0, 15), new Date(2030, 2, 1)];
    component.paging.pageSize = 10;
    component.applyFilters();
    expect(page.calls.mostRecent().args).toEqual([1, 10, {
      search: 'acme', sort: null,
      filters: { Status: 'Draft', AccountId: 'a2', From: '2030-01-15', To: '2030-03-01' },
    }]);
  });

  it('asks for the one day picked when only the start of a period is, and no period when none is', async () => {
    const { fixture, component, page } = setup(ContractListComponent, {}, {}, all);
    await fixture.whenStable();
    expect(page.calls.mostRecent().args[2]!.filters).toEqual({ AccountId: null, From: null, To: null });
    component.dateRange = [new Date(2030, 0, 15), null];
    component.applyFilters();
    expect(page.calls.mostRecent().args[2]!.filters).toEqual(jasmine.objectContaining({ From: '2030-01-15', To: '2030-01-15' }));
  });

  it('asks for Expiring Soon as Activated ending within the warning days', async () => {
    const { fixture, component, page } = setup(ContractListComponent, {}, {}, all);
    await fixture.whenStable();
    component.setStatusFilter('Expiring Soon');
    expect(page.calls.mostRecent().args[2]!.filters).toEqual(jasmine.objectContaining({
      Status: 'Activated', EndDate: { value: day(30), op: 'lte' },
    }));
  });

  it('sorts on the server by a clicked column, and says so in the header', async () => {
    const { fixture, component, page } = setup(ContractListComponent, {}, {}, all);
    await fixture.whenStable();
    fixture.detectChanges();
    const page$ = fixture.nativeElement as HTMLElement;
    expect(page$.querySelector('.record-count')!.textContent).toContain('Sorted by newest');
    const endDate = Array.from(page$.querySelectorAll('th')).find(th => th.textContent!.trim() === 'End Date') as HTMLElement;
    endDate.click();
    expect(page.calls.mostRecent().args[2]!.sort).toEqual({ field: 'EndDate', dir: 'asc' });
    fixture.detectChanges();
    expect(page$.querySelector('.record-count')!.textContent).toContain('Sorted by End Date, ascending');
    expect(endDate.getAttribute('aria-sort')).toBe('ascending');
    expect(Array.from(page$.querySelectorAll('th.crm-sort')).map(th => th.textContent!.trim()))
      .toEqual(['Contract Number', 'Start Date', 'End Date', 'Contract Value']);
  });

  it('reads the page the paginator asks for, as many rows as the server counted', async () => {
    const { fixture, component, page } = setup(ContractListComponent, {}, {}, all, () => of({ items: CONTRACTS.slice(0, 2), total: 60 }));
    await fixture.whenStable();
    expect(component.paging.total).toBe(60);
    expect(component.paging.items.length).toBe(2);
    component.paging.goToPage(2);
    expect(page.calls.mostRecent().args.slice(0, 2)).toEqual([2, 25]);
  });

  it('asks the server again once typing pauses, not on every key', fakeAsync(() => {
    const { fixture, component, page } = setup(ContractListComponent, {}, {}, all);
    flushMicrotasks();
    page.calls.reset();
    const input = fixture.nativeElement.querySelector('.search-list input') as HTMLInputElement;
    ['a', 'ac', 'acme'].forEach(text => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      tick(100);
    });
    expect(page).not.toHaveBeenCalled();
    tick(300);
    expect(page).toHaveBeenCalledTimes(1);
    expect(page.calls.mostRecent().args[2]!.search).toBe('acme');
  }));

  it('clears search, account, dates and status at once', async () => {
    const { fixture, component } = setup(ContractListComponent, { account: 'a2', status: 'Activated' }, {}, all);
    await fixture.whenStable();
    component.searchTerm = 'x';
    component.dateRange = [new Date(2030, 0, 1), null];
    expect(component.hasFilters).toBeTrue();
    component.clearFilters();
    expect(component.hasFilters).toBeFalse();
    expect(component.filtered.length).toBe(4);
  });

  it('lists every account\'s contracts, with a Status filter that counts each status, Expiring Soon included', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, all);
    await fixture.whenStable();
    expect(component.filtered.length).toBe(4);
    expect(component.statusOptions.map(o => o.label))
      .toEqual(['All Statuses', 'Draft', 'In Approval Process', 'Activated', 'Expiring Soon', 'Expired', 'Terminated']);
    expect(component.statusOptions.map(o => o.count)).toEqual([4, 1, 0, 2, 1, 1, 0]);
    expect(component.statusOptions.find(o => o.value === 'Expiring Soon')?.warn).toBeTrue();
    expect(component.counts['Expiring Soon']).toBe(1);
    component.setStatusFilter('Expiring Soon');
    expect(component.filtered.map(c => c.id)).toEqual(['c2']);
    component.setStatusFilter('Expired');
    expect(component.filtered.map(c => c.id)).toEqual(['c4']);
  });

  it('opens on the account and tab in the address, and links each contract to its own page', async () => {
    const { fixture, component } = setup(ContractListComponent, { account: 'a2', status: 'Activated' }, {}, all);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.filtered.map(c => c.id)).toEqual(['c3']);
    const link = fixture.nativeElement.querySelector('tbody a.ct-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/crm/leads/contracts/c3');
  });

  it('opens New Contract for the account it came from, only for users who may add', async () => {
    const { fixture, component } = setup(ContractListComponent, { account: 'a1', new: '1' }, {}, all);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.contractForm?.visible).toBeTrue();
    expect(component.contractForm?.form.accountId).toBe('a1');
  });

  it('offers Delete on a Draft only to its owner or an administrator, as the server allows', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    const access = TestBed.inject(ActivityAccessService);
    const someoneElses = { ...CONTRACTS[0], ownerId: '00000000-0000-4000-8000-0000000000b2' };
    access.isAdmin = false;
    expect(component.canDelete(someoneElses)).toBeFalse();
    expect(component.deleteHint(someoneElses)).toBe('Only the contract owner or an administrator can delete it');
    expect(component.canDelete({ ...CONTRACTS[0], ownerId: undefined })).withContext('owner unknown to the server').toBeTrue();
    access.isAdmin = true;
    expect(component.canDelete(someoneElses)).toBeTrue();
  });

  it('is read only without Add, Update and Delete: no New, no actions', async () => {
    const { fixture, component } = setup(ContractListComponent, { new: '1' }, {}, key => key === 'CRM.Contracts.Get');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.readOnly).toBeTrue();
    expect(component.contractForm?.visible).toBeFalse();
    expect(fixture.nativeElement.textContent).not.toContain('New Contract');
    expect(component.nextStatuses(CONTRACTS[0])).toEqual([]);
    expect(component.canEdit(CONTRACTS[0])).toBeFalse();
    expect(component.canDelete(CONTRACTS[0])).toBeFalse();
  });
});

describe('ContractListComponent — the CRM list look', () => {
  it('has the Leads / Contacts / Accounts header, toolbar and table, with a pill per status', async () => {
    const { fixture } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.page-header .page-icon.contracts-icon')).toBeTruthy();
    expect(page.querySelector('.page-header h1')!.textContent).toContain('Contracts');
    const toolbar = page.querySelector('.toolbar') as HTMLElement;
    expect(toolbar.querySelector('.search-list input')).toBeTruthy();
    expect(toolbar.querySelector('.ct-filter-account')).toBeTruthy();
    expect(toolbar.querySelector('.ct-filter-status')).toBeTruthy();
    expect(toolbar.querySelector('.ct-filter-dates')).toBeTruthy();
    expect(toolbar.querySelector('.btn-primary')!.textContent!.trim()).toBe('New');
    expect(page.querySelector('table.sf-table')).toBeTruthy();

    const pill = page.querySelector('.ct-status-pill.ct-status-draft') as HTMLElement;
    expect(getComputedStyle(pill).borderRadius).toBe('12px');
    const firstIndex = page.querySelector('tbody tr td.ct-col-index') as HTMLElement;
    expect(firstIndex.textContent!.trim()).toBe('1');
  });
});

describe('ContractListComponent — table and server', () => {
  it('gives every row one actions menu: View Details, Edit, Delete and the status changes, disabled with the reason when not possible', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    fixture.detectChanges();
    const rows = Array.from(fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>);
    // One button per row, as on Contacts: no separate View / Edit / Delete icons beside it.
    expect(rows.every(r => r.querySelectorAll('.ct-actions button').length === 1)).toBeTrue();
    const draft = rows.find(r => r.textContent!.includes('CTR-1'))!;
    expect(draft.querySelector('.ct-actions button')!.getAttribute('aria-label')).toBe('Actions for CTR-1');
    expect(draft.querySelector('.ct-status-pill')!.textContent!.trim()).toBe('Draft');

    const menu = (id: string) => component.rowMenuFor(component.contracts.find(c => c.id === id)!);
    const labels = (items: any[]) => items.filter(i => !i.separator).map(i => i.label);
    // As on every CRM table: View Details, Edit, the status steps (Change Status), Delete last.
    expect(labels(menu('c1'))).toEqual(['View Details', 'Edit', 'Submit for Approval', 'Activate', 'Delete']);
    const item = (id: string, label: string) => menu(id).find(i => i.label === label)!;
    expect([item('c1', 'Edit').disabled, item('c1', 'Delete').disabled]).toEqual([false, false]);
    expect(item('c2', 'Edit').disabled).toBeTrue();
    expect(item('c2', 'Edit').title).toContain('cannot be edited');
    expect(item('c2', 'Delete').disabled).toBeTrue();
    expect(item('c2', 'Delete').title).toContain('Only a Draft');

    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    menu('c1')[0].command!({} as any);
    expect(navigate).toHaveBeenCalledWith(['/crm/leads/contracts', 'c1']);
  });

  it('asks before deleting a contract, and deletes it only on confirm', async () => {
    const { fixture, component, service } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    const remove = spyOn(service, 'delete').and.returnValue(of(null));
    const del = component.rowMenuFor(component.contracts.find(c => c.id === 'c1')!).find(i => i.label === 'Delete')!;
    del.command!({} as any);
    fixture.detectChanges();
    expect(remove).not.toHaveBeenCalled();
    expect(component.showDeleteConfirm).toBeTrue();
    expect(document.body.textContent).toContain('Are you sure you want to delete Contract CTR-1?');
    component.remove(component.contractToDelete!);
    expect(remove).toHaveBeenCalledOnceWith('c1');
    expect(component.showDeleteConfirm).toBeFalse();
  });

  it('gives the server\'s reason when the contracts cannot be read, and never says there are none', async () => {
    const failing = () => throwError(() => new HttpErrorResponse({ status: 503, error: { title: 'The CRM database is down.' } }));
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true, failing);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.paging.error).toBe('The CRM database is down.');
    expect(fixture.nativeElement.querySelector('.ct-load-error')?.textContent).toContain('The CRM database is down.');
    expect(fixture.nativeElement.textContent).not.toContain('No contracts yet');
  });

  it('says the Contracts route is missing only for a real 404 or 405, and can try again', async () => {
    let answer: Observable<ServerPage<Contract>> = throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true, () => answer);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.paging.error).toBe('Contracts are not available yet: the API gateway has no Contracts route.');

    answer = of({ items: CONTRACTS, total: 4 });
    (fixture.nativeElement.querySelector('.ct-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.paging.error).toBe('');
    expect(fixture.nativeElement.querySelector('.ct-load-error')).toBeNull();
  });

  it('tells no contracts yet from no match', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true, () => of({ items: [], total: 0 }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No contracts yet');
    component.setStatusFilter('Draft');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No contracts match these filters.');
  });

  it('counts each status on the server, for the account shown', async () => {
    const { fixture, component, count } = setup(ContractListComponent, { account: 'a1' }, {}, () => true);
    await fixture.whenStable();
    expect(count.calls.allArgs().map(([q]) => q!.filters)).toContain(jasmine.objectContaining({ Status: 'Draft', AccountId: 'a1' }));
    expect(component.statusOptions.map(o => o.count)).toEqual([3, 1, 0, 1, 1, 1, 0]);

    count.calls.reset();
    component.setStatusFilter('Draft');
    expect(count).not.toHaveBeenCalled();
    component.setAccountFilter('a2');
    expect(component.statusOptions.map(o => o.count)).toEqual([1, 0, 0, 1, 0, 0, 0]);
  });

  it('shows no number for a status the server could not count, never a 0', async () => {
    const { fixture, component, service } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    (service.count as jasmine.Spy).and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    component.reload();
    expect(component.statusOptions.map(o => o.count)).toEqual(Array(7).fill(null));
  });

  it('reads the page and the counts again after a status change, whichever way it went', async () => {
    const { fixture, component, service, page, count } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    const change = spyOn(service, 'changeStatus').and.returnValue(of({ ...CONTRACTS[0], status: 'In Approval Process' }));
    page.calls.reset();
    count.calls.reset();
    component.changeStatus(component.contracts[0], 'In Approval Process');
    expect(change).toHaveBeenCalledOnceWith(component.contracts[0].id, 'In Approval Process');
    expect(page).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalled();
    expect(component.busyId).toBeNull();

    change.and.returnValue(throwError(() => new Error('A contract in "Activated" can only move to "Terminated".')));
    page.calls.reset();
    component.changeStatus(component.contracts[0], 'In Approval Process');
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('reads the list again after a save, from page 1 for a new contract', async () => {
    const { fixture, component, page, count } = setup(ContractListComponent, {}, {}, () => true, () => of({ items: CONTRACTS, total: 60 }));
    await fixture.whenStable();
    component.paging.goToPage(2);
    page.calls.reset();
    count.calls.reset();
    component.onSaved({ contract: CONTRACTS[0], created: false });
    expect(page.calls.mostRecent().args[0]).toBe(2);
    expect(count).toHaveBeenCalled();
    component.onSaved({ contract: CONTRACTS[0], created: true });
    expect(page.calls.mostRecent().args[0]).toBe(1);
  });

  it('reads the list again after a delete, from page 1', async () => {
    const { fixture, component, service, page } = setup(ContractListComponent, {}, {}, () => true, () => of({ items: CONTRACTS, total: 60 }));
    await fixture.whenStable();
    spyOn(service, 'delete').and.returnValue(of(null));
    component.paging.goToPage(2);
    component.remove(CONTRACTS[0]);
    expect(page.calls.mostRecent().args[0]).toBe(1);
  });

  it('follows the address: an account\'s View All scopes the list, Contracts from the menu shows every contract again', async () => {
    const { fixture, component, query$ } = setup(ContractListComponent, { account: 'a2' }, {}, () => true);
    await fixture.whenStable();
    expect(component.accountFilter).toBe('a2');
    expect(component.accountFilterName).toBe('Globex');
    expect(component.filtered.map(c => c.id)).toEqual(['c3']);

    // The same page, opened from the menu: no account in the address.
    query$.next(convertToParamMap({}));
    expect(component.accountFilter).toBe('');
    expect(component.filtered.length).toBe(4);

    query$.next(convertToParamMap({ account: 'a1', status: 'Activated' }));
    expect(component.filtered.map(c => c.id)).toEqual(['c2']);
  });

  it('shows each contract\'s owner by name, once the users\' names are in', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    fixture.detectChanges();
    const headers = Array.from(fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLElement>).map(th => th.textContent!.trim());
    expect(headers).toContain('Contract Owner');
    const owner = '33333333-3333-4333-8333-333333333333';
    const c = { ...component.contracts[0], owner: 'User 33333333', ownerId: owner };
    expect(component.ownerName(c)).toBe('User 33333333');
    rememberUserNames([{ id: owner, name: 'Mona Adel' }]);
    expect(component.ownerName(c)).toBe('Mona Adel');
    expect(component.ownerName({ ...c, ownerId: undefined, owner: 'Me' })).toBe('Me');
  });

  it('finds the account\'s contracts whatever the case of the id in the address', async () => {
    const { fixture, component } = setup(ContractListComponent, { account: 'A2' }, {}, () => true);
    await fixture.whenStable();
    expect(component.filtered.map(c => c.id)).toEqual(['c3']);
    expect(component.accountFilterName).toBe('Globex');
  });

  it('keeps the account picked in the dropdown in the address', async () => {
    const { fixture, component } = setup(ContractListComponent, {}, {}, () => true);
    await fixture.whenStable();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.setAccountFilter('a2');
    expect(component.filtered.map(c => c.id)).toEqual(['c3']);
    expect(navigate.calls.mostRecent().args[1]!.queryParams).toEqual({ account: 'a2' });
    component.setAccountFilter(null);
    expect(navigate.calls.mostRecent().args[1]!.queryParams).toEqual({ account: null });
    expect(component.filtered.length).toBe(4);
  });

  it('opened from an account, shows its contracts and the way back to all of them', async () => {
    const { fixture, component } = setup(ContractListComponent, { account: 'a2' }, {}, () => true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.filtered.map(c => c.id)).toEqual(['c3']);
    const banner = fixture.nativeElement.querySelector('.ct-context') as HTMLElement;
    expect(banner).not.toBeNull();
    (banner.querySelector('button') as HTMLButtonElement).click();
    expect(component.filtered.length).toBe(4);
  });
});

describe('ContractDetailComponent', () => {
  it('shows the contract with what can be done with it next', async () => {
    const { fixture, component } = setup(ContractDetailComponent, {}, { id: 'c2' }, () => true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.contract?.contractNumber).toBe('CTR-2');
    expect(component.expiringSoon).toBeTrue();
    expect(component.nextStatuses).toEqual(['Terminated']);
    expect(fixture.nativeElement.textContent).toContain('CTR-2');
  });

  it('offers no change without Update or Delete, and says when the contract is gone', async () => {
    const { fixture, component } = setup(ContractDetailComponent, {}, { id: 'c1' }, () => false);
    await fixture.whenStable();
    expect(component.canEdit).toBeFalse();
    expect(component.canDelete).toBeFalse();
    expect(component.nextStatuses).toEqual([]);

    const missing = setup;
    TestBed.resetTestingModule();
    const other = missing(ContractDetailComponent, {}, { id: 'nope' }, () => true);
    await other.fixture.whenStable();
    other.fixture.detectChanges();
    expect(other.component.notFound).toBeTrue();
    expect(other.fixture.nativeElement.textContent).toContain('Contract not found');
  });
});
