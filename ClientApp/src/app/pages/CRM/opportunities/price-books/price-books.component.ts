import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Observable, Subject, Subscription, forkJoin, of, throwError } from 'rxjs';
import { catchError, debounceTime, finalize, map, switchMap, tap } from 'rxjs/operators';
import { CrmPricebook, CrmPricebookEntry, CrmProduct } from '../../leads/crm-data.service';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { CrmDeleteConfirmDialogComponent } from '../../shared/delete-confirm-dialog/crm-delete-confirm-dialog.component';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { ServerPage, ServerPaging } from '../../shared/server-paging';
import { CatalogService, canInheritStandardPrice, catalogErrorText } from '../../products/catalog.service';

/** Products the Add Product picker shows for a search: the server finds the rest as the search narrows. */
const PICKER_PAGE = 50;

@Component({
  selector: 'app-price-books',
  standalone: true,
  imports: [CrmDatePipe, CrmDescriptionComponent, CommonModule, FormsModule, ToastModule, CrmDeleteConfirmDialogComponent, CrmListPaginatorComponent],
  providers: [MessageService],
  templateUrl: './price-books.component.html',
  styleUrl: './price-books.component.scss'
})
export class PriceBooksComponent implements OnInit, OnDestroy {
  private readonly catalog = inject(CatalogService);
  private readonly messageService = inject(MessageService);

  // ── the price books ───────────────────────────────────────────────
  // A tenant has a handful: they are read from the server when the page opens and after each change made here.

  priceBooks: CrmPricebook[] = [];
  booksLoading = false;
  /** Why the price books could not be read; '' when they were. */
  booksError = '';
  /** How many products each book has, as the server counts them; absent while it is being read. */
  bookCounts: Record<string, number> = {};
  private booksSub?: Subscription;
  private countsSub?: Subscription;

  selectedPriceBook: CrmPricebook | null = null;
  activeTab: 'products' | 'info' = 'products';
  searchQuery = '';
  entrySearch = '';
  showPBModal = false;
  showEntryModal = false;
  showProductModal = false;
  isEditingPB = false;
  pbSubmitted = false;
  /** A price book (or a clone) is being saved on the server. */
  pbSaving = false;
  cloning = false;

  editPB: Partial<CrmPricebook> = {};
  newEntry: { productId: string; listPrice: number; isActive: boolean; useStandardPrice: boolean } =
    { productId: '', listPrice: 0, isActive: true, useStandardPrice: false };

  editingPriceEntryId: string | null = null;
  editingPriceValue: number = 0;
  newProduct: Partial<CrmProduct> = {};
  productSubmitted = false;

  currencyOptions = ['USD', 'EGP', 'SAR', 'AED', 'EUR', 'GBP', 'KWD'];
  familyOptions   = ['Software', 'Services', 'Training', 'Support', 'Hardware'];

  /** The book a link opened this page on (/price-books/{id}), selected once it is read; else the first book. */
  private readonly requestedBookId = inject(ActivatedRoute, { optional: true })?.snapshot?.paramMap?.get('id') ?? null;
  /** Selected once: picking another book afterwards stays picked. */
  private requestedBookShown = false;

  // ── the selected book's products ──────────────────────────────────
  // One page at a time from the server (PricebookEntries/page), searched there by product name or code:
  // a Standard Price Book can hold thousands of products.

  readonly entryPaging = new ServerPaging<CrmPricebookEntry>((pageIndex, pageSize) => this.entryPage(pageIndex, pageSize));
  /** Each product's family on the page shown (an entry carries none; the page's products are read by id). */
  private families: Record<string, string> = {};
  private readonly entrySearchChanges = new Subject<void>();
  private entrySearchSub?: Subscription;

  ngOnInit(): void {
    this.loadBooks();
    // A page is asked for once typing pauses, not on every key.
    this.entrySearchSub = this.entrySearchChanges.pipe(debounceTime(300)).subscribe(() => this.entryPaging.reset());
  }

