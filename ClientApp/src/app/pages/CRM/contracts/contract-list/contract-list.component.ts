import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { ActivityAccessService } from '../../shared/activity-access.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MessageService, SharedModule } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { Menu, MenuModule } from 'primeng/menu';
import { MenuItem } from 'primeng/api';
import { Subject, Subscription, catchError, debounceTime, forkJoin, throwError } from 'rxjs';

import { AccountsService } from '../../accounts/accounts.service';
import { CrmDataService } from '../../leads/crm-data.service';
import { lookupLabel } from '../../crm-lookup.util';
import { PermissionService } from '../../permission/permission.service';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { SortHeaderDirective } from '../../shared/sort-header.directive';
import { ServerFilter, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { CrmRecordPickerComponent } from '../../shared/record-picker/crm-record-picker.component';
import { toLocalDateString } from '../../shared/local-date.util';
import { Contract, ContractDisplayStatus, ContractStatus } from '../contract.models';
import { ContractService, EXPIRING_SOON_DAYS, allowedContractTransitions, contractError, contractReadError, isContractEditable, isExpiringSoon } from '../contract.service';
import { ContractAccess, NO_CONTRACT_ACCESS, contractDetailLink, loadContractAccess, ownsContract } from '../contract-access';
import { ContractFormDialogComponent } from '../contract-form/contract-form-dialog.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { CrmUsersService } from '../../shared/crm-users.service';
import { CrmDeleteConfirmDialogComponent } from '../../shared/delete-confirm-dialog/crm-delete-confirm-dialog.component';
import { userDisplayName } from '../../shared/user-display.util';

/** A status tab: a stored or shown status, or Expiring Soon (activated, ending within 30 days). */
export type ContractTab = ContractDisplayStatus | 'Expiring Soon' | 'all';

/**
 * Contracts: the agreements accounts sign for a term. Draft -> (In Approval Process) -> Activated
 * -> Terminated; an Activated contract past its end date shows as Expired. Orders can only be
 * placed under an Activated contract (a rule the CRM service enforces).
 *
 * Every account's contracts in one list (Sales Management > Contracts), or one account's, when
 * opened from its Contracts list (?account=). A contract opens on its own page.
 */
@Component({
  selector: 'app-contract-list',
  standalone: true,
  imports: [CrmRecordPickerComponent, CrmDatePipe, 
    CommonModule, FormsModule, RouterModule, ButtonModule, CalendarModule, DropdownModule, InputTextModule, MenuModule, SharedModule, ToastModule, TooltipModule,
    CrmListPaginatorComponent, ContractFormDialogComponent, CrmDeleteConfirmDialogComponent, SortHeaderDirective,
  ],
  providers: [MessageService],
  templateUrl: './contract-list.component.html',
  styleUrls: ['./contract-list.component.scss'],
})
export class ContractListComponent implements OnInit, OnDestroy {
  @ViewChild(ContractFormDialogComponent) contractForm?: ContractFormDialogComponent;

  /** The statuses, in the contract's life: Expiring Soon sits between Activated and Expired. */
  readonly tabs: ContractTab[] = ['Draft', 'In Approval Process', 'Activated', 'Expiring Soon', 'Expired', 'Terminated'];
  readonly expiringSoonDays = EXPIRING_SOON_DAYS;
  /** One page of contracts from the server (Contracts/page): the account, status, period, search and sort are all its own. */
  readonly paging = new ServerPaging<Contract>(
    (pageIndex, pageSize, sort) => this.contractService.page(pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      catchError(err => throwError(() => new Error(contractReadError(err))))),
  );
  private readonly searchChanges = new Subject<void>();
  /** Every contract (of the account shown), for the All Statuses tab's count; null until the server has counted them. */
  totalCount: number | null = null;
  /** The page shown. */
  get filtered(): Contract[] { return this.paging.items; }

  /** The contracts shown (the page). */
  get contracts(): Contract[] { return this.paging.items; }
  counts: Record<string, number> = {};
  /** The Status filter's choices, All Statuses first, each with how many contracts are in it. */
  statusOptions: StatusOption[] = this.buildStatusOptions();

  searchTerm = '';
  statusFilter: ContractTab = 'all';
  accountFilter = '';
  /** Start Date – End Date: the contracts running at any time in this period. */
  dateRange: (Date | null)[] | null = null;
  accountOptions: { label: string; value: string }[] = [];

  access: ContractAccess = NO_CONTRACT_ACCESS;
  /** The contract a status change or delete is being saved for. */
  busyId: string | null = null;
  /** The row's Change Status menu. */
  rowMenuItems: MenuItem[] = [];
  @ViewChild('rowMenu') rowMenu?: Menu;

  private subs: Subscription[] = [];
  private countsSub?: Subscription;
  /** The account the counts are for (null before they are read). */
  private countedAccount: string | null = null;

  /** Delete is the owner's or an administrator's (ownsContract). */
  private readonly activityAccess = inject(ActivityAccessService);

  constructor(
    private contractService: ContractService,
    private accountsService: AccountsService,
    private crmData: CrmDataService,
    private permissions: PermissionService,
    private route: ActivatedRoute,
    private router: Router,
    private messageService: MessageService,
    private crmUsers: CrmUsersService,
  ) { }

  /**
   * The Contract Owner column: named when shown, not when the contract was read, so an owner whose
   * name came in after the contracts (the users list) reads as a name, not "User 1a2b3c4d".
   */
  ownerName(c: Contract): string {
    return (c.ownerId && userDisplayName(c.ownerId)) || c.owner || '';
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    // The address says which account and status the list shows: every contract from the menu,
    // one account's from its page (?account=<id>, its "View All"). Read on every change, not once:
    // the page is reused when only the address's query changes, so opening Contracts from the menu
    // after an account's View All kept showing that account's contracts.
    this.subs.push(this.route.queryParamMap.subscribe(query => {
      this.accountFilter = query.get('account') || '';
      const tab = query.get('status') as ContractTab | null;
      this.statusFilter = tab && (tab === 'all' || this.tabs.includes(tab)) ? tab : 'all';
      this.ensureAccountOption();
      this.applyFilters();
    }));
    // The users' names, for the Contract Owner column.
    this.subs.push(this.crmUsers.users().subscribe());
    // A page is asked for once typing pauses, not on every key.
    this.subs.push(this.searchChanges.pipe(debounceTime(300)).subscribe(() => this.paging.reset()));
    loadContractAccess(this.permissions).then(access => {
      this.access = access;
      // Opened from an account's Contracts list with "New": start the form on that account.
      if (params.get('new') === '1' && access.canAdd) { this.openNew(this.accountFilter); }
    });
  }

  /** Picks an account (or every account), and keeps it in the address like the status. */
  setAccountFilter(accountId: string | null): void {
    this.accountFilter = accountId || '';
    this.applyFilters();
    this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true, queryParamsHandling: 'merge',
      queryParams: { account: this.accountFilter || null },
    });
  }

  /**
   * The Account filter shows the account it is set to, by name, even when the accounts list has
   * not come in yet or does not hold it (a list read in pages): named from its contracts.
   */
  private ensureAccountOption(): void {
    const id = this.accountFilter;
    if (!id) { return; }
    // An id in the address may differ in case from the accounts list's: the filter takes the list's.
    const listed = this.accountOptions.find(a => sameId(a.value, id));
    if (listed) { this.accountFilter = listed.value; return; }
    const name = this.contracts.find(c => sameId(c.accountId, id) && c.accountName)?.accountName;
    if (!name) { return; }
    this.accountOptions = [{ label: name, value: id }, ...this.accountOptions];
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.countsSub?.unsubscribe();
    this.paging.dispose();
  }

  // ── list ───────────────────────────────────────────────────────────────────

  /** The status tab, account or period changed: page 1 again, and the counts when the account is another. */
  applyFilters(): void {
    this.paging.reset();
    if (this.accountFilter !== this.countedAccount) { this.loadCounts(); }
  }

  /** The search box: asks the server again once typing pauses. */
  onSearchChange(): void {
    this.searchChanges.next();
  }

  /**
   * A status as the server's filters (see GetPageContracts): it works out Activated and Expired from the end date, so
   * Expiring Soon is Activated and ending within the warning days.
   */
  private tabFilters(tab: ContractTab): Record<string, ServerFilter> {
    if (tab === 'all') { return {}; }
    if (tab === 'Expiring Soon') {
      const last = new Date();
      last.setDate(last.getDate() + this.expiringSoonDays);
      return { Status: 'Activated', EndDate: { value: toLocalDateString(last), op: 'lte' } };
    }
    return { Status: tab };
  }

  /** The search and filters as the server reads them. From and To keep the contracts whose term overlaps the period. */
  private serverQuery(): ServerPageQuery {
    const from = this.dateRange?.[0];
    const to = this.dateRange?.[1] ?? from;
    return {
      search: this.searchTerm,
      filters: {
        ...this.tabFilters(this.statusFilter),
        AccountId: this.accountFilter || null,
        From: from ? toLocalDateString(from) : null,
        To: to ? toLocalDateString(to) : null,
      },
    };
  }

  /** How many contracts each status holds (for the account shown): one small count of each on the server. */
  private loadCounts(): void {
    const account = this.accountFilter;
    this.countedAccount = account;
    this.countsSub?.unsubscribe();
    this.countsSub = forkJoin((['all', ...this.tabs] as ContractTab[]).map(tab =>
      this.contractService.count({ filters: { ...this.tabFilters(tab), AccountId: account || null } }))).subscribe({
      next: ([total, ...perTab]) => {
        this.totalCount = total;
        this.counts = Object.fromEntries(this.tabs.map((tab, i) => [tab, perTab[i]]));
        this.statusOptions = this.buildStatusOptions();
      },
      // The page's own read says why. A count the server did not give shows as none, never as 0.
      error: () => {
        this.totalCount = null;
        this.counts = {};
        this.statusOptions = this.buildStatusOptions();
      },
    });
  }

  private buildStatusOptions(): StatusOption[] {
    return [
      { label: 'All Statuses', value: 'all', count: this.totalCount, warn: false, hint: '' },
      ...this.tabs.map(s => ({
        label: s, value: s, count: this.counts[s] ?? null,
        warn: s === 'Expiring Soon' && !!this.counts[s],
        hint: s === 'Expiring Soon' ? `Activated contracts that end within ${this.expiringSoonDays} days` : '',
      })),
    ];
  }

  /** Picks a status, and keeps it in the address so a refresh or a shared link opens on it. */
  setStatusFilter(status: ContractTab): void {
    this.statusFilter = status;
    this.applyFilters();
    this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true, queryParamsHandling: 'merge',
      queryParams: { status: status === 'all' ? null : status },
    });
  }

  get hasFilters(): boolean {
    return !!this.searchTerm.trim() || !!this.accountFilter || !!this.dateRange?.[0] || this.statusFilter !== 'all';
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.accountFilter = '';
    this.dateRange = null;
    this.statusFilter = 'all';
    this.applyFilters();
    this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true, queryParamsHandling: 'merge',
      queryParams: { account: null, status: null },
    });
  }

  /** Reads the page shown and the counts from the server again. */
  reload(): void {
    this.paging.load();
    this.loadCounts();
  }

  /** Back to every account's contracts, from one account's. */
  showAllAccounts(): void { this.setAccountFilter(null); }

  get accountFilterName(): string {
    return this.accountOptions.find(a => a.value === this.accountFilter)?.label
      || (this.accountFilter ? this.paging.pageRows.find(c => c.accountName)?.accountName : '') || '';
  }

  /** The order the list is in, as the header says it ("Sorted by End Date, ascending"); newest first until a column is clicked. */
  get sortLabel(): string {
    const sort = this.paging.sort;
    const name = sort && SORT_LABELS[sort.field];
    return name ? `Sorted by ${name}, ${sort.dir === 'asc' ? 'ascending' : 'descending'}` : 'Sorted by newest';
  }

  /** Read only: the user may neither create nor change contracts. */
  get readOnly(): boolean { return !this.access.canAdd && !this.access.canUpdate && !this.access.canDelete; }

  statusClass(status: ContractDisplayStatus): string {
    return 'ct-status-' + status.toLowerCase().replace(/\s+/g, '-');
  }

  detailLink(c: Contract): string[] { return contractDetailLink(c.id); }

  isExpiringSoon(c: Contract): boolean { return isExpiringSoon(c); }

  transitionLabel(to: ContractStatus): string { return transitionLabel(to); }

  trackById(_: number, c: Contract): string { return c.id; }

  // ── create / edit ──────────────────────────────────────────────────────────

  openNew(accountId = ''): void {
    if (!this.access.canAdd) { return; }
    this.contractForm?.openNew(accountId);
  }

  openEdit(c: Contract): void {
    if (!this.canEdit(c)) { return; }
    this.contractForm?.openEdit(c);
  }

  onSaved(event: { contract: Contract; created: boolean }): void {
    this.messageService.add({
      severity: 'success', summary: 'Saved',
      detail: `Contract ${event.contract.contractNumber} ${event.created ? 'created as a draft' : 'updated'}.`,
    });
    // A new contract is newest, so first on page 1.
    if (event.created) { this.paging.currentPage = 1; }
    this.reload();
  }

  // ── status ─────────────────────────────────────────────────────────────────

  canEdit(c: Contract): boolean { return this.access.canUpdate && isContractEditable(c.status); }

  nextStatuses(c: Contract): ContractStatus[] { return this.access.canUpdate ? allowedContractTransitions(c.status) : []; }

  canDelete(c: Contract): boolean { return this.access.canDelete && c.status === 'Draft' && ownsContract(c, this.activityAccess); }

  /**
   * The row's one menu, in the order of every CRM table: View Details, Edit, Change Status, — Delete (disabled,
   * with the reason, when not possible). A contract's status moves step by step, so Change Status is the steps
   * it can take next (Submit for Approval, Activate, Terminate...). Its owner is not changed from the list.
   */
  rowMenuFor(c: Contract): MenuItem[] {
    const statuses: MenuItem[] = this.nextStatuses(c).map(s => ({
      label: transitionLabel(s), icon: s === 'Terminated' ? 'pi pi-ban' : s === 'Activated' ? 'pi pi-check-circle' : 'pi pi-arrow-right',
      styleClass: s === 'Terminated' ? 'ct-menu-danger' : '',
      command: () => this.changeStatus(c, s),
    }));
    return [
      { label: 'View Details', icon: 'pi pi-eye', command: () => this.router.navigate(this.detailLink(c)) },
      { label: 'Edit', icon: 'pi pi-pencil', disabled: !this.canEdit(c), title: this.editHint(c), command: () => this.openEdit(c) },
      ...(statuses.length ? [{ separator: true }, ...statuses] : []),
      { separator: true },
      { label: 'Delete', icon: 'pi pi-trash', disabled: !this.canDelete(c), title: this.deleteHint(c), styleClass: 'ct-menu-danger', command: () => this.askRemove(c) },
    ];
  }

  openRowMenu(event: Event, c: Contract): void {
    this.rowMenuItems = this.rowMenuFor(c);
    this.rowMenu?.toggle(event);
  }

  /** Saved on the server first; the page and the counts are then read again, whichever way it went. */
  changeStatus(c: Contract, to: ContractStatus): void {
    if (!this.access.canUpdate || this.busyId) { return; }
    this.busyId = c.id;
    this.contractService.changeStatus(c.id, to).subscribe({
      next: saved => {
        this.busyId = null;
        this.messageService.add({ severity: 'success', summary: saved.status, detail: `Contract ${saved.contractNumber} is now ${saved.status}.` });
        this.reload();
      },
      error: err => {
        this.busyId = null;
        this.messageService.add({ severity: 'warn', summary: 'Not changed', detail: contractError(err, 'The status was not changed.'), life: 6000 });
        this.reload();
      },
    });
  }

  /** The contract Delete asks about ("Are you sure you want to delete Contract CTR-…?"). */
  contractToDelete: Contract | null = null;
  showDeleteConfirm = false;

  askRemove(c: Contract): void {
    if (!this.canDelete(c)) { return; }
    this.contractToDelete = c;
    this.showDeleteConfirm = true;
  }

  remove(c: Contract): void {
    if (!this.canDelete(c) || this.busyId) { return; }
    this.busyId = c.id;
    this.contractService.delete(c.id).subscribe({
      next: () => {
        this.busyId = null;
        this.showDeleteConfirm = false;
        this.messageService.add({ severity: 'info', summary: 'Deleted', detail: `Contract ${c.contractNumber} deleted.` });
        // The page it was on may be gone with it.
        this.paging.currentPage = 1;
        this.reload();
      },
      error: err => {
        this.busyId = null;
        this.showDeleteConfirm = false;
        this.messageService.add({ severity: 'warn', summary: 'Not deleted', detail: contractError(err, 'The contract was not deleted.'), life: 6000 });
        this.reload();
      },
    });
  }

  /** Why Edit is not offered on a row, for its tooltip. */
  editHint(c: Contract): string {
    if (!this.access.canUpdate) { return 'You do not have permission to edit contracts (CRM.Contracts.Update).'; }
    return isContractEditable(c.status) ? 'Edit' : `An ${c.status} contract cannot be edited`;
  }

  /** Why Delete is not offered on a row, for its tooltip. */
  deleteHint(c: Contract): string {
    if (!this.access.canDelete) { return 'You do not have permission to delete contracts (CRM.Contracts.Delete).'; }
    if (!ownsContract(c, this.activityAccess)) { return 'Only the contract owner or an administrator can delete it'; }
    return c.status === 'Draft' ? 'Delete' : 'Only a Draft can be deleted; terminate an activated contract instead';
  }
}

/** The columns the server sorts contracts by (its Contract fields), as the header names them. */
const SORT_LABELS: Record<string, string> = {
  ContractNumber: 'Contract Number', StartDate: 'Start Date', EndDate: 'End Date', ContractValue: 'Contract Value',
};

export interface StatusOption { label: string; value: ContractTab; count: number | null; warn: boolean; hint: string; }

/** A stored status as the button that moves a contract to it reads. */
export function transitionLabel(to: ContractStatus): string {
  return to === 'In Approval Process' ? 'Submit for Approval' : to === 'Activated' ? 'Activate' : to === 'Terminated' ? 'Terminate' : 'Back to Draft';
}

/** Two record ids, the same whatever their case (the server's GUIDs come back in either). */
function sameId(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
