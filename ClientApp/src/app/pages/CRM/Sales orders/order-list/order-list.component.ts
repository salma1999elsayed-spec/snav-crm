import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';
import { ORDER_STATUSES, Order, OrderStatus } from '../order.models';
import { orderStatusStyle } from '../order-ui';
import { OrderService } from '../order.service';
import { CrmPageApi, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { SortHeaderDirective } from '../../shared/sort-header.directive';
import { ListScope, scopeFilters } from '../../shared/list-scope';
import { currentUserId } from '../../shared/user-display.util';
import { isServerId } from '../../crm-payload.util';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

@Component({
  selector: 'app-order-list',
  standalone: true,
  imports: [SortHeaderDirective, CrmDatePipe, CrmListPaginatorComponent, CommonModule, FormsModule, RouterModule, ButtonModule, InputTextModule],
  templateUrl: './order-list.component.html',
  styleUrls: ['../../quotes/quote-shared.scss'],
})
export class OrderListComponent implements OnInit, OnDestroy {
  readonly statuses = ORDER_STATUSES;
  readonly statusStyle = orderStatusStyle;

  /** The server pages the list (searched and filtered there too). */
  readonly paging = new ServerPaging<Order>(
    (pageIndex, pageSize, sort) => this.pageApi.page('Orders', pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      map(page => ({ items: this.knowAccounts(this.orderService.fromServerRows(page.items)), total: page.total }))),
  );
  private readonly filterChanges = new Subject<void>();

  /** Account names to filter by, each with its id (the server filters by id): the accounts of the pages read so far. */
  accounts: string[] = [];
  private accountIds = new Map<string, string>();

  /** All the tenant's orders, or the current user's own. */
  scope: ListScope = 'all';

  /** All orders or mine: the server's page again. */
  setScope(scope: ListScope): void {
    if (scope === this.scope) { return; }
    this.scope = scope;
    this.paging.reset();
  }
  searchTerm = '';
  accountFilter = '';
  statusFilter: OrderStatus | 'all' = 'all';
  minAmount: number | null = null;
  maxAmount: number | null = null;

  private subs: Subscription[] = [];

  constructor(
    private orderService: OrderService,
    private route: ActivatedRoute,
    private pageApi: CrmPageApi,
  ) { }

  ngOnInit(): void {
    // Lets a related list ("View All" on an account) open this page already filtered.
    const params = this.route.snapshot.queryParamMap;
    this.searchTerm = params.get('q') || '';
    this.accountFilter = params.get('account') || '';
    // The account's id comes with its name (an account's View All), so the server filters by it from the first page.
    const accountId = params.get('accountId') || '';
    if (this.accountFilter && isServerId(accountId)) {
      this.accountIds.set(this.accountFilter, accountId);
      this.accounts = [this.accountFilter];
    }

    // A page is asked for once typing (or the amount boxes) pause, not on every key.
    this.subs.push(this.filterChanges.pipe(debounceTime(300)).subscribe(() => this.paging.reset()));
    this.paging.reset();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.paging.dispose();
  }

  /** Adds the accounts of a page's orders to the account filter's choices. */
  private knowAccounts(orders: Order[]): Order[] {
    let added = false;
    orders.forEach(o => {
      if (o.accountName && isServerId(o.accountId) && !this.accountIds.has(o.accountName)) {
        this.accountIds.set(o.accountName, o.accountId);
        added = true;
      }
    });
    if (added) { this.accounts = [...this.accountIds.keys()].sort((a, b) => a.localeCompare(b)); }
    return orders;
  }

  get amountRangeInvalid(): boolean {
    return this.minAmount != null && this.maxAmount != null && this.minAmount > this.maxAmount;
  }

  get hasFilters(): boolean {
    return !!this.searchTerm.trim() || !!this.accountFilter || this.statusFilter !== 'all'
      || this.minAmount != null || this.maxAmount != null;
  }

  /** Whether the server holds an invoice for the order (it says so on each row). */
  isInvoiced(order: Order): boolean {
    return order.invoiced;
  }

  /** A search or a filter narrows the list: an empty page then means no match rather than no orders yet. */
  get isFiltered(): boolean {
    return this.hasFilters || this.scope !== 'all';
  }

  applyFilters(): void {
    if (this.amountRangeInvalid) { return; }
    this.filterChanges.next();
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.accountFilter = '';
    this.statusFilter = 'all';
    this.minAmount = null;
    this.maxAmount = null;
    this.paging.reset();
  }

  /** The search and filters as the server reads them (TotalAmountMin/Max: the amount range, see GetPageOrders). */
  private serverQuery(): ServerPageQuery {
    const filters: Record<string, string> = scopeFilters(this.scope, currentUserId());
    const accountId = this.accountFilter ? this.accountIds.get(this.accountFilter) : undefined;
    if (accountId) { filters['AccountId'] = accountId; }
    if (this.statusFilter !== 'all') { filters['Status'] = this.statusFilter; }
    if (this.minAmount != null) { filters['TotalAmountMin'] = String(this.minAmount); }
    if (this.maxAmount != null) { filters['TotalAmountMax'] = String(this.maxAmount); }
    return { search: this.searchTerm, filters };
  }

  trackById(_: number, order: Order): string { return order.id; }
}
