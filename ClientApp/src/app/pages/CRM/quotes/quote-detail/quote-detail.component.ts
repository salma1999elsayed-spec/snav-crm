import { CommonModule, Location } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { Subject, Subscription, forkJoin } from 'rxjs';
import { debounceTime, finalize } from 'rxjs/operators';
import { PriceBookEntry } from '../../price-books/price-book.models';
import { catalogErrorText } from '../../products/catalog.service';
import { Quote, QuoteLineItem, QuoteStatus } from '../quote.models';
import {
  QuoteService, allowedNextStatuses, computeQuoteTotals, lineTotal, validateQuoteLine,
} from '../quote.service';
import { formatQuoteMoney, isBackendAccountId, isQuoteExpired, quoteStatusStyle } from '../quote-ui';
import { buildQuotePdf } from '../quote-pdf';
import { Order } from '../../Sales orders/order.models';
import { OrderService } from '../../Sales orders/order.service';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

/** An inline edit in progress. Numeric inputs bind null when cleared, which must block a save. */
interface LineDraft {
  quantity: number | null;
  unitPrice: number | null;
  discount: number | null;
}

interface AddRow extends LineDraft {
  entry: PriceBookEntry;
  selected: boolean;
}

/** Products the Add Products dialog lists for a search: the server finds the rest as the search narrows. */
const ADD_ROWS_SHOWN = 100;

@Component({
  selector: 'app-quote-detail',
  standalone: true,
  imports: [CrmDatePipe, CrmDescriptionComponent, CommonModule, FormsModule, RouterModule, ButtonModule, DialogModule, InputTextModule, ToastModule],
  providers: [MessageService],
  templateUrl: './quote-detail.component.html',
  styleUrls: ['../quote-shared.scss'],
})
export class QuoteDetailComponent implements OnInit, OnDestroy {
  readonly statusStyle = quoteStatusStyle;
  readonly isBackendAccount = isBackendAccountId;

  quoteId = '';
  /** The quote and its lines as the server last answered for them. */
  quote: Quote | null = null;
  loaded = false;
  /** The quote is being read from the server, and why it could not be ('' when it was). */
  loading = false;
  loadError = '';
  activeTab: 'details' | 'lines' | 'preview' = 'details';

  // ── Sync ───────────────────────────────────────────────────────────────────
  displaySync = false;
  /** The opportunity's products are being read for the Start Sync confirmation. */
  syncLoading = false;
  /** Start Sync is on its way to the server. */
  syncing = false;
  /** The opportunity's products as they stand, i.e. what starting a sync overwrites. */
  syncTarget = { count: 0, amount: 0 };
  otherSyncing: Quote | null = null;

  // ── Edit Details ───────────────────────────────────────────────────────────
  displayDetails = false;
  detailsSubmitted = false;
  detailsError = '';
  detailsDraft = { name: '', expirationDate: '', description: '' };
  /** A write is on its way to the server: its button waits for it. */
  saving = false;

  // ── Change Status ──────────────────────────────────────────────────────────
  displayStatus = false;
  statusOptions: QuoteStatus[] = [];
  statusChoice: QuoteStatus | '' = '';
  statusError = '';

  // ── Inline line editing ────────────────────────────────────────────────────
  editingLines = false;
  lineDrafts: Record<string, LineDraft> = {};
  linesError = '';

  // ── Add Products ───────────────────────────────────────────────────────────
  displayAdd = false;
  /** The products listed for the search, as the server found them. */
  addRows: AddRow[] = [];
  /** How many of the book's products match the search on the server. */
  addTotal = 0;
  addLoading = false;
  /** Why the book's products could not be read; '' when they were. */
  addLoadError = '';
  /** Every row listed since the dialog opened, by entry: what was ticked and typed stays through another search. */
  private addRowsSeen = new Map<string, AddRow>();
  private addSub?: Subscription;
  private readonly addSearchChanges = new Subject<void>();
  private readonly addSearchSub = this.addSearchChanges.pipe(debounceTime(300), takeUntilDestroyed())
    .subscribe(() => this.loadAddRows());
  addSearch = '';
  addSubmitted = false;
  addError = '';

