import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { PRODUCTS_URL, PRODUCT_CATEGORIES_URL } from '../products-url';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Product, ProductOpportunityUsage } from '../product.models';
import { ProductService } from '../product.service';
import { PriceBook, PriceBookEntry } from '../../price-books/price-book.models';
import { PriceBookService } from '../../price-books/price-book.service';
import { CatalogService, catalogErrorText } from '../catalog.service';
import { CategoryDialogComponent } from '../categories/category-dialog.component';
import { Category, CategoryNode, ProductCategoryRow } from '../categories/category.models';
import { CategoryService } from '../categories/category.service';
import { CrmDescriptionComponent } from '../../shared/description/crm-description.component';

/** An entry plus whether its book is the Standard one — the table shows that column. */
interface ProductPriceRow extends PriceBookEntry {
  isStandardBook: boolean;
}

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [
    CrmDescriptionComponent,
    CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule,
    DialogModule, InputTextModule, ToastModule, CategoryDialogComponent,
  ],
  providers: [MessageService],
  templateUrl: './product-detail.component.html',
  styleUrls: ['./product-detail.component.scss'],
})
export class ProductDetailComponent implements OnInit, OnDestroy {

  readonly productsUrl = PRODUCTS_URL;
  readonly categoriesUrl = PRODUCT_CATEGORIES_URL;
  productId = '';
  product: Product | null = null;
  loaded = false;
  /** The product is being read from the server, and why it could not be ('' when it was). */
  loading = false;
  loadError = '';

  activeTab: 'details' | 'price-books' | 'categories' | 'history' = 'details';

  /** Opportunities selling this product — the History tab, read from the server with the product. */
  usage: ProductOpportunityUsage[] = [];
  /** The deals selling it are being read, and why they could not be ('' when they were). */
  usageLoading = false;
  usageError = '';
  private usageSub?: Subscription;

  get usageTotal(): number {
    return this.usage.reduce((sum, u) => sum + u.totalPrice, 0);
  }

  rows: ProductPriceRow[] = [];
  /** The product's price books are being read, and why they could not be. */
  pricesLoading = false;
  pricesError = '';
  /** Every price book, read with the product's entries: names them, and gives Add to Price Book its choices. */
  private books: PriceBook[] = [];

  // ── Add to Price Book ──────────────────────────────────────────────────────
  displayAdd = false;
  addBookId = '';
  addPrice: number | null = null;
  addSubmitted = false;
  availableBooks: PriceBook[] = [];

  // ── Edit Price ─────────────────────────────────────────────────────────────
  displayEdit = false;
  editingRow: ProductPriceRow | null = null;
  editPrice: number | null = null;
  editActive = true;
  editSubmitted = false;

  // ── Categories ─────────────────────────────────────────────────────────────
  categoryRows: ProductCategoryRow[] = [];
  /** Every category, for the paths and for Add to Category's choices. */
  private categoryTree: CategoryNode[] = [];
  /** The product's categories are being read, and why they could not be. */
  categoriesLoading = false;
  categoriesError = '';
  displayAddCategory = false;
  addCategoryId = '';
  addCategorySubmitted = false;
  addCategoryError = '';
  addCategorySaving = false;
  /** The link whose Remove is being sent. */
  removingLinkId: string | null = null;
  displayNewCategory = false;

  private subs: Subscription[] = [];
  private productSub?: Subscription;
  private pricesSub?: Subscription;
  private categoriesSub?: Subscription;
  private readonly catalog = inject(CatalogService);

  constructor(
    private route: ActivatedRoute,
    private priceBookService: PriceBookService,
    private productService: ProductService,
    private messageService: MessageService,
    private categoryService: CategoryService,
  ) { }

  ngOnInit(): void {
    // The product, its price books and its categories are read from the server each time the page opens on one.
    this.subs.push(this.route.paramMap.subscribe(params => {
      this.productId = params.get('id') || '';
      // Another product: nothing of the one before stays on the page while this one is read.
      this.product = null;
      this.loaded = false;
      this.rows = [];
      this.categoryRows = [];
      this.loadProduct();
      this.loadPrices();
      this.loadCategories(true);
      this.usage = [];
      this.loadUsage();
    }));
  }

