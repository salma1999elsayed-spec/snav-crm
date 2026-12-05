import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';
import { Invoice, PAYMENT_STATUSES, PaymentStatus } from '../invoice.models';
import { invoiceStatus, paymentStatusStyle } from '../invoice-ui';
import { InvoiceService } from '../invoice.service';
import { CrmPageApi, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { SortHeaderDirective } from '../../shared/sort-header.directive';
import { ListScope, scopeFilters } from '../../shared/list-scope';
import { currentUserId } from '../../shared/user-display.util';
import { isServerId } from '../../crm-payload.util';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

@Component({
  selector: 'app-invoice-list',
  standalone: true,
  imports: [SortHeaderDirective, CrmDatePipe, CrmListPaginatorComponent, CommonModule, FormsModule, RouterModule, ButtonModule, InputTextModule],
  templateUrl: './invoice-list.component.html',
  styleUrls: ['../../quotes/quote-shared.scss'],
})
export class InvoiceListComponent implements OnInit, OnDestroy {
  readonly statuses = PAYMENT_STATUSES;
  readonly statusStyle = paymentStatusStyle;
  readonly invoiceStatus = invoiceStatus;

  /** The Balance Due badge: the invoice's status while something is owed, Paid when nothing is, Cancelled whatever it says. */
  balanceStyle(invoice: Invoice) {
    const status = invoiceStatus(invoice);
    return paymentStatusStyle(status === 'Cancelled' || invoice.balanceDue > 0 ? status : 'Paid');
  }

  /**
   * The server pages the list, searched and filtered there too: the invoices, with the
   * paid amount, balance due and payment status the server works out.
   */
  readonly paging = new ServerPaging<Invoice>(
    (pageIndex, pageSize, sort) => this.pageApi.page('Invoices', pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      map(page => ({ items: this.nameOpportunities(this.knowAccounts(this.invoiceService.fromServerRows(page.items))), total: page.total }))),
  );
  private readonly searchChanges = new Subject<void>();

  /** Opportunity names by id: an invoice row carries its opportunity's id only. */
  private opportunityNames = new Map<string, string>();

  /** Names the page's opportunities: one small read of those not known yet, by id. */
  private nameOpportunities(rows: Invoice[]): Invoice[] {
    const apply = () => rows.forEach(r => { if (!r.opportunityName && this.opportunityNames.has(r.opportunityId)) { r.opportunityName = this.opportunityNames.get(r.opportunityId)!; } });
    apply();
    const ids = [...new Set(rows.filter(r => !r.opportunityName && isServerId(r.opportunityId) && !this.opportunityNames.has(r.opportunityId)).map(r => r.opportunityId))];
    if (ids.length) {
      this.pageApi.page<any>('Opportunitys', 1, ids.length + 5, { filters: { Id: { value: ids.join(','), op: 'in' } } }).subscribe({
        next: page => { page.items.forEach(o => { if (o?.id) { this.opportunityNames.set(o.id, o.description || o.name || ''); } }); apply(); },
        // Without them the column still links each invoice to its opportunity.
        error: () => { },
      });
    }
    return rows;
  }

  /** Account names to filter by, each with its id (the server filters by id): the accounts of the pages read so far. */
  accounts: string[] = [];
  private accountIds = new Map<string, string>();

  /** All the tenant's invoices, or the current user's own. */
  scope: ListScope = 'all';

  /** All invoices or mine: the server's page again. */
  setScope(scope: ListScope): void {
    if (scope === this.scope) { return; }
    this.scope = scope;
    this.paging.reset();
  }
  searchTerm = '';
  accountFilter = '';
  statusFilter: PaymentStatus | 'all' = 'all';

  private subs: Subscription[] = [];

  constructor(private invoiceService: InvoiceService, private route: ActivatedRoute, private pageApi: CrmPageApi) { }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.searchTerm = params.get('q') || '';
    this.accountFilter = params.get('account') || '';
    // The account's id comes with its name (an account's View All), so the server filters by it from the first page.
    const accountId = params.get('accountId') || '';
    if (this.accountFilter && isServerId(accountId)) {
      this.accountIds.set(this.accountFilter, accountId);
      this.accounts = [this.accountFilter];
    }

    // A page is asked for once typing pauses, not on every key.
    this.subs.push(this.searchChanges.pipe(debounceTime(300)).subscribe(() => this.paging.reset()));
    this.paging.reset();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.paging.dispose();
  }

  /** Adds the accounts of a page's invoices to the account filter's choices. */
  private knowAccounts(invoices: Invoice[]): Invoice[] {
    let added = false;
    invoices.forEach(i => {
      if (i.accountName && isServerId(i.accountId) && !this.accountIds.has(i.accountName)) {
        this.accountIds.set(i.accountName, i.accountId);
        added = true;
      }
    });
    if (added) { this.accounts = [...this.accountIds.keys()].sort((a, b) => a.localeCompare(b)); }
    return invoices;
  }

  setStatusFilter(status: PaymentStatus | 'all'): void {
    this.statusFilter = status;
    this.paging.reset();
  }

  /** The search box and the account list: asks the server again once typing pauses. */
  applyFilters(): void {
    this.searchChanges.next();
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.accountFilter = '';
    this.statusFilter = 'all';
    this.paging.reset();
  }

  /** The search and filters as the server reads them (PaymentStatus: see GetPageInvoices). */
  private serverQuery(): ServerPageQuery {
    const filters: Record<string, string> = scopeFilters(this.scope, currentUserId());
    if (this.statusFilter !== 'all') { filters['PaymentStatus'] = this.statusFilter; }
    const accountId = this.accountFilter ? this.accountIds.get(this.accountFilter) : undefined;
    if (accountId) { filters['AccountId'] = accountId; }
    return { search: this.searchTerm, filters };
  }

  /** A search or a filter narrows the list: an empty page then means no match rather than no invoices yet. */
  get isFiltered(): boolean {
    return !!this.searchTerm.trim() || !!this.accountFilter || this.statusFilter !== 'all' || this.scope !== 'all';
  }

  trackById(_: number, invoice: Invoice): string { return invoice.id; }
}
