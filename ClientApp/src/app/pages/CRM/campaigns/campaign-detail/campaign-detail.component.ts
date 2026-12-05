import { CAMPAIGN_TYPE_OPTIONS, campaignAcceptsMembers, closedCampaignReason, hasResponded, initialMemberStatus, memberStatusesFor } from '../../shared/campaigns/campaign-member-status';
import { CrmPageApi, asLoadResult } from '../../shared/server-paging';
import { inject, Component, DestroyRef, OnInit, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MessageService, MenuItem } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { CalendarModule } from 'primeng/calendar';
import { InputNumberModule } from 'primeng/inputnumber';
import { ToastModule } from 'primeng/toast';
import { TabViewModule } from 'primeng/tabview';
import { MenuModule, Menu } from 'primeng/menu';
import { TooltipModule } from 'primeng/tooltip';
import { CampaignApiService, CampaignMemberTarget, CrmCampaignMember, campaignFailureText } from '../campaign.service';
import { CrmRecordNotesComponent } from '../../shared/attachments/crm-record-notes.component';
import { CrmRecordFilesComponent } from '../../shared/attachments/crm-record-files.component';
import { RecordAttachmentsService, attachmentErrorText } from '../../shared/attachments/record-attachments.service';
import { CheckboxModule } from 'primeng/checkbox';
import { Subscription, catchError, forkJoin, map, of } from 'rxjs';
import { OpportnitiesService } from '../../opportunities/opportnities.service';
import { stageForId } from '../../opportunities/opportunity-stage.util';
import {
  CampaignAttributed, CampaignPerformance, CampaignRevenueRollup, campaignAndDescendants, campaignPerformance, rollupCampaignRevenue,
} from '../../shared/campaign-attribution';
import { LeadsService } from '../../leads/leads.service';
import { ContactService } from '../../contacts/contact.service';
import { AccountsService } from '../../accounts/accounts.service';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

/** How many leads or contacts the Add dialogs list for a search. */
const ADD_MEMBERS_PAGE = 50;