  /** Reads the deals selling this product from the server (the Opportunities tab). */
  loadUsage(): void {
    const id = this.productId;
    this.usageSub?.unsubscribe();
    this.usageLoading = true;
    this.usageError = '';
    this.usageSub = this.productService.opportunitiesUsing(id).pipe(finalize(() => { this.usageLoading = false; })).subscribe({
      next: list => { if (id === this.productId) { this.usage = list; } },
      error: err => { if (id === this.productId) { this.usage = []; this.usageError = catalogErrorText(err); } },
    });
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.productSub?.unsubscribe();
    this.pricesSub?.unsubscribe();
    this.categoriesSub?.unsubscribe();
    this.usageSub?.unsubscribe();
  }

  /**
   * Reads the product's categories (its links, by product) and the category tree that names their paths and offers
   * Add to Category's choices. `opening`: the page opened on the product, so the tree is read again too; after a
   * change made here the service has dropped it already.
   */
  loadCategories(opening = false): void {
    const id = this.productId;
    this.categoriesSub?.unsubscribe();
    if (opening) { this.categoryService.refresh(); }
    this.categoriesLoading = true;
    this.categoriesError = '';
    this.categoriesSub = forkJoin([this.categoryService.categoriesForProduct(id), this.categoryService.tree()])
      .pipe(finalize(() => { this.categoriesLoading = false; }))
      .subscribe({
        next: ([rows, tree]) => {
          if (id !== this.productId) { return; }
          this.categoryRows = rows;
          this.categoryTree = tree;
        },
        error: (err: Error) => {
          this.categoryRows = [];
          this.categoryTree = [];
          this.categoriesError = err.message;
        },
      });
  }

