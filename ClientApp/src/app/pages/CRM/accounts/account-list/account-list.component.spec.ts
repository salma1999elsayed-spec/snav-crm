import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { AccountsService } from '../accounts.service';
import { AccountsListComponent } from './account-list.component';
import { RecordActivationService } from '../../shared/activation/record-activation.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

describe('AccountsListComponent', () => {
  let component: AccountsListComponent;
  let fixture: ComponentFixture<AccountsListComponent>;
  // The tests grant every permission.
  /** The accounts the server has, as it sends them; Accounts/page applies IsActive and OwnerName as the server does. */
  let serverRows: any[] = [];
  const value = (q: ServerPageQuery, key: string) => { const f = q.filters?.[key]; return f == null ? null : typeof f === 'string' ? f : f.value; };
  const pageApi = {
    page: jasmine.createSpy('page').and.callFake((entity: string, _i: number, _s: number, q: ServerPageQuery = {}) => {
      if (entity !== 'Accounts') { return of({ items: [], total: 0 }); }
      const rows = serverRows.filter(r => (value(q, 'IsActive') !== 'true' || r.isActive !== false)
        && (!value(q, 'OwnerName') || r.ownerName === value(q, 'OwnerName')));
      return of({ items: rows.map(r => ({ ...r })), total: rows.length });
    }),
    count: () => of(0),
  };
  const accountPages = () => pageApi.page.calls.allArgs().filter(a => a[0] === 'Accounts').length;

  beforeEach(async () => {
    serverRows = [];
    pageApi.page.calls.reset();
    await TestBed.configureTestingModule({
      imports: [AccountsListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
        { provide: CrmPageApi, useValue: pageApi },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows inactive accounts only while "Show inactive accounts" is ticked, and reads the list again', () => {
    serverRows = [
      { id: 'a1', name: 'Active Co', isActive: true },
      { id: 'a2', name: 'Closed Co', isActive: false },
    ];
    component.loadAccountsFromApi();
    expect(component.filteredAccounts.map(a => a.name)).toEqual(['Active Co']);
    const before = accountPages();

    const box = fixture.nativeElement.querySelector('.list-scope-toggle .p-checkbox-box') as HTMLElement;
    box.click();
    fixture.detectChanges();
    expect(component.showInactive).toBeTrue();
    expect(component.filteredAccounts.map(a => a.name).sort()).toEqual(['Active Co', 'Closed Co']);
    expect(accountPages()).toBe(before + 1);

    box.click();
    fixture.detectChanges();
    expect(component.filteredAccounts.map(a => a.name)).toEqual(['Active Co']);
  });

  it('deactivates an active account from its row after asking, and reactivates an inactive one at once', () => {
    const A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    const A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    serverRows = [
      { id: A1, name: 'Active Co', isActive: true },
      { id: A2, name: 'Closed Co', isActive: false },
    ];
    component.loadAccountsFromApi();
    const setActive = spyOn(TestBed.inject(RecordActivationService), 'setAccountActive')
      .and.callFake((id: string, active: boolean) => of({ id, isActive: active }));

    const active = component.accounts.find(a => a.id === A1);
    component.toggleRowMenu(new MouseEvent('click'), active);
    expect(component.activationItem.label).toBe('Deactivate');
    component.activationItem.command!({} as any);
    expect(component.showDeactivateDialog).toBeTrue();
    expect(setActive).not.toHaveBeenCalled();
    component.saveListActive(false, 'Out of business');
    expect(setActive).toHaveBeenCalledWith(A1, false, 'Out of business');
    expect(component.showDeactivateDialog).toBeFalse();
    expect(component.accounts.find(a => a.id === A1).isActive).toBeFalse();
    // Left out of the list while "Show inactive accounts" is off; nothing about it is lost.
    expect(component.filteredAccounts.map(a => a.id)).toEqual([]);

    // The inactive one is listed once "Show inactive accounts" is ticked.
    component.showInactive = true;
    component.loadAccountsFromApi();
    const inactive = component.accounts.find(a => a.id === A2);
    component.toggleRowMenu(new MouseEvent('click'), inactive);
    expect(component.activationItem.label).toBe('Activate');
    component.activationItem.command!({} as any);
    expect(setActive).toHaveBeenCalledWith(A2, true, null);
    expect(component.accounts.find(a => a.id === A2).isActive).toBeTrue();
  });

  it('filters by the owner picked from the CRM users, on the server (an account keeps its owner\'s id in OwnerName)', () => {
    component.users = [{ id: 'u1', name: 'Sara Ali' } as any, { id: 'u2', name: 'Omar Saleh' } as any];
    expect(component.ownerFilterOptions).toEqual([{ label: 'Sara Ali', value: 'u1' }, { label: 'Omar Saleh', value: 'u2' }]);
    serverRows = [
      { id: 'a1', name: 'One', ownerName: 'u1', isActive: true },
      { id: 'a2', name: 'Two', ownerName: 'u2', isActive: true },
    ];
    component.filterOwner = 'u2';
    component.loadAccountsFromApi();
    expect(component.filteredAccounts.map(a => a.name)).toEqual(['Two']);
  });

  describe('list views', () => {
    const ME = '11111111-1111-4111-8111-111111111111';
    const asked = (): ServerPageQuery => pageApi.page.calls.mostRecent().args[3];
    const pick = (label: string) => component.onViewChange(component.listViews.find(v => v.label === label));
    const saved = (filters: Record<string, unknown>) => ({ id: 'v1', name: 'Mine', entityType: 'account', visibility: 'OnlyMe' as const, filters, isMine: true });

    beforeEach(() => setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`));
    afterEach(() => setAccessTokenForTesting(null));

    it('opens on All Accounts, and has no view the server cannot answer', () => {
      expect(component.listViews.map(v => v.label)).toEqual(['All Accounts', 'New This Week', 'My Accounts']);
      expect(component.selectedViewLabel).toBe('All Accounts');
      component.loadAccountsFromApi();
      expect(asked().filters).toEqual({ IsActive: 'true' });
    });

    it('My Accounts is what the user owns: OwnerName keeps the owner\'s user id', () => {
      serverRows = [
        { id: 'a1', name: 'Mine', ownerName: ME, isActive: true },
        { id: 'a2', name: 'Theirs', ownerName: 'someone-else', isActive: true },
      ];
      component.currentPage = 2;
      pick('My Accounts');
      expect(pageApi.page.calls.mostRecent().args[1]).toBe(1);
      expect(asked().filters).toEqual({ IsActive: 'true', OwnerName: ME });
      expect(component.filteredAccounts.map(a => a.name)).toEqual(['Mine']);
    });

    it('New This Week is what was created in the last 7 days', () => {
      const before = Date.now() - 7 * 86400000;
      pick('New This Week');
      const created = asked().filters!['CreatedAt'] as { value: string; op: string };
      expect(created.op).toBe('gte');
      expect(new Date(created.value).getTime()).toBeGreaterThanOrEqual(before);
    });

    it('the filter panel\'s owner stands over My Accounts: one filter per column', () => {
      component.filterOwner = 'u2';
      pick('My Accounts');
      expect(asked().filters!['OwnerName']).toBe('u2');
    });

    it('a saved view shows what it kept, and its filters leave with it', () => {
      pick('My Accounts');
      component.onSavedViewChange(saved({ filterType: 't1' }));
      expect(asked().filters).toEqual({ IsActive: 'true', AccountTypeId: 't1' });

      pick('All Accounts');
      expect(component.views.selected).toBeNull();
      expect(component.filterType).toBeNull();
      expect(asked().filters).toEqual({ IsActive: 'true' });
    });

    it('a view cloned from a built-in one keeps that view', () => {
      pick('My Accounts');
      const cloned = (component as any).views.page.readFilters();
      pick('All Accounts');
      component.onSavedViewChange(saved(cloned));
      expect(asked().filters!['OwnerName']).toBe(ME);
    });

    const headerKeys = () => { fixture.detectChanges(); return Array.from(fixture.nativeElement.querySelectorAll('table.sf-table thead th[data-column]') as NodeListOf<HTMLElement>).map(th => th.getAttribute('data-column')); };

    it('a saved view brings back its columns in order and its sort; All Accounts the defaults', () => {
      expect(headerKeys()).toEqual(['name', 'phone', 'industry', 'type', 'billingRegion', 'isActive', 'owner', 'labels']);
      component.onSavedViewChange({ ...saved({}), columns: ['website', 'name', 'annualRevenue'], sort: { field: 'annualRevenue', direction: 'desc' } });
      expect(headerKeys()).toEqual(['website', 'name', 'annualRevenue']);
      expect(asked().sort).toEqual({ field: 'AnnualRevenue', dir: 'desc' });
      pick('All Accounts');
      expect(headerKeys().length).toBe(8);
      expect(asked().sort ?? null).toBeNull();
    });

    it('asks no List API Name in the list view dialog: it was never sent', () => {
      component.displayNewListDialog = true;
      fixture.detectChanges();
      expect(document.body.textContent).toContain('List Name');
      expect(document.body.textContent).not.toContain('List API Name');
    });
  });

  describe('Clone', () => {
    const SOURCE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    const NEW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
    const PARENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
    const CONTACT = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
    const source = {
      id: SOURCE, code: 'ACC-7', name: 'Veynor', phone: '+20 100 000 0000', website: 'veynor.example',
      employees: 40, annualRevenue: 900000, parentAccountId: PARENT, primaryContactId: CONTACT,
      billingStreet: '1 Nile St', billingCity: 'Cairo', shippingCity: 'Giza', description: 'Key account',
      ownerId: 'someone-else', createdDate: '2026-01-01T00:00:00.000Z', isActive: false,
    };

    it('opens New Account filled in with the account\'s own fields, and nothing that makes it that record', () => {
      component.openClone(source);
      expect(component.displayNewAccountDialog).toBeTrue();
      expect(component.isEditMode).toBeFalse();
      expect(component.newAccount).toEqual(jasmine.objectContaining({
        name: 'Veynor', phone: '+20 100 000 0000', website: 'veynor.example', employees: 40, annualRevenue: 900000,
        parentAccountId: PARENT, billingStreet: '1 Nile St', billingCity: 'Cairo', shippingCity: 'Giza', description: 'Key account',
      }));
      for (const field of ['id', 'code', 'primaryContactId', 'createdDate', 'isActive']) {
        expect(component.newAccount[field]).withContext(field).toBeUndefined();
      }
      expect(component.newAccount.ownerId).not.toBe('someone-else');
    });

    it('creates a new account (no id, no key contact) under another name, and opens it', () => {
      const service = TestBed.inject(AccountsService);
      serverRows = [{ ...source, isActive: true }];
      component.loadAccountsFromApi();
      const add = spyOn(service, 'add').and.returnValue(of({ data: { id: NEW } } as any));
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      component.openClone(source);
      component.saveAccount();
      expect(add).not.toHaveBeenCalled();

      component.newAccount.name = 'Veynor Alexandria';
      component.saveAccount();
      const dto = add.calls.mostRecent().args[0] as any;
      expect(dto.id).toBeUndefined();
      expect(dto.primaryContactId).toBeUndefined();
      expect(dto.phone).toBe('+20 100 000 0000');
      expect(dto.allowDuplicate).toBeTrue();
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/account-detail', NEW]);
    });

    it('warns of a duplicate instead of refusing it, and saves the copy once the user confirms', () => {
      const service = TestBed.inject(AccountsService);
      serverRows = [{ ...source, isActive: true }];
      component.loadAccountsFromApi();
      const add = spyOn(service, 'add').and.returnValue(of({ data: { id: NEW } } as any));
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      component.openClone(source);
      component.saveAccount();
      expect(add).not.toHaveBeenCalled();
      expect(component.cloneMatches.map(m => m.id)).toEqual([SOURCE]);
      expect(component.cloneMatches[0].matchedOn).toContain('Name');

      component.confirmCloneDuplicate = true;
      component.saveAccount();
      expect(add).toHaveBeenCalledTimes(1);
      expect((add.calls.mostRecent().args[0] as any).allowDuplicate).toBeTrue();
    });
  });

});
