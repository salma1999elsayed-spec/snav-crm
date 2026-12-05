import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { inject, Component, OnDestroy, OnInit } from '@angular/core';
import { PRODUCT_CATEGORIES_URL, productLink } from '../products-url';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subscription, forkJoin, from } from 'rxjs';
import { concatMap, finalize, take, toArray } from 'rxjs/operators';
import { CategoryService } from '../categories/category.service';
import { CatalogSummary, CategoryNode } from '../categories/category.models';
import { PRODUCT_FAMILIES, Product } from '../product.models';
import { ProductService } from '../product.service';
import { ServerPageQuery, ServerPaging } from '../../shared/server-paging';
import { CatalogService, catalogErrorText } from '../catalog.service';
import type { CrmPricebook } from '../../leads/crm-data.service';
import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { of, switchMap, throwError } from 'rxjs';
import { catchError, map as mapRows } from 'rxjs/operators';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';

type SortKey = 'name' | 'code' | 'family' | 'createdDate';

@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [
    CrmListPaginatorComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule,
    ConfirmDialogModule, DialogModule, InputTextModule, ToastModule,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './product-list.component.html',
  styleUrls: ['./product-list.component.scss'],
})
export class ProductListComponent implements OnInit, OnDestroy {

  readonly categoriesUrl = PRODUCT_CATEGORIES_URL;

  // ── Printable View and Charts ──
  showPrintView = false;
  showCharts = false;
  readonly today = new Date();