  ngOnDestroy(): void {
    this.booksSub?.unsubscribe();
    this.countsSub?.unsubscribe();
    this.entrySearchSub?.unsubscribe();
    this.pickerSub?.unsubscribe();
    this.entryPaging.dispose();
  }

  /**
   * Reads the price books from the server, then shows `selectId` (a book just made or cloned), the one a link named,
   * the one shown before, or the first. The selected book's products are read again when it changes or `reloadEntries`.
   */
  loadBooks(selectId?: string, reloadEntries = false): void {
    this.booksSub?.unsubscribe();
    this.booksLoading = true;
    this.booksError = '';
    this.catalog.refreshPricebooks();
    this.booksSub = this.catalog.pricebooks().pipe(finalize(() => { this.booksLoading = false; })).subscribe({
      next: books => {
        this.priceBooks = books;
        const before = this.selectedPriceBook?.id;
        const requested = !this.requestedBookShown && this.requestedBookId ? books.find(pb => pb.id === this.requestedBookId) : undefined;
        if (requested) { this.requestedBookShown = true; }
        this.selectedPriceBook = (selectId ? books.find(pb => pb.id === selectId) : undefined)
          ?? requested
          ?? (before ? books.find(pb => pb.id === before) : undefined)
          ?? books[0] ?? null;
        if (this.selectedPriceBook?.id !== before) {
          this.activeTab = 'products';
          this.entrySearch = '';
          this.entryPaging.reset();
        } else if (reloadEntries) {
          this.entryPaging.load();
        }
        this.loadCounts();
      },
      error: err => {
        this.priceBooks = [];
        this.selectedPriceBook = null;
        this.booksError = catalogErrorText(err);
      },
    });
  }

  /** Each book's product count, one small request per book (a tenant has a handful). */
  private loadCounts(): void {
    this.countsSub?.unsubscribe();
    const books = this.priceBooks;
    if (!books.length) { this.bookCounts = {}; return; }
    this.countsSub = forkJoin(books.map(b => this.catalog.entryCount(b.id).pipe(catchError(() => of(null)))))
      .subscribe(counts => {
        const next: Record<string, number> = {};
        books.forEach((b, i) => { if (counts[i] !== null) { next[b.id] = counts[i]!; } });
        this.bookCounts = next;
      });
  }

  // ── Filtered ──────────────────────────────────────────────────────
  get filteredPriceBooks(): CrmPricebook[] {
    if (!this.searchQuery.trim()) return this.priceBooks;
    const q = this.searchQuery.toLowerCase();
    return this.priceBooks.filter(pb =>
      pb.name.toLowerCase().includes(q) || (pb.description ?? '').toLowerCase().includes(q)
    );
  }

  /** The server's count of a book's products; null while it is read (or could not be). */
  productsCountFor(pricebookId: string): number | null {
    return this.bookCounts[pricebookId] ?? null;
  }

  /** The page of the selected book's products shown: nothing when it could not be read, never the page before. */
  get entries(): CrmPricebookEntry[] {
    return this.entryPaging.error ? [] : this.entryPaging.items;
  }

  private entryPage(pageIndex: number, pageSize: number): Observable<ServerPage<CrmPricebookEntry>> {
    const book = this.selectedPriceBook;
    if (!book) { return of({ items: [], total: 0 }); }
    const search = this.entrySearch.trim();
    return this.catalog.entriesPage(book.id, pageIndex, pageSize, { search }).pipe(
      // Unsearched, the page's total is the book's count.
      tap(page => { if (!search) { this.bookCounts = { ...this.bookCounts, [book.id]: page.total }; } }),
      switchMap(page => this.catalog.productsByIds(page.items.map(e => e.productId)).pipe(
        catchError(() => of(new Map<string, CrmProduct>())),
        map(products => {
          products.forEach(p => { this.families[p.id] = p.family; });
          return page;
        }))),
      // The paging shows an error's message: the server's reason, worded.
      catchError(err => throwError(() => new Error(catalogErrorText(err)))),
    );
  }

