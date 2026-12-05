import { Location } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Observable, Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { AccountLifecycleService } from '../../accounts/account-lifecycle.service';
import { AccountsService } from '../../accounts/accounts.service';
import { ContactService } from '../../contacts/contact.service';
import { CrmOpportunity } from '../../leads/crm-data.service';
import { cleanEmails } from '../../shared/communication/communication-links';
import { EmailLogService } from '../../shared/email-log.service';
import { RecordHistoryService } from '../../shared/record-history.service';
import { QuoteService } from '../../quotes/quote.service';
import { OpportnitiesService } from '../opportnities.service';
import { OpportunityDetailComponent, toAccountContactOptions } from './opportunity-detail.component';
import { RecordTimelineService } from '../../shared/record-timeline.service';
import { CrmPageApi, ServerPage } from '../../shared/server-paging';
import { CatalogStub, provideCatalogStub } from '../../products/catalog.testing';
import { SalesServerStub, provideSalesServerStub } from '../../quotes/sales-server.testing';
import { AccountTypeGuard } from '../../accounts/account-types';
import { ContractService } from '../../contracts/contract.service';
import { CaseApiService, caseFromServer } from '../../cases/case-api.service';

const OPP_ID = '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e';
const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_ACCOUNT_ID = '8d8d8d8d-8d8d-48d8-88d8-8d8d8d8d8d8d';
const TYPE_NEW = '9e9e9e9e-9e9e-49e9-89e9-9e9e9e9e9e9e';

// The tenant names its stages its own way, and has no Negotiate stage.
const STAGES = [
  { id: '11111111-1111-4111-8111-111111111111', text: 'Qualification' },
  { id: '22222222-2222-4222-8222-222222222222', text: 'Meet & Present' },
  { id: '33333333-3333-4333-8333-333333333333', text: 'Proposal/Price Quote' },
  { id: '44444444-4444-4444-8444-444444444444', text: 'Closed Won' },
  { id: '55555555-5555-4555-8555-555555555555', text: 'Closed Lost' },
];

