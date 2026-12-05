import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { CalendarModule } from 'primeng/calendar';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { CrmDataService } from '../crm-data.service';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { LeadsService } from '../leads.service';
import { ContactService } from '../../contacts/contact.service';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { CrmLookupItem } from '../../crm-lookup.util';
import { stageForId, DEFAULT_OPPORTUNITY_STAGE } from '../../opportunities/opportunity-stage.util';
import { unwrapEnvelope } from '../../api/crm-api.contract';
import { parseServerTimestamp } from '../../crm-payload.util';
import { CrmPageApi } from '../../shared/server-paging';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';
import { DashboardService } from '../../dashboard/dashboard.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { PHONE_OR_EMAIL_HINT, PHONE_OR_EMAIL_MESSAGE, hasPhoneOrEmail } from '../../contacts/contact-reachability';

/**
 * The CRM landing page.
 *
 * Everything on it used to come from CrmDataService's seeded arrays — two leads, three
 * contacts, three accounts, three opportunities — so the four cards always read 2 / 3 / 3 / 3
 * and $75,010 (10 + 50,000 + 25,000) whatever the tenant actually held. It now loads from the
 * same endpoints the list pages use, through the same services, so the page agrees with them.
 *
 * Each card is the first small page of its list (newest first), and its count is that page's
 * total: the server's own count, not the length of what was read. The new-lead count and the open
 * pipeline are the server's totals (Dashboard/GetSummary), the same figures the Dashboard shows.
 * No list is read whole.
 */