  /** The products search: the server is asked once typing pauses. */
  onEntrySearch(): void {
    this.entrySearchChanges.next();
  }

  // Family lives on the Product, not on the entry: read with the page.
  getProductFamily(productId: string): string {
    return this.families[productId] ?? '';
  }

  selectPriceBook(pb: CrmPricebook): void {
    const changed = pb.id !== this.selectedPriceBook?.id;
    this.selectedPriceBook = pb;
    this.activeTab = 'products';
    this.editingPriceEntryId = null;
    if (changed || this.entrySearch) {
      this.entrySearch = '';
      this.entryPaging.reset();
    }
  }

  // ── Price Book CRUD ───────────────────────────────────────────────
  openNewPB(): void {
    this.isEditingPB = false;
    this.pbSubmitted = false;
    this.editPB = { name: '', description: '', isActive: true, currency: 'USD', validFrom: null, validTo: null };
    this.showPBModal = true;
  }

  /** Valid To may not come before Valid From; an open end on either side is fine. */
  get isValidityRangeOk(): boolean {
    const from = this.editPB.validFrom;
    const to = this.editPB.validTo;
    return !from || !to || new Date(to).getTime() >= new Date(from).getTime();
  }

  openEditPB(pb: CrmPricebook): void {
    this.isEditingPB = true;
    this.pbSubmitted = false;
    this.editPB = { ...pb };
    this.showPBModal = true;
  }

