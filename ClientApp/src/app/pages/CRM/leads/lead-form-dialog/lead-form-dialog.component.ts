import { isAdvancedStatus, leadStatusLabel, missingAdvancedFields, openLeadStatuses } from '../lead-status-workflow';
import { parseLocalDate, toLocalDateString } from '../../shared/local-date.util';
import { Component, ElementRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CrmPageApi } from '../../shared/server-paging';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';

import { LeadsService } from '../leads.service';
import { DUPLICATE_CHECK_WARNING } from '../lead-account-match';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { CrmUser, CrmUsersService } from '../../shared/crm-users.service';
import { currentUserId, currentUserName } from '../../shared/user-display.util';
import { COUNTRIES, INDUSTRIES, isValidWebsite, SALUTATIONS, STATE_OPTIONS } from './lead-form-options';

/** What a save reports back: the lead as the list shows it, and whether it is a new one. */
export interface LeadFormSaved {
  id: string | null;
  lead: any;
  created: boolean;
}

/**
 * The New / Edit Lead form. One form for every page that creates or edits a lead, so the lead
 * page's Edit is the list's Edit: the lead page used to have its own form, which showed only
 * some of the fields, had no layout, and never saved the status it showed.
 *
 * Creating goes through LeadsService.add, editing through saveLeadEdit (PUT Leads/v1 with the
 * id in the body). The status is not part of either request: it follows the save through
 * ChangeLeadState, on create always and on edit only when it changed. A refusal keeps the form
 * open with what was typed and says why; nothing of it is kept on the device.
 */