  /**
   * Prints the Printable View sheet alone, in a window of its own: printing this page would print
   * the list and the dialog over it. The sheet is what Angular rendered, so its text is escaped.
   */
  print(): void {
    const sheet = document.querySelector('.pl-print');
    const win = sheet ? window.open('', '_blank', 'width=900,height=700') : null;
    if (!sheet || !win) { window.print(); return; }
    win.document.write(`<!doctype html><html><head><title>Products</title><style>
      body { font-family: Arial, sans-serif; margin: 24px; color: var(--brand-text); }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      th, td { border: 1px solid var(--brand-border); padding: 4px 6px; text-align: left; vertical-align: top; }
      th { background: var(--brand-surface-subtle); }
    </style></head><body>${sheet.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  /** How many of the products shown are in each family, most first. */
  get familyChart(): { label: string; count: number; percent: number }[] {
    const counts = new Map<string, number>();
    this.filtered.forEach(p => {
      const family = p.family || 'No family';
      counts.set(family, (counts.get(family) ?? 0) + 1);
    });
    const max = Math.max(1, ...counts.values());
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({ label, count, percent: Math.round(count / max * 100) }));
  }
  get pricedCount(): number { return this.filtered.filter(p => p.standardPrice != null).length; }
  get pricedPercent(): number { return this.filtered.length ? Math.round(this.pricedCount / this.filtered.length * 100) : 0; }

  // ── The ticked products, for the bulk actions ──
  selectedIds = new Set<string>();

  get pageSelected(): boolean {
    return this.paging.items.length > 0 && this.paging.items.every(p => this.selectedIds.has(p.id));
  }
  toggleSelect(id: string): void {
    if (this.selectedIds.has(id)) { this.selectedIds.delete(id); } else { this.selectedIds.add(id); }
  }
  togglePage(): void {
    const all = this.pageSelected;
    this.paging.items.forEach(p => all ? this.selectedIds.delete(p.id) : this.selectedIds.add(p.id));
  }
  families = [...PRODUCT_FAMILIES];
  products: Product[] = [];
  /** Pages `filtered`, so the table draws one page instead of every row. */
  /** One page of products from the server: the search, status, family and sort applied there. */
  readonly paging = new ServerPaging<Product>((pageIndex, pageSize) => this.productPage(pageIndex, pageSize));
  private readonly catalog = inject(CatalogService);

  /** The page shown. */
  get filtered(): Product[] { return this.paging.items; }

  searchTerm = '';
  statusFilter: 'all' | 'active' | 'inactive' = 'all';
  familyFilter = 'all';
  /** Advanced filters, applied on the server (ProductListFilters): catalog, category (with its subtree), pricing. */
  catalogFilter = '';
  categoryFilter = '';
  pricingFilter: 'all' | 'priced' | 'notPriced' = 'all';
  catalogs: CatalogSummary[] = [];
  categoryNodes: CategoryNode[] = [];
  /** The catalog and category filters' choices are being read, and why they could not be ('' when they were). */
  categoriesLoading = false;
  categoriesError = '';
  private categoriesSub?: Subscription;
  private readonly categoryService = inject(CategoryService);

  /** The category picker narrows to the chosen catalog. */
  get categoryChoices(): CategoryNode[] {
    return this.catalogFilter ? this.categoryNodes.filter(n => n.catalogId === this.catalogFilter) : this.categoryNodes;
  }

  get activeAdvancedFilters(): number {
    return [this.catalogFilter, this.categoryFilter, this.pricingFilter !== 'all'].filter(Boolean).length;
  }

  onCatalogFilterChange(): void {
    if (this.categoryFilter && !this.categoryChoices.some(n => n.id === this.categoryFilter)) { this.categoryFilter = ''; }
    this.applyFilters();
  }

  clearAdvancedFilters(): void {
    this.catalogFilter = '';
    this.categoryFilter = '';
    this.pricingFilter = 'all';
    this.applyFilters();
  }

  // Newest first until a column header is clicked: the server orders by its own CreatedAt, which it does not send.
  sortKey: SortKey = 'createdDate';
  sortAsc = false;

  displayDialog = false;
  isEditMode = false;
  submitted = false;
  codeTaken = false;
  draft: Partial<Product> = this.blankDraft();
  private subs: Subscription[] = [];

  constructor(
    private productService: ProductService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private router: Router,
    private route: ActivatedRoute,
  ) { }

  ngOnInit(): void {
    // Analytics links here with ?family=..., so the list opens already narrowed to the
    // slice the user clicked rather than making them re-apply it.
    this.subs.push(this.route.queryParamMap.subscribe(params => {
      const family = params.get('family');
      this.familyFilter = family && this.families.includes(family as any) ? family : 'all';
      this.applyFilters();
    }));

    // The page is read again after a save, (de)activation or delete made here (see reload), not on a signal from a
    // store: no copy of the catalogue is kept to signal from.
    this.loadCategoryChoices();
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.categoriesSub?.unsubscribe();
    this.pricesSub?.unsubscribe();
    this.paging.dispose();
  }

  /** Reads the catalogs and categories the filters and Assign Category offer, from the server, when the list opens. */
  loadCategoryChoices(): void {
    this.categoriesSub?.unsubscribe();
    this.categoryService.refresh();
    this.categoriesLoading = true;
    this.categoriesError = '';
    this.categoriesSub = forkJoin([this.categoryService.catalogs(), this.categoryService.tree()])
      .pipe(finalize(() => { this.categoriesLoading = false; }))
      .subscribe({
        next: ([catalogs, nodes]) => {
          this.catalogs = catalogs;
          this.categoryNodes = nodes;
        },
        error: (err: Error) => {
          this.catalogs = [];
          this.categoryNodes = [];
          this.categoriesError = err.message;
        },
      });
  }

  /** Reads the page shown again, after a change made here. */
  private reload(): void {
    this.paging.load();
  }

  // ── search / filter / sort ─────────────────────────────────────────────────

  /** The search, the status and the family are the server's: page 1 again. */
  applyFilters(): void {
    this.paging.reset();
  }

  /** The server's field for each column the list sorts by. */
  private static readonly SORT_FIELDS: Record<string, string> = {
    name: 'Name', code: 'Code', family: 'ProductFamily', isActive: 'IsActive', createdDate: 'CreatedAt', sku: 'Sku',
  };

  private serverQuery(): ServerPageQuery {
    return {
      search: this.searchTerm,
      filters: {
        IsActive: this.statusFilter === 'all' ? null : String(this.statusFilter === 'active'),
        ProductFamily: this.familyFilter === 'all' ? null : this.familyFilter,
        // No columns of Product: the server applies them in SQL (ProductListFilters).
        CatalogId: this.catalogFilter && !this.categoryFilter ? this.catalogFilter : null,
        CategoryId: this.categoryFilter || null,
        Priced: this.pricingFilter === 'all' ? null : String(this.pricingFilter === 'priced'),
      },
      sort: ProductListComponent.SORT_FIELDS[this.sortKey] ? { field: ProductListComponent.SORT_FIELDS[this.sortKey], dir: this.sortAsc ? 'asc' : 'desc' } : null,
    };
  }

  /** The Standard Price Book's currency: what the Standard Price column is shown in. */
  standardCurrency = 'USD';

  /** The page's standard prices could not be read: the column says so rather than calling every product Not priced. */
  pricesUnavailable = false;

  /** The page's standard prices are being read; the rows already show, and each price cell waits. */
  pricesLoading = false;
  private pricesSub?: Subscription;

  /**
   * A page of products, shown as soon as the server sends them. Their Standard Price Book prices are read next
   * (loadStandardPrices), so a slow price read never holds back the list.
   */
  private productPage(pageIndex: number, pageSize: number) {
    return this.catalog.productsPage(pageIndex, pageSize, this.serverQuery()).pipe(
      mapRows(page => {
        const items = page.items.map(p => this.productService.toProduct(p));
        this.loadStandardPrices(items);
        return { items, total: page.total };
      }),
      // The paging shows an error's message: the server's reason, worded.
      catchError(err => throwError(() => new Error(catalogErrorText(err)))));
  }

  /**
   * The shown products' Standard Price Book prices: the page's own entries in that book, read in one request
   * (ProductId in the page's ids), not the whole book. They fill the rows in place when they arrive; a newer page
   * cancels an older read, so a late answer never prices the wrong rows.
   */
  private loadStandardPrices(items: Product[]): void {
    this.pricesSub?.unsubscribe();
    this.pricesUnavailable = false;
    const ids = items.map(p => p.id).filter(Boolean);
    if (!ids.length) { this.pricesLoading = false; return; }
    this.pricesLoading = true;
    this.pricesSub = this.catalog.standardPrices(ids).pipe(
      finalize(() => { this.pricesLoading = false; }),
    ).subscribe({
      next: prices => {
        items.forEach(p => { p.standardPrice = prices.get(p.id); });
        const standard = this.catalog.knownPricebooks().find(b => b.isStandard);
        if (standard?.currency) { this.standardCurrency = standard.currency; }
      },
      error: () => { this.pricesUnavailable = true; },
    });
  }

  sortBy(key: SortKey): void {
    if (this.sortKey === key) { this.sortAsc = !this.sortAsc; }
    else { this.sortKey = key; this.sortAsc = true; }
    this.applyFilters();
  }

  setStatusFilter(v: 'all' | 'active' | 'inactive'): void {
    this.statusFilter = v;
    this.applyFilters();
  }

  // ── create / edit ──────────────────────────────────────────────────────────

  private blankDraft(): Partial<Product> {
    return { name: '', code: '', sku: '', family: 'Software', description: '', isActive: true, standardPrice: null as any };
  }

  openNew(): void {
    this.isEditMode = false;
    this.submitted = false;
    this.codeTaken = false;
    this.draft = this.blankDraft();
    this.displayDialog = true;
  }

  openEdit(p: Product): void {
    this.isEditMode = true;
    this.submitted = false;
    this.codeTaken = false;
    this.draft = { ...p };
    this.displayDialog = true;
  }

  get isNameValid(): boolean {
    const n = (this.draft.name || '').trim();
    return !!n && n.length <= 100;
  }

  get isCodeValid(): boolean {
    const c = (this.draft.code || '').trim();
    return !!c && c.length <= 40;
  }

  /** Optional, but must be a non-negative number when given. */
  get isPriceValid(): boolean {
    const v = this.draft.standardPrice;
    if (v === null || v === undefined || String(v) === '') { return true; }
    return !isNaN(Number(v)) && Number(v) >= 0;
  }

  get isFormValid(): boolean {
    return this.isNameValid && this.isCodeValid && this.isPriceValid && !this.codeTaken;
  }

  onCodeChanged(): void {
    // Cleared as soon as the code changes, so a stale "already in use" cannot block a
    // code the user has since corrected.
    this.codeTaken = false;
  }

  save(): void {
    this.submitted = true;
    if (!this.isNameValid || !this.isCodeValid || !this.isPriceValid) { return; }

    this.productService.isCodeTaken(this.draft.code!, this.isEditMode ? this.draft.id : undefined)
      .pipe(take(1)).subscribe({
        next: taken => {
          this.codeTaken = taken;
          if (taken) { return; }
          this.isEditMode ? this.commitUpdate() : this.commitCreate();
        },
        error: err => this.messageService.add({ severity: 'error', summary: 'Not saved',
          detail: `The product code could not be checked: ${catalogErrorText(err)}`, life: 6000 }),
      });
  }

  private commitCreate(): void {
    const price = this.draft.standardPrice;
    this.productService.create({
      name: this.draft.name!,
      code: this.draft.code!,
      sku: this.draft.sku,
      family: this.draft.family || 'Software',
      description: this.draft.description,
      isActive: !!this.draft.isActive,
      // null, undefined and '' all mean "no standard price". Letting null through would
      // reach Number(null) === 0 and create a Standard Price Book entry priced at zero.
      standardPrice: price == null || String(price).trim() === '' ? null : Number(price),
    }).subscribe({
      next: ({ standardEntryCreated, standardPriceError }) => {
        this.displayDialog = false;
        this.reload();
        this.messageService.add({
          severity: standardPriceError ? 'warn' : 'success', summary: 'Product created',
          detail: standardEntryCreated
            ? `${this.draft.name} was created and added to the Standard Price Book.`
            : standardPriceError
              ? `${this.draft.name} was created, but its standard price was not saved: ${standardPriceError}`
              // Without a standard price there is no entry, and no opportunity can sell it
              // until one exists — say so rather than letting it look complete.
              : `${this.draft.name} was created. Add a Standard Price before it can be sold.`,
          life: 6000,
        });
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Product not created', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  private commitUpdate(): void {
    this.productService.update({
      ...(this.draft as Product),
      // Same rule as create: null / undefined / blank all mean no standard price.
      standardPrice: this.draft.standardPrice == null || String(this.draft.standardPrice).trim() === ''
        ? undefined
        : Number(this.draft.standardPrice),
    }).subscribe({
      next: () => {
        this.displayDialog = false;
        this.reload();
        this.messageService.add({
          severity: 'success', summary: 'Saved',
          detail: `${this.draft.name} updated.`, life: 4000,
        });
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Not saved', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  // ── activate / deactivate ──────────────────────────────────────────────────

  toggleActive(p: Product): void {
    if (p.isActive) {
      this.productService.getDeactivationImpact(p.id).pipe(take(1),
        // Not known: the question is asked without the count of what stays.
        catchError(() => of({ priceBooks: 0, openLineItems: 0 }))).subscribe(impact => {
        const parts: string[] = [];
        if (impact.priceBooks) {
          parts.push(`${impact.priceBooks} price book entr${impact.priceBooks === 1 ? 'y' : 'ies'}`);
        }
        if (impact.openLineItems) {
          parts.push(`${impact.openLineItems} opportunity line item${impact.openLineItems === 1 ? '' : 's'}`);
        }
        this.confirmationService.confirm({
          header: 'Deactivate product',
          message: `Deactivate "${p.name}"? It will no longer appear when adding products to `
            + `price books or opportunities.`
            + (parts.length ? ` ${parts.join(' and ')} already using it stay as they are.` : ''),
          icon: 'pi pi-exclamation-triangle',
          acceptLabel: 'Deactivate',
          rejectLabel: 'Cancel',
          accept: () => this.setActive(p, false),
        });
      });
    } else {
      this.setActive(p, true);
    }
  }

  private setActive(p: Product, isActive: boolean): void {
    this.productService.setActive(p.id, isActive).subscribe({
      next: () => {
        this.reload();
        this.messageService.add({
          severity: 'success', summary: isActive ? 'Activated' : 'Deactivated',
          detail: `${p.name} is now ${isActive ? 'active' : 'inactive'}.`, life: 4000,
        });
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Not changed', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  // ── Not priced → Standard Price ───────────────────────────────────────────

  showPriceDialog = false;
  priceTarget: Product | null = null;
  priceValue: number | null = null;
  /** The standard price, asked only when the chosen book is in another currency than the Standard one. */
  priceStandardValue: number | null = null;
  priceCurrency = '';
  priceBookId = '';
  /** The active price books the price can go into, read from the server when the dialog first opens. */
  priceBooks: CrmPricebook[] = [];
  priceBooksLoading = false;
  priceSubmitted = false;
  priceSaving = false;

  /** The "Not priced" badge: Add Standard Price, in place. */
  openStandardPrice(p: Product): void {
    this.priceTarget = p;
    this.priceValue = null;
    this.priceStandardValue = null;
    this.priceSubmitted = false;
    this.priceSaving = false;
    this.showPriceDialog = true;
    if (this.priceBooks.length) { this.resetPriceBook(); return; }
    this.priceBooksLoading = true;
    this.catalog.activePricebooks().subscribe({
      next: books => {
        this.priceBooksLoading = false;
        this.priceBooks = books;
        const standard = this.standardPriceBook;
        if (standard?.currency) { this.standardCurrency = standard.currency; }
        this.resetPriceBook();
      },
      error: err => {
        this.priceBooksLoading = false;
        this.messageService.add({ severity: 'error', summary: 'Price books not loaded',
          detail: extractApiErrorMessage(err, 'The price books could not be read.'), life: 6000 });
      },
    });
  }

  /** The Standard Price Book, in its currency: what Add Standard Price starts on. */
  private resetPriceBook(): void {
    const standard = this.standardPriceBook;
    this.priceCurrency = standard ? this.currencyOf(standard) : (this.priceCurrencies[0] ?? '');
    this.priceBookId = standard?.id ?? this.priceBooksForCurrency[0]?.id ?? '';
  }

  get standardPriceBook(): CrmPricebook | undefined {
    return this.priceBooks.find(b => b.isStandard);
  }

  /** A book with no currency of its own is in the Standard Price Book's. */
  currencyOf(book: CrmPricebook): string {
    return book.currency || this.priceBooks.find(b => b.isStandard)?.currency || this.standardCurrency;
  }

  get priceCurrencies(): string[] {
    return [...new Set(this.priceBooks.map(b => this.currencyOf(b)))];
  }

  get priceBooksForCurrency(): CrmPricebook[] {
    return this.priceBooks.filter(b => this.currencyOf(b) === this.priceCurrency);
  }

  get priceBook(): CrmPricebook | undefined {
    return this.priceBooks.find(b => b.id === this.priceBookId);
  }

  /** Another currency changes the books offered: the Standard one when it is in that currency, else the first. */
  onPriceCurrencyChange(): void {
    const books = this.priceBooksForCurrency;
    if (!books.some(b => b.id === this.priceBookId)) {
      this.priceBookId = (books.find(b => b.isStandard) ?? books[0])?.id ?? '';
    }
  }

  /** A book in another currency than the Standard one cannot follow the standard price, so that is asked too. */
  get needsStandardPrice(): boolean {
    const book = this.priceBook;
    const standard = this.standardPriceBook;
    return !!book && !!standard && !book.isStandard && this.currencyOf(book) !== this.currencyOf(standard);
  }

  private static validPrice(v: number | null): boolean {
    return v != null && String(v) !== '' && Number(v) >= 0;
  }

  get priceValueValid(): boolean {
    return ProductListComponent.validPrice(this.priceValue);
  }

  get priceStandardValueValid(): boolean {
    return !this.needsStandardPrice || ProductListComponent.validPrice(this.priceStandardValue);
  }

  saveStandardPrice(): void {
    this.priceSubmitted = true;
    const p = this.priceTarget;
    const book = this.priceBook;
    const standard = this.standardPriceBook;
    if (!p || !book || this.priceSaving || !this.priceValueValid || !this.priceStandardValueValid) { return; }
    if (!standard) {
      this.messageService.add({ severity: 'error', summary: 'Standard price not added',
        detail: 'There is no active Standard Price Book.', life: 6000 });
      return;
    }
    this.priceSaving = true;
    this.productService.addStandardPrice({
      productId: p.id, pricebookId: book.id, standardBookId: standard.id, price: Number(this.priceValue),
      standardPrice: this.needsStandardPrice ? Number(this.priceStandardValue) : null,
    }).subscribe({
      next: result => {
        this.priceSaving = false;
        this.showPriceDialog = false;
        // The row shows its price at once; the list is not read again (the next page read has it from the server).
        p.standardPrice = result.standardPrice;
        this.standardCurrency = this.currencyOf(standard);
        this.messageService.add({ severity: 'success', summary: 'Standard price added',
          detail: book.isStandard
            ? `${p.name} is in the Standard Price Book now and can be sold.`
            : `${p.name} is priced in the Standard Price Book and in ${book.name}.`, life: 5000 });
      },
      error: err => {
        this.priceSaving = false;
        this.messageService.add({ severity: 'error', summary: 'Standard price not added',
          detail: extractApiErrorMessage(err, 'The server did not save the price.'), life: 6000 });
      },
    });
  }

  /** Opens the product, whose price books are listed there, to add it to other books too. */
  openPriceBooks(p: Product): void {
    this.showPriceDialog = false;
    this.router.navigate(productLink(p.id));
  }

  // ── bulk actions (the ticked products) ────────────────────────────────────

  bulkBusy = false;
  showBulkCategory = false;
  bulkCategoryId = '';

  clearSelection(): void { this.selectedIds.clear(); }

  /** Activates or deactivates every ticked product. */
  bulkSetActive(isActive: boolean): void {
    const ids = [...this.selectedIds];
    if (!ids.length || this.bulkBusy) { return; }
    const run = () => {
      this.bulkBusy = true;
      from(ids).pipe(concatMap(id => this.productService.setActive(id, isActive)), toArray()).subscribe({
        next: () => {
          this.bulkBusy = false;
          this.selectedIds.clear();
          this.reload();
          this.messageService.add({ severity: 'success', summary: isActive ? 'Activated' : 'Deactivated',
            detail: `${ids.length} product${ids.length === 1 ? ' is' : 's are'} now ${isActive ? 'active' : 'inactive'}.`, life: 4000 });
        },
        error: err => {
          this.bulkBusy = false;
          this.reload();
          this.messageService.add({ severity: 'error', summary: 'Not all were changed', detail: catalogErrorText(err), life: 6000 });
        },
      });
    };
    if (isActive) { run(); return; }
    this.confirmationService.confirm({
      header: 'Deactivate products',
      message: `Deactivate ${ids.length} product${ids.length === 1 ? '' : 's'}? They will no longer be offered when adding products `
        + 'to price books, opportunities or quotes. Price book entries and line items already using them stay as they are.',
      icon: 'pi pi-exclamation-triangle', acceptLabel: 'Deactivate', rejectLabel: 'Cancel',
      accept: run,
    });
  }

  /** Deletes the ticked products one by one on the server; one in a price book is refused, with the reason. */
  bulkDelete(): void {
    const ids = [...this.selectedIds];
    if (!ids.length || this.bulkBusy) { return; }
    const names = new Map(this.paging.items.map(p => [p.id, p.name] as [string, string]));
    this.confirmationService.confirm({
      header: 'Delete products',
      message: `Delete ${ids.length} product${ids.length === 1 ? '' : 's'}? This cannot be undone. A product in a price book `
        + 'cannot be deleted: deactivate it instead.',
      icon: 'pi pi-exclamation-triangle', acceptLabel: 'Delete', rejectLabel: 'Cancel', acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.bulkBusy = true;
        from(ids).pipe(
          concatMap(id => this.productService.delete(id).pipe(
            mapRows(() => ({ id, error: '' })),
            catchError(err => of({ id, error: describeError(err) })))),
          toArray(),
        ).subscribe(results => {
          this.bulkBusy = false;
          const failed = results.filter(r => r.error);
          const deleted = results.length - failed.length;
          // The refused stay ticked, to deactivate them instead.
          results.filter(r => !r.error).forEach(r => this.selectedIds.delete(r.id));
          if (deleted) {
            this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `${deleted} product${deleted === 1 ? '' : 's'} deleted.`, life: 4000 });
          }
          if (failed.length) {
            this.messageService.add({
              severity: 'error', summary: `${failed.length} not deleted`, life: 8000,
              detail: failed.slice(0, 3).map(r => `${names.get(r.id) || 'A product'}: ${r.error}`).join(' ') + (failed.length > 3 ? ' ...' : ''),
            });
          }
          this.paging.load();
        });
      },
    });
  }

  openBulkCategory(): void {
    if (!this.selectedIds.size) { return; }
    this.bulkCategoryId = this.categoryFilter || '';
    this.showBulkCategory = true;
  }

  /** "Assign Category": puts every ticked product in one category (one already in it is left as it is). */
  saveBulkCategory(): void {
    const ids = [...this.selectedIds];
    const node = this.categoryNodes.find(n => n.id === this.bulkCategoryId);
    if (!ids.length || !node || this.bulkBusy) { return; }
    this.bulkBusy = true;
    this.categoryService.addProductsToCategory(ids, node.id).subscribe({
      next: result => {
        this.bulkBusy = false;
        this.showBulkCategory = false;
        const parts = [`${result.added} added to ${node.path}`];
        if (result.already) { parts.push(`${result.already} already in it`); }
        this.messageService.add({ severity: result.failed.length ? 'warn' : 'success', summary: 'Category assigned',
          detail: parts.join(', ') + '.' + (result.failed.length ? ` ${result.failed.length} not added: ${result.failed[0]}` : ''), life: 6000 });
        if (!result.failed.length) { this.selectedIds.clear(); }
        if (this.categoryFilter || this.catalogFilter) { this.paging.load(); }
      },
      // The products already in it could not be read: nothing was added.
      error: (err: Error) => {
        this.bulkBusy = false;
        this.messageService.add({ severity: 'error', summary: 'Category not assigned', detail: err.message, life: 6000 });
      },
    });
  }

  open(p: Product): void {
    this.router.navigate(productLink(p.id));
  }

  trackById(_: number, p: Product): string { return p.id; }
}

/** The server's reason for a refused request, or the error's message. */
function describeError(err: any): string {
  const body = err?.error;
  const errors = body?.errors && typeof body.errors === 'object'
    ? Object.values(body.errors).flat().filter(Boolean).join(' ') : '';
  return errors || body?.title || body?.detail || err?.message || 'The server refused it.';
}
