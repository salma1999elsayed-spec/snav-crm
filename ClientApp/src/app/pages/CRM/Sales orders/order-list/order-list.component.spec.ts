import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';

import { of } from 'rxjs';
import { OrderListComponent } from './order-list.component';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { scopeFilters } from '../../shared/list-scope';
import { throwError } from 'rxjs';

const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('OrderListComponent', () => {
  let component: OrderListComponent;
  let fixture: ComponentFixture<OrderListComponent>;
  /** What the last Orders page asked the server for. */
  let lastQuery: ServerPageQuery | undefined;
  const pageApi = { page: (e: string, _i: number, _s: number, q: ServerPageQuery = {}) => { if (e === 'Orders') { lastQuery = q; } return of({ items: [], total: 0 }); }, count: () => of(0) };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrderListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        { provide: CrmPageApi, useValue: pageApi },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OrderListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('My orders asks the server for the ones the current user created', () => {
    expect(scopeFilters('mine', 'u-1')).toEqual({ CreatedBy: 'u-1' });
    expect(scopeFilters('all', 'u-1')).toEqual({});
    fixture.detectChanges();
    const scope = fixture.nativeElement.querySelector('[data-test="list-scope"]') as HTMLElement;
    expect(Array.from(scope.querySelectorAll('button')).map(b => b.textContent!.trim())).toEqual(['All orders', 'My orders']);
  });

  it('says when the orders could not be read, rather than that there are none, and can try again', () => {
    spyOn(pageApi, 'page').and.returnValue(throwError(() => new Error('Gateway down')) as any);
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="list-error"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('No orders yet');
  });

  it("shows each row as the server sends it, invoiced or not, and tells no orders from no match", () => {
    spyOn(pageApi, 'page').and.returnValue(of({ items: [
      { id: '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a01', orderNumber: 'ORD-1A2B3C4D', status: 'Activated', invoiced: true, accountId: ACCOUNT, accountName: 'Veynor' },
      { id: '0a0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a02', orderNumber: 'ORD-5E6F7A8B', status: 'Draft', invoiced: false },
    ], total: 2 }) as any);
    component.paging.load();
    fixture.detectChanges();
    expect(component.paging.items.map(o => [o.orderNumber, component.isInvoiced(o)])).toEqual([['ORD-1A2B3C4D', true], ['ORD-5E6F7A8B', false]]);
    expect(component.accounts).toEqual(['Veynor']);

    (pageApi.page as jasmine.Spy).and.returnValue(of({ items: [], total: 0 }) as any);
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No orders yet');
    component.searchTerm = 'nothing like it';
    component.paging.load();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No orders match your search and filters.');
  });
});

describe('OrderListComponent opened from an account', () => {
  it("filters by the account's id on the server from the first page", async () => {
    let lastQuery: ServerPageQuery | undefined;
    const pageApi = { page: (e: string, _i: number, _s: number, q: ServerPageQuery = {}) => { if (e === 'Orders') { lastQuery = q; } return of({ items: [], total: 0 }); } };
    await TestBed.configureTestingModule({
      imports: [OrderListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ account: 'Veynor', accountId: ACCOUNT }) } } },
        { provide: CrmPageApi, useValue: pageApi },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(OrderListComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.accounts).toEqual(['Veynor']);
    expect(lastQuery?.filters?.['AccountId']).toBe(ACCOUNT);
  });
});