@Component({
  selector: 'app-crm-home',
  standalone: true,
  imports: [CrmDatePipe, CrmRecordPickerComponent, CommonModule, RouterModule, FormsModule, DialogModule,
    CalendarModule, ToastModule, CurrencyPipe, DatePipe],
  providers: [MessageService],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class CrmHomeComponent implements OnInit {
  readonly phoneOrEmailHint = PHONE_OR_EMAIL_HINT;

  leads: any[] = [];
  contacts: any[] = [];
  opportunities: any[] = [];
  accounts: any[] = [];
  recentRecords: any[] = [];

  currentDate = new Date();

  // Stats
  // Null is a figure the server could not give: it shows a dash, never a 0 that reads as "none".
  totalLeads: number | null = 0;
  newLeads: number | null = 0;
  totalOpportunities: number | null = 0;
  totalContacts: number | null = 0;
  totalAccounts: number | null = 0;
  totalRevenue: number | null = 0;
  /** What could not be read, for the note under the figures. */
  unreadFigures: string[] = [];

  private stagesLookup: CrmLookupItem[] = [];
  private readonly pageApi = inject(CrmPageApi);
  private readonly dashboardService = inject(DashboardService);
  /** Lead sources, from the lookup — this field is sent as an id, not as the word shown. */
  leadSources: { label: string; value: string }[] = [];

  // ══════════ Create forms ══════════
  showNewLead = false;
  newLead: any = this.emptyLead();
  showNewContact = false;
  newContact: any = this.emptyContact();
  showNewOpportunity = false;
  newOpportunity: any = this.emptyOpportunity();
  /** One save at a time: the buttons are disabled while a request is in flight. */
  saving = false;

  private destroyRef = inject(DestroyRef);

  constructor(
    private crmData: CrmDataService,
    private leadsService: LeadsService,
    private contactService: ContactService,
    private opportunitiesService: OpportnitiesService,
    private messageService: MessageService,
  ) {}

  ngOnInit(): void {
    // The stages come first because a stage name is resolved through them while the records are
    // being mapped (a record's account name comes with its page). A failed lookup leaves the
    // field blank rather than holding the whole page back.
    forkJoin({
      stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([] as CrmLookupItem[]))),
      sources: this.leadsService.getLeadSource().pipe(catchError(() => of([] as any[]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ stages, sources }) => {
        this.stagesLookup = stages;
        this.leadSources = sources;
        this.loadRecords();
      });
  }

  private loadRecords(): void {
    // The smallest page the server serves (5 or fewer gives its default of 10).
    const CARD_PAGE = 6;
    // Not an empty page: the card says the read failed, not that there is nothing.
    const notRead = { Data: [] as any[], TotalCount: 0, failed: true };
    const firstPage = (entity: string) => this.pageApi.page(entity, 1, CARD_PAGE).pipe(
      map(page => ({ Data: page.items as any[], TotalCount: page.total, failed: false })),
      catchError(() => of(notRead)));

    forkJoin({
      // Through the service: it maps a lead's state id to its status with the states it caches.
      leads: this.leadsService.LoadDate({ first: 0, rows: CARD_PAGE } as any).pipe(catchError(() => of(notRead as any))),
      contacts: firstPage('Contacts'),
      accounts: firstPage('Accounts'),
      opportunities: firstPage('Opportunitys'),
      summary: this.dashboardService.getSummary({}).pipe(map(body => unwrapEnvelope<any>(body) ?? {}), catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ leads, contacts, accounts, opportunities, summary }) => {
        const leadRows = (leads.Data || []).map((d: any) => this.leadsService.fromLeadDto(d));
        const contactRows = (contacts.Data || []).map((d: any) => this.toContactRow(d));
        const oppRows = (opportunities.Data || []).map((d: any) => this.toOpportunityRow(d));

        this.totalLeads = leads.failed ? null : leads.TotalCount ?? leadRows.length;
        this.totalContacts = contacts.failed ? null : contacts.TotalCount ?? contactRows.length;
        this.totalAccounts = accounts.failed ? null : accounts.TotalCount ?? (accounts.Data || []).length;
        this.totalOpportunities = opportunities.failed ? null : opportunities.TotalCount ?? oppRows.length;

        this.newLeads = summary ? Number(summary.newLeadCount) || 0 : null;
        // Open pipeline only — the same figure the Dashboard and Analytics call Open Pipeline.
        this.totalRevenue = summary ? Number(summary.openAmount) || 0 : null;
        this.unreadFigures = [
          ...(this.totalLeads === null ? ['leads'] : []),
          ...(this.totalContacts === null ? ['contacts'] : []),
          ...(this.totalAccounts === null ? ['accounts'] : []),
          ...(this.totalOpportunities === null ? ['opportunities'] : []),
          ...(summary ? [] : ['the new lead count and open pipeline']),
        ];

        // The cards show a handful each.
        this.leads = leadRows.slice(0, 5);
        this.contacts = contactRows.slice(0, 5);
        this.opportunities = oppRows.slice(0, 5);
        this.accounts = (accounts.Data || []).slice(0, 3);

        this.recentRecords = [
          ...this.leads.slice(0, 2).map((x: any) => ({
            name: `${x.firstName || ''} ${x.lastName || ''}`.trim() || '—',
            type: 'Lead', icon: 'pi pi-users', color: 'var(--brand-primary)'
          })),
          ...this.contacts.slice(0, 2).map((x: any) => ({
            name: `${x.firstName || ''} ${x.lastName || ''}`.trim() || '—',
            type: 'Contact', icon: 'pi pi-user', color: 'var(--brand-primary)'
          })),
          ...this.opportunities.slice(0, 2).map((x: any) => ({
            name: x.name || '—',
            type: 'Opportunity', icon: 'pi pi-star', color: 'var(--brand-gold-dark)'
          })),
        ];
      });
  }

  /**
   * The page projection returns a contact's name as one fullName field, so first and last are
   * split back out the way the Contacts list does it.
   */
  private toContactRow(dto: any): any {
    const [firstName, ...rest] = (dto.fullName || '').split(' ');
    return {
      id: dto.id,
      firstName: dto.firstName || firstName || '',
      lastName: dto.lastName || rest.join(' '),
      accountName: dto.$names?.account || dto.accountName || '',
      phone: dto.phone,
      email: dto.email,
    };
  }

  /** An opportunity's name is carried in `description`; its amount is the server's, rolled up from its products there. */
  private toOpportunityRow(dto: any): any {
    return {
      id: dto.id,
      name: dto.description,
      accountName: dto.$names?.account || dto.accountName || '',
      accountId: dto.accountId,
      stage: stageForId(this.stagesLookup, dto.opportunityStageId) || DEFAULT_OPPORTUNITY_STAGE,
      closeDate: dto.expectedCloseDate,
      ownerAlias: dto.assignTo?.text ?? dto.assignTo ?? '',
      amount: dto.amount,
      currencyCode: dto.currencyCode,
      createdDate: parseServerTimestamp(dto.createdAt),
    };
  }

  getStatusColor(status: string): string {
    const map: any = {
      'New': 'var(--brand-primary)', 'Contacted': 'var(--brand-success)',
      'Qualified': 'var(--brand-secondary)', 'Unqualified': 'var(--brand-danger)'
    };
    return map[status] || 'var(--brand-text-secondary)';
  }

  getInitials(name: string): string {
    return name
      .split(' ')
      .filter(p => p.length > 0)
      .map(p => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  getStageColor(stage: string): string {
    const map: any = {
      'Qualify': 'var(--brand-primary)', 'Propose': 'var(--brand-secondary)',
      'Negotiate': 'var(--brand-warning)', 'Closed Won': 'var(--brand-success)', 'Closed Lost': 'var(--brand-danger)'
    };
    return map[stage] || 'var(--brand-text-secondary)';
  }

  // ════════════════════════ Creating records ════════════════════════
  //
  // Each of these posts through the same service method its own list page uses, so a record
  // added here is built from the same contract and reaches the same endpoint. They used to
  // call CrmDataService.add*(), which only pushed onto an array in memory: the record never
  // left the browser, and it appeared in no list, including this page's own.

  private warn(detail: string): void {
    this.messageService.add({ severity: 'warn', summary: 'Required', detail });
  }

  /**
   * Shared tail of the three saves. The list is reloaded rather than having the new record
   * pushed onto it, so what the page shows is what the server holds — including the fields
   * the create response leaves out.
   */
  private afterSave(entity: string, keepOpen: boolean, close: () => void, reset: () => void): void {
    this.saving = false;
    this.messageService.add({ severity: 'success', summary: 'Saved', detail: `${entity} created.` });
    if (keepOpen) { reset(); } else { close(); }
    this.loadRecords();
  }

  private onSaveError(err: unknown, fallback: string): void {
    this.saving = false;
    this.messageService.add({
      severity: 'error', summary: 'Error',
      detail: extractApiErrorMessage(err, fallback),
    });
  }

  // ── Lead ──────────────────────────────────────────────────────────
  private emptyLead() {
    return {
      status: 'New', salutation: '', firstName: '', lastName: '',
      company: '', title: '', website: '', desc: '',
      phone: '', email: '', country: '', street: '', city: '',
      state: '', zip: '', emailOptOut: false,
      employees: null, annualRevenue: null, leadSource: '', industry: ''
    };
  }

  openNewLead(): void {
    this.newLead = this.emptyLead();
    this.showNewLead = true;
  }

  closeNewLead(): void { this.showNewLead = false; }

  saveNewLead(keepOpen: boolean = false): void {
    // CreateLeadValidator requires all three; refusing here saves a round trip to a 400.
    if (!this.newLead.firstName?.trim() || !this.newLead.lastName?.trim() || !this.newLead.company?.trim()) {
      this.warn('First Name, Last Name and Company are required.');
      return;
    }
    if (this.saving) { return; }
    this.saving = true;

    // toLeadDto resolves the status to a leadStateId through the states the service cached
    // while loading the list above, and passes leadSource straight through as leadSourceId.
    this.leadsService.add(this.leadsService.toLeadDto(this.newLead))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterSave('Lead', keepOpen,
          () => this.showNewLead = false,
          () => this.newLead = this.emptyLead()),
        error: (err) => this.onSaveError(err, 'Failed to create the lead.'),
      });
  }

  // ── Contact ───────────────────────────────────────────────────────
  private emptyContact() {
    return { firstName: '', lastName: '', accountId: '', accountName: '', title: '', phone: '', email: '' };
  }

  openNewContact(): void {
    this.newContact = this.emptyContact();
    this.showNewContact = true;
  }

  closeNewContact(): void { this.showNewContact = false; }

  saveNewContact(keepOpen: boolean = false): void {
    if (!this.newContact.lastName?.trim()) {
      this.warn('Last Name is required.');
      return;
    }
    if (!hasPhoneOrEmail(this.newContact.phone, this.newContact.email)) {
      this.warn(PHONE_OR_EMAIL_MESSAGE);
      return;
    }
    // Every contact belongs to an account: the server refuses one without it.
    const contact = this.contactService.toContactDto(this.newContact, this.pickedAccount(this.newContact));
    if (!contact.accountId) {
      this.warn('Account Name: pick the account this contact works for.');
      return;
    }
    if (this.saving) { return; }
    this.saving = true;

    this.contactService.add(contact)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterSave('Contact', keepOpen,
          () => this.showNewContact = false,
          () => this.newContact = this.emptyContact()),
        error: (err) => this.onSaveError(err, 'Failed to create the contact.'),
      });
  }

  // ── Opportunity ───────────────────────────────────────────────────
  private emptyOpportunity() {
    return { name: '', accountId: '', accountName: '', closeDate: null, description: '' };
  }

  openNewOpportunity(): void {
    this.newOpportunity = this.emptyOpportunity();
    this.showNewOpportunity = true;
  }

  closeNewOpportunity(): void { this.showNewOpportunity = false; }

  saveNewOpportunity(keepOpen: boolean = false): void {
    if (!this.newOpportunity.name?.trim() || !this.newOpportunity.accountName?.trim() || !this.newOpportunity.closeDate) {
      this.warn('Opportunity Name, Account Name and Close Date are required.');
      return;
    }
    if (this.saving) { return; }
    this.saving = true;

    const payload = { ...this.newOpportunity, closeDate: this.toIsoDate(this.newOpportunity.closeDate) };
    this.opportunitiesService.add(this.opportunitiesService.toOpportunityDto(payload, this.pickedAccount(this.newOpportunity)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterSave('Opportunity', keepOpen,
          () => this.showNewOpportunity = false,
          () => this.newOpportunity = this.emptyOpportunity()),
        error: (err) => this.onSaveError(err, 'Failed to create the opportunity.'),
      });
  }

  /** The account picked on a form, as the DTO builders look an account up by its name. */
  private pickedAccount(form: { accountId?: string; accountName?: string }): { id: string; name: string }[] {
    return form.accountId ? [{ id: form.accountId, name: form.accountName || '' }] : [];
  }

  /** The calendar hands back a Date; the request carries the day, with no time or zone. */
  private toIsoDate(date: Date): string {
    const d = new Date(date);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
}