  /** Reads the product (GET Products/{id}). Its standard price comes from its Standard Price Book entry (loadPrices). */
  loadProduct(): void {
    const id = this.productId;
    this.productSub?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.productSub = this.catalog.product(id).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: product => {
        if (id !== this.productId) { return; }
        this.product = product ? this.productService.toProduct(product, this.standardPriceOf(this.rows)) : null;
        this.loaded = true;
      },
      error: err => {
        this.product = null;
        this.loadError = catalogErrorText(err);
      },
    });
  }

  /** Reads the product's entries (one per price book it is in) and the price books that name them. */
  loadPrices(): void {
    const id = this.productId;
    this.pricesSub?.unsubscribe();
    this.pricesLoading = true;
    this.pricesError = '';
    this.pricesSub = forkJoin([this.priceBookService.entriesForProduct(id), this.priceBookService.list()])
      .pipe(finalize(() => { this.pricesLoading = false; }))
      .subscribe({
        next: ([entries, books]) => {
          if (id !== this.productId) { return; }
          this.books = books;
          this.rows = entries.map(e => ({ ...e, isStandardBook: !!books.find(b => b.id === e.priceBookId)?.isStandard }));
          if (this.product) { this.product = { ...this.product, standardPrice: this.standardPriceOf(this.rows) }; }
        },
        error: err => {
          this.rows = [];
          this.pricesError = catalogErrorText(err);
        },
      });
  }

  /** The product's price in the Standard Price Book; undefined when it has none (Not priced). */
  private standardPriceOf(rows: ProductPriceRow[]): number | undefined {
    return rows.find(r => r.isStandardBook)?.listPrice;
  }

  // ── Add to Price Book ──────────────────────────────────────────────────────

  openAdd(): void {
    this.addBookId = '';
    this.addPrice = null;
    this.addSubmitted = false;
    this.addSaving = false;
    this.displayAdd = true;
    // The books it is not in yet: every book (read with its price books) less those listed.
    const taken = new Set(this.rows.map(r => r.priceBookId));
    this.availableBooks = this.books.filter(b => !taken.has(b.id));
  }

  /** Add to Price Book is being saved on the server. */
  addSaving = false;

  get isAddValid(): boolean {
    return !!this.addBookId
      && this.addPrice !== null && String(this.addPrice) !== ''
      && !isNaN(Number(this.addPrice)) && Number(this.addPrice) >= 0;
  }

  addToPriceBook(): void {
    this.addSubmitted = true;
    if (!this.isAddValid || !this.product) { return; }

    if (this.addSaving) { return; }
    const bookName = this.availableBooks.find(b => b.id === this.addBookId)?.name ?? 'the price book';
    this.addSaving = true;
    this.priceBookService.addEntry(this.addBookId, this.productId, Number(this.addPrice))
      .pipe(finalize(() => { this.addSaving = false; }))
      .subscribe({
        next: () => {
          this.displayAdd = false;
          this.loadPrices();
          this.messageService.add({
            severity: 'success', summary: 'Added',
            detail: `${this.product!.name} was added to ${bookName}.`, life: 4000,
          });
        },
        // Already listed, or a custom book while the product has no standard price: the server says which.
        error: err => this.messageService.add({ severity: 'error', summary: 'Not added', detail: catalogErrorText(err), life: 6000 }),
      });
  }

  // ── Edit Price ─────────────────────────────────────────────────────────────

  openEdit(row: ProductPriceRow): void {
    this.editingRow = row;
    this.editPrice = row.listPrice;
    this.editActive = row.isActive;
    this.editSubmitted = false;
    this.displayEdit = true;
  }

  get isEditValid(): boolean {
    return this.editPrice !== null && String(this.editPrice) !== ''
      && !isNaN(Number(this.editPrice)) && Number(this.editPrice) >= 0;
  }

  saveEdit(): void {
    this.editSubmitted = true;
    if (!this.isEditValid || !this.editingRow) { return; }

    const row = this.editingRow;
    if (this.editSaving) { return; }
    this.editSaving = true;
    this.priceBookService.updateEntry(row, { listPrice: Number(this.editPrice), isActive: this.editActive })
      .pipe(finalize(() => { this.editSaving = false; }))
      .subscribe({
        next: () => {
          this.displayEdit = false;
          this.editingRow = null;
          // The server moved every book following the standard price too: the list is read again.
          this.loadPrices();
          this.messageService.add({
            severity: 'success', summary: 'Price updated',
            // Editing the Standard book's price cascades to every book inheriting it, so
            // say that rather than letting the other rows appear to change on their own.
            detail: row.isStandardBook
              ? `Standard price updated. Books inheriting it were updated too.`
              : `${row.priceBookName} price updated.`,
            life: 5000,
          });
        },
        error: err => this.messageService.add({ severity: 'error', summary: 'Price not saved', detail: catalogErrorText(err), life: 6000 }),
      });
  }

  /** Edit Price is being saved on the server. */
  editSaving = false;

  // ── Add to Category ────────────────────────────────────────────────────────

  /** Active categories this product is not in yet, as "Catalog — Parent › Child". */
  get addableCategories(): CategoryNode[] {
    const taken = new Set(this.categoryRows.map(r => r.categoryId));
    return this.categoryTree.filter(n => n.isActive && !taken.has(n.id));
  }

  openAddCategory(): void {
    this.addCategoryId = '';
    this.addCategorySubmitted = false;
    this.addCategoryError = '';
    this.displayAddCategory = true;
  }

  /** A category made from inside "Add to Category" is selected, ready to add, once the tree is read with it. */
  onCategoryCreated(category: Category): void {
    this.addCategoryId = category.id;
    this.addCategoryError = '';
    this.categoryService.tree().subscribe({
      next: tree => { this.categoryTree = tree; },
      error: (err: Error) => { this.addCategoryError = err.message; },
    });
  }

  addToCategory(): void {
    this.addCategorySubmitted = true;
    this.addCategoryError = '';
    if (!this.addCategoryId || !this.product || this.addCategorySaving) { return; }

    const path = this.categoryTree.find(n => n.id === this.addCategoryId)?.path ?? 'the category';
    this.addCategorySaving = true;
    this.categoryService.addProductToCategory(this.productId, this.addCategoryId)
      .pipe(finalize(() => { this.addCategorySaving = false; }))
      .subscribe({
        next: () => {
          this.displayAddCategory = false;
          this.loadCategories();
          this.messageService.add({
            severity: 'success', summary: 'Added', detail: `${this.product!.name} was added to ${path}.`, life: 4000,
          });
        },
        // Already in it, or the category is gone: the server says which.
        error: (err: Error) => { this.addCategoryError = err.message; },
      });
  }

  removeFromCategory(row: ProductCategoryRow): void {
    if (this.removingLinkId) { return; }
    this.removingLinkId = row.linkId;
    this.categoryService.removeProductFromCategory(row.linkId)
      .pipe(finalize(() => { this.removingLinkId = null; }))
      .subscribe({
        next: () => {
          this.loadCategories();
          this.messageService.add({ severity: 'success', summary: 'Removed', detail: `Removed from ${row.categoryPath}.`, life: 4000 });
        },
        error: (err: Error) => this.messageService.add({
          severity: 'error', summary: 'Not removed', detail: err.message, life: 6000,
        }),
      });
  }

  trackByRow(_: number, r: ProductPriceRow): string { return r.id; }
}