  private subs: Subscription[] = [];
  private loadSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private quoteService: QuoteService,
    private messageService: MessageService,
    private orderService: OrderService,
    private router: Router,
    private location: Location,
  ) {
    const previous = this.router.getCurrentNavigation()?.previousNavigation;
    this.openedFrom = previous ? this.router.serializeUrl(previous.finalUrl ?? previous.extractedUrl) : null;
  }

  /** The page this quote was opened from in the app; null when opened directly (a pasted link, a reload). */
  private readonly openedFrom: string | null;

  /** Says where Back goes: the opportunity the quote was opened from, the quote list, or the page before. */
  get backLabel(): string {
    if (this.openedFrom === null) {
      return this.quote?.opportunityId ? 'Back to Opportunity' : 'Back to Quotes';
    }
    if (this.openedFrom.includes('/opportunity-detail/')) { return 'Back to Opportunity'; }
    if (/\/crm\/quotes(?:[?#]|$)/.test(this.openedFrom)) { return 'Back to Quotes'; }
    return 'Back';
  }

  /**
   * Back to the page this quote was opened from, as the browser's Back would, so that page keeps its
   * state (an opportunity's tab, a list's filters). Opened directly, to the quote's opportunity, else the list.
   */
  goBack(): void {
    if (this.openedFrom !== null) {
      this.location.back();
      return;
    }
    this.router.navigate(this.quote?.opportunityId ? ['/crm/leads/opportunity-detail', this.quote.opportunityId] : ['/crm/quotes']);
  }

  ngOnInit(): void {
    this.subs.push(this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      // Moving straight from one quote to another reuses this component; half-finished
      // edits belong to the quote they were started on, and nothing of it stays on the page.
      if (id !== this.quoteId) {
        this.resetEditing();
        this.activeTab = 'details';
        this.quote = null;
        this.loaded = false;
      }
      this.quoteId = id;
      this.load();
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.addSub?.unsubscribe();
    this.loadSub?.unsubscribe();
    this.ordersSub?.unsubscribe();
  }

  /**
   * Reads the quote and its lines from the server, each time the
   * page opens on one. A failure says why and offers Try again; the page never shows an older copy.
   */
  load(): void {
    const id = this.quoteId;
    this.loadSub?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.loadSub = this.quoteService.getById(id).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: quote => {
        if (id !== this.quoteId) { return; }
        this.quote = quote;
        this.loaded = true;
        this.loadOrders();
      },
      error: err => {
        if (id !== this.quoteId) { return; }
        this.quote = null;
        this.loadError = catalogErrorText(err);
      },
    });
  }

  /** The quote as the server answered a write with it; a warning says what it led to that was not saved (the deal, its order). */
  private took(result: { warning?: string }, quote: Quote): void {
    this.quote = quote;
    if (result.warning) {
      this.messageService.add({ severity: 'warn', summary: 'Not everything was updated', detail: result.warning, life: 8000 });
    }
  }

  private resetEditing(): void {
    this.editingLines = false;
    this.lineDrafts = {};
    this.displaySync = false;
    this.displayDetails = false;
    this.displayStatus = false;
    this.displayAdd = false;
  }

  get isExpired(): boolean {
    return !!this.quote && isQuoteExpired(this.quote);
  }

  private money(value: number): string {
    return formatQuoteMoney(value, this.quote?.currency || 'USD');
  }

  private plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
  }

  /** What a change to the lines did to the deal. */
  private dealFollowed(quote: Quote): string {
    return quote.isSyncing ? ' The opportunity was updated to match.' : '';
  }

  // ── Sync ───────────────────────────────────────────────────────────────────

  /** Start Sync asks first, saying what it replaces: the opportunity's products and the quote syncing now, read from the server. */
  openSync(): void {
    const quote = this.quote;
    if (!quote || quote.isSyncing || this.syncLoading) { return; }
    this.syncLoading = true;
    forkJoin([
      this.quoteService.opportunityProducts(quote.opportunityId),
      this.quoteService.listForOpportunity(quote.opportunityId),
    ]).pipe(finalize(() => { this.syncLoading = false; })).subscribe({
      next: ([products, siblings]) => {
        this.syncTarget = products;
        this.otherSyncing = siblings.find(s => s.isSyncing && s.id !== quote.id) ?? null;
        this.displaySync = true;
      },
      error: err => this.messageService.add({
        severity: 'error', summary: 'Sync not started', life: 6000,
        detail: `The opportunity's products could not be read from the server: ${catalogErrorText(err)}`,
      }),
    });
  }

  confirmSync(): void {
    const quote = this.quote;
    if (!quote || this.syncing) { return; }
    this.syncing = true;
    this.quoteService.startSync(quote.id, quote.opportunityId).pipe(finalize(() => { this.syncing = false; })).subscribe(result => {
      this.displaySync = false;
      if (!result.ok) {
        this.messageService.add({ severity: 'error', summary: 'Sync failed', detail: result.message, life: 6000 });
        return;
      }
      const outcome = result.value;
      this.quote = outcome.quote;
      this.messageService.add({
        severity: 'success', summary: 'Syncing with opportunity',
        detail: `"${quote.opportunityName}" now has ${this.plural(outcome.opportunityLineItems, 'product')} `
          + `totalling ${this.money(outcome.opportunityAmount)}.`,
        life: 5000,
      });
      if (result.warning) {
        this.messageService.add({ severity: 'warn', summary: 'Order not updated', detail: result.warning, life: 8000 });
      }
    });
  }

  // ── Edit Details ───────────────────────────────────────────────────────────

  openDetails(): void {
    const quote = this.quote;
    if (!quote) { return; }
    this.detailsDraft = {
      name: quote.name,
      expirationDate: quote.expirationDate || '',
      description: quote.description,
    };
    this.detailsSubmitted = false;
    this.detailsError = '';
    this.displayDetails = true;
  }

  saveDetails(): void {
    this.detailsSubmitted = true;
    this.detailsError = '';
    const quote = this.quote;
    if (!quote || !this.detailsDraft.name.trim() || this.saving) { return; }

    this.saving = true;
    this.quoteService.updateDetails(quote.id, {
      ...this.detailsDraft,
      expirationDate: this.detailsDraft.expirationDate || null,
    }).pipe(finalize(() => { this.saving = false; })).subscribe(result => {
      if (!result.ok) {
        this.detailsError = result.message;
        return;
      }
      this.took(result, result.value);
      this.displayDetails = false;
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Quote details updated.', life: 4000 });
    });
  }

  // ── Change Status ──────────────────────────────────────────────────────────

  openStatus(): void {
    const quote = this.quote;
    if (!quote) { return; }
    this.statusOptions = allowedNextStatuses(quote.status);
    this.statusChoice = this.statusOptions[0] ?? '';
    this.statusError = '';
    this.displayStatus = true;
  }

  saveStatus(): void {
    const quote = this.quote;
    const to = this.statusChoice;
    if (!quote || !to || this.saving) { return; }
    this.saving = true;
    this.quoteService.changeStatus(quote.id, to).pipe(finalize(() => { this.saving = false; })).subscribe(result => {
      if (!result.ok) {
        this.statusError = result.message;
        return;
      }
      this.took(result, result.value.quote);
      this.displayStatus = false;
      const closedDeal = result.value.dealClosed;
      this.messageService.add({
        severity: 'success', summary: closedDeal ? 'Quote accepted — deal won' : 'Status changed',
        detail: `${quote.quoteNumber} is now ${to}.`
          + (closedDeal ? ` "${quote.opportunityName}" moved to Closed Won.` : ''),
        life: closedDeal ? 6000 : 4000,
      });
    });
  }

  // ── Inline line editing ────────────────────────────────────────────────────

  startEditLines(): void {
    const quote = this.quote;
    if (!quote) { return; }
    this.lineDrafts = {};
    quote.lineItems.forEach(l => {
      this.lineDrafts[l.id] = { quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount };
    });
    this.linesError = '';
    this.editingLines = true;
  }

  cancelEditLines(): void {
    this.editingLines = false;
    this.lineDrafts = {};
    this.linesError = '';
  }

  lineError(lineId: string): string | null {
    const draft = this.lineDrafts[lineId];
    return draft ? validateQuoteLine(draft) : null;
  }

  /** The line total the draft would save, or null while the draft is invalid. */
  draftLineTotal(line: QuoteLineItem): number | null {
    const draft = this.lineDrafts[line.id];
    if (!draft) { return line.totalPrice; }
    if (validateQuoteLine(draft)) { return null; }
    return lineTotal(Number(draft.quantity), Number(draft.unitPrice), Number(draft.discount || 0));
  }

  /** Saved totals, or while editing, the totals the valid drafts would produce. `net` is what the lines add up to. */
  get displayTotals(): { subtotal: number; discount: number; net: number; grandTotal: number } {
    const quote = this.quote;
    if (!quote) { return { subtotal: 0, discount: 0, net: 0, grandTotal: 0 }; }
    if (!this.editingLines) {
      return { subtotal: quote.subtotal, discount: quote.discount, net: quote.grandTotal, grandTotal: quote.grandTotal };
    }
    const drafted = computeQuoteTotals(quote.lineItems.map(l => {
      const draft = this.lineDrafts[l.id];
      const usable = !!draft && !validateQuoteLine(draft);
      const quantity = usable ? Number(draft.quantity) : l.quantity;
      const unitPrice = usable ? Number(draft.unitPrice) : l.unitPrice;
      const discount = usable ? Number(draft.discount || 0) : l.discount;
      return { quantity, unitPrice, totalPrice: lineTotal(quantity, unitPrice, discount) };
    }));
    return { ...drafted, net: drafted.grandTotal };
  }

  get canSaveLines(): boolean {
    return !!this.quote && this.quote.lineItems.every(l => !this.lineError(l.id));
  }

  saveLines(): void {
    const quote = this.quote;
    if (!quote || !this.canSaveLines) { return; }

    const changes = quote.lineItems
      .filter(l => {
        const d = this.lineDrafts[l.id];
        return !!d && (Number(d.quantity) !== l.quantity
          || Number(d.unitPrice) !== l.unitPrice
          || Number(d.discount || 0) !== l.discount);
      })
      .map(l => {
        const d = this.lineDrafts[l.id];
        return { id: l.id, quantity: d.quantity as number, unitPrice: d.unitPrice as number, discount: d.discount ?? 0 };
      });
    if (!changes.length) {
      this.cancelEditLines();
      return;
    }
    if (this.saving) { return; }

    this.saving = true;
    this.quoteService.updateLineItems(quote.id, changes).pipe(finalize(() => { this.saving = false; })).subscribe(result => {
      if (!result.ok) {
        this.linesError = result.message;
        return;
      }
      this.took(result, result.value);
      this.cancelEditLines();
      this.messageService.add({
        severity: 'success', summary: 'Line items saved',
        detail: `Grand total ${this.money(result.value.grandTotal)}.${this.dealFollowed(result.value)}`,
        life: 5000,
      });
    });
  }

  /** The id of the line being removed on the server; its button waits meanwhile. */
  removingLineId: string | null = null;

  removeLine(line: QuoteLineItem): void {
    const quote = this.quote;
    if (!quote || this.removingLineId) { return; }
    this.removingLineId = line.id;
    this.quoteService.removeLineItem(quote.id, line.id).pipe(finalize(() => { this.removingLineId = null; })).subscribe(result => {
      if (!result.ok) {
        this.messageService.add({ severity: 'error', summary: 'Not removed', detail: result.message, life: 5000 });
        return;
      }
      this.took(result, result.value);
      this.messageService.add({
        severity: 'success', summary: 'Product removed',
        detail: `${line.productName} was removed.${this.dealFollowed(result.value)}`,
        life: 4000,
      });
    });
  }

  // ── Add Products ───────────────────────────────────────────────────────────

  openAdd(): void {
    const quote = this.quote;
    if (!quote) { return; }
    this.addSearch = '';
    this.addSubmitted = false;
    this.addError = '';
    this.addRows = [];
    this.addRowsSeen = new Map();
    this.displayAdd = true;
    this.loadAddRows();
  }

  /** The search box: the server is asked again once typing pauses. */
  onAddSearch(): void {
    this.addSearchChanges.next();
  }

  /**
   * Reads the products the quote's price book sells that match the search, the first ADD_ROWS_SHOWN of them: a big
   * book is never read whole.
   */
  loadAddRows(): void {
    const quote = this.quote;
    if (!quote) { return; }
    this.addSub?.unsubscribe();
    this.addLoading = true;
    this.addLoadError = '';
    this.addSub = this.quoteService.addableEntriesPage(quote.priceBookId, 1, ADD_ROWS_SHOWN, this.addSearch.trim())
      .pipe(finalize(() => { this.addLoading = false; }))
      .subscribe({
        next: page => {
          this.addTotal = page.total;
          this.addRows = page.items.map(entry => {
            const seen = this.addRowsSeen.get(entry.id);
            if (seen) { return seen; }
            const row: AddRow = { entry, selected: false, quantity: 1, unitPrice: entry.listPrice, discount: 0 };
            this.addRowsSeen.set(entry.id, row);
            return row;
          });
        },
        error: err => {
          this.addRows = [];
          this.addTotal = 0;
          this.addLoadError = catalogErrorText(err);
        },
      });
  }

  /** The rows drawn: the page the server sent for the search. */
  get visibleAddRows(): AddRow[] {
    return this.addRows;
  }

  /** Every row ticked since the dialog opened, whichever search listed it. */
  get selectedAddRows(): AddRow[] {
    return [...this.addRowsSeen.values()].filter(r => r.selected);
  }

  addRowError(row: AddRow): string | null {
    return row.selected ? validateQuoteLine(row) : null;
  }

  addProducts(): void {
    this.addSubmitted = true;
    this.addError = '';
    const quote = this.quote;
    const rows = this.selectedAddRows;
    if (!quote) { return; }
    if (!rows.length) {
      this.addError = 'Choose at least one product.';
      return;
    }
    if (rows.some(r => this.addRowError(r)) || this.saving) { return; }

    this.saving = true;
    this.quoteService.addLineItems(quote.id, rows.map(r => ({
      priceBookEntryId: r.entry.id,
      quantity: r.quantity as number,
      unitPrice: r.unitPrice as number,
      discount: r.discount ?? 0,
    }))).pipe(finalize(() => { this.saving = false; })).subscribe(result => {
      if (!result.ok) {
        this.addError = result.message;
        return;
      }
      this.took(result, result.value);
      this.displayAdd = false;
      this.activeTab = 'lines';
      this.messageService.add({
        severity: 'success', summary: 'Products added',
        detail: `${this.plural(rows.length, 'product')} added. Grand total ${this.money(result.value.grandTotal)}.${this.dealFollowed(result.value)}`,
        life: 5000,
      });
    });
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  // ── Orders ─────────────────────────────────────────────────────────────────

  creatingOrder = false;
  /** The deal's orders as the server holds them, read when the quote opens; and while that read runs, or why it failed. */
  private orders: Order[] = [];
  ordersLoading = false;
  ordersError = '';
  private ordersSub?: Subscription;

  /** The open order made from this quote, if there is one. */
  get quoteOrder(): Order | null {
    const quote = this.quote;
    return quote ? this.orders.find(o => o.quoteId === quote.id && o.status !== 'Cancelled') ?? null : null;
  }

  /** The quote's deal's orders, read from the server (to show the order made from this quote). */
  loadOrders(): void {
    const quote = this.quote;
    this.ordersSub?.unsubscribe();
    this.ordersError = '';
    this.orders = [];
    if (!quote || !quote.opportunityId) { this.ordersLoading = false; return; }
    this.ordersLoading = true;
    this.ordersSub = this.orderService.listForOpportunity(quote.opportunityId).pipe(finalize(() => { this.ordersLoading = false; })).subscribe({
      next: list => { if (this.quote?.id === quote.id) { this.orders = list; } },
      error: err => { if (this.quote?.id === quote.id) { this.ordersError = catalogErrorText(err); } },
    });
  }

  /** Creates the order on the server, from this quote (the server copies its lines), and opens it. */
  createOrder(): void {
    const quote = this.quote;
    if (!quote || this.creatingOrder || this.ordersLoading) { return; }
    this.creatingOrder = true;
    this.orderService.createFromQuote(quote.id).pipe(finalize(() => { this.creatingOrder = false; })).subscribe(result => {
      if (!result.ok) {
        this.loadOrders();
        this.messageService.add({ severity: 'warn', summary: 'Order not created', detail: result.message, life: 6000 });
        return;
      }
      // The order's page is where it is activated and invoiced, so go straight there.
      this.router.navigate(['/crm/orders', result.value.id]);
    });
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  downloadPdf(): void {
    const quote = this.quote;
    if (!quote) { return; }
    try {
      buildQuotePdf(quote).save(`${quote.quoteNumber}.pdf`);
    } catch {
      this.pdfFailed();
    }
  }

  /** Opens the same document in the browser's PDF viewer, which prints it as generated. */
  openPrintView(): void {
    const quote = this.quote;
    if (!quote) { return; }
    let url: URL;
    try {
      url = buildQuotePdf(quote).output('bloburl');
    } catch {
      this.pdfFailed();
      return;
    }
    if (!window.open(url, '_blank')) {
      this.messageService.add({
        severity: 'warn', summary: 'Pop-up blocked',
        detail: 'Allow pop-ups for this site to open the print view, or use Generate PDF instead.', life: 7000,
      });
    }
  }

  private pdfFailed(): void {
    this.messageService.add({
      severity: 'error', summary: 'PDF failed', detail: 'The quote document could not be generated.', life: 5000,
    });
  }

  trackById(_: number, item: { id: string }): string { return item.id; }

  trackByEntry(_: number, row: AddRow): string { return row.entry.id; }
}
