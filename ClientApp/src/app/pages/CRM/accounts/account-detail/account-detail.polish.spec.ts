import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { PermissionService } from '../../permission/permission.service';

import { CrmPageApi } from '../../shared/server-paging';
import { ContactService } from '../../contacts/contact.service';
import { ContractService } from '../../contracts/contract.service';
import { InvoiceService } from '../../invoices/invoice.service';
import { OpportunityContactRoleApiService } from '../../opportunities/opportunity-contact-role-api.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { AccountsService } from '../accounts.service';
import { fromAccountDto, withLookupLabels } from '../account.mapper';
import { RecordHistoryService, historyFromRows } from '../../shared/record-history.service';
import { AccountDetailComponent } from './account-detail.component';

const EMPTY_PAGE = { Data: [], TotalCount: 0 } as any;
const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae8';
const TYPE_ID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1';
const OTHER_CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c2';
const NO_LISTS = { industries: [], classifications: [], lifecycleStatuses: [] };

describe('AccountDetailComponent — details, history, opportunity contact, contracts', () => {
  let component: AccountDetailComponent;
  let fixture: ComponentFixture<AccountDetailComponent>;
  let granted = true;
  const permissionsStub = {
    hasPermission: () => Promise.resolve(granted),
    isGranted: () => granted,
  };

  const create = async () => {
    fixture = TestBed.createComponent(AccountDetailComponent);
    component = fixture.componentInstance;
    // The account's opportunities and contacts are read as pages filtered by its id (CrmPageApi).
    const people = [
      { id: CONTACT_ID, fullName: 'Mona Adel', accountId: ACCOUNT_ID, email: 'mona@veynor.com', title: 'CFO' },
      { id: OTHER_CONTACT_ID, fullName: 'Not Here', accountId: OTHER_ACCOUNT_ID },
    ];
    spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string, _i: number, _s: number, q: any = {}) => {
      const account = q?.filters?.AccountId;
      const items = entity === 'Contacts' ? people.filter(p => !account || p.accountId === account).map(p => ({ ...p })) : [];
      return of({ items, total: items.length }) as any;
    });
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    granted = true;
    await TestBed.configureTestingModule({
      imports: [AccountDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        MessageService, ConfirmationService,
        { provide: PermissionService, useValue: permissionsStub },
      ],
    }).compileComponents();
  });


  /** Opens a server account, the way the route does once Accounts GET answers. */
  const openServerAccount = (dto: any = {}) => {
    spyOn(TestBed.inject(AccountsService), 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor', ...dto }));
    component.accountId = ACCOUNT_ID;
    component.accountData = withLookupLabels(fromAccountDto({ id: ACCOUNT_ID, name: 'Veynor', ...dto }), NO_LISTS);
    component.loadRelatedData();
    (component as any).reloadAccount();
  };

  describe('Type', () => {
    it('shows the type the server sent with the account when the AccountTypes lookup does not name it', () => {
      const account = withLookupLabels(fromAccountDto({
        id: ACCOUNT_ID, accountTypeId: TYPE_ID, accountType: { description: 'Customer - Direct' },
      }), { ...NO_LISTS, types: [] });
      expect(account.type).toBe('Customer - Direct');
    });

    it('prefers the lookup name, and shows nothing once the type is cleared', () => {
      const account = fromAccountDto({ id: ACCOUNT_ID, accountTypeId: TYPE_ID, accountType: { description: 'Old name' } });
      expect(withLookupLabels(account, { ...NO_LISTS, types: [{ label: 'Prospect', value: TYPE_ID }] }).type).toBe('Prospect');
      expect(withLookupLabels({ ...account, accountTypeId: null }, NO_LISTS).type).toBe('');
    });

    it('renders it on the Details tab instead of a dash', async () => {
      await create();
      openServerAccount({ accountTypeId: TYPE_ID, accountType: { description: 'Technology Partner' } });
      component.loadState = 'ready';
      fixture.detectChanges();
      const items = Array.from(fixture.nativeElement.querySelectorAll('.sf-field-item') as NodeListOf<HTMLElement>);
      const type = items.find(i => i.querySelector('.sf-field-label')?.textContent?.trim() === 'Type');
      expect(type?.querySelector('.sf-field-val')?.textContent?.trim()).toBe('Technology Partner');
    });
  });

  it('shows Account History from the changes the server keeps, with who made each and when', async () => {
    await create();
    // RecordHistories has the same change as the account's GET, once.
    spyOn(TestBed.inject(RecordHistoryService), 'forRecord').and.returnValue(of(historyFromRows([
      { id: 'h1', field: 'Phone', oldValue: '0100', newValue: '0111', changedBy: 'Some user', changedAt: '2026-10-19T10:00:00Z' },
    ])));
    openServerAccount({
      history: [
        { id: 'h1', field: 'Phone', oldValue: '0100', newValue: '0111', changedBy: 'Some user', changedAt: '2026-10-19T10:00:00Z' },
        { id: 'h2', field: 'Billing Address', oldValue: null, newValue: 'Cairo, Egypt', changedBy: 'Some user', changedAt: '2026-10-20T09:30:00Z' },
      ],
    });
    expect(component.accountHistory.map(h => [h.field, h.oldValue, h.newValue])).toEqual([
      ['Billing Address', null, 'Cairo, Egypt'],
      ['Phone', '0100', '0111'],
    ]);
    expect(component.accountHistory[0].date).toBe('2026-10-20T09:30:00.000Z');
    expect(component.historyLoading).toBeFalse();
  });

  it('says why Account History could not be read, shows none, and reads it again on Try again', async () => {
    await create();
    const forRecord = spyOn(TestBed.inject(RecordHistoryService), 'forRecord')
      .and.returnValue(throwError(() => ({ status: 500, error: { title: 'History is down.' } })));
    openServerAccount({ history: [{ id: 'h1', field: 'Phone', oldValue: '0100', newValue: '0111', changedAt: '2026-10-19T10:00:00Z' }] });
    expect(component.historyError).toBe('History is down.');
    expect(component.accountHistory).toEqual([]);

    forRecord.and.returnValue(of([]));
    component.loadHistory();
    expect(component.historyError).toBe('');
    expect(component.accountHistory.map(h => h.field)).toEqual(['Phone']);
  });

  describe('New Opportunity', () => {
    it('picks the primary contact from this account\'s contacts only, and saves it with the role', async () => {
      await create();
      openServerAccount();
      const opps = TestBed.inject(OpportnitiesService);
      spyOn(opps, 'getOpportunityStagesLookup').and.returnValue(of([{ id: 'stage-1', description: 'Qualify' }] as any));
      const add = spyOn(opps, 'add').and.returnValue(of({ data: { id: '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e' } } as any));
      const roles = spyOn(TestBed.inject(OpportunityContactRoleApiService), 'add');

      component.openNewOpportunity();
      expect(component.opportunityContactOptions.map(o => o.value)).toEqual([CONTACT_ID]);
      expect(component.opportunityContactOptions[0]).toEqual(jasmine.objectContaining({ label: 'Mona Adel', detail: 'CFO · mona@veynor.com' }));

      Object.assign(component.newOpp, { name: 'Veynor renewal', closeDate: new Date(2030, 0, 31), primaryContactId: CONTACT_ID, contactRole: 'Economic Buyer' });
      component.saveNewOpportunity();

      expect(add.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        accountId: ACCOUNT_ID, primaryContactId: CONTACT_ID, primaryContactRole: 'Economic Buyer',
      }));
      // The gateway carries primaryContactId: the server saves the role with the deal, so no role is sent on its own.
      expect(roles).not.toHaveBeenCalled();
    });

    it('starts on the account\'s key contact', async () => {
      await create();
      openServerAccount({ primaryContactId: CONTACT_ID });
      component.openNewOpportunity();
      expect(component.newOpp.primaryContactId).toBe(CONTACT_ID);
    });
  });

  describe('Contracts', () => {
    it('opens New Contract in place, on this account, from the (+) button', async () => {
      await create();
      openServerAccount();
      component.loadState = 'ready';
      fixture.detectChanges();
      const openNew = spyOn(component.contractForm!, 'openNew');
      const plus = fixture.nativeElement.querySelector('#account-new-contract') as HTMLButtonElement;
      expect(plus.textContent?.trim()).toBe('');
      expect(plus.querySelector('.pi-plus')).not.toBeNull();
      plus.click();
      expect(openNew).toHaveBeenCalledWith(ACCOUNT_ID, jasmine.objectContaining({ lockAccount: true }));
    });

    it('offers it disabled, saying why, without CRM.Contracts.Add', async () => {
      granted = false;
      await create();
      openServerAccount();
      component.loadState = 'ready';
      fixture.detectChanges();
      const plus = fixture.nativeElement.querySelector('#account-new-contract') as HTMLButtonElement;
      expect(plus.disabled).toBeTrue();
      expect(plus.title).toContain('CRM.Contracts.Add');
    });

    const contract = { id: 'ct-1', contractNumber: 'CT-00007', displayStatus: 'Draft', startDate: '2026-01-15', endDate: '2027-01-14' } as any;
    const page = () => fixture.nativeElement as HTMLElement;
    const openCard = () => {
      openServerAccount();
      component.loadState = 'ready';
      fixture.detectChanges();
    };

    it('shows a loader while it reads them, not that there are none', async () => {
      await create();
      const answer = new Subject<any[]>();
      spyOn(TestBed.inject(ContractService), 'listForAccount').and.returnValue(answer);
      openCard();
      expect(page().querySelector('[data-test="contracts-loading"]')).not.toBeNull();
      expect(page().textContent).not.toContain('No contracts yet');

      answer.next([contract]);
      answer.complete();
      fixture.detectChanges();
      expect(page().querySelector('[data-test="contracts-loading"]')).toBeNull();
      expect(page().textContent).toContain('CT-00007');
    });

    it("gives the server's reason when they cannot be read, not that there are none, and can try again", async () => {
      await create();
      const read = spyOn(TestBed.inject(ContractService), 'listForAccount')
        .and.returnValue(throwError(() => ({ status: 500, error: { title: 'The CRM database is down.' } })));
      openCard();
      const error = () => page().querySelector('[data-test="contracts-error"]') as HTMLElement | null;
      expect(error()?.textContent).toContain('The CRM database is down.');
      expect(page().textContent).not.toContain('No contracts yet');

      read.and.returnValue(of([contract]));
      (error()!.querySelector('a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(error()).toBeNull();
      expect(component.relatedContracts).toEqual([contract]);
    });

    it('reads them again once a contract is saved here, so the card shows what the server holds', async () => {
      await create();
      const read = spyOn(TestBed.inject(ContractService), 'listForAccount').and.returnValue(of([]));
      openCard();
      read.and.returnValue(of([contract]));
      component.onContractSaved({ contract, created: true });
      expect(component.relatedContracts).toEqual([contract]);
    });
  });

  describe('Invoices', () => {
    const invoice = (over: any = {}) => ({
      id: 'inv-1', invoiceNumber: 'SI-77', orderNumber: '', paymentStatus: 'Overdue', erpStatus: 'CANCELLED',
      balanceDue: 500, currency: 'USD', dueDate: '2026-02-01', ...over,
    }) as any;
    const openCard = (rows: any[]) => {
      spyOn(TestBed.inject(InvoiceService), 'listForAccount').and.returnValue(of({ items: rows, total: rows.length }));
      openServerAccount();
      component.loadState = 'ready';
      fixture.detectChanges();
    };
    const row = () => (fixture.nativeElement.querySelector('a[href*="/crm/invoices/"]') as HTMLElement).closest('.sf-related-item') as HTMLElement;

    it('shows any other invoice with its payment status and its order', async () => {
      await create();
      openCard([invoice({ erpStatus: null, orderNumber: 'ORD-1' })]);
      expect(row().textContent).toContain('Overdue');
      expect(row().textContent).toContain('Order ORD-1');
    });
  });

  it('gives Edit Account its own dialog class, so the lead pages\' global form spacing does not reach it', async () => {
    await create();
    openServerAccount();
    component.loadState = 'ready';
    component.openEditDialog();
    fixture.detectChanges();
    await fixture.whenStable();
    const dialog = document.querySelector('.p-dialog.acct-edit-modal');
    expect(dialog).not.toBeNull();
    expect(document.querySelector('.p-dialog.sf-edit-modal .sf-account-form')).toBeNull();
  });
});