const PEOPLE = {
  Data: [
    { id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1', fullName: 'Omar Saleh', email: 'omar@veynor.example', accountId: ACCOUNT_ID },
    { id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c2', fullName: 'Mary Buyer', email: 'not-an-email', accountId: ACCOUNT_ID },
    { id: 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c3', fullName: 'Nadia Karim', email: 'nadia@quiet.example', accountId: OTHER_ACCOUNT_ID },
  ],
  TotalCount: 3,
};

/** A deal handed to the page rather than read from the server, as the flows below open it. */
const SEEDED_OPP: CrmOpportunity = {
  id: '1', name: 'SNavCRM - Opportunity', accountName: 'SNavCRM', stage: 'Qualify', closeDate: '2026-06-16',
  ownerAlias: 'Admin', amount: 10, probability: 20, createdDate: new Date('2026-05-10'), pricebookId: '',
};

describe('OpportunityDetailComponent flows', () => {
  let component: OpportunityDetailComponent;
  let fixture: ComponentFixture<OpportunityDetailComponent>;
  let opps: OpportnitiesService;
  let accounts: AccountsService;
  let contacts: ContactService;
  let messages: MessageService;
  /** The server's catalogue, as the stub answers it. */
  let catalog: CatalogStub;
  /** The server's quotes and deal products, as the stub answers them. */
  let server: SalesServerStub;

  beforeEach(async () => {
    catalog = new CatalogStub();
    server = new SalesServerStub(catalog);
    await TestBed.configureTestingModule({
      imports: [OpportunityDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
        // A standalone CRM makes its own quotes and orders (the ERP-integrated case is tested on its own below).
        provideCatalogStub(catalog),
        ...provideSalesServerStub(server),
        // The account's Type allows quotes and orders (it is read from the server otherwise).
        { provide: AccountTypeGuard, useValue: { refusal: () => of(null) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OpportunityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    opps = TestBed.inject(OpportnitiesService);
    accounts = TestBed.inject(AccountsService);
    contacts = TestBed.inject(ContactService);
    messages = fixture.debugElement.injector.get(MessageService);
  });


  const serverOpp = (overrides: Partial<CrmOpportunity> = {}): CrmOpportunity => ({
    id: OPP_ID, name: 'Veynor Renewal', accountName: 'Veynor', accountId: ACCOUNT_ID, stage: 'Qualify',
    closeDate: '2026-10-14', ownerAlias: 'Salma Elsayed', amount: 50000, probability: 20, createdDate: new Date(), ...overrides,
  });

  /** An opportunity read from the server, with the tenant's stages loaded. */
  const openServerOpp = (overrides: Partial<CrmOpportunity> = {}) => {
    (component as any).isRealOpp = true;
    (component as any).stagesLookup = STAGES;
    component.opp = serverOpp(overrides);
  };

  /** Opportunity '1' (not read from the server), priced from the Standard Price Book, with that book's products read for Add Product. */
  const openSeededOpp = () => {
    component.opp = { ...SEEDED_OPP, pricebookId: 'pb-standard' };
    component.loadLineItems();
    component.refreshAvailableEntries();
  };

  /**
   * A deal on the server priced from the Standard Price Book: its products, quotes and the amount the server rolls up
   * are the server stub's, and the book's products are read for Add Product.
   */
  const openPricedDeal = (overrides: Partial<CrmOpportunity> = {}) => {
    server.deal(OPP_ID, { name: 'Veynor Renewal', accountId: ACCOUNT_ID, accountName: 'Veynor', priceBookId: 'pb-standard', currencyCode: 'USD', amount: 50000 });
    if (!jasmine.isSpy(opps.getById)) {
      spyOn(opps, 'getById').and.callFake((id: string) => of({ id, amount: server.deals.get(id)?.amount } as any));
    }
    openServerOpp({ pricebookId: 'pb-standard', ...overrides });
    component.loadLineItems();
    component.refreshAvailableEntries();
  };

  /** The deal's products as the server holds them. */
  const dealLines = () => server.dealLines.filter(l => l.opportunityId === OPP_ID);

  /** Add Product: the book's products are read when it opens (once per book here), then one is picked. */
  const addProduct = (entryId: string, qty: number, disc = 0) => {
    if (!component.availableEntries.some(e => e.id === entryId)) { component.refreshAvailableEntries(); }
    component.newLineItem = { pricebookEntryId: entryId };
    component.onEntrySelect();
    Object.assign(component.newLineItem, { qty, disc });
    component.saveLineItem();
  };

  /** The deal's primary contact role, which a quote is sent to. */
  const givePrimaryContact = () => {
    component.contactRoles = [{ id: 'ocr-1', opportunityId: component.opp!.id, contactId: 'c-1', contactName: 'Sara Ali', role: 'Decision Maker', isPrimary: true } as any];
  };

  /** A deal ready for a quote: at Propose, on the Standard Price Book, with a product and a primary contact. */
  const readyForQuote = () => {
    openPricedDeal();
    component.opp = { ...component.opp!, stage: 'Propose' };
    if (!component.lineItems.length) { addProduct('pbe-1', 1); }
    givePrimaryContact();
  };

  const toastSummaries = (spy: jasmine.Spy) => spy.calls.allArgs().map(args => `${args[0].severity}: ${args[0].summary}`);

  /** Contacts/page as the server answers it: the contacts of the account in the AccountId filter. */
  const stubContactsPage = (people: { Data: any[] } = PEOPLE) => {
    const pageApi = TestBed.inject(CrmPageApi);
    const page = pageApi.page.bind(pageApi);
    spyOn(pageApi, 'page').and.callFake((entity: string, pageIndex: number, pageSize: number, query: any = {}) => {
      if (entity !== 'Contacts') { return page(entity, pageIndex, pageSize, query); }
      const account = query?.filters?.AccountId;
      const accountId = typeof account === 'string' ? account : account?.value;
      const items = people.Data.filter(p => !accountId || p.accountId === accountId).map(p => ({ ...p }));
      return of({ items, total: items.length });
    });
  };

  // ── Edit Opportunity dialog ────────────────────────────────────────────────
  describe('the Edit Opportunity dialog', () => {
    const dialog = () => document.body.querySelector('[data-test="opp-edit-dialog"]') as HTMLElement | null;

    it('opens in a dialog with the deal fields, and Cancel drops the changes', () => {
      openServerOpp();
      component.startEdit();
      fixture.detectChanges();
      expect(dialog()).not.toBeNull();
      expect(dialog()!.textContent).toContain('Opportunity Name');
      component.editForm.name = 'Changed';
      component.cancelEdit();
      fixture.detectChanges();
      expect(component.isEditing).toBeFalse();
      expect(component.opp!.name).toBe('Veynor Renewal');
    });

    it('fills Close Date with the saved date when the server answered it as a timestamp', async () => {
      openServerOpp();
      component.opp = { ...component.opp!, closeDate: '2026-10-14T00:00:00' };
      component.startEdit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.editForm.closeDate).toBe('2026-10-14');
      const input = dialog()!.querySelector('input[type="date"]') as HTMLInputElement;
      expect(input.value).toBe('2026-10-14');
    });

    it('saves on the server first: the dialog shows it saving, and the page changes only once the server has it', () => {
      openServerOpp();
      const answer = new Subject<any>();
      spyOn(opps, 'edit').and.returnValue(answer.asObservable() as any);
      component.startEdit();
      component.editForm.name = 'Veynor Renewal 2027';
      component.saveEdit();
      expect(component.savingEdit).toBeTrue();
      expect(component.isEditing).toBeTrue();
      expect(component.opp!.name).toBe('Veynor Renewal');
      component.cancelEdit();
      expect(component.isEditing).toBeTrue();

      answer.next({});
      expect(component.savingEdit).toBeFalse();
      expect(component.isEditing).toBeFalse();
      expect(component.opp!.name).toBe('Veynor Renewal 2027');
    });

    it('sends the Lead Source and the price book with the edit', () => {
      openServerOpp({ pricebookId: 'pb-standard' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({}) as any);
      component.startEdit();
      component.editForm.leadSource = 'Web';
      component.saveEdit();
      expect(edit).toHaveBeenCalledWith(component.opp!.id, jasmine.objectContaining({ leadSource: 'Web', priceBookId: 'pb-standard' }));
    });

    it('keeps the dialog open with the server reason when it refuses, and the deal as it was', () => {
      openServerOpp();
      spyOn(opps, 'edit').and.returnValue(throwError(() => ({ error: { detail: 'Close date is in the past.' } })) as any);
      component.startEdit();
      component.editForm.amount = 99000;
      component.saveEdit();
      fixture.detectChanges();
      expect(component.isEditing).toBeTrue();
      expect(component.editError).toBeTruthy();
      expect(dialog()!.querySelector('[data-test="opp-edit-error"]')).not.toBeNull();
      expect(component.opp!.amount).toBe(50000);
    });

    it('asks for what is missing and sends nothing', () => {
      openServerOpp();
      const edit = spyOn(opps, 'edit');
      component.startEdit();
      component.editForm.name = '  ';
      component.saveEdit();
      expect(edit).not.toHaveBeenCalled();
      expect(component.editMissingFields).toContain('Opportunity Name');
      expect(component.isEditing).toBeTrue();
    });
  });

  // ── Stage path ─────────────────────────────────────────────────────────────
  // Mark Complete used to send a meeting to the Tasks route, which has no such task.
  describe('Mark Complete', () => {
    it('completes a meeting through the meeting route and a task through the task route, then shows them done', () => {
      openSeededOpp();
      const TASK = '00000000-0000-4000-8000-0000000000d1';
      const MEETING = '00000000-0000-4000-8000-0000000000d2';
      const later = new Date(Date.now() + 86400000);
      component.activities = [
        { id: 'srv-task-1', serverId: TASK, type: 'task', status: 'upcoming', subject: 'Send quote', date: later, dueDate: later, notes: '' },
        { id: 'srv-meeting-1', serverId: MEETING, type: 'meeting', status: 'upcoming', subject: 'Demo', date: later, notes: '' },
      ] as any;
      const complete = spyOn(TestBed.inject(RecordTimelineService), 'completeActivity').and.returnValue(of(true));
      component.completeTask({ activity: { id: 'srv-meeting-1' } as any, outcome: '', notes: '' });
      component.completeTask({ activity: { id: 'srv-task-1' } as any, outcome: '', notes: '' });
      expect(complete.calls.allArgs()).toEqual([['meeting', MEETING], ['task', TASK]]);
      expect(component.activities.map(a => a.status)).toEqual(['done', 'done']);
    });
  });

  describe('stage path', () => {
    it('moves to a stage: probability and forecast follow it, the server gets the tenant stage id, and its history is read again', () => {
      openServerOpp();
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      const history = spyOn(TestBed.inject(RecordHistoryService), 'forRecord').and.returnValue(of([
        { id: 'h1', field: 'Stage', oldValue: 'Qualification', newValue: 'Propose', changedBy: 'Sara', changedAt: new Date() },
      ]));
      expect(component.forecastCategory).toBe('Pipeline');

      component.moveToStage('Propose');

      expect(component.opp!.stage).toBe('Propose');
      expect(component.opp!.probability).toBe(60);
      expect(component.forecastCategory).toBe('Best Case');
      expect(edit).toHaveBeenCalledWith(OPP_ID, { opportunityStageId: STAGES[2].id, probability: 60 });
      // The server recorded the change: its history is what the card shows, nothing kept on this device.
      expect(history).toHaveBeenCalledWith('Opportunity', OPP_ID);
      expect(component.stageHistory.map(h => [h.fromStage, h.toStage, h.changedBy])).toEqual([['Qualify', 'Propose', 'Sara']]);
    });

    it('shows a loader while the stage history is read, and the server\'s reason with Try again when it cannot be', () => {
      openServerOpp();
      const answer = new Subject<any[]>();
      const history = spyOn(TestBed.inject(RecordHistoryService), 'forRecord').and.returnValue(answer);
      component.loadStageHistory();
      expect(component.stageHistoryLoading).toBeTrue();
      answer.error({ status: 500, error: { title: 'History is down.' } });
      expect(component.stageHistoryLoading).toBeFalse();
      expect(component.stageHistoryError).toBe('History is down.');
      expect(component.stageHistory).toEqual([]);

      history.and.returnValue(of([]));
      component.loadStageHistory();
      expect(component.stageHistoryError).toBe('');
    });

    it('Mark Stage as Complete steps to the next stage, and asks to Close Won from the last open one', () => {
      openServerOpp({ stage: 'Meet & Present' });
      spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.markStageComplete();
      expect(component.opp!.stage).toBe('Propose');

      component.opp = { ...component.opp!, stage: 'Negotiate' };
      component.markStageComplete();
      expect(component.showCloseWonDialog).toBeTrue();
      expect(component.opp!.stage).toBe('Negotiate');
    });

    it("Close Won sends the won stage and today's close date in one update", () => {
      openServerOpp({ stage: 'Propose' });
      spyOn(TestBed.inject(AccountLifecycleService), 'onOpportunityWon').and.returnValue(of(null) as any);
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.confirmCloseWon();

      expect([component.opp!.stage, component.opp!.probability, component.forecastCategory]).toEqual(['Closed Won', 100, 'Closed']);
      expect(edit).toHaveBeenCalledTimes(1);
      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({ opportunityStageId: STAGES[3].id, closedLostCase: '' }));
      expect((edit.calls.mostRecent().args[1] as any).closedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('Close Lost needs a reason, then sends the lost stage with it', () => {
      openServerOpp({ stage: 'Propose' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      const toast = spyOn(messages, 'add');

      component.lostReason = '   ';
      component.confirmCloseLost();
      expect(component.opp!.stage).toBe('Propose');
      expect(edit).not.toHaveBeenCalled();
      expect(toastSummaries(toast)).toContain('warn: Reason required');

      component.lostReason = 'Went with a competitor';
      component.confirmCloseLost();
      expect([component.opp!.stage, component.opp!.probability, component.forecastCategory]).toEqual(['Closed Lost', 0, 'Omitted']);
      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({
        opportunityStageId: STAGES[4].id, closedLostCase: 'Went with a competitor',
      }));
    });

    it('warns, and leaves the server stage alone, when the tenant has no matching stage', () => {
      openServerOpp({ stage: 'Propose' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      const toast = spyOn(messages, 'add');

      component.moveToStage('Negotiate');

      expect(component.opp!.stage).toBe('Negotiate');
      expect(edit).not.toHaveBeenCalled();
      expect(toastSummaries(toast)).toContain('warn: Stage not saved to the server');
      expect(toast.calls.allArgs().find(a => a[0].summary === 'Stage not saved to the server')![0].detail).toContain('"Negotiate"');
    });

    it('warns when an edit saves a stage the tenant does not have, and still saves the rest', () => {
      openServerOpp({ stage: 'Propose' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      const toast = spyOn(messages, 'add');

      component.startEdit();
      component.editForm.stage = 'Negotiate';
      component.editForm.name = 'Veynor Renewal 2027';
      component.saveEdit();

      expect(toastSummaries(toast)).toContain('warn: Stage not saved to the server');
      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({ description: 'Veynor Renewal 2027', opportunityStageId: undefined }));
    });

    it('does not warn for a seeded opportunity, which never goes to the server', () => {
      component.opp = { ...SEEDED_OPP };
      const toast = spyOn(messages, 'add');
      component.moveToStage('Negotiate');
      expect(toastSummaries(toast)).not.toContain('warn: Stage not saved to the server');
    });
  });

  // ── Saving account, type and lead source ──────────────────────────────────
  it('saves a changed account, type and lead source to the server, and shows their names', () => {
    openServerOpp();
    (component as any).setOpportunityTypes([{ id: TYPE_NEW, text: 'New Business' }]);
    spyOn(accounts, 'getById').and.returnValue(of({ id: OTHER_ACCOUNT_ID, description: 'Quiet Co', email: 'hello@quiet.example' } as any));
    stubContactsPage();
    const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));

    component.startEdit();
    // The current account is named; another is found by the picker's server search.
    expect(component.accountOptions.map(o => o.label)).toEqual(['Veynor']);
    expect(component.serverTypeOptions.map(o => o.label)).toEqual(['--None--', 'New Business']);

    component.rememberAccount({ id: OTHER_ACCOUNT_ID, text: 'Quiet Co' });
    component.editForm.accountId = OTHER_ACCOUNT_ID;
    component.editForm.opportunityTypeId = TYPE_NEW;
    component.editForm.leadSource = 'Web';
    component.saveEdit();

    expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({
      accountId: OTHER_ACCOUNT_ID, opportunityTypeId: TYPE_NEW, opportunityStageId: STAGES[0].id, leadSource: 'Web',
    }));
    expect([component.opp!.accountName, component.opp!.type, component.opp!.leadSource]).toEqual(['Quiet Co', 'New Business', 'Web']);
    // The new account's people are loaded for Email and contact roles.
    expect(component.accountEmail).toBe('hello@quiet.example');
    expect(component.accountContacts.map(c => c.firstName)).toEqual(['Nadia']);
  });

  // ── Products ───────────────────────────────────────────────────────────────
  describe('products', () => {
    it('shows a unit price to the cent, not rounded to a whole number', () => {
      openPricedDeal();
      addProduct('pbe-1', 2);
      component.lineItems = component.lineItems.map(i => ({ ...i, unitPrice: 2.5 }));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('2 × $2.50');
    });

    it('reads the price books for its pickers from the server when the page opens', () => {
      expect(component.pricebooks.map(b => b.id)).toEqual(['pb-standard', 'pb-egypt-2025', 'pb-gulf-premium', 'pb-reseller-discount']);
      expect(component.activePricebooks.map(b => b.id)).not.toContain('pb-reseller-discount');
    });

    it('reads one page of the book\'s products when Add Product opens, showing it loading meanwhile', () => {
      const answer = new Subject<ServerPage<any>>();
      const read = spyOn(catalog, 'sellableEntriesPage').and.returnValue(answer.asObservable());
      openSeededOpp();
      component.openAddProducts();
      expect(read).toHaveBeenCalledWith('pb-standard', 1, 50, '');
      expect(component.entriesLoading).toBeTrue();
      expect(component.noActiveProductsInPriceBook).toBeFalse();
      fixture.detectChanges();
      expect(document.body.textContent).toContain('Loading the price book');
      answer.next({ items: catalog.data.entries.filter(e => e.pricebookId === 'pb-standard'), total: 6 });
      answer.complete();
      expect(component.entriesLoading).toBeFalse();
      expect(component.availableEntries.map(e => e.id)).toContain('pbe-1');
    });

    it('searches the book\'s products on the server once typing pauses', fakeAsync(() => {
      openSeededOpp();
      component.openAddProducts();
      const read = spyOn(catalog, 'sellableEntriesPage').and.callThrough();
      component.productSearch = 'training';
      component.onProductSearch();
      tick(300);
      expect(read).toHaveBeenCalledWith('pb-standard', 1, 50, 'training');
      expect(component.availableEntries.map(e => e.id)).toEqual(['pbe-5', 'pbe-4']);
      // A search finding nothing is not an empty book.
      component.productSearch = 'nothing like it';
      component.onProductSearch();
      tick(300);
      expect(component.availableEntries).toEqual([]);
      expect(component.noActiveProductsInPriceBook).toBeFalse();
    }));

    it('picks the product in one searchable picker, not a search box beside a list', () => {
      openSeededOpp();
      component.openAddProducts();
      fixture.detectChanges();
      expect(document.body.querySelector('[data-test="product-picker"]')).not.toBeNull();
      expect(document.body.querySelector('[data-test="product-search"]')).toBeNull();
      const dialog = document.body.querySelector('[data-test="product-picker"]')!.closest('.p-dialog')!;
      expect(dialog.querySelector('select')).toBeNull();
    });

    it('keeps the picked product while another search runs, and its clear takes the product and its price away', fakeAsync(() => {
      openSeededOpp();
      component.openAddProducts();
      const picked = component.availableEntries.find(e => e.id === 'pbe-1')!;
      component.newLineItem = { pricebookEntryId: picked.id };
      component.onEntrySelect();
      expect(component.newLineItem.unitPrice).toBe(picked.listPrice);

      const read = spyOn(catalog, 'sellableEntriesPage').and.callThrough();
      component.onProductFilter('training');
      component.onProductFilter('training');
      tick(300);
      expect(read).toHaveBeenCalledOnceWith('pb-standard', 1, 50, 'training');
      expect(component.availableEntries.map(e => e.id)).not.toContain('pbe-1');
      expect(component.newLineItem.pricebookEntryId).toBe('pbe-1');
      expect(component.productOptions[0].id).toBe('pbe-1');
      expect(component.pickedEntry?.id).toBe('pbe-1');

      component.clearProductSelection();
      expect(component.newLineItem.pricebookEntryId).toBe('');
      expect(component.newLineItem.unitPrice).toBeUndefined();
      expect(component.pickedEntry).toBeNull();
      expect(component.productOptions.map(e => e.id)).not.toContain('pbe-1');
    }));

    it('says which of the book\'s products the deal already has', () => {
      openPricedDeal();
      addProduct('pbe-1', 1);
      const [onDeal, other] = ['pbe-1', 'pbe-2'].map(id => component.availableEntries.find(e => e.id === id)!);
      expect(component.isOnDeal(onDeal)).toBeTrue();
      expect(component.isOnDeal(other)).toBeFalse();
    });

    it('says when the book\'s products could not be read, and offers nothing', () => {
      spyOn(catalog, 'sellableEntriesPage').and.returnValue(throwError(() => ({ status: 502, error: { title: 'Bad Gateway' } })));
      openSeededOpp();
      component.openAddProducts();
      fixture.detectChanges();
      expect(component.availableEntries).toEqual([]);
      expect(component.noActiveProductsInPriceBook).toBeFalse();
      expect(document.body.querySelector('[data-test="catalog-error"]')!.textContent).toContain('Bad Gateway');
    });

    it('an empty custom book offers the Standard Price Book, which sells products, instead of a dead end', () => {
      let empty: any;
      catalog.createPricebook({ name: 'jhghj', isActive: true, currency: 'USD' }).subscribe(b => empty = b);
      component.loadPricebooks();
      component.opp = { ...SEEDED_OPP, pricebookId: empty.id };
      component.openAddProducts();
      fixture.detectChanges();

      expect(component.noActiveProductsInPriceBook).toBeTrue();
      expect(component.standardBookOffer).toEqual(jasmine.objectContaining({ id: 'pb-standard', name: 'Standard Price Book' }));
      expect(component.standardBookOffer!.count).toBeGreaterThan(0);
      const help = document.body.querySelector('[data-test="empty-book"]')!.textContent!;
      expect(help).toContain('jhghj has no active products yet');
      expect(help).toContain('Add products to jhghj');

      (document.body.querySelector('[data-test="use-standard-book"]') as HTMLButtonElement).click();
      expect(component.showAddProductModal).toBeFalse();
      expect(component.showChoosePricebookModal).toBeTrue();
      expect(component.chosenPricebookId).toBe('pb-standard');
    });

    it('on the Standard Price Book with nothing priced, says where standard prices come from', () => {
      component.opp = { ...SEEDED_OPP, pricebookId: 'pb-standard' };
      catalog.data.entries = [];
      component.openAddProducts();
      fixture.detectChanges();

      expect(component.standardBookOffer).toBeNull();
      expect(document.body.querySelector('[data-test="empty-book"]')!.textContent).toContain('No product has a standard price yet');
    });

    it('adds a product on the server with quantity and discount, and shows the amount the server rolled up', () => {
      openPricedDeal();
      expect(component.availableEntries.map(e => e.id)).toContain('pbe-1');

      addProduct('pbe-1', 2, 10);

      expect(server.writes).toEqual(['POST OpportunityProducts']);
      expect(component.lineItems.map(i => [i.productName, i.quantity, i.unitPrice, i.discount, i.totalPrice]))
        .toEqual([['CRM Enterprise License', 2, 50000, 10, 90000]]);
      expect(component.getTotalLineItems()).toBe(90000);
      expect(component.opp!.amount).toBe(90000);
    });

    it('refuses a zero quantity or a discount above 100%, and a 100% discount totals zero', () => {
      openPricedDeal();
      const toast = spyOn(messages, 'add');

      addProduct('pbe-4', 0);
      addProduct('pbe-4', 1, 150);
      expect(component.lineItems).toEqual([]);
      expect(server.writes).toEqual([]);
      expect(toastSummaries(toast).filter(s => s === 'warn: Product not added').length).toBe(2);

      addProduct('pbe-4', 3, 100);
      expect([component.lineItems[0].discount, component.lineItems[0].totalPrice]).toEqual([100, 0]);
      expect(component.opp!.amount).toBe(0);
    });

    it('keeps the dialog open with the server\'s reason when it refuses the product', () => {
      openPricedDeal();
      server.refuse = { status: 400, error: { errors: { Discount: 'Discount must be between 0 and 100.' } } };
      const toast = spyOn(messages, 'add');
      component.showAddProductModal = true;
      addProduct('pbe-4', 1);
      expect(component.showAddProductModal).toBeTrue();
      expect(component.lineItems).toEqual([]);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({
        severity: 'error', summary: 'Product not added', detail: 'Discount must be between 0 and 100.',
      }));
    });

    it('cannot add a product to a deal that is not on the server', () => {
      openSeededOpp();
      const toast = spyOn(messages, 'add');
      addProduct('pbe-1', 1);
      expect(server.writes).toEqual([]);
      expect(toastSummaries(toast)).toContain('warn: Product not added');
    });

    it('edits a discount inline on the server, updating the line in place, and will not save a row with a zero quantity', () => {
      openPricedDeal();
      addProduct('pbe-1', 2);
      component.startEditProducts();
      const id = component.lineItems[0].id;

      component.productDrafts[id] = { quantity: 0, unitPrice: 50000, discount: 0 };
      expect(component.draftRowError(id)).toBe('Quantity must be 1 or more.');
      expect(component.canSaveProducts).toBeFalse();

      component.productDrafts[id] = { quantity: 2, unitPrice: 50000, discount: 25 };
      expect(component.draftTotal).toBe(75000);
      component.saveEditProducts();

      expect(server.writes).toEqual(['POST OpportunityProducts', `PUT OpportunityProducts ${id}`]);
      expect(component.lineItems[0]).toEqual(jasmine.objectContaining({ id, discount: 25, totalPrice: 75000 }));
      expect(component.opp!.amount).toBe(75000);
    });

    it('edits quantity and price inline, keeping the header amount in step with the server', () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);

      component.startEditProducts();
      const id = component.lineItems[0].id;
      component.productDrafts[id] = { quantity: 3, unitPrice: 1000 } as any;
      expect(component.canSaveProducts).toBeTrue();
      component.saveEditProducts();

      expect(component.lineItems[0].totalPrice).toBe(2700);
      expect(component.opp!.amount).toBe(2700);
    });

    it('deletes a product on the server and takes it off the amount', () => {
      openPricedDeal();
      addProduct('pbe-1', 1);
      addProduct('pbe-4', 2);
      expect(component.opp!.amount).toBe(54000);

      component.deleteLineItem(component.lineItems.find(i => i.pricebookEntryId === 'pbe-1')!);

      expect(component.lineItems.map(i => i.pricebookEntryId)).toEqual(['pbe-4']);
      expect(component.opp!.amount).toBe(4000);
    });

    it('says when the products could not be read, rather than that there are none, and can try again', () => {
      server.failReads = { status: 0 };
      openPricedDeal();
      fixture.detectChanges();
      const error = () => fixture.nativeElement.querySelector('[data-test="products-error"]') as HTMLElement | null;
      expect(component.lineItems).toEqual([]);
      expect(error()!.textContent).toContain('could not be read from the server');

      server.failReads = null;
      server.seedDealLine(OPP_ID, 'pbe-4', 1);
      (error()!.querySelector('a') as HTMLElement).click();
      fixture.detectChanges();
      expect(error()).toBeNull();
      expect(component.lineItems.map(i => i.pricebookEntryId)).toEqual(['pbe-4']);
    });

    it('asks before changing the price book in the edit form, then re-prices on the server what the new book sells', () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);
      addProduct('pbe-6', 1);
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.startEdit();
      component.editForm.pricebookId = 'pb-gulf-premium';
      component.saveEdit();
      expect(component.showChangePricebookConfirm).toBeTrue();
      expect(component.pricebookSwitchPlan).toEqual(jasmine.objectContaining({ amountBefore: 98000, amountAfter: 117000 }));
      expect(component.pricebookSwitchPlan!.removed.map(r => r.productName)).toEqual(['Annual Support Contract']);
      expect(dealLines().length).toBe(2);

      component.confirmPricebookChange();
      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({ priceBookId: 'pb-gulf-premium' }));
      // A deal with products has the amount the server rolls up from them: none is sent with the edit.
      expect(edit.calls.mostRecent().args[1].amount).toBeUndefined();
      expect(dealLines().map(i => [i.pricebookEntryId, i.quantity, i.unitPrice, i.discount, i.totalPrice]))
        .toEqual([['pbe-12', 2, 65000, 10, 117000]]);
      expect([component.opp!.pricebookId, component.opp!.amount]).toEqual(['pb-gulf-premium', 117000]);
    });

    it("keeps the deal's last amount when the new book sells none of its products, as the server does", () => {
      openPricedDeal();
      addProduct('pbe-6', 1);
      spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.startEdit();
      component.editForm.pricebookId = 'pb-gulf-premium';
      component.saveEdit();
      component.confirmPricebookChange();

      expect(dealLines()).toEqual([]);
      expect(component.opp!.pricebookId).toBe('pb-gulf-premium');
      expect(component.opp!.amount).toBe(8000);
    });

    it('saves a server deal price book on the server first, and keeps the old one when it refuses', () => {
      openServerOpp({ pricebookId: 'pb-standard' });
      const answer = new Subject<any>();
      const edit = spyOn(opps, 'edit').and.returnValue(answer.asObservable() as any);
      component.openChoosePricebook();
      component.chosenPricebookId = 'pb-egypt-2025';
      component.confirmPricebookChoice();
      expect(edit).toHaveBeenCalledWith(component.opp!.id, { priceBookId: 'pb-egypt-2025' });
      expect(component.opp!.pricebookId).toBe('pb-standard');

      answer.next({});
      expect(component.opp!.pricebookId).toBe('pb-egypt-2025');
      expect(component.showChoosePricebookModal).toBeFalse();

      edit.and.returnValue(throwError(() => ({ error: { detail: 'The price book is inactive: choose an active price book.' } })) as any);
      const toast = spyOn(messages, 'add');
      component.openChoosePricebook();
      component.chosenPricebookId = 'pb-standard';
      component.confirmPricebookChoice();
      expect(component.opp!.pricebookId).toBe('pb-egypt-2025');
      expect(component.showChoosePricebookModal).toBeTrue();
      expect(toastSummaries(toast)).toContain('error: Price Book not set');
    });

    it('switches from Standard to a Custom book in the picker, confirming what is re-priced and removed', () => {
      openPricedDeal();
      spyOn(opps, 'edit').and.returnValue(of({} as any));
      addProduct('pbe-1', 2, 10);
      addProduct('pbe-6', 1);

      const quotes = TestBed.inject(QuoteService);
      let quoteId = '';
      quotes.createQuoteFromOpportunity(OPP_ID, {}, component.opp).subscribe(r => { if (r.ok) { quoteId = r.value.id; } });
      quotes.startSync(quoteId, OPP_ID).subscribe();
      component.loadLineItems();
      component.loadQuotes();
      const toast = spyOn(messages, 'add');

      component.openChoosePricebook();
      expect(component.chosenPricebookId).toBe('pb-standard');
      component.chosenPricebookId = 'pb-egypt-2025';
      component.confirmPricebookChoice();
      expect(component.showSwapPricebookWarning).toBeTrue();
      expect(component.pricebookSwitchPlan).toEqual(jasmine.objectContaining({ amountBefore: 98000, amountAfter: 1440000 }));
      expect(dealLines().length).toBe(2);

      component.confirmPricebookChoice();

      expect(component.lineItems.map(i => [i.pricebookEntryId, i.quantity, i.unitPrice, i.discount, i.totalPrice]))
        .toEqual([['pbe-7', 2, 800000, 10, 1440000]]);
      expect([component.opp!.pricebookId, component.opp!.amount]).toEqual(['pb-egypt-2025', 1440000]);
      // The synced quote is priced from its deal's book: it takes the re-priced products.
      expect(toastSummaries(toast)).toEqual(jasmine.arrayContaining(['success: Price Book set', 'info: Synced quote updated']));
      expect(server.quoteLines.filter(l => l.quoteId === quoteId).map(l => l.pricebookEntryId)).toEqual(['pbe-7']);
      expect(component.syncedQuote?.id).toBe(quoteId);
    });
  });

  // ── Quotes ─────────────────────────────────────────────────────────────────
  const gateButton = (name: 'quote' | 'order'): HTMLButtonElement => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector(`[data-test="create-${name}"]`) as HTMLButtonElement;
  };
  const guidance = (name: 'quote' | 'order'): string =>
    ((fixture.nativeElement.querySelector(`[data-test="${name}-guidance"]`) as HTMLElement | null)?.textContent ?? '').trim();

  describe('Create Quote prerequisites', () => {
    const checklist = (): string[] => {
      fixture.detectChanges();
      return Array.from(fixture.nativeElement.querySelectorAll('[data-test="quote-checklist"] li') as NodeListOf<HTMLElement>)
        .map(li => `${li.querySelector('.pi-check-circle') ? 'done' : 'todo'}: ${li.textContent!.replace(/\((done|missing)\)/, '').trim()}`);
    };

    it('lists what the deal still needs, ticking each step off, and enables Create Quote once all are met', () => {
      openServerOpp({ stage: 'Meet & Present' });
      expect(gateButton('quote').disabled).toBeTrue();
      expect(checklist()).toEqual([
        'todo: Advance the opportunity to the Propose stage',
        'todo: Select a Price Book',
        'todo: Add products',
        'todo: Add a primary contact role',
      ]);
      expect(component.quoteGate.reason).toBe('To create a quote: advance the opportunity to the propose stage; select a price book; add products; add a primary contact role.');
      component.openCreateQuote();
      expect(component.showCreateQuoteModal).toBeFalse();

      openPricedDeal({ stage: 'Meet & Present' });
      addProduct('pbe-1', 1);
      expect(checklist()).toEqual([
        'todo: Advance the opportunity to the Propose stage',
        'done: Select a Price Book',
        'done: Add products',
        'todo: Add a primary contact role',
      ]);

      component.opp = { ...component.opp!, stage: 'Propose' };
      givePrimaryContact();
      expect(gateButton('quote').disabled).toBeFalse();
      expect(checklist()).toEqual([]);
      component.openCreateQuote();
      expect(component.showCreateQuoteModal).toBeTrue();
    });

    it('says why Create Quote is off under a section that already lists quotes', () => {
      openServerOpp({ stage: 'Negotiate' });
      component.quotes = [{ id: 'q1', quoteNumber: 'Q-1', name: 'One', status: 'Draft', isSyncing: false, grandTotal: 10, currency: 'USD' } as any];
      const note = (): string => {
        fixture.detectChanges();
        return ((fixture.nativeElement.querySelector('[data-test="quote-gate-note"]') as HTMLElement | null)?.textContent ?? '').trim();
      };
      expect(gateButton('quote').disabled).toBeTrue();
      expect(note()).toBe(component.quoteGate.reason);
      expect(note()).toContain('add products');
    });

    it('reads a tenant\'s own stage names, never blocks on a stage it does not know, and refuses a lost deal', () => {
      readyForQuote();
      component.opp = { ...component.opp!, stage: 'Proposal/Price Quote' };
      expect(component.quoteGate.allowed).toBeTrue();
      component.opp = { ...component.opp!, stage: 'Prospecting' };
      expect(component.quoteGate.allowed).toBeFalse();
      component.opp = { ...component.opp!, stage: '' };
      expect(component.quoteGate.allowed).toBeTrue();
      component.opp = { ...component.opp!, stage: 'Closed Lost' };
      expect(component.quoteGate.reason).toBe('Quotes cannot be created because this opportunity is Closed Lost.');
      expect(component.quoteGate.checklist).toBeUndefined();
    });

    it('closes Create Quote on a won deal and on a deal with an order, saying why on the button', () => {
      readyForQuote();
      component.opp = { ...component.opp!, stage: 'Closed Won' };
      fixture.detectChanges();
      expect(gateButton('quote').disabled).toBeTrue();
      expect(gateButton('quote').getAttribute('aria-label')).toBe('Create Quote: Quotes cannot be created because this opportunity is Closed Won.');

      component.opp = { ...component.opp!, stage: 'Negotiate' };
      component.orders = [{ id: 'o1', orderNumber: 'ORD-0001', status: 'Draft' } as any];
      expect(component.quoteGate.reason).toBe('Quotes cannot be created because this opportunity already has an order (ORD-0001).');
      component.orders = [{ id: 'o1', orderNumber: 'ORD-0001', status: 'Cancelled' } as any];
      expect(component.quoteGate.allowed).toBeTrue();
    });

    it('checks again on save: a product removed while the dialog was open stops the quote', () => {
      readyForQuote();
      component.loadQuotes();
      component.openCreateQuote();
      component.lineItems.forEach(i => component.deleteLineItem(i));
      component.saveCreateQuote();
      expect(component.quotes).toEqual([]);
      expect(component.createQuoteError).toContain('add products');
    });
  });

  describe('quotes', () => {
    const createQuote = (name = 'SNavCRM Proposal') => {
      component.opp = { ...component.opp!, stage: 'Propose' };
      givePrimaryContact();
      component.loadQuotes();
      component.openCreateQuote();
      component.newQuote.name = name;
      component.saveCreateQuote();
      return component.quotes.find(q => q.name === name)!;
    };

    const startSync = (quoteId: string) => {
      component.confirmStartSync(component.quotes.find(q => q.id === quoteId)!);
      expect(component.showStartSyncConfirm).toBeTrue();
      component.executeStartSync();
    };

    it('creates a quote on the server linked to the opportunity and its account, copying the products', () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);
      const toast = spyOn(messages, 'add');

      const quote = createQuote();

      expect(component.showCreateQuoteModal).toBeFalse();
      expect(quote).toEqual(jasmine.objectContaining({
        opportunityId: OPP_ID, accountId: ACCOUNT_ID, priceBookId: 'pb-standard', status: 'Draft', isSyncing: false, grandTotal: 90000,
      }));
      expect(server.quoteLines.filter(l => l.quoteId === quote.id).map(l => [l.pricebookEntryId, l.quantity, l.discount, l.totalPrice]))
        .toEqual([['pbe-1', 2, 10, 90000]]);
      expect(toastSummaries(toast)).toContain('success: Quote created');
    });

    it('needs a price book on the deal first: Create Quote stays disabled until one is chosen', () => {
      component.opp = { ...SEEDED_OPP, stage: 'Propose', pricebookId: undefined };
      givePrimaryContact();
      component.lineItems = [{ id: 'li-x' } as any];
      expect(component.quoteGate.allowed).toBeFalse();
      expect(component.quoteGate.checklist!.find(s => !s.done)!.label).toBe('Select a Price Book');
      component.openCreateQuote();
      expect(component.showCreateQuoteModal).toBeFalse();
    });

    it('editing the deal\'s products updates the synced quote and its total on the server, and says so', () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);
      const quote = createQuote();
      startSync(quote.id);
      const toast = spyOn(messages, 'add');

      addProduct('pbe-4', 3);

      const synced = component.quotes.find(q => q.id === quote.id)!;
      expect(server.quoteLines.filter(l => l.quoteId === quote.id).map(l => [l.pricebookEntryId, l.quantity, l.totalPrice]))
        .toEqual([['pbe-1', 2, 90000], ['pbe-4', 3, 6000]]);
      expect(synced.grandTotal).toBe(96000);
      expect(component.opp!.amount).toBe(96000);
      expect(toastSummaries(toast)).toContain('info: Synced quote updated');

      component.deleteLineItem(component.lineItems.find(i => i.pricebookEntryId === 'pbe-1')!);
      expect(component.quotes.find(q => q.id === quote.id)!.grandTotal).toBe(6000);
    });

    it('a quote that does not sync is left as it was when the deal\'s products change', () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);
      const quote = createQuote();
      addProduct('pbe-4', 3);
      expect(component.quotes.find(q => q.id === quote.id)!.grandTotal).toBe(90000);
    });

    it("syncing a quote on the server replaces the page's products and amount with the quote's", () => {
      openPricedDeal();
      addProduct('pbe-1', 2, 10);
      const quote = createQuote();
      TestBed.inject(QuoteService).addLineItems(quote.id, [{ priceBookEntryId: 'pbe-4', quantity: 3 }]).subscribe();
      const toast = spyOn(messages, 'add');

      startSync(quote.id);

      expect(component.syncedQuote?.id).toBe(quote.id);
      expect(component.lineItems.map(i => [i.pricebookEntryId, i.quantity, i.totalPrice]))
        .toEqual(jasmine.arrayWithExactContents([['pbe-1', 2, 90000], ['pbe-4', 3, 6000]]));
      expect(component.opp!.amount).toBe(96000);
      expect(server.writes).toContain(`POST Quotes/SyncQuote ${quote.id}`);
      expect(toastSummaries(toast)).toContain('success: Quote synced');
      // The server has no call that stops a sync, so the page offers none.
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Stop Sync');
    });

    it('keeps the quote in sync when the price book changes: it takes the re-priced products, so a later edit cannot bring the old ones back', () => {
      openPricedDeal();
      addProduct('pbe-1', 1);
      const quote = createQuote();
      startSync(quote.id);
      spyOn(opps, 'edit').and.returnValue(of({} as any));
      const toast = spyOn(messages, 'add');

      component.startEdit();
      component.editForm.pricebookId = 'pb-gulf-premium';
      component.saveEdit();
      component.confirmPricebookChange();

      expect(component.syncedQuote?.id).toBe(quote.id);
      expect(toastSummaries(toast)).toContain('info: Synced quote updated');
      const [line] = server.quoteLines.filter(l => l.quoteId === quote.id);
      expect(line.pricebookEntryId).toBe('pbe-12');

      TestBed.inject(QuoteService).updateLineItems(quote.id, [{ id: line.id, quantity: 5, unitPrice: 65000, discount: 0 }]).subscribe();
      // The quote's edit reaches the deal priced from the new book.
      expect(dealLines().map(i => [i.pricebookEntryId, i.quantity, i.unitPrice])).toEqual([['pbe-12', 5, 65000]]);
    });
  });

  // ── Orders ─────────────────────────────────────────────────────────────────
  describe('orders', () => {
    const createOrderButton = (): HTMLButtonElement | undefined => {
      fixture.detectChanges();
      return (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
        .find(b => (b.textContent || '').includes('Create Order'));
    };

    beforeEach(() => {
      // The account has no contracts (the server's list, read by account when an order is made).
      spyOn(TestBed.inject(ContractService), 'listForAccount').and.returnValue(of([]));
    });

    it('offers Create Order once the deal is Closed Won, making the order on the server from its products without changing the deal', () => {
      spyOn(TestBed.inject(AccountLifecycleService), 'onOpportunityWon').and.returnValue(of(null) as any);
      openPricedDeal();
      component.loadOrders();
      addProduct('pbe-1', 2, 10);
      addProduct('pbe-4', 3);
      expect(createOrderButton()!.disabled).toBeTrue();
      expect(component.orderGate.reason).toBe('Orders can be created once this opportunity is Closed Won.');

      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      component.confirmCloseWon();
      const button = createOrderButton();
      expect(button!.disabled).toBeFalse();

      edit.calls.reset();
      const writes = [...server.writes];
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      button!.click();

      // The order, then its two products, are written to the server; nothing is sent for the deal.
      expect(server.writes.slice(writes.length)).toEqual(['POST Orders', 'POST OrderLineItems', 'POST OrderLineItems']);
      expect(edit).not.toHaveBeenCalled();
      const order = component.activeOrder!;
      expect(order).toEqual(jasmine.objectContaining({ opportunityId: OPP_ID, accountId: ACCOUNT_ID, status: 'Draft', totalAmount: 96000 }));
      expect(server.fulfillment.orderLines.map(i => [i.productCode, i.quantity, i.unitPrice, i.discount, i.totalPrice])).toEqual([
        ['CRM-ENT-001', 2, 50000, 10, 90000],
        ['TRN-BAS-001', 3, 2000, 0, 6000],
      ]);
      expect(navigate).toHaveBeenCalledWith(['/crm/orders', order.id]);
      // One open order per deal.
      expect(createOrderButton()!.disabled).toBeTrue();
      expect(component.orderGate.reason).toBe(`This opportunity already has an order (${order.orderNumber}).`);
    });

    it("says why no order was made when the account's contracts cannot be read, and writes nothing", () => {
      spyOn(TestBed.inject(AccountLifecycleService), 'onOpportunityWon').and.returnValue(of(null) as any);
      openPricedDeal();
      component.loadOrders();
      addProduct('pbe-1', 2, 10);
      spyOn(opps, 'edit').and.returnValue(of({} as any));
      component.confirmCloseWon();
      (TestBed.inject(ContractService).listForAccount as jasmine.Spy).and
        .returnValue(throwError(() => ({ status: 503, error: { title: 'The CRM database is down.' } })));
      const toast = spyOn(messages, 'add');
      const writes = [...server.writes];

      createOrderButton()!.click();

      expect(server.writes).toEqual(writes);
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        summary: 'Order not created', detail: jasmine.stringContaining('The CRM database is down.'),
      }));
    });

    it('reads the deal\'s orders', () => {
      openPricedDeal();
      const crmOrder = server.fulfillment.seedOrder({ accountId: ACCOUNT_ID, opportunityId: OPP_ID, status: 'Activated' });
      (component as any).afterOppLoaded();
      fixture.detectChanges();

      expect(component.shownOrders.map(o => o.id)).toEqual([crmOrder.id]);
      expect(createOrderButton()).toBeDefined();
    });

    it('keeps its own empty state on a standalone CRM', () => {
      openPricedDeal();
      component.loadOrders();
      fixture.detectChanges();
      const empty = fixture.nativeElement.querySelector('[data-test="orders-empty"]') as HTMLElement;
      expect(empty.textContent).toContain('No orders yet.');
      expect(empty.textContent).not.toContain('made in the ERP');
      expect(empty.textContent).toContain('Orders can be created once this opportunity is Closed Won.');
    });

    it("reads the deal's orders from the server, says why when it cannot, and holds Create Order until it can", () => {
      openPricedDeal();
      server.failReads = { status: 503 };
      component.loadOrders();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-test="orders-error"]')?.textContent).toContain('could not be read from the server');

      server.failReads = null;
      server.fulfillment.seedOrder({ accountId: ACCOUNT_ID, opportunityId: OPP_ID, status: 'Activated' });
      (fixture.nativeElement.querySelector('[data-test="orders-error"] a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(component.orders.map(o => o.status)).toEqual(['Activated']);
      expect(fixture.nativeElement.querySelector('[data-test="orders-error"]')).toBeNull();
    });

    it('explains why an order cannot be created for a won deal with no products', () => {
      spyOn(TestBed.inject(AccountLifecycleService), 'onOpportunityWon').and.returnValue(of(null) as any);
      openPricedDeal();
      spyOn(opps, 'edit').and.returnValue(of({} as any));
      component.loadOrders();
      component.confirmCloseWon();

      expect(createOrderButton()!.disabled).toBeTrue();
      expect(guidance('order')).toBe('Add products to this opportunity to create an order.');
      component.createOrder();
      expect(component.orders).toEqual([]);
    });
  });

  // ── Campaign attribution ───────────────────────────────────────────────────
  describe('campaign attribution', () => {
    const campaign = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Spring Webinar', status: 'Planned' };

    it('saves a Primary Campaign Source from the edit form on the server, named from the campaigns', () => {
      openServerOpp();
      // As the server listed them when the page opened.
      component.campaigns = [campaign];
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.startEdit();
      expect(component.editForm.primaryCampaignId).toBeUndefined();
      component.editForm.primaryCampaignId = campaign.id;
      component.saveEdit();

      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({ primaryCampaignId: campaign.id }));
      expect(component.opp!.primaryCampaignId).toBe(campaign.id);
      expect(component.primaryCampaignName).toBe('Spring Webinar');
    });

    it('clears the Primary Campaign Source back to none', () => {
      component.campaigns = [campaign];
      component.opp = { ...SEEDED_OPP, primaryCampaignId: campaign.id };

      component.startEdit();
      component.editForm.primaryCampaignId = undefined;
      component.saveEdit();

      expect(component.opp!.primaryCampaignId).toBeUndefined();
    });
  });

  // ── Cases (Service Cloud alerting) ────────────────────────────────────────
  describe('service case alert', () => {
    const alertBanner = (): HTMLElement | null => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.pi-exclamation-triangle')?.closest('div[title]') ?? null;
    };

    const openAccountDeal = () => {
      openSeededOpp();
      component.opp = { ...component.opp!, accountId: ACCOUNT_ID, accountName: 'Veynor' };
    };

    it("asks the server for the account's newest open High-priority case, and shows no alert when there is none", () => {
      const ask = spyOn(TestBed.inject(CaseApiService), 'openHighPriorityFor').and.returnValue(of(null));
      openAccountDeal();
      component.loadCases();
      expect(ask).toHaveBeenCalledOnceWith(ACCOUNT_ID);
      expect(component.openHighPriorityCase).toBeNull();
      expect(alertBanner()).toBeNull();
    });

    it('alerts on the open High-priority case the server names, by its number and subject', () => {
      const outage = caseFromServer({ id: 'ca5eca5e-ca5e-4ca5-8ca5-ca5eca5eca5e', subject: 'Server outage', status: 'Escalated', priority: 'High', accountId: ACCOUNT_ID });
      spyOn(TestBed.inject(CaseApiService), 'openHighPriorityFor').and.returnValue(of(outage));
      openAccountDeal();
      component.loadCases();

      expect(component.openHighPriorityCase).toEqual(jasmine.objectContaining({ subject: 'Server outage', priority: 'High' }));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('CS-CA5ECA5E');
      expect(fixture.nativeElement.textContent).toContain('Server outage');
    });

    it('asks nothing for a deal on no account', () => {
      const ask = spyOn(TestBed.inject(CaseApiService), 'openHighPriorityFor');
      openSeededOpp();
      component.opp = { ...component.opp!, accountId: undefined };
      component.loadCases();
      expect(ask).not.toHaveBeenCalled();
      expect(component.openHighPriorityCase).toBeNull();
    });

    it('says when the cases could not be checked, with Try again', () => {
      const ask = spyOn(TestBed.inject(CaseApiService), 'openHighPriorityFor').and.returnValue(throwError(() => ({ status: 500, error: { title: 'Cases are down.' } })));
      openAccountDeal();
      component.loadCases();
      fixture.detectChanges();
      expect(component.casesError).toBe('Cases are down.');
      expect(fixture.nativeElement.querySelector('[data-test="cases-error"]')).not.toBeNull();

      ask.and.returnValue(of(null));
      component.loadCases();
      expect(component.casesError).toBe('');
    });
  });

  // ── Contact roles and Email recipients ────────────────────────────────────
  describe('contact roles and recipients', () => {
    const loadPeople = (accountEmail = 'info@veynor.example') => {
      spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, description: 'Veynor', email: accountEmail } as any));
      stubContactsPage();
      component.loadContactRoles();
    };

    describe('the Add Contact Role picker', () => {
      const picker = () => { fixture.detectChanges(); return fixture.nativeElement as HTMLElement; };
      const options = () => Array.from(picker().querySelectorAll('[data-test="contact-select"] option') as NodeListOf<HTMLOptionElement>)
        .map(o => `${o.disabled ? 'x ' : ''}${o.textContent!.trim()}`);

      it('names a contact saved with a full name only, else by its email', () => {
        openServerOpp();
        spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, email: '' } as any));
        stubContactsPage({ Data: [
          { id: 'c1c1c1c1-0000-4000-8000-000000000001', fullName: 'Huda Kamal', firstName: '', lastName: '', accountId: ACCOUNT_ID, email: 'huda@x.example' },
          { id: 'c1c1c1c1-0000-4000-8000-000000000002', fullName: '', firstName: '', lastName: '', accountId: ACCOUNT_ID, email: 'ops@x.example' },
        ] });
        component.openAddContactRoleModal();
        expect(options()).toEqual(['-- Select Contact --', 'Huda Kamal (huda@x.example)', 'ops@x.example']);
      });

      it('keeps a contact whose account id differs only in case, and lists each contact once', () => {
        const row = { id: 'c9', fullName: 'Lina Fares', accountId: ACCOUNT_ID.toUpperCase() };
        expect(toAccountContactOptions([row, { ...row }, { id: 'c8', fullName: 'Elsewhere', accountId: OTHER_ACCOUNT_ID }], ACCOUNT_ID).map(o => o.name))
          .toEqual(['Lina Fares']);
      });

      it('shows a clear message, with the way to the account, when the account has no contacts', () => {
        openServerOpp();
        spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, email: '' } as any));
        stubContactsPage({ Data: [] });
        component.openAddContactRoleModal();
        const empty = picker().querySelector('[data-test="contacts-empty"]')!;
        expect(empty.textContent).toContain('No contacts available for');
        expect(empty.textContent).toContain('Please add a contact to the account first.');
        expect(picker().querySelector('[data-test="contact-select"]')).toBeNull();
      });

      it('says when the contacts could not be read, rather than that there are none, and can try again', () => {
        openServerOpp();
        spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, email: '' } as any));
        const pageApi = TestBed.inject(CrmPageApi);
        const page = spyOn(pageApi, 'page').and.returnValue(throwError(() => ({ error: { detail: 'Gateway down' } })) as any);
        component.openAddContactRoleModal();
        expect(component.contactsError).toBeTruthy();
        expect(picker().querySelector('[data-test="contacts-empty"]')).toBeNull();
        expect(picker().querySelector('[data-test="contacts-error"]')!.textContent).toContain('Try again');

        page.and.returnValue(of({ items: [{ id: 'c1c1c1c1-0000-4000-8000-000000000003', fullName: 'Sami Noor', accountId: ACCOUNT_ID }], total: 1 }) as any);
        component.loadAccountPeople();
        expect(component.contactsError).toBe('');
        expect(component.accountContacts.map(c => c.name)).toEqual(['Sami Noor']);
      });

      it('reads the contacts again on open, and marks one that already has a role', () => {
        openServerOpp();
        spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, email: '' } as any));
        stubContactsPage();
        component.loadAccountPeople();
        const first = component.accountContacts[0];
        component.contactRoles = [{ id: 'r1', opportunityId: component.opp!.id, contactId: first.id, contactName: first.name, role: 'Influencer', isPrimary: true } as any];
        component.openAddContactRoleModal();
        expect(options()).toContain(`x ${first.name}${first.email ? ' (' + first.email + ')' : ''} (already has a role)`);
      });
    });

    it("offers the account's real contacts, and emails the account and them", () => {
      openServerOpp();
      loadPeople();

      expect(accounts.getById).toHaveBeenCalledWith(ACCOUNT_ID);
      // By name, as a picker lists them.
      expect(component.accountContacts.map(c => c.name)).toEqual(['Mary Buyer', 'Omar Saleh']);
      expect(cleanEmails(component.accountContactEmails)).toEqual(['info@veynor.example', 'omar@veynor.example']);

      fixture.detectChanges();
      component.openEmailDialog();
      expect(component.activityDialogs!.email.to).toBe('info@veynor.example');
    });

    it('adds roles from those contacts on the server, keeps one primary there, and removes one there', () => {
      openServerOpp();
      loadPeople();
      const http = TestBed.inject(HttpTestingController);
      const ROLE_1 = 'r0r0r0r0-0000-4000-8000-000000000001'.replace(/r/g, 'a');
      const ROLE_2 = 'r0r0r0r0-0000-4000-8000-000000000002'.replace(/r/g, 'a');
      const ROLE_2B = 'r0r0r0r0-0000-4000-8000-000000000003'.replace(/r/g, 'a');
      const created = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('OpportunityContactRoles/v1/'));

      component.openAddContactRoleModal();
      expect(component.newContactRole.isPrimary).toBeTrue();
      component.newContactRole = { contactId: PEOPLE.Data[0].id, role: 'Decision Maker', isPrimary: true };
      component.saveContactRole();
      const first = created();
      expect(first.request.body).toEqual({ opportunityId: OPP_ID, contactId: PEOPLE.Data[0].id, role: 'Decision Maker', isPrimary: true });
      expect(component.savingContactRole).toBeTrue();
      first.flush({ status: 200, data: { id: ROLE_1, opportunityId: OPP_ID, contactId: PEOPLE.Data[0].id, role: 'Decision Maker', isPrimary: true } });

      component.openAddContactRoleModal();
      expect(component.newContactRole.isPrimary).toBeFalse();
      component.newContactRole = { contactId: PEOPLE.Data[1].id, role: 'Influencer', isPrimary: false };
      component.saveContactRole();
      created().flush({ status: 200, data: { id: ROLE_2, opportunityId: OPP_ID, contactId: PEOPLE.Data[1].id, role: 'Influencer', isPrimary: false } });

      // The same contact twice is refused here, before the server is asked.
      component.newContactRole = { contactId: PEOPLE.Data[1].id, role: 'Other', isPrimary: false };
      component.saveContactRole();
      http.expectNone(r => r.method === 'POST' && r.url.endsWith('OpportunityContactRoles/v1/'));

      // Primary: there is no update, so the role is given again with isPrimary.
      component.setPrimaryContactRole(component.contactRoles[1]);
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`OpportunityContactRoles/v1/${ROLE_2}`)).flush({ status: 200, data: null });
      const again = created();
      expect(again.request.body).toEqual(jasmine.objectContaining({ contactId: PEOPLE.Data[1].id, isPrimary: true }));
      again.flush({ status: 200, data: { id: ROLE_2B, opportunityId: OPP_ID, contactId: PEOPLE.Data[1].id, role: 'Influencer', isPrimary: true } });
      expect(component.contactRoles.map(r => [r.contactName, r.role, r.isPrimary]))
        .toEqual([['Omar Saleh', 'Decision Maker', false], ['Mary Buyer', 'Influencer', true]]);

      // Removing asks first, then goes to the server.
      const confirm = spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').and.callFake((c: any) => { c.accept(); return null as any; });
      component.deleteContactRole(component.contactRoles[0]);
      expect(confirm).toHaveBeenCalledWith(jasmine.objectContaining({ key: 'contactRole', header: 'Remove Contact Role' }));
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`OpportunityContactRoles/v1/${ROLE_1}`)).flush({ status: 200, data: null });
      expect(component.contactRoles.map(r => r.contactName)).toEqual(['Mary Buyer']);
    });

    it('removes a role the server returned with the deal on the server, and from the list once it has', () => {
      openServerOpp();
      const ROLE = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';
      const OTHER = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d5';
      component.serverContactRoles = [
        { id: ROLE, opportunityId: OPP_ID, contactId: 'c-1', contactName: 'Omar Saleh', role: 'Decision Maker', isPrimary: true },
        { id: OTHER, opportunityId: OPP_ID, contactId: 'c-2', contactName: 'Mary Buyer', role: 'Influencer', isPrimary: false },
      ];
      component.loadContactRoles();
      spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').and.callFake((c: any) => { c.accept(); return null as any; });
      const http = TestBed.inject(HttpTestingController);
      const toast = spyOn(messages, 'add');

      // The gateway has no route yet: the role stays, and the page says why.
      component.deleteContactRole(component.contactRoles[0]);
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`OpportunityContactRoles/v1/${ROLE}`))
        .flush(null, { status: 404, statusText: 'Not Found' });
      expect(component.contactRoles.map(r => r.contactName)).toEqual(['Omar Saleh', 'Mary Buyer']);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', summary: 'Contact role not removed' }));

      component.deleteContactRole(component.contactRoles[0]);
      expect(component.removingContactRoleId).toBe(ROLE);
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`OpportunityContactRoles/v1/${ROLE}`)).flush({ status: 200, data: null });
      expect(component.removingContactRoleId).toBeNull();
      expect(component.contactRoles.map(r => r.contactName)).toEqual(['Mary Buyer']);
    });

    it("will not add a role without a contact and a role, or for someone outside the account's contacts", () => {
      openServerOpp();
      loadPeople();
      const toast = spyOn(messages, 'add');

      component.newContactRole = { contactId: '', role: 'Evaluator', isPrimary: false };
      component.saveContactRole();
      expect(toastSummaries(toast)).toContain('warn: Contact and Role are required');

      component.newContactRole = { contactId: PEOPLE.Data[2].id, role: 'Evaluator', isPrimary: false };
      component.saveContactRole();
      expect(component.contactRoles).toEqual([]);
    });

    it('disables Email, saying "No email address", when neither the account nor its contacts have one', () => {
      spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, description: 'Veynor' } as any));
      stubContactsPage({ Data: [{ id: PEOPLE.Data[0].id, fullName: 'Omar Saleh', accountId: ACCOUNT_ID }] });
      (component as any).isRealOpp = true;
      (component as any).loadRealOppAccountAndFinish({ id: OPP_ID, description: 'Veynor Renewal', accountId: ACCOUNT_ID, expectedCloseDate: '2026-10-14' });
      fixture.detectChanges();

      const toolbar: HTMLElement = fixture.nativeElement.querySelector('crm-activity-toolbar');
      expect((toolbar.querySelector('.cca-main') as HTMLButtonElement).disabled).toBeTrue();
      expect(toolbar.querySelector('.cca')!.getAttribute('title')).toBe('No email address');

      component.accountEmail = 'info@veynor.example';
      fixture.detectChanges();
      expect((toolbar.querySelector('.cca-main') as HTMLButtonElement).disabled).toBeFalse();
    });
  });

  // ── Activities ─────────────────────────────────────────────────────────────
  it('shows calls, tasks and meetings once the server has them, and reads them back from the server with real dates', () => {
    openServerOpp();
    fixture.detectChanges();
    const timeline = TestBed.inject(RecordTimelineService);
    spyOn(timeline, 'logCall').and.returnValue(of('00000000-0000-4000-8000-0000000000a1'));
    spyOn(timeline, 'logTask').and.returnValue(of('00000000-0000-4000-8000-0000000000a2'));
    spyOn(timeline, 'logMeeting').and.returnValue(of('00000000-0000-4000-8000-0000000000aa'));
    const start = new Date('2030-01-01T10:00:00');

    component.onActivitySave({ kind: 'call', assignedTo: 'user-1', subject: 'Call', parentId: null, comments: 'Intro', when: new Date(), callResult: null, durationMinutes: null, followUp: null, whoId: null, related: null });
    component.onActivitySave({ kind: 'task', subject: 'Send proposal', parentId: null, dueDate: null, priority: 'Normal', status: 'Not Started', assignedTo: 'u1', comments: '', whoId: null, related: null });
    component.onActivitySave({ kind: 'meeting', subject: 'Demo', parentId: null, description: '', start, end: new Date(start.getTime() + 3600000), location: '', whoId: null, related: null, attendees: [] });
    expect(component.activities.map(a => a.serverId).sort()).toEqual([
      '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000aa',
    ]);

    // Read again, they are the server's: nothing of them was kept on this device.
    spyOn(TestBed.inject(EmailLogService), 'forRecord').and.returnValue(of([]));
    const read = spyOn(timeline, 'read').and.returnValue(of([
      { id: '00000000-0000-4000-8000-0000000000a1', kind: 'call', subject: 'Call', date: '2030-01-01T09:00:00Z', done: true },
      { id: '00000000-0000-4000-8000-0000000000a2', kind: 'task', subject: 'Send proposal', date: '2030-01-03T09:00:00Z', done: false },
      { id: '00000000-0000-4000-8000-0000000000aa', kind: 'meeting', subject: 'Demo', date: '2030-01-01T10:00:00Z', done: false },
    ] as any));
    component.loadActivities();
    expect(read).toHaveBeenCalledWith({ opportunityId: OPP_ID });
    expect(component.activities.map(a => a.subject).sort()).toEqual(['Call', 'Demo', 'Send proposal']);
    expect(component.activities.every(a => a.date instanceof Date)).toBeTrue();
  });

  it('shows a loader while the activities are read, and the server\'s reason with Try again when they cannot be', () => {
    openServerOpp();
    const timeline = TestBed.inject(RecordTimelineService);
    spyOn(TestBed.inject(EmailLogService), 'forRecord').and.returnValue(of([]));
    const answer = new Subject<any[]>();
    const read = spyOn(timeline, 'read').and.returnValue(answer);
    component.loadActivities();
    expect(component.activitiesLoading).toBeTrue();
    answer.error({ status: 503, error: { title: 'Tasks are down.' } });
    expect(component.activitiesLoading).toBeFalse();
    expect(component.activitiesError).toBe('Tasks are down.');
    expect(component.activities).toEqual([]);

    read.and.returnValue(of([]));
    component.loadActivities();
    expect(component.activitiesError).toBe('');
  });

  it('keeps no meeting the server did not take, and the dialog says why', () => {
    openSeededOpp();
    fixture.detectChanges();
    const timeline = TestBed.inject(RecordTimelineService);
    spyOn(timeline, 'logMeeting').and.callFake(() => { timeline.lastFailure = 'No route.'; return of(null); });
    component.openEventDialog();
    const start = new Date('2030-01-01T10:00:00');
    component.onActivitySave({ kind: 'meeting', subject: 'Demo', parentId: null, description: '', start, end: new Date(start.getTime() + 3600000), location: '', whoId: null, related: null, attendees: [] });
    expect(component.activities.some(a => a.subject === 'Demo')).toBeFalse();
    expect(component.activityDialogs!.visible).toBeTrue();
    expect(component.activityDialogs!.failure).toBe('No route.');
  });

  // ── Server writes: what goes with the stage, and what a refusal does ───────
  describe('approval status', () => {
    // The tenant's OpportunityState rows, as the server sends them: by name, no description.
    const STATES = [
      { id: 'a0a0a0a0-0000-4000-8000-000000000001', name: 'Open' },
      { id: 'a0a0a0a0-0000-4000-8000-000000000002', name: 'Pending Approval' },
      { id: 'a0a0a0a0-0000-4000-8000-000000000003', name: 'Approved' },
      { id: 'a0a0a0a0-0000-4000-8000-000000000004', name: 'Rejected' },
    ];
    const openForApproval = () => {
      openServerOpp();
      (component as any).approvalStatesLookup = STATES;
      component.canChangeApprovalState = true;
      component.approvalState = 'Draft';
    };

    for (const stage of ['Closed Won', 'Closed Lost']) {
      it(`on a ${stage} deal offers no Approve, Reject or Reopen, and sends nothing`, () => {
        openForApproval();
        component.opp = { ...component.opp!, stage };
        const change = spyOn(opps, 'changeState').and.returnValue(of({} as any));
        fixture.detectChanges();

        const page = fixture.nativeElement as HTMLElement;
        expect(page.querySelector('[data-test="approval-actions"]')).toBeNull();
        expect(page.querySelector('[data-test="approval-locked"]')!.textContent).toContain(`${stage}: approval locked`);
        expect([component.canApprove(), component.canReject()]).toEqual([false, false]);
        component.approveOpportunity();
        component.rejectOpportunity();
        component.approvalState = 'Approved';
        expect(component.canResetApprovalState()).toBeFalse();
        component.resetApprovalState();
        expect(change).not.toHaveBeenCalled();
      });
    }

    it('on an open deal still offers Approve and Reject', () => {
      openForApproval();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-test="approval-actions"]')).not.toBeNull();
      expect([component.canApprove(), component.canReject()]).toEqual([true, true]);
    });

    it('approves on the server with the tenant\'s state id, and shows Approved only once the server saved it', () => {
      openForApproval();
      let answer!: (value: any) => void;
      const change = spyOn(opps, 'changeState').and.returnValue(new Observable<any>(sub => {
        answer = v => { sub.next(v); sub.complete(); };
      }));
      const toast = spyOn(messages, 'add');

      component.approveOpportunity();
      expect(change).toHaveBeenCalledOnceWith({ id: OPP_ID, stateId: STATES[2].id });
      expect(component.approvalSaving).toBeTrue();
      expect(component.approvalState).toBe('Draft');

      // A second click while it is saving sends nothing.
      component.approveOpportunity();
      expect(change).toHaveBeenCalledTimes(1);

      answer({ data: { id: OPP_ID, opportunityState: 'Approved' } });
      expect(component.approvalSaving).toBeFalse();
      expect(component.approvalState).toBe('Approved');
      expect(toastSummaries(toast)).toEqual(['success: Opportunity approved']);
    });

    it('keeps the status it had when the server refuses, and says why', () => {
      openForApproval();
      spyOn(opps, 'changeState').and.returnValue(throwError(() => ({ error: { title: 'That approval status does not exist for this tenant.' } })));
      const toast = spyOn(messages, 'add');

      component.rejectOpportunity();
      expect(component.approvalState).toBe('Draft');
      expect(component.approvalSaving).toBeFalse();
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
        severity: 'error', detail: 'That approval status does not exist for this tenant.' }));
    });

    it('does not show a change the server has not confirmed (out of reach, or no such state)', () => {
      openForApproval();
      const change = spyOn(opps, 'changeState').and.returnValue(throwError(() => ({ status: 0 })));
      component.approveOpportunity();
      expect(component.approvalState).toBe('Draft');
      expect(component.approvalSaving).toBeFalse();

      (component as any).approvalStatesLookup = STATES.filter(s => s.name !== 'Rejected');
      change.calls.reset();
      component.rejectOpportunity();
      expect(change).not.toHaveBeenCalled();
      expect(component.approvalState).toBe('Draft');
    });

    it('reads the saved status by its name from the server, so a refresh shows it', () => {
      (component as any).approvalStatesLookup = STATES;
      expect((component as any).approvalLabelOf({ opportunityState: 'Approved' }, 'Draft')).toBe('Approved');
      expect((component as any).approvalLabelOf({ opportunityState: 'Pending Approval' }, 'Draft')).toBe('Pending');
      expect((component as any).approvalLabelOf({ opportunityState: 'Open' }, 'Approved')).toBe('Draft');
      expect((component as any).approvalLabelOf({ opportunityStateId: STATES[3].id }, 'Draft')).toBe('Rejected');
      expect((component as any).approvalLabelOf({}, 'Draft')).toBe('Draft');
    });
  });

  describe('server writes', () => {
    it('puts the deal back and gives the server\'s reason when a stage change is refused', () => {
      openServerOpp({ stage: 'Meet & Present', probability: 40 });
      spyOn(opps, 'edit').and.returnValue(throwError(() => ({ error: { title: 'The stage is locked.' } })));
      const toast = spyOn(messages, 'add');

      component.moveToStage('Propose');

      expect(component.opp!.stage).toBe('Meet & Present');
      expect(component.opp!.probability).toBe(40);
      const refused = toast.calls.allArgs().find(a => a[0].summary === 'Stage not changed')![0];
      expect(refused.detail).toContain('The stage is locked.');
    });

    it('closes lost with the reason and a probability of 0, and shows the reason', () => {
      openServerOpp({ stage: 'Propose' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      component.lostReason = ' Price too high ';
      component.confirmCloseLost();

      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({
        opportunityStageId: STAGES[4].id, probability: 0, closedLostCase: 'Price too high',
      }));
      expect(component.opp!.lostReason).toBe('Price too high');
    });

    it('sends the edited amount and probability, which were never saved before', () => {
      openServerOpp({ stage: 'Propose' });
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));

      component.startEdit();
      component.editForm.amount = 80000;
      component.editForm.probability = 65;
      component.saveEdit();

      expect(edit).toHaveBeenCalledWith(OPP_ID, jasmine.objectContaining({ amount: 80000, probability: 65 }));
    });

    it('names every required field the edit is missing, and saves nothing', () => {
      openServerOpp();
      const edit = spyOn(opps, 'edit').and.returnValue(of({} as any));
      const toast = spyOn(messages, 'add');

      component.startEdit();
      component.editForm.amount = undefined;
      component.editForm.closeDate = '';
      component.saveEdit();

      expect(edit).not.toHaveBeenCalled();
      expect(toast.calls.mostRecent().args[0].detail).toBe('Please fill Amount, Close Date.');
    });
  });

  describe('the header ▾', () => {
    const labels = (items: any[]) => items.map(i => i.separator ? '—' : i.label);
    beforeEach(() => { component.access = { canUpdate: true, canDelete: true }; });

    it('closes Change Owner, Change Stage and Delete for a user without the opportunities permissions', () => {
      openServerOpp();
      component.access = { canUpdate: false, canDelete: false };
      expect(component.moreActions.filter(i => !i.separator).map(i => [i.label, i.disabled])).toEqual([
        ['Change Owner', true], ['Change Stage', true], ['Delete', true],
      ]);
      expect(component.moreActions.find(i => i.label === 'Change Stage')!.title).toBe('You do not have permission to edit opportunities.');
    });

    it('holds Change Owner, Change Stage and Delete; Edit and Close Won / Lost stay as buttons', () => {
      openServerOpp();
      expect(labels(component.moreActions)).toEqual(['Change Owner', 'Change Stage', '—', 'Delete']);
      expect(component.moreActions[3].styleClass).toBe('opp-menu-danger');
    });

    it('moves the stage from the ▾ as the path does, and keeps a closed deal\'s stage to its path', () => {
      openServerOpp();
      const move = spyOn(component, 'moveToStage');
      component.applyStageFromDialog(component.opp!.id, 'Propose').subscribe();
      expect(move).toHaveBeenCalledWith('Propose');
      expect(component.stageDialogOptions.map(o => o.value)).toEqual(['Qualify', 'Meet & Present', 'Propose', 'Negotiate']);

      component.opp = serverOpp({ stage: 'Closed Won' });
      const stage = component.moreActions.find(i => i.label === 'Change Stage')!;
      expect(stage.disabled).toBeTrue();
      expect(stage.title).toContain('reopened');
    });
  });

  it('its cases link opens the Cases list, which is under /crm/leads', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.viewCases();
    expect(navigate).toHaveBeenCalledOnceWith(['/crm/leads/service']);
  });

  describe('Back', () => {
    const router = () => TestBed.inject(Router);
    /** As if the app navigated here from `from`; null as opened from a pasted link or a reload. */
    const openedFrom = (from: string | null) => { (component as any).openedFrom = from; fixture.detectChanges(); };
    const backButton = () => fixture.nativeElement.querySelector('[data-test="opp-back"]') as HTMLButtonElement;

    it('names the page the deal was opened from', () => {
      openServerOpp();
      const cases: [string, string][] = [
        ['/crm/leads/account-detail/a1?tab=related', 'Back to Account'],
        ['/crm/leads/contact-detail/c1', 'Back to Contact'],
        ['/crm/leads/detail/l1', 'Back to Lead'],
        ['/crm/dashboard', 'Back to Dashboard'],
        ['/crm/quotes/q1', 'Back to Quote'],
        ['/crm/leads/opportunities-list?stage=Qualify', 'Back to Opportunities'],
        ['/crm/leads/campaigns', 'Back'],
      ];
      for (const [from, label] of cases) {
        openedFrom(from);
        expect(component.backLabel).withContext(from).toBe(label);
      }
      expect(backButton().textContent).toContain('Back');
    });

    it('goes back to that page as the browser would, so it keeps its tab and filters', () => {
      openServerOpp();
      openedFrom('/crm/leads/account-detail/a1');
      const back = spyOn(TestBed.inject(Location), 'back');
      const navigate = spyOn(router(), 'navigate').and.resolveTo(true);

      backButton().click();
      expect(back).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opened directly, goes up to the deal\'s account, else the opportunity list', () => {
      openServerOpp();
      openedFrom(null);
      const navigate = spyOn(router(), 'navigate').and.resolveTo(true);
      expect(component.backLabel).toBe('Back to Account');
      component.goBack();
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/account-detail', ACCOUNT_ID]);

      component.opp = serverOpp({ accountId: undefined });
      expect(component.backLabel).toBe('Back to Opportunities');
      component.goBack();
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/opportunities-list']);
    });

    it('a deleted deal goes back to the account it was opened from, but not to one of its own quotes', fakeAsync(() => {
      openServerOpp();
      spyOn(opps, 'delete').and.returnValue(of({} as any));
      const back = spyOn(TestBed.inject(Location), 'back');
      const navigate = spyOn(router(), 'navigate').and.resolveTo(true);

      openedFrom('/crm/leads/account-detail/a1');
      component.deleteOpp();
      tick(1600);
      expect(back).toHaveBeenCalledTimes(1);

      openedFrom('/crm/quotes/q1');
      component.deleteOpp();
      tick(1600);
      expect(back).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/crm/leads/opportunities-list']);
      flush();
    }));
  });
});
