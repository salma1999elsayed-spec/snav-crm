import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, Subscription, of } from 'rxjs';
import { debounceTime, finalize, map, switchMap } from 'rxjs/operators';
import { PriceBook } from '../../price-books/price-book.models';
import { PriceBookService } from '../../price-books/price-book.service';
import { QUOTE_STATUSES, Quote, QuoteOpportunityOption, QuoteStatus } from '../quote.models';
import { QuoteService, allowedNextStatuses, toIsoDate } from '../quote.service';
import { isBackendAccountId, isQuoteExpired, quoteStatusStyle } from '../quote-ui';
import { isServerId } from '../../crm-payload.util';
import { CrmPageApi, ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { SortHeaderDirective } from '../../shared/sort-header.directive';
import { ListScope, scopeFilters } from '../../shared/list-scope';
import { currentUserId } from '../../shared/user-display.util';
import { catalogErrorText } from '../../products/catalog.service';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { CRM_PERMISSIONS, PermissionService } from '../../permission/permission.service';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

@Component({
  selector: 'app-quote-list',
  standalone: true,
  imports: [SortHeaderDirective, CrmDatePipe, 
    CrmListPaginatorComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule, ConfirmDialogModule,
    DialogModule, InputTextModule, ToastModule,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './quote-list.component.html',
  styleUrls: ['../quote-shared.scss'],
})
export class QuoteListComponent implements OnInit, OnDestroy {
  readonly statuses = QUOTE_STATUSES;
  readonly statusStyle = quoteStatusStyle;
  readonly isExpired = isQuoteExpired;
  readonly isBackendAccount = isBackendAccountId;

  /** The server pages the list (searched and filtered there too). */
  readonly paging = new ServerPaging<Quote>(
    (pageIndex, pageSize, sort) => this.pageApi.page('Quotes', pageIndex, pageSize, { ...this.serverQuery(), sort }).pipe(
      switchMap(page => this.quoteService.fromServerRows(page.items).pipe(map(items => ({ items, total: page.total }))))),
  );
  private readonly searchChanges = new Subject<void>();

  /** All the tenant's quotes, or the current user's own. */
  scope: ListScope = 'all';

  /** All quotes or mine: the server's page again. */
  setScope(scope: ListScope): void {
    if (scope === this.scope) { return; }
    this.scope = scope;
    this.paging.reset();
  }
  searchTerm = '';
  statusFilter: QuoteStatus | 'all' = 'all';
  syncFilter: 'all' | 'synced' | 'unsynced' = 'all';

  // ── New Quote ──────────────────────────────────────────────────────────────
  displayNew = false;
  newSubmitted = false;
  creating = false;
  newError = '';
  opportunityOptions: QuoteOpportunityOption[] = [];
  /** The opportunities are being read for the picker, and why they could not be ('' when they were). */
  optionsLoading = false;
  optionsError = '';
  activePriceBooks: PriceBook[] = [];
  draft = { opportunityId: '', name: '', priceBookId: '', expirationDate: '' };
  /** The name last filled in automatically, so a hand-typed name is never overwritten. */
  private autoName = '';

  // ── Edit ───────────────────────────────────────────────────────────────────
  displayEdit = false;
  editSubmitted = false;
  editError = '';
  editing: Quote | null = null;
  editStatusOptions: QuoteStatus[] = [];
  editDraft: { name: string; status: QuoteStatus; expirationDate: string; description: string } =
    { name: '', status: 'Draft', expirationDate: '', description: '' };
  /** The edit is being saved on the server: Save waits for it. */
  savingEdit = false;

  private subs: Subscription[] = [];
  private optionsSub?: Subscription;

  constructor(
    private quoteService: QuoteService,
    private priceBookService: PriceBookService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private router: Router,
    private route: ActivatedRoute,
    private permissions: PermissionService,
    private pageApi: CrmPageApi,
  ) { }

  /** New Quote needs CRM.Quotes.Add (Sales Management access); off until the permissions are in. */
  canAdd = false;

  ngOnInit(): void {
    this.permissions.hasPermission(CRM_PERMISSIONS.QUOTES.ADD).then(granted => this.canAdd = granted === true);
    // Lets a related list ("View All" on an account) open this page already filtered.
    const params = this.route.snapshot.queryParamMap;
    const search = params.get('q') || '';
    // A View All from an account opens the list searching its name: a quote reaches its account through its deal.
    this.searchTerm = search;

    // A page is asked for once typing pauses, not on every key.
    this.subs.push(this.searchChanges.pipe(debounceTime(300)).subscribe(() => this.paging.reset()));
    this.paging.reset();
    // The active price books (the server's) for a quote whose opportunity has none yet.
    this.subs.push(this.priceBookService.listActive().subscribe({
      next: books => { this.activePriceBooks = books; },
      error: () => { this.activePriceBooks = []; },
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.optionsSub?.unsubscribe();
    this.paging.dispose();
  }

  // ── filtering ──────────────────────────────────────────────────────────────

  /** The search box: asks the server again once typing pauses. */
  applyFilters(): void {
    this.searchChanges.next();
  }

  /** The status list: asks the server again straight away. */
  applyStatusFilter(): void {
    this.paging.reset();
  }

  setSyncFilter(value: 'all' | 'synced' | 'unsynced'): void {
    this.syncFilter = value;
    this.paging.reset();
  }

  /** The search and filters as the server reads them: Status and IsSynced are the quote's own fields. */
  private serverQuery(): ServerPageQuery {
    const filters: Record<string, string> = scopeFilters(this.scope, currentUserId());
    if (this.statusFilter !== 'all') { filters['Status'] = this.statusFilter; }
    if (this.syncFilter !== 'all') { filters['IsSynced'] = String(this.syncFilter === 'synced'); }
    return { search: this.searchTerm, filters };
  }

  /** A search or a filter narrows the list: an empty page then means no match rather than no quotes yet. */
  get isFiltered(): boolean {
    return !!this.searchTerm.trim() || this.statusFilter !== 'all' || this.syncFilter !== 'all' || this.scope !== 'all';
  }

  // ── New Quote ──────────────────────────────────────────────────────────────

  openNew(): void {
    if (!this.canAdd) { return; }
    const expires = new Date();
    expires.setDate(expires.getDate() + 30);
    this.draft = { opportunityId: '', name: '', priceBookId: '', expirationDate: toIsoDate(expires) };
    this.autoName = '';
    this.newSubmitted = false;
    this.newError = '';
    this.displayNew = true;

    this.opportunitySearch = '';
    this.loadOpportunityOptions();
  }

  /** The opportunity search: the server is searched once typing pauses. */
  opportunitySearch = '';
  private opportunitySearchTimer?: ReturnType<typeof setTimeout>;

  onOpportunitySearch(): void {
    clearTimeout(this.opportunitySearchTimer);
    this.opportunitySearchTimer = setTimeout(() => this.loadOpportunityOptions(), 300);
  }

  /** A page of the server's opportunities matching the search; the one picked stays listed. */
  loadOpportunityOptions(): void {
    this.optionsSub?.unsubscribe();
    this.optionsLoading = true;
    this.optionsError = '';
    this.optionsSub = this.quoteService.listOpportunityOptions(this.opportunitySearch)
      .pipe(finalize(() => { this.optionsLoading = false; }))
      .subscribe({
        next: list => {
          const picked = this.opportunityOptions.find(o => o.id === this.draft.opportunityId);
          this.opportunityOptions = picked && !list.some(o => o.id === picked.id) ? [picked, ...list] : list;
        },
        error: err => { this.optionsError = catalogErrorText(err); },
      });
  }

  closeNew(): void {
    this.displayNew = false;
    this.optionsSub?.unsubscribe();
  }

  get selectedOpportunity(): QuoteOpportunityOption | undefined {
    return this.opportunityOptions.find(o => o.id === this.draft.opportunityId);
  }

  /** The Price Book Guard, surfaced in the form before the user can submit into it. */
  get needsPriceBook(): boolean {
    return !!this.selectedOpportunity && !this.selectedOpportunity.priceBookId;
  }

  get inheritedPriceBookName(): string {
    const id = this.selectedOpportunity?.priceBookId;
    return this.activePriceBooks.find(b => b.id === id)?.name ?? 'the opportunity\'s price book';
  }

  onOpportunityChange(): void {
    const opp = this.selectedOpportunity;
    if (!opp) { return; }
    if (!this.draft.name.trim() || this.draft.name === this.autoName) {
      this.autoName = `${opp.name} Quote`.slice(0, 80);
      this.draft.name = this.autoName;
    }
    this.draft.priceBookId = '';
    this.newError = '';
  }

  get isNewValid(): boolean {
    return !!this.draft.opportunityId
      && !this.selectedOpportunity?.closedReason
      && !!this.draft.name.trim()
      && (!this.needsPriceBook || !!this.draft.priceBookId);
  }

  createQuote(): void {
    this.newSubmitted = true;
    this.newError = '';
    if (!this.isNewValid || this.creating) { return; }

    this.creating = true;
    this.quoteService.createQuoteFromOpportunity(this.draft.opportunityId, {
      name: this.draft.name,
      priceBookId: this.needsPriceBook ? this.draft.priceBookId : undefined,
      expirationDate: this.draft.expirationDate || null,
    }).subscribe(result => {
      this.creating = false;
      if (!result.ok) {
        this.newError = result.message;
        return;
      }
      this.closeNew();
      // The new record's page is the confirmation; a toast here would die with this view.
      this.router.navigate(['/crm/quotes', result.value.id]);
    });
  }

  // ── Edit ───────────────────────────────────────────────────────────────────

  openEdit(quote: Quote): void {
    this.editing = quote;
    this.editDraft = {
      name: quote.name,
      status: quote.status,
      expirationDate: quote.expirationDate || '',
      description: quote.description,
    };
    // Only the current status and the ones a quote may move to from it are offered.
    this.editStatusOptions = [quote.status, ...allowedNextStatuses(quote.status)];
    this.editSubmitted = false;
    this.editError = '';
    this.displayEdit = true;
  }

  /** Saves the details, then the status when it changed, on the server; the row shows what the server then holds. */
  saveEdit(): void {
    this.editSubmitted = true;
    this.editError = '';
    const quote = this.editing;
    if (!quote || !this.editDraft.name.trim() || this.savingEdit) { return; }

    const status = this.editDraft.status;
    this.savingEdit = true;
    this.quoteService.updateDetails(quote.id, {
      name: this.editDraft.name,
      expirationDate: this.editDraft.expirationDate || null,
      description: this.editDraft.description,
    }).pipe(
      switchMap(details => !details.ok || status === quote.status
        ? of({ details, status: null })
        : this.quoteService.changeStatus(quote.id, status).pipe(map(change => ({ details, status: change })))),
      finalize(() => { this.savingEdit = false; }),
    ).subscribe(({ details, status: change }) => {
      const result = change ?? details;
      if (!result.ok) {
        this.editError = result.message;
        return;
      }
      const saved = change?.ok ? change.value.quote : details.ok ? details.value : quote;
      const closedDeal = !!change?.ok && change.value.dealClosed;
      this.displayEdit = false;
      this.paging.pageRows = this.paging.pageRows.map(row => row.id === quote.id ? { ...saved, lineItems: [] } : row);
      this.messageService.add({
        severity: 'success', summary: closedDeal ? 'Quote accepted — deal won' : 'Saved',
        detail: `${quote.quoteNumber} updated.`
          + (closedDeal ? ` "${quote.opportunityName}" moved to Closed Won.` : ''),
        life: closedDeal ? 6000 : 4000,
      });
      if (result.warning) {
        this.messageService.add({ severity: 'warn', summary: 'Opportunity not updated', detail: result.warning, life: 8000 });
      }
    });
  }

  // ── delete ─────────────────────────────────────────────────────────────────

  confirmDelete(quote: Quote): void {
    this.confirmationService.confirm({
      header: 'Delete quote',
      message: quote.isSyncing
        ? `${quote.quoteNumber} is syncing with "${quote.opportunityName}". Deleting it stops the sync; `
          + 'the opportunity keeps its current products. Delete it?'
        : `Delete ${quote.quoteNumber} "${quote.name}"? This cannot be undone.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.quoteService.delete(quote.id).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success', summary: 'Deleted', detail: `${quote.quoteNumber} was deleted.`, life: 4000,
            });
            // The page as the server now has it.
            this.paging.load();
          },
          error: err => this.messageService.add({
            severity: 'error', summary: 'Not deleted', detail: catalogErrorText(err), life: 6000,
          }),
        });
      },
    });
  }

  open(quote: Quote): void {
    this.router.navigate(['/crm/quotes', quote.id]);
  }

  trackById(_: number, quote: Quote): string { return quote.id; }
}