@Component({
  selector: 'app-campaign-detail',
  templateUrl: './campaign-detail.component.html',
  styleUrl: './campaign-detail.component.scss',
  standalone: true,
  imports: [CrmDatePipe, 
    CrmDescriptionComponent,
    CommonModule, FormsModule, RouterModule, DialogModule, ButtonModule,
    InputTextModule, DropdownModule, CalendarModule, InputNumberModule,
    ToastModule, TabViewModule, MenuModule, TooltipModule, CheckboxModule,
    CrmRecordNotesComponent, CrmRecordFilesComponent,
  ],
  providers: [MessageService]
})
export class CampaignDetailComponent implements OnInit {
  private readonly pageApi = inject(CrmPageApi);
  private readonly campaignApi = inject(CampaignApiService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('actionMenu') actionMenu!: Menu;
  @ViewChild(CrmRecordNotesComponent) notesCard?: CrmRecordNotesComponent;

  campaign: any = null;
  campaignId = '';
  /** The campaign (and the campaigns around it) as read from the server; a loader while it is read, or why it could not be. */
  loadState: 'loading' | 'ready' | 'notFound' | 'error' = 'loading';
  loadError = '';
  /** This campaign's and its sub-campaigns' members are being read, or why they could not be. */
  membersLoading = false;
  membersError = '';
  /** A member is being added, changed or removed. */
  memberBusy = false;
  private loadSub?: Subscription;
  private membersSub?: Subscription;
  activeTab = 'related';

  // Edit
  displayEditDialog = false;
  displayDeleteDialog = false;
  displayAddLeadsDialog = false;
  displayAddContactsDialog = false;
  editForm: any = {};

  // Campaign Members
  members: CrmCampaignMember[] = [];
  leads: any[] = [];
  contacts: any[] = [];
  selectedLeads: any[] = [];
  selectedContacts: any[] = [];
  /** The Add Leads / Add Contacts lists are being read from the server. */
  loadingLeads = false;
  loadingContacts = false;
  /** Why a list could not be read, shown in its dialog. */
  leadsError = '';
  contactsError = '';
  /** Search box of each dialog. */
  leadSearch = '';
  contactSearch = '';
  availableCampaigns: any[] = [];
  displayNewNoteDialog = false;
  newNote = { title: '', body: '' };
  memberStatus = 'Planned';

  /** The member statuses of this campaign's type (an email's Sent → Opened → Clicked, a webinar's Invited → Attended). */
  get memberStatuses(): { label: string; value: string }[] {
    return memberStatusesFor(this.campaign?.type).map(s => ({ label: s, value: s }));
  }

  /** The statuses a member's row offers: its campaign type's, and its own if that is another. */
  memberStatusOptions(m: CrmCampaignMember): { label: string; value: string }[] {
    return memberStatusesFor(this.campaign?.type, m.status).map(s => ({ label: s, value: s }));
  }

  /** Whether the member's status counts as a response for this campaign's type. */
  isResponse(m: CrmCampaignMember): boolean {
    return hasResponded(this.campaign?.type, m.status);
  }

  // ── Performance and ROI ──────────────────────────────────────────────
  private allCampaigns: any[] = [];
  private allMembers: CrmCampaignMember[] = [];

  /** This campaign's members, responses, opportunities, won value and ROI. */
  get performance(): CampaignPerformance {
    return campaignPerformance(this.campaign ? [this.campaign] : [], this.members, this.remoteOpportunities, hasResponded);
  }

  /** The campaigns under this one, at any depth. */
  get subCampaigns(): any[] {
    return campaignAndDescendants(this.allCampaigns, this.campaignId).slice(1);
  }

  /** This campaign and its sub-campaigns together: the hierarchy's members, budgets and results. */
  get hierarchyPerformance(): CampaignPerformance {
    const campaigns = campaignAndDescendants(this.allCampaigns, this.campaignId);
    return campaignPerformance(campaigns.length ? campaigns : (this.campaign ? [this.campaign] : []),
      this.allMembers, this.remoteOpportunities, hasResponded);
  }
  openNewNote(): void {
    this.newNote = { title: '', body: '' };
    this.displayNewNoteDialog = true;
  }

  savingNote = false;

  /** Saves the note on the server; the dialog closes and the Notes card reads its list again once the server has it. */
  saveNote(): void {
    if (!this.newNote.body.trim()) {
      this.messageService.add({ severity: 'warn', summary: 'Required', detail: 'Note body cannot be empty.' });
      return;
    }
    if (this.savingNote) { return; }
    this.savingNote = true;
    this.recordFiles.createNote('campaign', this.campaignId, this.newNote.title || 'Untitled Note', this.newNote.body).subscribe({
      next: () => {
        this.savingNote = false;
        this.displayNewNoteDialog = false;
        this.notesCard?.load();
        this.messageService.add({ severity: 'success', summary: 'Note Saved', life: 3000 });
      },
      error: err => {
        this.savingNote = false;
        this.messageService.add({ severity: 'error', summary: 'Note not saved', detail: attachmentErrorText(err), life: 6000 });
      },
    });
  }

  campaignStatuses = [
    { label: 'Planned', value: 'Planned' },
    { label: 'In Progress', value: 'In Progress' },
    { label: 'Completed', value: 'Completed' },
    { label: 'Aborted', value: 'Aborted' },
  ];

  displayFieldsDialog = false;
  availableFields: any[] = [
    { label: 'Start Date', value: 'startDate' },
    { label: 'End Date', value: 'endDate' },
    { label: 'Budgeted Cost', value: 'budgetedCost' },
    { label: 'Expected Revenue', value: 'expectedRevenue' },
  ];
  visibleFields: any[] = [
    { label: 'Type', value: 'type' },
    { label: 'Status', value: 'status' },
    { label: 'Start Date', value: 'startDate' },
    { label: 'End Date', value: 'endDate' },
    { label: 'Budgeted Cost', value: 'budgetedCost' },
    { label: 'Expected Revenue', value: 'expectedRevenue' },
  ];

  saveFields(): void {
    this.displayFieldsDialog = false;
    this.messageService.add({ severity: 'success', summary: 'Columns Updated', life: 2000 });
  }

  campaignTypes = CAMPAIGN_TYPE_OPTIONS;

  actionMenuItems: MenuItem[] = [];

  // ── Campaign revenue attribution (ROI) ───────────────────────────────────
  // "Linked to this campaign" is an opportunity's Primary Campaign Source (Opportunity.PrimaryCampaignId): the
  // server's opportunities of this campaign and its sub-campaigns, read when the page opens — see
  // campaign-attribution.ts.
  private remoteOpportunities: CampaignAttributed[] = [];

  get campaignRevenueRollup(): CampaignRevenueRollup {
    return rollupCampaignRevenue(this.remoteOpportunities, this.campaignId);
  }

  private loadRemoteOpportunitiesForAttribution(): void {
    forkJoin({
      stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([]))),
      // The opportunities whose Primary Campaign Source is this campaign or one of its children, from the server.
      page: asLoadResult(this.pageApi.page('Opportunitys', 1, 2000, { filters: { PrimaryCampaignId: {
        value: [this.campaignId, ...campaignAndDescendants(this.allCampaigns, this.campaignId).map((c: any) => c.id)].filter((v, i, a) => !!v && a.indexOf(v) === i).join(','), op: 'in' } } }))
        .pipe(catchError(() => of({ Data: [] } as any))),
    }).subscribe(({ stages, page }) => {
      // The server's Primary Campaign Source (Opportunity.PrimaryCampaignId), and its amount, which the server rolls up
      // from the deal's products.
      this.remoteOpportunities = (page.Data || []).map((dto: any) => ({
        primaryCampaignId: dto.primaryCampaignId,
        stage: stageForId(stages, dto.opportunityStageId),
        amount: dto.amount,
      }));
    });
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private opportunitiesService: OpportnitiesService,
    private messageService: MessageService,
    private recordFiles: RecordAttachmentsService,
    private leadsService: LeadsService,
    private contactService: ContactService,
    private accountsService: AccountsService,
  ) { }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.campaignId = params.get('id') ?? '';
      this.load();
    });

    // The leads and contacts to add are read from the server when a dialog opens.
    this.actionMenuItems = [
      { label: 'Edit', icon: 'pi pi-pencil', command: () => this.openEdit() },
      { label: 'Delete', icon: 'pi pi-trash', command: () => this.displayDeleteDialog = true },
    ];
  }

  /**
   * Reads the campaign from the server, with every campaign (its parent picker and its sub-campaigns), then its and
   * its sub-campaigns' members and the opportunities attributed to them. A loader while it is read; why it could not
   * be, with Try again.
   */
  load(): void {
    this.loadSub?.unsubscribe();
    const id = this.campaignId;
    this.loadState = 'loading';
    this.loadError = '';
    this.members = [];
    this.allMembers = [];
    this.loadSub = forkJoin({
      campaign: this.campaignApi.getCampaign(id),
      all: this.campaignApi.listCampaigns(),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ campaign, all }) => {
        if (this.campaignId !== id) { return; }
        this.campaign = { ...campaign };
        this.setCampaigns(all);
        this.loadState = 'ready';
        this.loadMembers();
        this.loadRemoteOpportunitiesForAttribution();
      },
      error: err => {
        if (this.campaignId !== id) { return; }
        this.campaign = null;
        this.loadState = err?.status === 404 ? 'notFound' : 'error';
        this.loadError = campaignFailureText(err, 'The campaign could not be read from the server.');
      },
    });
  }

  /** Every campaign: the hierarchy's, and the parents this one can take (not itself, nor one of its sub-campaigns). */
  private setCampaigns(list: any[]): void {
    this.allCampaigns = list.map(c => c.id === this.campaignId && this.campaign ? this.campaign : c);
    const below = new Set(campaignAndDescendants(this.allCampaigns, this.campaignId).map(c => c.id));
    this.availableCampaigns = this.allCampaigns
      .filter(c => c.id !== this.campaignId && !below.has(c.id))
      .map(c => ({ label: c.name, value: c.id }));
  }

  /** Reads the members of this campaign and its sub-campaigns from the server: a loader, or why with Try again. */
  loadMembers(): void {
    this.membersSub?.unsubscribe();
    const id = this.campaignId;
    const ids = campaignAndDescendants(this.allCampaigns, id).map(c => c.id);
    this.membersLoading = true;
    this.membersError = '';
    this.membersSub = this.campaignApi.members({ campaignIds: ids.length ? ids : [id] })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: list => {
          if (this.campaignId !== id) { return; }
          this.membersLoading = false;
          this.allMembers = list;
          this.members = list.filter(m => m.campaignId === id);
        },
        error: err => {
          if (this.campaignId !== id) { return; }
          this.membersLoading = false;
          this.members = [];
          this.allMembers = [];
          this.membersError = campaignFailureText(err, 'The members could not be read.');
        },
      });
  }

  /** The campaign's roll-ups (leads, contacts, responses) change with its members: it is read again, quietly. */
  private reloadCampaign(): void {
    const id = this.campaignId;
    this.campaignApi.getCampaign(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: campaign => { if (this.campaignId === id) { this.campaign = { ...campaign }; this.setCampaigns(this.allCampaigns); } },
      error: () => { /* the page keeps what it read; the next visit reads it again */ },
    });
  }

  // ── Edit ──────────────────────────────────────────────────────
  openEdit(): void {
    this.editForm = { ...this.campaign, isActive: this.campaign?.isActive !== false };
    this.displayEditDialog = true;
  }

  savingEdit = false;

  saveEdit(): void {
    if (!this.editForm.name?.trim()) {
      this.messageService.add({
        severity: 'error', summary: 'Required',
        detail: 'Campaign Name is required.', life: 3000
      });
      return;
    }
    if (this.editForm.parentCampaignId === this.campaignId
      || campaignAndDescendants(this.allCampaigns, this.campaignId).some(c => c.id === this.editForm.parentCampaignId)) {
      this.messageService.add({
        severity: 'warn', summary: 'Invalid Parent Campaign',
        detail: 'A campaign cannot be its own parent, or sit under one of its own sub-campaigns.', life: 4000
      });
      return;
    }
    const problem = this.editProblem();
    if (problem) {
      this.messageService.add({ severity: 'warn', summary: 'Check the campaign', detail: problem, life: 4000 });
      return;
    }
    if (this.savingEdit) { return; }
    // Saved on the server first: shown once it has it; the dialog stays open with the reason when it refuses.
    this.savingEdit = true;
    this.campaignApi.saveCampaign({ ...this.editForm }).subscribe({
      next: saved => {
        this.savingEdit = false;
        this.campaign = { ...this.campaign, ...saved };
        this.setCampaigns(this.allCampaigns);
        this.displayEditDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Campaign updated.', life: 3000 });
        // A new parent moves it in the hierarchy: the campaigns are read again.
        this.load();
      },
      error: err => {
        this.savingEdit = false;
        this.messageService.add({ severity: 'error', summary: 'Campaign not saved', detail: campaignFailureText(err, 'The server did not save the campaign.'), life: 6000 });
      },
    });
  }

  /** Why the edit cannot be saved, or null: dates in order, costs not negative. */
  private editProblem(): string | null {
    const f = this.editForm;
    if (f.startDate && f.endDate && new Date(f.endDate) < new Date(f.startDate)) { return 'The End Date cannot be before the Start Date.'; }
    if (Number(f.budgetedCost) < 0 || Number(f.actualCost) < 0) { return 'Costs cannot be negative.'; }
    return null;
  }
  // ── Delete ────────────────────────────────────────────────────
  deleting = false;

  confirmDelete(): void {
    const name = this.campaign?.name;
    if (this.deleting) { return; }
    this.deleting = true;
    this.campaignApi.removeCampaign(this.campaignId).subscribe({
      next: () => {
        this.deleting = false;
        this.displayDeleteDialog = false;
        this.messageService.add({ severity: 'warn', summary: 'Deleted', detail: `"${name}" deleted.`, life: 3000 });
        setTimeout(() => this.router.navigate(['/crm/leads/campaigns']), 1500);
      },
      error: err => {
        this.deleting = false;
        this.messageService.add({
          severity: 'error', summary: 'Campaign not deleted', detail: campaignFailureText(err, 'The server did not delete the campaign.'), life: 6000,
        });
      },
    });
  }

  /** Whether the campaign takes new members: not once it is aborted or completed. */
  get acceptsMembers(): boolean { return campaignAcceptsMembers(this.campaign?.status); }
  get closedReason(): string { return closedCampaignReason(this.campaign?.status); }

  // ── Add Leads ─────────────────────────────────────────────────
  private memberSearchTimer?: ReturnType<typeof setTimeout>;

  openAddLeads(): void {
    this.selectedLeads = [];
    this.leadSearch = '';
    this.memberStatus = initialMemberStatus(this.campaign?.type, this.campaign?.status);
    this.displayAddLeadsDialog = true;
    this.loadLeads();
  }

  /** The search box: the server is searched once typing pauses. */
  onLeadSearch(): void {
    clearTimeout(this.memberSearchTimer);
    this.memberSearchTimer = setTimeout(() => this.loadLeads(), 300);
  }

  /** The leads matching the search, from the server (a page of them): name, company and status as the Leads list shows them. */
  private loadLeads(): void {
    this.loadingLeads = true;
    this.leadsError = '';
    this.leadsService.LoadDate({ first: 0, rows: ADD_MEMBERS_PAGE, globalFilter: this.leadSearch.trim() } as any).pipe(
      map(page => (page.Data || []).map((dto: any) => {
        const lead = this.leadsService.fromLeadDto(dto);
        return {
          id: dto.id, firstName: lead.firstName || '', lastName: lead.lastName || '',
          company: lead.company || '', email: lead.email || '', status: this.leadsService.leadStatusOf(dto),
        };
      })),
    ).subscribe({
      next: list => { this.leads = list.filter(l => l.id); this.loadingLeads = false; },
      error: err => {
        this.leads = [];
        this.loadingLeads = false;
        this.leadsError = campaignFailureText(err, 'The leads could not be loaded.');
      },
    });
  }

  /** Leads not yet in this campaign, matching the search. */
  get leadChoices(): any[] {
    return this.notMembers(this.leads, 'Lead', this.leadSearch, l => [l.firstName, l.lastName, l.company, l.email]);
  }

  /** People not yet members of this campaign whose name (or other shown text) contains the search. */
  private notMembers(people: any[], type: 'Lead' | 'Contact', search: string, text: (p: any) => unknown[]): any[] {
    const members = new Set(this.members.filter(m => m.memberType === type).map(m => m.contactId));
    const term = search.trim().toLowerCase();
    return people.filter(p => !members.has(p.id)
      && (!term || text(p).some(v => String(v ?? '').toLowerCase().includes(term))));
  }

  submitAddLeads(): void {
    this.addMembers(this.selectedLeads.map(l => ({
      id: l.id, name: `${l.firstName || ''} ${l.lastName || ''}`.trim() || 'Lead', type: 'Lead' as const,
    })), () => { this.displayAddLeadsDialog = false; });
  }


  // ── Add Contacts ──────────────────────────────────────────────
  openAddContacts(): void {
    this.selectedContacts = [];
    this.contactSearch = '';
    this.memberStatus = initialMemberStatus(this.campaign?.type, this.campaign?.status);
    this.displayAddContactsDialog = true;
    this.loadContacts();
  }

  /** The search box: the server is searched once typing pauses. */
  onContactSearch(): void {
    clearTimeout(this.memberSearchTimer);
    this.memberSearchTimer = setTimeout(() => this.loadContacts(), 300);
  }

  /** The contacts matching the search, from the server (a page of them), each with its account's name. */
  private loadContacts(): void {
    this.loadingContacts = true;
    this.contactsError = '';
    this.pageApi.page('Contacts', 1, ADD_MEMBERS_PAGE, { search: this.contactSearch }).pipe(
      map(page => page.items.map((dto: any) => {
        const c = this.contactService.toView(dto);
        return {
          id: c.id, firstName: c.firstName || '', lastName: c.lastName || '',
          accountName: dto.$names?.account || dto.accountName || '', email: c.email || '',
        };
      })),
    ).subscribe({
      next: list => { this.contacts = list.filter(c => c.id); this.loadingContacts = false; },
      error: err => {
        this.contacts = [];
        this.loadingContacts = false;
        this.contactsError = campaignFailureText(err, 'The contacts could not be loaded.');
      },
    });
  }

  /** Contacts not yet in this campaign, matching the search. */
  get contactChoices(): any[] {
    return this.notMembers(this.contacts, 'Contact', this.contactSearch, c => [c.firstName, c.lastName, c.accountName, c.email]);
  }

  submitAddContacts(): void {
    this.addMembers(this.selectedContacts.map(c => ({
      id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Contact', type: 'Contact' as const,
    })), () => { this.displayAddContactsDialog = false; });
  }

  addingMembers = false;

  /** Adds them on the server; the toast says what was added, what was there already, and what was refused and why. */
  private addMembers(targets: CampaignMemberTarget[], done: () => void): void {
    if (!targets.length || this.addingMembers) { return; }
    this.addingMembers = true;
    this.campaignApi.addMembers({ id: this.campaignId, name: this.campaign?.name || '', status: this.campaign?.status }, targets, this.memberStatus)
      .subscribe(result => {
        this.addingMembers = false;
        const parts = [
          result.added.length ? `${result.added.length} added` : '',
          result.kept ? `${result.kept} already a member` : '',
        ].filter(Boolean).join(', ');
        if (parts) {
          this.messageService.add({ severity: 'success', summary: 'Members Added', detail: parts, life: 3000 });
        }
        // The members and the campaign's roll-ups as the server has them now.
        if (result.added.length || result.updated) { this.loadMembers(); this.reloadCampaign(); }
        if (result.failed.length) {
          this.messageService.add({ severity: 'error', summary: 'Not added', detail: result.failed.map(f => `${f.name}: ${f.reason}`).join(' · '), life: 8000 });
          return;
        }
        done();
      });
  }

  /** A member's status (Sent → Responded ...), saved on the server; the list is read again once it has it. */
  changeMemberStatus(member: CrmCampaignMember, status: string): void {
    if (!status || status === member.status || this.memberBusy) { return; }
    this.memberBusy = true;
    this.campaignApi.updateMemberStatus(member.id, status).subscribe({
      next: () => {
        this.memberBusy = false;
        this.loadMembers();
        this.reloadCampaign();
      },
      error: err => {
        this.memberBusy = false;
        // Back to what the server has.
        this.loadMembers();
        this.messageService.add({
          severity: 'error', summary: 'Status not changed', detail: campaignFailureText(err, 'The server did not take the change.'), life: 6000,
        });
      },
    });
  }

  removeMember(member: CrmCampaignMember): void {
    if (this.memberBusy) { return; }
    this.memberBusy = true;
    this.campaignApi.deleteMember(member.id).subscribe({
      next: () => {
        this.memberBusy = false;
        this.messageService.add({ severity: 'success', summary: 'Removed from campaign', detail: member.contactName, life: 3000 });
        this.loadMembers();
        this.reloadCampaign();
      },
      error: err => {
        this.memberBusy = false;
        this.messageService.add({
          severity: 'error', summary: 'Not removed', detail: campaignFailureText(err, 'The server did not remove the member.'), life: 6000,
        });
      },
    });
  }

    toggleMember(item: any, arr: any[]): void {
    const idx = arr.findIndex(i => i.id === item.id);
    if (idx === -1) arr.push(item);
    else arr.splice(idx, 1);
  }

  isSelected(item: any, arr: any[]): boolean {
    return arr.some(i => i.id === item.id);
  }
  goToHierarchy(): void {
    this.router.navigate(['/crm/leads/campaigns', this.campaignId, 'hierarchy']);
  }
  get leadsCount(): number {
    return this.members.filter(m => m.memberType === 'Lead').length;
  }

  get contactsCount(): number {
    return this.members.filter(m => m.memberType === 'Contact').length;
  }
  getStatusClass(status: string): string {
    switch (status) {
      case 'Planned': return 'badge-early';
      case 'In Progress': return 'badge-mid';
      case 'Completed': return 'badge-won';
      case 'Aborted': return 'badge-lost';
      default: return '';
    }
  }
}