@Component({
  selector: 'crm-lead-form-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DialogModule, ButtonModule, DropdownModule, InputTextModule,
    InputTextareaModule, CalendarModule],
  templateUrl: './lead-form-dialog.component.html',
  styleUrls: ['./lead-form-dialog.component.scss'],
})
export class LeadFormDialogComponent implements OnInit, OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** The lead to edit; null or omitted for a new one. */
  @Input() lead: any = null;
  /** The leads already there, for the duplicate check on a new lead. */
  @Input() existingLeads: any[] = [];
  @Output() saved = new EventEmitter<LeadFormSaved>();
  /** A new lead matched one already there; the page can point it out. */
  @Output() duplicate = new EventEmitter<any>();
  /** The lead this one duplicates, shown at the form's top with a link to it; null when none. */
  duplicateFound: { id: string; name: string; company: string; matchedOn: string } | null = null;

  newLead: any = {};
  leadSubmitted = false;
  saving = false;
  /** Which button is saving, so the spinner shows on the one that was pressed. */
  savingAndNew = false;

  @ViewChild('formBody') private formBody?: ElementRef<HTMLElement>;
  @ViewChild('firstNameInput') private firstNameInput?: ElementRef<HTMLInputElement>;

  readonly salutations = SALUTATIONS;
  readonly industries = INDUSTRIES;
  readonly countries = COUNTRIES;
  readonly stateOptions = STATE_OPTIONS;
  /**
   * The Lead Status choices: the open statuses (New, Contacted, Nurturing). Closing a lead goes
   * through its path or the list's Change Status (Unqualified, with a reason) or Convert
   * (Converted), never this form. A lead already closed keeps its own status in the list.
   */
  leadStatuses: { label: string; value: string | null; stateId?: string }[] = [];
  /** Every state the tenant has, as loaded. */
  private tenantStatuses: { label: string; value: string | null; stateId?: string }[] = [];
  /** The Expected Close Date as the calendar holds it; saved as a plain date. */
  closeDate: Date | null = null;
  users: CrmUser[] = [];
  LeadSources: { label: string; value: string }[] = [];
  leadSourcesLoading = true;
  leadSourcesLoadFailed = false;

  private readonly namePattern = /^[\p{L}\p{N}\s.\-'&,]*$/u;
  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;

  constructor(
    private leadsService: LeadsService,
    private messageService: MessageService,
    private crmUsers: CrmUsersService,
    private pageApi: CrmPageApi,
  ) {}

  get isEditMode(): boolean {
    return !!this.lead?.id;
  }

  ngOnInit(): void {
    this.crmUsers.users().subscribe(list => this.users = list);
    // The tenant's lead states, so the dropdown offers only what ChangeLeadState can save.
    this.leadsService.getLeadStatusOptions().subscribe(options => {
      this.tenantStatuses = options;
      this.refreshStatusChoices();
      // A form opened before the states arrived may hold New for a tenant without it.
      if (!this.isEditMode && this.newLead.status && !options.some(o => o.value === this.newLead.status)) {
        this.newLead.status = null;
      }
    });
    this.leadsService.getLeadSource().subscribe({
      next: list => { this.LeadSources = list; this.leadSourcesLoading = false; },
      error: () => { this.LeadSources = []; this.leadSourcesLoading = false; this.leadSourcesLoadFailed = true; },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['visible'] && this.visible) || (changes['lead'] && this.visible)) {
      this.fill();
    }
  }

  close(visible: boolean): void {
    if (visible) { return; }
    this.visible = false;
    this.visibleChange.emit(false);
  }

  ownerName(userId: string | null | undefined): string {
    return this.users.find(u => u.id === userId)?.name ?? '';
  }

  private refreshStatusChoices(): void {
    const open = openLeadStatuses(this.tenantStatuses.map(o => o.value));
    const own = this.isEditMode ? (this.lead?.status || '').trim() : '';
    const names = own && !open.some(s => s.toLowerCase() === own.toLowerCase()) ? [...open, own] : open;
    this.leadStatuses = names.map(name => ({
      label: name === own ? leadStatusLabel(this.lead) : name,
      value: name,
      stateId: this.tenantStatuses.find(o => o.value === name)?.stateId,
    }));
  }

  /**
   * Brings the first field the save stopped on into view and puts the cursor in it. The toast
   * alone named a field below the fold, so Save looked as if it did nothing.
   */
  private showFirstProblem(): void {
    setTimeout(() => {
      const message = this.formBody?.nativeElement.querySelector<HTMLElement>('.field-error-msg');
      const field = message?.parentElement?.querySelector<HTMLElement>('input:not([type=hidden]), textarea');
      (field || message)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      field?.focus?.({ preventScroll: true });
    });
  }

  /** After Save & New: back to the top of the blank form, ready for the next lead's name. */
  private startOver(): void {
    setTimeout(() => {
      const content = this.formBody?.nativeElement.closest('.p-dialog-content');
      if (content) { content.scrollTop = 0; }
      this.firstNameInput?.nativeElement.focus({ preventScroll: true });
    });
  }

  /** The form for the lead being edited, or a blank one. */
  private fill(): void {
    this.refreshStatusChoices();
    this.closeDate = this.isEditMode ? parseLocalDate(this.lead?.expectedCloseDate) : null;
    this.leadSubmitted = false;
    if (this.isEditMode) {
      const lead = this.lead;
      this.newLead = {
        ...lead,
        salutation: lead.salutation || '',
        company: lead.company || '',
        phone: lead.phone || '',
        noOfEmployees: lead.noOfEmployees ?? lead.employees ?? null,
        status: lead.status || null,
        leadStateId: lead.leadStateId || (typeof lead.leadState === 'object' ? lead.leadState?.id : null),
      };
      return;
    }
    this.resetForm();
  }

  /** The existing lead's page; the form closes on the way there. */
  duplicateLink(id: string): string[] { return ['/crm/leads/detail', id]; }

  private resetForm(): void {
    this.duplicateFound = null;
    this.leadSubmitted = false;
    // New when the tenant has it (or before its states have loaded); otherwise no status, so
    // the form asks for one rather than holding a status the server cannot save.
    const newStatus = this.leadStatuses.find(s => s.value === 'New');
    this.newLead = {
      status: newStatus || !this.leadStatuses.length ? 'New' : null,
      leadStateId: newStatus?.stateId || null,
      firstName: '', lastName: '', company: '', email: '', phone: '', salutation: '', title: '',
      desc: '', arabicDescription: '', industry: '', annualRevenue: null, noOfEmployees: null,
      website: '', country: '', city: '', street: '', state: '', zip: '', amount: null,
      account: null, currency: null, leadType: null, leadSources: null, note: '',
      // A new lead is the signed-in user's until they pick someone else.
      assignTo: currentUserId() || null,
      owner: currentUserName(),
    };
  }

  // ── Validation ───────────────────────────────────────────────

  isCompanyValid(lead: any): boolean {
    return !!lead.company?.trim();
  }
  isPhoneValidForLead(lead: any): boolean {
    return !lead.phone || this.phonePattern.test(lead.phone.trim());
  }
  isEmailValidForLead(lead: any): boolean {
    return !lead.email || this.emailPattern.test(lead.email.trim());
  }
  get isWebsiteValid(): boolean {
    return isValidWebsite(this.newLead.website);
  }
  get isCityValid(): boolean {
    if (!this.newLead.city) return true;
    return this.namePattern.test(this.newLead.city) && this.newLead.city.length <= 50;
  }
  get isZipValid(): boolean {
    if (!this.newLead.zip) return true;
    return /^[0-9A-Za-z\-\s]{3,10}$/.test(this.newLead.zip.trim());
  }
  get isAmountValid(): boolean {
    if (this.newLead.amount === null || this.newLead.amount === '' || this.newLead.amount === undefined) return true;
    return Number(this.newLead.amount) >= 0;
  }
  get isStreetValid(): boolean {
    if (!this.newLead.street) return true;
    return this.newLead.street.length <= 100;
  }
  get isNoOfEmployeesValid(): boolean {
    if (this.newLead.noOfEmployees === null || this.newLead.noOfEmployees === '' || this.newLead.noOfEmployees === undefined) return true;
    return Number(this.newLead.noOfEmployees) >= 0;
  }
  get isAnnualRevenueValid(): boolean {
    if (this.newLead.annualRevenue === null || this.newLead.annualRevenue === '' || this.newLead.annualRevenue === undefined) return true;
    return Number(this.newLead.annualRevenue) >= 0;
  }
  get isDescValid(): boolean {
    if (!this.newLead.desc) return true;
    return this.newLead.desc.length <= 200;
  }
  /** Nurturing asks for the deal's Amount and Expected Close Date (lead-status-workflow). */
  get dealFieldsRequired(): boolean {
    return isAdvancedStatus(this.newLead?.status);
  }
  get amountMissing(): boolean {
    return missingAdvancedFields({ amount: this.newLead?.amount, expectedCloseDate: this.closeDate }, this.newLead?.status || '')
      .some(m => m.key === 'amount');
  }
  get closeDateMissing(): boolean {
    return missingAdvancedFields({ amount: this.newLead?.amount, expectedCloseDate: this.closeDate }, this.newLead?.status || '')
      .some(m => m.key === 'expectedCloseDate');
  }
  get isLeadFormValid(): boolean {
    return this.leadFormProblems.length === 0;
  }
  /**
   * What stops the lead from saving, one entry per field, for the warning to name. It used to
   * name every rule at once ("Lead Status, First Name, Last Name and Title...") whatever was
   * actually wrong, and named Title, which is not required. Company is, per the agreed form spec.
   */
  get leadFormProblems(): string[] {
    const lead = this.newLead;
    return [
      !lead.status && 'Lead Status is required',
      // Nurturing asks for the deal's amount and close date, as everywhere else.
      ...missingAdvancedFields({ amount: lead.amount, expectedCloseDate: this.closeDate }, lead.status || '')
        .map(m => `${m.label} is required for ${lead.status}`),
      !lead.firstName?.trim() && 'First Name is required',
      !lead.lastName?.trim() && 'Last Name is required',
      !this.isCompanyValid(lead) && 'Company is required',
      !this.isWebsiteValid && 'Website is not a valid address',
      !this.isDescValid && 'Description is too long (200 characters at most)',
      !this.isPhoneValidForLead(lead) && 'Phone is not a valid number',
      !this.isEmailValidForLead(lead) && 'Email is not a valid address',
      // These showed their error under the field and still saved; they stop the save now as well.
      !this.isStreetValid && 'Street is too long (100 characters at most)',
      !this.isCityValid && 'City is not a valid city name',
      !this.isZipValid && 'Zip/Postal Code is not valid',
      !this.isAmountValid && 'Amount cannot be negative',
      !this.isNoOfEmployeesValid && 'No. of Employees cannot be negative',
      !this.isAnnualRevenueValid && 'Annual Revenue cannot be negative',
    ].filter((p): p is string => !!p);
  }

  // ── Save ─────────────────────────────────────────────────────

  saveLead(isSaveAndNew = false): void {
    if (this.saving) { return; }
    this.duplicateFound = null;
    this.leadSubmitted = true;
    if (!this.isLeadFormValid) {
      this.messageService.add({
        severity: 'warn', summary: 'Missing or Invalid Fields',
        detail: this.leadFormProblems.join('. ') + '.', life: 5000,
      });
      this.showFirstProblem();
      return;
    }
    if (!this.isEditMode) {
      const match = this.findDuplicateLead(this.newLead);
      if (match) { this.reportDuplicate(this.newLead, match); return; }
      // The list holds one page of leads: the server is asked for any lead with the same email, phone or name.
      this.saving = true;
      this.serverDuplicateOf(this.newLead).subscribe(found => {
        this.saving = false;
        if (found) { this.reportDuplicate(this.newLead, found); return; }
        this.persistLead(isSaveAndNew);
      });
      return;
    }
    this.persistLead(isSaveAndNew);
  }

  /** A lead on the server with the same email, phone, name or company, found by searching for each of them. */
  private serverDuplicateOf(lead: any): Observable<any | null> {
    const terms = [lead.email, lead.phone, `${lead.firstName || ''} ${lead.lastName || ''}`.trim(), lead.account]
      .map(t => (typeof t === 'string' ? t.trim() : '')).filter(t => t.length >= 3);
    if (!terms.length) { return of(null); }
    let searchFailed = false;
    return forkJoin([...new Set(terms)].map(term => this.pageApi.page('Leads', 1, 20, { search: term }).pipe(
      map(page => page.items.map((d: any) => this.leadsService.fromLeadDto(d))),
      catchError(() => { searchFailed = true; return of([] as any[]); }),
    ))).pipe(map(lists => {
      // The user is told and the save goes on: only a match the server did answer with stops it.
      if (searchFailed) { this.messageService.add(DUPLICATE_CHECK_WARNING); }
      return this.matchIn(lists.flat(), lead);
    }));
  }

  private persistLead(isSaveAndNew: boolean): void {
    const wasEditing = this.isEditMode;
    const form = {
      ...this.newLead,
      owner: this.ownerName(this.newLead.assignTo) || this.newLead.owner,
      expectedCloseDate: this.closeDate ? toLocalDateString(this.closeDate) : null,
    };
    const status = form.status;
    const statusChanged = !wasEditing || status !== this.lead?.status;
    const save$: Observable<any> = wasEditing
      ? this.leadsService.saveLeadEdit(this.lead.id, form)
      : this.leadsService.add(this.leadsService.toLeadDto(form));

    this.saving = true;
    this.savingAndNew = isSaveAndNew;
    save$.subscribe({
      next: (res: any) => {
        const leadId: string | null = wasEditing ? this.lead.id : (res?.data?.id ?? null);
        const row = wasEditing
          ? { ...this.lead, ...form }
          : { ...this.leadsService.fromLeadDto({ ...this.leadsService.toLeadDto(form), ...(res?.data ?? {}) }), status, owner: form.owner };
        const finish = () => {
          this.saving = false;
          this.saved.emit({ id: leadId, lead: row, created: !wasEditing });
          if (isSaveAndNew) {
            // Save & New keeps the dialog open on a blank form; say the last one was saved, or the
            // cleared form reads as the lead having been thrown away.
            const savedName = [form.firstName, form.lastName].filter(Boolean).join(' ') || 'The lead';
            this.resetForm();
            this.startOver();
            this.messageService.add({ severity: 'success', summary: 'Lead saved', detail: `${savedName} was saved. Enter the next lead.`, life: 3000 });
          } else {
            this.messageService.add({ severity: 'success', summary: wasEditing ? 'Lead updated' : 'Lead created', life: 3000 });
            this.close(false);
          }
        };
        if (!status || !statusChanged) { finish(); return; }
        if (!leadId) {
          // New is where the server starts a lead, so there is nothing to report for it.
          if (status !== 'New') {
            this.messageService.add({
              severity: 'warn', summary: 'Status not saved',
              detail: `The lead was saved, but the server did not return its id, so its status could not be set to "${status}".`,
              life: 6000,
            });
          }
          finish();
          return;
        }
        this.leadsService.setLeadStatus(leadId, status).subscribe({
          next: () => finish(),
          error: (error: unknown) => {
            this.messageService.add({
              severity: 'error', summary: 'Status not changed',
              detail: extractApiErrorMessage(error, `The lead was saved, but its status could not be changed to "${status}".`),
              life: 6000,
            });
            finish();
          },
        });
      },
      error: (error: unknown) => {
        this.saving = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to save lead.') });
      },
    });
  }

  /** A lead already there with the same phone, company, email or name. */
  findDuplicateLead(lead: any): any | null {
    return this.matchIn(this.existingLeads, lead);
  }

  private matchIn(candidates: any[], lead: any): any | null {
    const norm = (v: unknown) => (typeof v === 'string' ? v : '').toLowerCase().trim();
    const phone = (lead.phone || '').replace(/\s+/g, '');
    const account = norm(lead.account);
    const email = norm(lead.email);
    const fullName = `${norm(lead.firstName)} ${norm(lead.lastName)}`.trim();
    return candidates.find(existing => {
      if (existing.id && existing.id === lead.id) { return false; }
      return (!!phone && phone === (existing.phone || '').replace(/\s+/g, ''))
        || (!!account && account === norm(existing.account))
        || (!!email && email === norm(existing.email))
        || (!!fullName && fullName === `${norm(existing.firstName)} ${norm(existing.lastName)}`.trim());
    }) || null;
  }

  private reportDuplicate(lead: any, duplicate: any): void {
    const norm = (v: unknown) => (typeof v === 'string' ? v : '').toLowerCase().trim();
    const matchedOn: string[] = [];
    const phone = (lead.phone || '').replace(/\s+/g, '');
    if (phone && (duplicate.phone || '').replace(/\s+/g, '') === phone) matchedOn.push('Phone');
    if (norm(lead.account) && norm(duplicate.account) === norm(lead.account)) matchedOn.push('Account');
    if (norm(lead.email) && norm(duplicate.email) === norm(lead.email)) matchedOn.push('Email');
    const fullName = `${norm(lead.firstName)} ${norm(lead.lastName)}`.trim();
    if (fullName && `${norm(duplicate.firstName)} ${norm(duplicate.lastName)}`.trim() === fullName) matchedOn.push('Name');
    const name = `${duplicate.firstName || ''} ${duplicate.lastName || ''}`.trim() || 'Lead';
    const company = duplicate.company || duplicate.account || '';
    this.messageService.add({
      severity: 'error', summary: 'Duplicate Lead Found',
      detail: `Already registered — matched on ${matchedOn.join(' / ')}: "${name}" (${company || '—'}). Open it from the link in the form.`,
      life: 8000,
    });
    // The same at the form's top, with a link to the lead: a toast cannot carry one.
    this.duplicateFound = duplicate.id
      ? { id: String(duplicate.id), name, company, matchedOn: matchedOn.join(' / ') }
      : null;
    this.formBody?.nativeElement.closest('.p-dialog-content')?.scrollTo?.({ top: 0, behavior: 'smooth' });
    this.duplicate.emit(duplicate);
  }
}
