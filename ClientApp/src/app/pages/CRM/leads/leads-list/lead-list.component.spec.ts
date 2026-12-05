import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { ListViewService } from '../../shared/list-view.service';
import { LeadsListComponent } from './lead-list.component';
import { LeadsService } from '../leads.service';
import { AccountsService } from '../../accounts/accounts.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';
import { CrmCommunicationActionsComponent } from '../../shared/communication/crm-communication-actions.component';
import { MAIL_APP_NOTE } from '../../shared/communication/communication-links';
import { DUPLICATE_CHECK_WARNING } from '../lead-account-match';
import { setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

describe('LeadsListComponent', () => {
  let component: LeadsListComponent;
  let fixture: ComponentFixture<LeadsListComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeadsListComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LeadsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /**
   * The gateway drops firstName/lastName from the lead read DTO, so a name-only Name column
   * rendered "-" on every row. Description is the fallback that survives it — a lead created
   * without one has its name saved into it. That chain was lost once already, in a merge that
   * left no diff behind (4903a22), and the list read "-" for weeks. These pin it.
   */
  describe('leadDisplayName', () => {
    it('still names a lead from its name line, now that the Description column is the note', () => {
      const row = TestBed.inject(LeadsService).fromLeadDto({ id: 'l1', description: 'test comp', note: 'Met at the expo' });
      expect(component.leadDisplayName(row)).toBe('test comp');
      expect(row.desc).toBe('Met at the expo');
    });

    it('falls back to description when the server returned no name fields', () => {
      expect(component.leadDisplayName({ description: 'test comp' })).toBe('test comp');
    });

    it('falls back to the code, and only then to a dash', () => {
      expect(component.leadDisplayName({ code: 'L-42' })).toBe('Lead L-42');
      expect(component.leadDisplayName({})).toBe('-');
    });

    it('still prefers the real name whenever the server does return it', () => {
      expect(component.leadDisplayName({ firstName: 'Fatma', lastName: 'Fares', description: 'record' }))
        .toBe('Fatma Fares');
      expect(component.leadDisplayName({ fullName: 'Fatma Fares', description: 'record' }))
        .toBe('Fatma Fares');
    });
  });

  /**
   * The lead read DTO carries no created date — the column is on the table, but LeadResult and
   * LeadResponse both drop it. The mapper used to fill in `new Date()` and this helper returned 0
   * for a missing date, so every row read "0d" and the Age filter matched on that invented number.
   */
  describe('getLeadAgeDays', () => {
    it('returns null when the server sent no created date, instead of claiming zero days', () => {
      expect(component.getLeadAgeDays(null)).toBeNull();
      expect(component.getLeadAgeDays(undefined)).toBeNull();
      expect(component.getLeadAgeDays('not a date')).toBeNull();
    });

    it('still counts the days when a real date is there', () => {
      const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
      expect(component.getLeadAgeDays(tenDaysAgo)).toBe(10);
      expect(component.getLeadAgeDays(new Date().toISOString())).toBe(0);
    });
  });

  /**
   * The list is fetched in one request (leadsPageEvent asks for 1000 rows) because search, the
   * filter dialog and duplicate detection all read `leads` as the complete set. paginatedLeads
   * used to return the whole filtered set anyway, so the table drew every row while the footer
   * said "Showing 1-25" and offered a page 2 that was already on screen. Under 25 rows the two
   * agreed and it looked fine, which is why it went unnoticed.
   */
  describe('Paging', () => {
    const makeLeads = (n: number, from = 0) =>
      Array.from({ length: n }, (_, i) => ({ id: `lead-${from + i}`, firstName: `Lead${from + i}`, lastName: 'X' }));
    /** Leads/page answers with the page asked for, out of `total` leads. */
    let total = 30;
    let page: jasmine.Spy;

    beforeEach(() => {
      total = 30;
      component.pageSize = 25;
      component.currentPage = 1;
      page = spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string, pageIndex: number, pageSize: number) => {
        if (entity !== 'Leads') { return of({ items: [], total: 0 }) as any; }
        const from = (pageIndex - 1) * pageSize;
        return of({ items: makeLeads(Math.max(0, Math.min(pageSize, total - from)), from), total }) as any;
      });
    });

    it('draws the page the server sent, and counts pages off its total', () => {
      component.loadLeadsFromApi();
      expect(component.paginatedLeads.length).toBe(25);
      expect(component.paginatedLeads[0].id).toBe('lead-0');
      expect(component.totalPages).toBe(2);
      expect(component.pagedRecordCount).toBe(30);
    });

    it('asks the server for the page turned to, and for page 1 again when the page size changes', () => {
      component.loadLeadsFromApi();
      component.goToPage(2);
      expect(page.calls.mostRecent().args.slice(0, 3)).toEqual(['Leads', 2, 25]);
      expect(component.paginatedLeads.length).toBe(5);
      expect(component.paginatedLeads[0].id).toBe('lead-25');

      component.pageSize = 50;
      component.onPageSizeChange();
      expect(page.calls.mostRecent().args.slice(0, 3)).toEqual(['Leads', 1, 50]);
      expect(component.currentPage).toBe(1);
    });

    it('counts pages off the server total, not the rows on the page', () => {
      total = 900;
      component.loadLeadsFromApi();
      expect(component.totalPages).toBe(36);
      expect(component.pagedRecordCount).toBe(900);
    });

    it('refuses a page number outside the range', () => {
      component.loadLeadsFromApi();
      component.goToPage(0);
      expect(component.currentPage).toBe(1);
      component.goToPage(3);
      expect(component.currentPage).toBe(1);
    });

    it('reports the row range it is actually showing', () => {
      component.loadLeadsFromApi();
      expect(component.pageFirstRow).toBe(1);
      expect(component.pageLastRow).toBe(25);

      component.goToPage(2);
      expect(component.pageFirstRow).toBe(26);
      expect(component.pageLastRow).toBe(30);
    });

    it('shows 0 rather than "1-0" when nothing is left to show', () => {
      total = 0;
      component.loadLeadsFromApi();
      expect(component.pageFirstRow).toBe(0);
      expect(component.pageLastRow).toBe(0);
      expect(component.totalPages).toBe(1);
    });
  });

  describe('Converted leads', () => {
    it('does not open the edit dialog, since the server answers the save with 409', () => {
      // The component declares its own MessageService, so the toast goes to that instance
      // rather than the one TestBed provides.
      const messages = fixture.debugElement.injector.get(MessageService);
      spyOn(messages, 'add');

      component.onEdit({ id: 'x', isConverted: true, description: 'record' });

      expect(component.displayNewLeadDialog).toBeFalse();
      expect(messages.add).toHaveBeenCalled();
    });
  });

  describe('Lead form', () => {
    it('shows a created lead as the first row straight away', () => {
      spyOn(component, 'loadLeadsFromApi');
      const existing = { id: 'old-lead', firstName: 'Old', lastName: 'Lead' };
      component.leads = [existing];
      component.filteredLeads = [existing];

      component.onLeadSaved({ id: 'new-lead', created: true, lead: { id: 'new-lead', firstName: 'Fresh', status: 'Contacted' } });

      expect(component.leads.map((l: any) => l.id)).toEqual(['new-lead', 'old-lead']);
      expect(component.filteredLeads[0]).toEqual(jasmine.objectContaining({ id: 'new-lead', status: 'Contacted' }));
      expect(component.loadLeadsFromApi).toHaveBeenCalled();
    });

    it('opens the form blank for New and with the lead for Edit', () => {
      component.onEdit({ id: 'b2', firstName: 'Mary' });
      expect(component.editingLead).toEqual(jasmine.objectContaining({ id: 'b2' }));
      expect(component.displayNewLeadDialog).toBeTrue();

      component.displayNewLeadDialog = false;
      component.openNewLead();
      expect(component.editingLead).toBeNull();
      expect(component.displayNewLeadDialog).toBeTrue();
    });
  });

  describe('Convert', () => {
    const lead = { id: 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', status: 'Qualified', title: 'CTO', email: 'mary@veynor.example' };
    // The accounts Convert looks for matches in: none unless a test puts some there.
    let accounts: any[];
    beforeEach(() => {
      accounts = [];
      // Convert searches Accounts/page for the company (and website): the server answers with these.
      spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake((entity: string) =>
        of(entity === 'Accounts' ? { items: accounts.map(a => ({ ...a })), total: accounts.length } : { items: [], total: 0 }));
    });
    const openDialog = () => {
      component.leadToConvert = { ...lead };
      component.convertData = {
        accountName: 'Veynor', contactFirstName: 'Mary', contactLastName: 'Buyer',
        contactPhone: '', contactEmail: 'mary@veynor.example',
        createOpportunity: true, opportunityName: 'Veynor', opportunityAmount: 1000, closeDate: new Date(),
      };
      component.displayConvertDialog = true;
    };

    it('submits one conversion however many times Convert is clicked while it runs', () => {
      const pending = new Subject<any>();
      const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(pending);
      openDialog();

      component.confirmConvertLead();
      component.confirmConvertLead();
      fixture.detectChanges();

      expect(convert).toHaveBeenCalledTimes(1);
      const button = Array.from(document.querySelectorAll<HTMLButtonElement>('button[label="Convert"]')).pop();
      expect(button?.disabled).toBeTrue();

      pending.error({ status: 500 });
      component.confirmConvertLead();
      expect(convert).toHaveBeenCalledTimes(2);
    });

    it('sends the contact name and title for the contact linked to the new account', () => {
      const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());
      openDialog();
      component.confirmConvertLead();

      expect(convert.calls.mostRecent().args[0].contactData).toEqual(jasmine.objectContaining({ firstName: 'Mary', lastName: 'Buyer', title: 'CTO' }));
    });

    it('creates the contact with a phone or an email, either one, and no First Name needed', () => {
      const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());
      openDialog();
      component.convertData.contactFirstName = '';
      component.convertData.contactEmail = '';
      component.confirmConvertLead();
      expect(convert).not.toHaveBeenCalled();

      component.convertData.contactPhone = '+20 100 000 0000';
      component.confirmConvertLead();
      expect(convert.calls.mostRecent().args[0].contactData).toEqual(jasmine.objectContaining({ lastName: 'Buyer', phone: '+20 100 000 0000' }));
    });

    it('asks for a missing Amount and Close Date in the dialog, and saves them on the lead before converting', () => {
      const service = TestBed.inject(LeadsService);
      const edit = spyOn(service, 'edit').and.returnValue(of({} as any));
      const convert = spyOn(service, 'convertLeadFull').and.returnValue(new Subject<any>());
      component.openConvertLead({ ...lead, status: 'Contacted', amount: null, expectedCloseDate: null });

      expect(component.displayConvertDialog).toBeTrue();
      expect(component.convertLeadMissing.map(m => m.key)).toEqual(['amount', 'expectedCloseDate']);
      component.confirmConvertLead();
      expect(convert).not.toHaveBeenCalled();

      component.convertData.opportunityAmount = 5000;
      component.convertData.closeDate = new Date(2026, 11, 31);
      component.confirmConvertLead();
      expect(edit).toHaveBeenCalledWith(lead.id, jasmine.objectContaining({ amount: 5000 }));
      expect(convert.calls.mostRecent().args[0].opportunityData).toEqual(jasmine.objectContaining({ amount: 5000, expectedCloseDate: '2026-12-31', name: 'Veynor' }));
    });

    describe('when an account like the lead\'s company exists', () => {
      const VEYNOR = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
      const open = () => {
        accounts = [{ id: VEYNOR, name: 'Veynor Ltd.', phone: '0100 123 4567', billingCity: 'Cairo', billingCountry: 'Egypt', code: 'CR-778', url: 'veynor.com' }];
        component.openConvertLead({ ...lead, amount: 1000, expectedCloseDate: '2030-12-31' });
      };

      it('shows the match with what tells it apart, and creates no account until the user confirms', () => {
        const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());
        open();
        fixture.detectChanges();

        expect(component.convertMatches.map(a => a.id)).toEqual([VEYNOR]);
        const panel = document.querySelector('crm-convert-account-matches')!.textContent!;
        ['Veynor Ltd.', '0100 123 4567', 'Cairo, Egypt', 'CR-778', 'veynor.com', 'Matched on Name',
          'Attach to Existing Account', 'Recommended', 'Attach to this account', 'Create New Account'].forEach(text => expect(panel).toContain(text));

        component.confirmConvertLead();
        expect(convert).not.toHaveBeenCalled();

        component.confirmNewAccount = true;
        component.confirmConvertLead();
        expect(convert).toHaveBeenCalledTimes(1);
        const params = convert.calls.mostRecent().args[0];
        expect(params.accountMode).toBe('new');
        expect(params.accountData?.allowDuplicate).toBeTrue();
      });

      it('converts into the matching account the user picks, creating none', () => {
        const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());
        open();
        component.useConvertAccount(component.convertMatches[0]);
        expect(component.convertMatches).toEqual([]);

        component.confirmConvertLead();
        const params = convert.calls.mostRecent().args[0];
        expect(params.accountMode).toBe('existing');
        expect(params.existingAccountId).toBe(VEYNOR);
        expect(params.accountData?.allowDuplicate).toBeUndefined();
      });

      it('sends no allowDuplicate for a company with no match', () => {
        const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());
        open();
        component.convertData.accountName = 'Umbrella';
        component.confirmConvertLead();
        expect(convert.calls.mostRecent().args[0].accountData?.allowDuplicate).toBeUndefined();
      });
    });

    it('does not open Convert for a lead the server says is converted', () => {
      component.openConvertLead({ ...lead, isConverted: true });
      expect(component.displayConvertDialog).toBeFalse();
    });
  });

  describe('the Lead Source and Unread columns', () => {
    const ME = '11111111-1111-4111-8111-111111111111';
    const OTHER = '22222222-2222-4222-8222-222222222222';
    beforeEach(() => setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`));
    afterEach(() => setAccessTokenForTesting(null));

    it('names the lead source, from the lookup when the server sent its id only', () => {
      (component as any).leadSourceNames = new Map([['5c5c5c5c-5c5c-45c5-85c5-5c5c5c5c5c5c', 'Partner Referral']]);
      expect(component.leadSourceLabel({ source: 'Web' })).toBe('Web');
      expect(component.leadSourceLabel({ leadSources: '5C5C5C5C-5C5C-45C5-85C5-5C5C5C5C5C5C' })).toBe('Partner Referral');
      expect(component.leadSourceLabel({})).toBe('');
      fixture.detectChanges();
      const headers = Array.from(fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLElement>).map(th => th.textContent!.trim());
      expect(headers).toContain('Lead Source');
      expect(headers).toContain('Unread');
    });

    it('flags a lead unread for its owner only, and only when the server says so', () => {
      expect(component.isUnreadByMe({ assignTo: ME, isUnreadByOwner: true })).toBeTrue();
      expect(component.isUnreadByMe({ assignTo: OTHER, isUnreadByOwner: true })).toBeFalse();
      expect(component.isUnreadByMe({ assignTo: ME, isUnreadByOwner: false })).toBeFalse();
      // LeadResponse has no Unread By Owner yet: nothing is flagged rather than a guess.
      expect(component.isUnreadByMe({ assignTo: ME })).toBeFalse();
    });
  });

  describe('list views', () => {
    const ME = '11111111-1111-4111-8111-111111111111';
    const OTHER = '22222222-2222-4222-8222-222222222222';
    let page: jasmine.Spy;
    const asked = (): ServerPageQuery => page.calls.mostRecent().args[3];
    const pick = (label: string) => component.onViewChange(component.listViews.find(v => v.label === label));

    beforeEach(() => {
      setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`);
      page = spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({ items: [], total: 0 }) as any);
    });
    afterEach(() => setAccessTokenForTesting(null));

    it('opens on All Leads, every lead, and has no view the server cannot answer', () => {
      expect(component.listViews.map(v => v.label)).toEqual(['All Leads', 'All Open Leads', 'My Unread Leads', 'Today\'s Leads']);
      expect(component.selectedViewLabel).toBe('All Leads');
      component.loadLeadsFromApi();
      expect(asked().filters).toEqual({});
    });

    it('All Open Leads leaves converted leads out, on the server', () => {
      pick('All Open Leads');
      expect(asked().filters).toEqual({ IsConverted: 'false' });
    });

    it('My Unread Leads is the user\'s leads the server marks unread, whatever their state', () => {
      pick('My Unread Leads');
      expect(asked().filters).toEqual({ IsUnreadByOwner: 'true', AssignTo: ME });
    });

    it('Today\'s Leads starts at midnight where the user is', () => {
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      pick('Today\'s Leads');
      expect(asked().filters).toEqual({ CreatedAt: { value: midnight.toISOString(), op: 'gte' } });
    });

    it('goes back to page 1 and to every lead when All Leads is picked again', () => {
      pick('All Open Leads');
      component.currentPage = 3;
      pick('All Leads');
      expect(page.calls.mostRecent().args[1]).toBe(1);
      expect(asked().filters).toEqual({});
    });

    it('narrows the view with the filter panel, and the panel\'s choice stands on a column both set', () => {
      component.filterCompany = 'Acme';
      component.filterOwner = OTHER;
      pick('My Unread Leads');
      expect(asked().filters).toEqual({ IsUnreadByOwner: 'true', AssignTo: OTHER, Company: { value: 'Acme', op: 'like' } });
    });

    const saved = (filters: Record<string, unknown>) => ({ id: 'v1', name: 'Mine', entityType: 'lead', visibility: 'OnlyMe' as const, filters, isMine: true });

    it('a saved view shows what it kept, not the built-in view picked before it', () => {
      pick('My Unread Leads');
      component.onSavedViewChange(saved({ filterCompany: 'Acme' }));
      expect(component.selectedViewLabel).toBe('Mine');
      expect(asked().filters).toEqual({ Company: { value: 'Acme', op: 'like' } });
    });

    it('a saved view\'s filters leave with it: All Leads is then every lead', () => {
      component.onSavedViewChange(saved({ filterCompany: 'Acme', searchTerm: 'veynor' }));
      pick('All Leads');
      expect(component.views.selected).toBeNull();
      expect(component.filterCompany).toBe('');
      expect(asked().search).toBe('');
      expect(asked().filters).toEqual({});
    });

    it('a view cloned from a built-in one keeps that view', () => {
      pick('Today\'s Leads');
      const cloned = (component as any).currentFilters();
      expect(cloned.listView).toBe('today');
      pick('All Leads');
      component.onSavedViewChange(saved(cloned));
      expect(Object.keys(asked().filters!)).toEqual(['CreatedAt']);
    });

    it('sorts by the Unread column on the server', () => {
      component.sortBy('unread');
      expect(asked().sort).toEqual({ field: 'IsUnreadByOwner', dir: 'asc' });
      component.sortBy('unread');
      expect(asked().sort).toEqual({ field: 'IsUnreadByOwner', dir: 'desc' });
    });

    const headerKeys = () => { fixture.detectChanges(); return Array.from(fixture.nativeElement.querySelectorAll('table.sf-table thead th[data-column]') as NodeListOf<HTMLElement>).map(th => th.getAttribute('data-column')); };

    it('draws its columns from the definitions: the standard ones by default, Name always first', () => {
      expect(headerKeys()).toEqual(['name', 'title', 'company', 'source', 'phone', 'email', 'status', 'age', 'owner', 'unread', 'labels']);
      component.columns.apply(['industry', 'email', 'city']);
      expect(headerKeys()).toEqual(['name', 'industry', 'email', 'city']);
    });

    it('a saved view brings back its columns and its sort, and All Leads the defaults again', () => {
      component.onSavedViewChange({ ...saved({}), columns: ['name', 'company', 'website'], sort: { field: 'company', direction: 'desc' } });
      expect(headerKeys()).toEqual(['name', 'company', 'website']);
      expect(asked().sort).toEqual({ field: 'Company', dir: 'desc' });
      pick('All Leads');
      expect(headerKeys().length).toBe(11);
      expect(asked().sort ?? null).toBeNull();
    });

    it('keeps the columns and sort on screen in what Save Filters, Columns & Sort sends', () => {
      const update = spyOn(TestBed.inject(ListViewService), 'update').and.callFake((v: any, change: any) => of({ ...v, ...change }));
      component.onSavedViewChange(saved({}));
      component.columns.apply(['name', 'email']);
      component.sortBy('email');
      component.views.saveFilters();
      expect(update).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'v1' }),
        jasmine.objectContaining({ columns: ['name', 'email'], sort: { field: 'email', direction: 'asc' } }));
    });
  });

  describe('Send Email', () => {
    const mail = () => fixture.debugElement.queryAll(By.directive(CrmCommunicationActionsComponent))
      .find(d => d.componentInstance.label === 'Send Email')!;
    const main = () => mail().nativeElement.querySelector('.cca-main') as HTMLButtonElement;

    it('opens the ticked leads in the mail app and says nothing was sent', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      component.filteredLeads = [{ id: 'l1', email: 'mary@veynor.example', selected: true }, { id: 'l2', email: 'no@veynor.example' }];
      fixture.detectChanges();
      const open = spyOn(mail().componentInstance, 'openUrl');

      main().click();

      expect(open).toHaveBeenCalledOnceWith('mailto:mary@veynor.example');
      expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ severity: 'info', detail: MAIL_APP_NOTE }));
    });

    it('is closed until a ticked lead has an address, and has no composer that could claim to send', () => {
      component.filteredLeads = [{ id: 'l1', email: 'mary@veynor.example' }];
      fixture.detectChanges();
      expect(main().disabled).toBeTrue();
      expect((component as any).sendRealEmail).toBeUndefined();
      expect(document.body.textContent).not.toContain('Send Now');
    });
  });

  it('asks no List API Name in the list view dialog: it was never sent', () => {
    component.openDialog('new');
    fixture.detectChanges();
    expect(document.body.textContent).toContain('List Name');
    expect(document.body.textContent).not.toContain('List API Name');
  });

  describe('the duplicate check on Convert', () => {
    const lead = { id: 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', website: 'veynor.example',
      status: 'Qualified', email: 'mary@veynor.example', amount: 1000, expectedCloseDate: '2030-12-31' };

    it('warns once when the accounts could not be searched, and the lead can still be converted', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(throwError(() => ({ status: 500 })));
      const convert = spyOn(TestBed.inject(LeadsService), 'convertLeadFull').and.returnValue(new Subject<any>());

      component.openConvertLead(lead);

      expect(toast.calls.allArgs().filter(([message]) => message === DUPLICATE_CHECK_WARNING).length).toBe(1);
      expect(component.convertAccountsLoading).toBeFalse();
      component.confirmConvertLead();
      expect(convert).toHaveBeenCalledTimes(1);
    });

    it('says nothing when the search answered, whatever it found', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      spyOn(TestBed.inject(CrmPageApi), 'page').and.returnValue(of({ items: [], total: 0 }) as any);
      component.openConvertLead(lead);
      expect(toast).not.toHaveBeenCalledWith(DUPLICATE_CHECK_WARNING);
    });
  });

  describe('the row menu', () => {
    it('reads View Details, Edit, Change Owner, Change Status, then Convert, then Delete, closed without the permission', () => {
      component.access = { canUpdate: true, canDelete: false };
      component.toggleRowMenu({} as any, { id: 'l1', isConverted: false });
      const labels = component.rowActions.filter(i => !i.separator).map(i => i.label);
      expect(labels).toEqual(['View Details', 'Edit', 'Change Owner', 'Change Status', 'Convert', 'Add to Campaign', 'Delete']);
      const del = component.rowActions.find(i => i.label === 'Delete')!;
      expect(del.disabled).toBeTrue();
      expect(del.title).toContain('permission to delete leads');
      expect(component.rowActions.find(i => i.label === 'Edit')!.disabled).toBeFalse();
    });
  });
  describe('Assign Label on converted leads', () => {
    const lead = (id: string, extra: any = {}) => ({ id, firstName: 'L', lastName: id, status: 'New', selected: true, ...extra });

    it('leaves converted leads out: they are read-only', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      component.filteredLeads = [lead('l1'), lead('l2', { isConverted: true, status: 'Converted' })] as any;
      component.openAssignLabel();
      expect(component.showAssignLabelModal).toBeTrue();
      expect(component.labelTargetIds).toEqual(['l1']);
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ summary: '1 converted lead left out' }));
    });

    it('does not open at all when every selected lead is converted', () => {
      const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
      component.filteredLeads = [lead('l2', { isConverted: true, status: 'Converted' })] as any;
      component.openAssignLabel();
      expect(component.showAssignLabelModal).toBeFalse();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'Converted leads are read-only' }));
    });
  });
});