  /** Saves the book on the server; the dialog closes once the server has it, and stays open with its reason when refused. */
  savePB(): void {
    this.pbSubmitted = true;
    if (!this.editPB.name?.trim() || !this.isValidityRangeOk || this.pbSaving) return;
    // Every price book names its currency; its list prices are in it (the server refuses one without).
    if (!this.editPB.currency) {
      this.messageService.add({ severity: 'warn', summary: 'Choose the price book\'s currency' });
      return;
    }

    const editing = this.isEditingPB && !!this.editPB.id;
    const save$ = editing
      ? this.catalog.updatePricebook(this.editPB as CrmPricebook)
      : this.catalog.createPricebook({
        name: this.editPB.name!.trim(),
        description: this.editPB.description ?? '',
        isActive: this.editPB.isActive ?? true,
        currency: this.editPB.currency ?? 'USD',
        validFrom: this.editPB.validFrom || null,
        validTo: this.editPB.validTo || null,
      });
    this.pbSaving = true;
    save$.pipe(finalize(() => { this.pbSaving = false; })).subscribe({
      next: saved => {
        this.showPBModal = false;
        this.messageService.add({ severity: 'success', summary: `${saved.name || this.editPB.name} was ${editing ? 'saved' : 'created'}` });
        this.loadBooks(editing ? undefined : saved.id);
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Price book not saved', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /** The price book Delete asks about; the Standard Price Book is never offered. */
  pbToDelete: CrmPricebook | null = null;

  deletePB(pb: CrmPricebook): void {
    if (pb.isStandard) return;
    this.pbToDelete = pb;
  }

  onDeletePBVisible(open: boolean): void {
    if (!open) { this.pbToDelete = null; }
  }

  confirmDeletePB(): void {
    const pb = this.pbToDelete;
    this.pbToDelete = null;
    if (!pb || pb.isStandard) return;
    this.catalog.deletePricebook(pb.id).subscribe({
      next: () => {
        if (this.selectedPriceBook?.id === pb.id) { this.selectedPriceBook = null; }
        this.messageService.add({ severity: 'success', summary: `${pb.name} was deleted` });
        this.loadBooks();
      },
      error: err => this.messageService.add({ severity: 'error', summary: `${pb.name} was not deleted`, detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /**
   * A custom copy of the book with its products and list prices, made on the server and opened once done. Each
   * product is one write there, so a big book takes a while; the page says so while it runs.
   */
  clonePB(pb: CrmPricebook): void {
    if (this.cloning) return;
    this.cloning = true;
    this.catalog.clonePricebook(pb).pipe(finalize(() => { this.cloning = false; })).subscribe({
      next: ({ book, copied, failed }) => {
        this.messageService.add({
          severity: failed ? 'warn' : 'success', summary: `${pb.name} was cloned`,
          detail: `${book.name} holds ${copied} of its products.` + (failed ? ` ${failed} could not be copied.` : ''),
          life: 6000,
        });
        this.loadBooks(book.id);
      },
      error: err => this.messageService.add({ severity: 'error', summary: `${pb.name} was not cloned`, detail: catalogErrorText(err), life: 6000 }),
    });
  }

  togglePBActive(pb: CrmPricebook): void {
    this.catalog.setPricebookActive(pb, !pb.isActive).subscribe({
      next: () => this.loadBooks(),
      error: err => this.messageService.add({ severity: 'error', summary: 'Not changed', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  // ── Add Product to the selected book ──────────────────────────────
  // A server-paged product search: the Standard book offers products with no standard price yet (active or not), another book the active products that have one. Products
  // already in the book are left out of the page.

  pickerSearch = '';
  pickerProducts: CrmProduct[] = [];
  /** How many products match the search on the server (before those already in the book are left out). */
  pickerTotal = 0;
  pickerLoading = false;
  pickerError = '';
  /** Active products with no standard price, which a custom book cannot take yet (counted on the server). */
  unpricedCount = 0;
  entrySaving = false;
  private pickerSub?: Subscription;
  private readonly pickerSearchChanges = new Subject<void>();
  private readonly pickerSearchSub = this.pickerSearchChanges.pipe(debounceTime(300), takeUntilDestroyed())
    .subscribe(() => this.loadPicker());

  openAddEntry(): void {
    const book = this.selectedPriceBook;
    if (!book) return;
    this.newEntry = { productId: '', listPrice: 0, isActive: true, useStandardPrice: false };
    this.pickerSearch = '';
    this.unpricedCount = 0;
    this.showEntryModal = true;
    this.loadPicker();
    if (!book.isStandard) {
      this.catalog.productsPage(1, 6, { filters: { IsActive: 'true', Priced: 'false' } })
        .subscribe({ next: page => { this.unpricedCount = page.total; }, error: () => { this.unpricedCount = 0; } });
    }
  }

  onPickerSearch(): void {
    this.pickerSearchChanges.next();
  }

  /** Reads the picker's page of products for its search, less those already in the book. */
  loadPicker(): void {
    const book = this.selectedPriceBook;
    if (!book) return;
    this.pickerSub?.unsubscribe();
    this.pickerLoading = true;
    this.pickerError = '';
    const filters = book.isStandard ? { Priced: 'false' } : { IsActive: 'true', Priced: 'true' };
    this.pickerSub = this.catalog.productsPage(1, PICKER_PAGE, { search: this.pickerSearch, filters, sort: { field: 'Name', dir: 'asc' } }).pipe(
      switchMap(page => !page.items.length ? of({ page, taken: new Set<string>() })
        : this.catalog.entriesPage(book.id, 1, Math.max(page.items.length, 6),
          { filters: { ProductId: { value: page.items.map(p => p.id).join(','), op: 'in' } } }).pipe(
          map(inBook => ({ page, taken: new Set(inBook.items.map(e => e.productId)) })))),
      finalize(() => { this.pickerLoading = false; }),
    ).subscribe({
      next: ({ page, taken }) => {
        this.pickerProducts = page.items.filter(p => !taken.has(p.id));
        this.pickerTotal = page.total;
        if (this.newEntry.productId && !this.pickerProducts.some(p => p.id === this.newEntry.productId)) { this.newEntry.productId = ''; }
      },
      error: err => {
        this.pickerProducts = [];
        this.pickerTotal = 0;
        this.pickerError = catalogErrorText(err);
      },
    });
  }

  /** By id: a search reads new objects, and a replaced option would lose the product already chosen. */
  trackPickerProduct(_: number, p: CrmProduct): string { return p.id; }

  /** The label a product is listed by in the picker. */
  productLabel(p: CrmProduct): string {
    return `${p.name}${p.code ? ` (${p.code})` : ''}${p.active === false ? ' (Inactive)' : ''}`;
  }

  /** Adds the chosen product to the selected book on the server; the server's reason when it refuses (no standard price, already listed). */
  saveEntry(): void {
    const book = this.selectedPriceBook;
    if (!this.newEntry.productId || !book || this.entrySaving) return;
    const name = this.pickerProducts.find(p => p.id === this.newEntry.productId)?.name || 'The product';
    this.entrySaving = true;
    this.catalog.addEntry(book.id, this.newEntry.productId, Number(this.newEntry.listPrice) || 0, {
      isActive: this.newEntry.isActive,
      // Inheriting only where it can be (same currency); otherwise the list price given is the price.
      useStandardPrice: this.newEntry.useStandardPrice && this.canInheritStandard,
    }).pipe(finalize(() => { this.entrySaving = false; })).subscribe({
      next: () => {
        this.messageService.add({ severity: 'success', summary: `${name} was added to ${book.name}` });
        this.showEntryModal = false;
        this.newEntry = { productId: '', listPrice: 0, isActive: true, useStandardPrice: false };
        // One more; an unsearched page read now gives the server's own count.
        if (this.bookCounts[book.id] != null) { this.bookCounts = { ...this.bookCounts, [book.id]: this.bookCounts[book.id] + 1 }; }
        this.entryPaging.load();
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Not added', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /** The Standard Price Book, for the empty custom book that sends people to it. */
  get standardBook(): CrmPricebook | undefined {
    return this.priceBooks.find(pb => pb.isStandard);
  }

  /** Use Standard Price is offered on the selected custom book only when it is in the Standard book's currency. */
  get canInheritStandard(): boolean {
    return canInheritStandardPrice(this.selectedPriceBook, this.standardBook);
  }
  get standardCurrency(): string {
    return this.standardBook?.currency || '';
  }

  /** An entry the server just saved, in place of the one shown. */
  private showSaved(saved: CrmPricebookEntry): void {
    this.entryPaging.replaceRow(e => e.id === saved.id, saved);
  }

  /** Switches an entry between inheriting the standard price and its own list price, on the server. */
  toggleEntryStandard(entry: CrmPricebookEntry): void {
    this.catalog.updateEntry(entry, { useStandardPrice: !entry.useStandardPrice }).subscribe({
      next: saved => this.showSaved(saved),
      error: err => this.messageService.add({ severity: 'warn', summary: 'Cannot use the standard price', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /** An inactive entry stays on the lines it is on, and is no longer offered to opportunities and quotes. */
  toggleEntryActive(entry: CrmPricebookEntry): void {
    this.catalog.updateEntry(entry, { isActive: !entry.isActive }).subscribe({
      next: saved => this.showSaved(saved),
      error: err => this.messageService.add({ severity: 'error', summary: 'Not changed', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  deleteEntry(entry: CrmPricebookEntry): void {
    const book = this.selectedPriceBook;
    this.catalog.deleteEntry(entry.id).subscribe({
      next: () => {
        this.entryPaging.removeRow(e => e.id === entry.id);
        if (book && this.bookCounts[book.id] != null) {
          this.bookCounts = { ...this.bookCounts, [book.id]: Math.max(0, this.bookCounts[book.id] - 1) };
        }
      },
      error: err => this.messageService.add({ severity: 'error', summary: `${entry.productName || 'The product'} was not removed`, detail: catalogErrorText(err), life: 6000 }),
    });
  }

  startEditPrice(entry: CrmPricebookEntry): void {
    this.editingPriceEntryId = entry.id;
    this.editingPriceValue = entry.listPrice;
  }

  cancelEditPrice(): void {
    this.editingPriceEntryId = null;
  }

  /** A price typed into a custom book overrides the standard one: the entry stops following it. */
  confirmEditPrice(entry: CrmPricebookEntry): void {
    const inStandard = !!this.selectedPriceBook?.isStandard;
    this.catalog.updateEntry(entry, {
      listPrice: Number(this.editingPriceValue) || 0,
      useStandardPrice: inStandard ? entry.useStandardPrice : false,
    }).subscribe({
      next: saved => {
        this.editingPriceEntryId = null;
        this.showSaved(saved);
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Price not saved', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  /**
   * Pre-fills the new entry's price from the product's Standard Price Book price in this book's currency, if it has
   * one: the "Use Standard Price" behaviour.
   */
  onProductSelect(): void {
    const productId = this.newEntry.productId;
    if (!productId) return;
    this.catalog.standardPrices([productId], this.selectedPriceBook?.currency).subscribe({
      next: prices => {
        const price = prices.get(productId);
        if (price !== undefined && this.newEntry.productId === productId) { this.newEntry.listPrice = price; }
      },
      error: () => { /* the price stays as typed */ },
    });
  }

  // ── Product quick-create (on the server, with its standard price) ──
  newProductPrice: number | null = null;
  productSaving = false;

  openNewProduct(): void {
    this.newProduct = { active: true };
    this.newProductPrice = null;
    this.productSubmitted = false;
    this.showProductModal = true;
  }

  get standardPriceBookForProduct(): CrmPricebook | undefined {
    return this.standardBook;
  }

  saveProduct(): void {
    this.productSubmitted = true;

    const hasValidPrice = this.newProductPrice !== null && this.newProductPrice !== undefined && !isNaN(Number(this.newProductPrice));

    if (!this.newProduct.name?.trim() || !this.newProduct.code?.trim() || !hasValidPrice || this.productSaving) return;

    this.productSaving = true;
    this.catalog.createProduct({
      name: this.newProduct.name!.trim(),
      code: this.newProduct.code!.trim(),
      sku: (this.newProduct.sku ?? '').trim() || this.newProduct.code!.trim(),
      family: this.newProduct.family ?? 'Software',
      description: this.newProduct.description ?? '',
      active: this.newProduct.active ?? true,
    }, Number(this.newProductPrice)).pipe(finalize(() => { this.productSaving = false; })).subscribe({
      next: ({ product, standardPriceError }) => {
        this.showProductModal = false;
        this.newProduct = {};
        this.newProductPrice = null;
        this.messageService.add(standardPriceError
          ? { severity: 'warn', summary: `${product.name} was created`, detail: `Its standard price was not saved: ${standardPriceError}`, life: 6000 }
          : { severity: 'success', summary: `${product.name} was created`, detail: 'It is in the Standard Price Book.' });
        // The Standard book shows it now.
        if (this.selectedPriceBook?.isStandard) { this.entryPaging.load(); }
      },
      error: err => this.messageService.add({ severity: 'error', summary: 'Product not created', detail: catalogErrorText(err), life: 6000 }),
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────
  getFamilyIcon(family: string): string {
    return { Software: '💻', Services: '🛠️', Training: '🎓', Support: '🎧', Hardware: '🖥️' }[family] ?? '📦';
  }

 getCurrencySymbol(currency: string | undefined): string {
    return { USD: '$', EGP: 'E£', SAR: 'SR', AED: 'د.إ', EUR: '€', GBP: '£', KWD: 'KD' }[currency ?? ''] ?? (currency ?? '');
  }
}
