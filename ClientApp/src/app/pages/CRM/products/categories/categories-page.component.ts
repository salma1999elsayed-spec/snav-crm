import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { PRODUCTS_URL } from '../products-url';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';

import { CategoryDialogComponent } from './category-dialog.component';
import { CatalogSeason, CatalogSummary, Category, CategoryNode, catalogSeason } from './category.models';
import { CategoryService } from './category.service';

/** Catalogs and their category trees: create, edit and delete both. */
@Component({
  selector: 'app-categories-page',
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterModule, ButtonModule, CheckboxModule, DialogModule,
    InputTextModule, ToastModule, CategoryDialogComponent,
  ],
  providers: [MessageService],
  // Same look as the product pages, which these sit beside.
  styleUrls: ['../product-detail/product-detail.component.scss'],
  template: `
<p-toast></p-toast>

<div class="pb-page">
  <div class="text-muted extra-small mb-2">
    <a class="pb-link" [routerLink]="[productsUrl]">Products</a>
    <span class="mx-1">›</span><span>Categories</span>
  </div>

  <div class="pb-card mb-3">
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 p-3">
      <div>
        <div class="text-muted extra-small">Products</div>
        <h4 class="fw-bold mb-0">Categories &amp; Catalogs</h4>
      </div>
      <div class="d-flex gap-2 flex-wrap">
        <button pButton label="New Catalog" icon="pi pi-plus" class="p-button-outlined p-button-sm"
          (click)="openCatalog(null)"></button>
        <button pButton label="New Category" icon="pi pi-plus" class="p-button-sm"
          (click)="openCategory(null)"></button>
      </div>
    </div>
  </div>

  <div class="pb-card p-4 text-center text-muted mb-3" *ngIf="loading" data-test="categories-loading">
    <i class="pi pi-spin pi-spinner me-1"></i>Loading the catalogs and categories...
  </div>

  <div class="pb-card p-4 text-center mb-3" *ngIf="!loading && loadError" role="alert" data-test="categories-error">
    <i class="pi pi-times-circle d-block mb-2" style="font-size:2rem;color:var(--brand-danger);"></i>
    <p class="fw-bold mb-1">The catalogs and categories could not be read from the server</p>
    <p class="text-muted small mb-2">{{ loadError }}</p>
    <button pButton label="Try again" icon="pi pi-refresh" class="p-button-outlined p-button-sm" (click)="load()"></button>
  </div>

  <ng-container *ngIf="!loading && !loadError">
  <!-- Catalogs -->
  <div class="pb-card mb-3">
    <div class="p-3 fw-bold small">Catalogs <span class="pb-tab-count">{{ catalogs.length }}</span></div>
    <div class="pb-table-wrap">
      <table class="table mb-0 pb-table">
        <thead>
          <tr>
            <th style="width:24%">Catalog</th>
            <th style="width:26%">Description</th>
            <th style="width:8%">Sort Order</th>
            <th style="width:16%">Effective</th>
            <th style="width:8%">Categories</th>
            <th style="width:8%">Active</th>
            <th style="width:10%" class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let c of catalogs">
            <td>
              <a class="pb-link" (click)="catalogFilter = c.id">{{ c.name }}</a>
            </td>
            <td class="text-muted">{{ c.description || '—' }}</td>
            <td>{{ c.sortOrder ?? 0 }}</td>
            <td>
              <ng-container [ngSwitch]="seasonOf(c)">
                <span *ngSwitchCase="'always'" class="text-muted">Always</span>
                <span *ngSwitchCase="'scheduled'" class="pb-badge pb-badge-warn" [title]="effectiveRange(c)">Starts {{ c.effectiveStartDate | date:'mediumDate' }}</span>
                <span *ngSwitchCase="'ended'" class="pb-badge pb-badge-off" [title]="effectiveRange(c)">Ended {{ c.effectiveEndDate | date:'mediumDate' }}</span>
                <span *ngSwitchDefault class="pb-badge pb-badge-ok" [title]="effectiveRange(c)">In effect</span>
              </ng-container>
            </td>
            <td>{{ c.categoryCount }}</td>
            <td>
              <span class="pb-badge" [class.pb-badge-ok]="c.isActive" [class.pb-badge-off]="!c.isActive">
                {{ c.isActive ? 'Active' : 'Inactive' }}
              </span>
            </td>
            <td class="text-end text-nowrap">
              <button pButton label="Edit" class="p-button-text p-button-sm" (click)="openCatalog(c)"></button>
              <button pButton label="Delete" class="p-button-text p-button-sm p-button-danger"
                [disabled]="!!busyId" [loading]="busyId === c.id" (click)="deleteCatalog(c)"></button>
            </td>
          </tr>
        </tbody>
      </table>
      <div *ngIf="!catalogs.length" class="text-center py-4">
        <p class="fw-bold mb-1">No catalogs yet</p>
        <p class="text-muted small mb-0">A category always belongs to a catalog, so start with one.</p>
      </div>
    </div>
  </div>

  <!-- Categories -->
  <div class="pb-card">
    <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 p-3">
      <span class="fw-bold small">Categories <span class="pb-tab-count">{{ visibleNodes.length }}</span></span>
      <div class="d-flex flex-wrap" *ngIf="catalogs.length">
        <button type="button" class="pb-filter" [class.active]="!catalogFilter" (click)="catalogFilter = ''">All</button>
        <button type="button" class="pb-filter" *ngFor="let c of catalogs" [class.active]="catalogFilter === c.id"
          (click)="catalogFilter = c.id">{{ c.name }}</button>
      </div>
    </div>
    <div class="pb-table-wrap">
      <table class="table mb-0 pb-table">
        <thead>
          <tr>
            <th style="width:32%">Category</th>
            <th style="width:18%">Catalog</th>
            <th style="width:8%">Sort Order</th>
            <th style="width:10%">Products</th>
            <th style="width:10%">Subcategories</th>
            <th style="width:10%">Active</th>
            <th style="width:12%" class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr *ngFor="let n of visibleNodes">
            <td>
              <span [style.padding-left.px]="n.depth * 20">
                <i class="pi me-1 text-muted" [class.pi-folder]="n.subCategoryCount" [class.pi-tag]="!n.subCategoryCount"></i>
                <span class="fw-semibold">{{ n.name }}</span>
              </span>
            </td>
            <td class="text-muted">{{ n.catalogName }}</td>
            <td>{{ n.sortOrder ?? 0 }}</td>
            <td>{{ n.productCount }}</td>
            <td>{{ n.subCategoryCount }}</td>
            <td>
              <span class="pb-badge" [class.pb-badge-ok]="n.isActive" [class.pb-badge-off]="!n.isActive">
                {{ n.isActive ? 'Active' : 'Inactive' }}
              </span>
            </td>
            <td class="text-end text-nowrap">
              <button pButton label="Edit" class="p-button-text p-button-sm" (click)="openCategory(n)"></button>
              <button pButton label="Delete" class="p-button-text p-button-sm p-button-danger"
                [disabled]="!!busyId" [loading]="busyId === n.id" (click)="deleteCategory(n)"></button>
            </td>
          </tr>
        </tbody>
      </table>
      <div *ngIf="!visibleNodes.length" class="text-center py-5">
        <i class="pi pi-sitemap d-block mb-2" style="font-size:2.5rem;opacity:.3;"></i>
        <p class="fw-bold mb-1">No categories yet</p>
        <p class="text-muted small mb-3">Create a category, and a catalog for it if you have none.</p>
        <button pButton label="New Category" icon="pi pi-plus" class="p-button-outlined p-button-sm"
          (click)="openCategory(null)"></button>
      </div>
    </div>
  </div>
  </ng-container>
</div>

<crm-category-dialog [(visible)]="displayCategory" [editing]="editingCategory"
  [presetCatalogId]="catalogFilter" (saved)="onCategorySaved($event)"></crm-category-dialog>

<p-dialog [(visible)]="displayCatalog" [modal]="true" [style]="{width: '520px'}"
  [breakpoints]="{'600px': '95vw'}" appendTo="body" [header]="editingCatalog ? 'Edit Catalog' : 'New Catalog'">
  <div class="p-fluid px-2">
    <div class="pb-alert pb-alert-warn mb-3" *ngIf="catalogError">
      <i class="pi pi-exclamation-triangle me-2"></i><span>{{ catalogError }}</span>
    </div>
    <div class="mb-3">
      <label class="pb-label required" for="cp-name">Catalog Name</label>
      <input id="cp-name" pInputText maxlength="150" [(ngModel)]="catalogName"
        [class.field-error]="catalogSubmitted && !catalogName.trim()">
      <small class="field-error-msg" *ngIf="catalogSubmitted && !catalogName.trim()">Enter a catalog name.</small>
    </div>
    <div class="mb-3">
      <label class="pb-label" for="cp-desc">Description</label>
      <input id="cp-desc" pInputText [(ngModel)]="catalogDescription">
    </div>
    <div class="mb-3">
      <label class="pb-label" for="cp-sort">Sort Order</label>
      <input id="cp-sort" pInputText type="number" min="0" step="1" placeholder="0" [(ngModel)]="catalogSortOrder"
        [class.field-error]="catalogSubmitted && !catalogSortOrderValid">
      <small class="field-error-msg" *ngIf="catalogSubmitted && !catalogSortOrderValid">Enter a whole number, 0 or more.</small>
      <small class="text-muted d-block mt-1" *ngIf="!catalogSubmitted || catalogSortOrderValid">Lower shows first.</small>
    </div>
    <div class="row g-2 mb-3">
      <div class="col-6">
        <label class="pb-label" for="cp-start">Effective Start Date</label>
        <input id="cp-start" pInputText type="date" [(ngModel)]="catalogStart">
      </div>
      <div class="col-6">
        <label class="pb-label" for="cp-end">Effective End Date</label>
        <input id="cp-end" pInputText type="date" [(ngModel)]="catalogEnd" [min]="catalogStart || ''"
          [class.field-error]="catalogSubmitted && !catalogDatesValid">
      </div>
      <div class="col-12">
        <small class="field-error-msg" *ngIf="catalogSubmitted && !catalogDatesValid">The end date cannot be before the start date.</small>
        <small class="text-muted d-block" *ngIf="!catalogSubmitted || catalogDatesValid">Optional, for a seasonal catalog. Leave both empty for always.</small>
      </div>
    </div>
    <div class="d-flex align-items-center gap-2">
      <p-checkbox [binary]="true" [(ngModel)]="catalogActive" inputId="cp-active"></p-checkbox>
      <label for="cp-active" class="mb-0 small">Active</label>
    </div>
  </div>
  <ng-template pTemplate="footer">
    <button pButton label="Cancel" class="p-button-text p-button-secondary" (click)="displayCatalog = false"></button>
    <button pButton [label]="catalogSaving ? 'Saving...' : 'Save'" class="p-button-primary" [disabled]="catalogSaving" (click)="saveCatalog()"></button>
  </ng-template>
</p-dialog>
`,
})
export class CategoriesPageComponent implements OnInit, OnDestroy {
  readonly productsUrl = PRODUCTS_URL;
  catalogs: CatalogSummary[] = [];
  nodes: CategoryNode[] = [];
  /** The catalogs and categories are being read from the server, and why they could not be ('' when they were). */
  loading = false;
  loadError = '';
  /** The catalog or category whose delete is being checked or sent; the other Delete buttons wait for it. */
  busyId: string | null = null;
  /** Catalog id to narrow the categories table to, or '' for all. */
  catalogFilter = '';

  displayCategory = false;
  editingCategory: Category | null = null;

  displayCatalog = false;
  editingCatalog: CatalogSummary | null = null;
  catalogName = '';
  catalogDescription = '';
  catalogActive = true;
  catalogSortOrder: number | null = 0;
  catalogStart = '';
  catalogEnd = '';
  catalogSaving = false;
  catalogSubmitted = false;
  catalogError = '';

  private loadSub?: Subscription;

  constructor(private categories: CategoryService, private messageService: MessageService) { }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.loadSub?.unsubscribe();
  }

  /**
   * Reads every catalog and category from the server, with its counts: when the page opens, after a change made
   * here, and on Try again. Nothing of a failed read is shown.
   */
  load(): void {
    this.loadSub?.unsubscribe();
    this.categories.refresh();
    this.loading = true;
    this.loadError = '';
    this.loadSub = forkJoin([this.categories.catalogs(), this.categories.tree()])
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: ([catalogs, nodes]) => {
          this.catalogs = catalogs;
          this.nodes = nodes;
          if (this.catalogFilter && !catalogs.some(c => c.id === this.catalogFilter)) { this.catalogFilter = ''; }
        },
        error: (err: Error) => {
          this.catalogs = [];
          this.nodes = [];
          this.loadError = err.message;
        },
      });
  }

  seasonOf(c: CatalogSummary): CatalogSeason { return catalogSeason(c); }
  effectiveRange(c: CatalogSummary): string {
    return `${c.effectiveStartDate || 'Any time'} – ${c.effectiveEndDate || 'open-ended'}`;
  }

  get catalogSortOrderValid(): boolean {
    const v = this.catalogSortOrder;
    return v == null || String(v) === '' || (Number.isInteger(Number(v)) && Number(v) >= 0);
  }
  get catalogDatesValid(): boolean {
    return !this.catalogStart || !this.catalogEnd || this.catalogEnd >= this.catalogStart;
  }

  get visibleNodes(): CategoryNode[] {
    return this.catalogFilter ? this.nodes.filter(n => n.catalogId === this.catalogFilter) : this.nodes;
  }

  // ── categories ─────────────────────────────────────────────────────────────

  openCategory(node: CategoryNode | null): void {
    this.editingCategory = node;
    this.displayCategory = true;
  }

  onCategorySaved(category: Category): void {
    this.toast('success', this.editingCategory ? 'Category saved' : 'Category created', category.name);
    this.load();
  }

  deleteCategory(node: CategoryNode): void {
    // Subcategories or products in it, as the server counts them now: refused with the reason before asking.
    this.checkThenDelete(node.id, this.categories.categoryDeleteBlock(node.id), 'Cannot delete this category',
      `Delete the category "${node.path}"?`, () => this.categories.deleteCategory(node.id), 'Category deleted', node.name);
  }

  // ── catalogs ───────────────────────────────────────────────────────────────

  openCatalog(catalog: CatalogSummary | null): void {
    this.editingCatalog = catalog;
    this.catalogName = catalog?.name ?? '';
    this.catalogDescription = catalog?.description ?? '';
    this.catalogActive = catalog ? catalog.isActive : true;
    this.catalogSortOrder = catalog?.sortOrder ?? 0;
    this.catalogStart = catalog?.effectiveStartDate ?? '';
    this.catalogEnd = catalog?.effectiveEndDate ?? '';
    this.catalogSaving = false;
    this.catalogSubmitted = false;
    this.catalogError = '';
    this.displayCatalog = true;
  }

  saveCatalog(): void {
    this.catalogSubmitted = true;
    this.catalogError = '';
    if (!this.catalogName.trim() || !this.catalogSortOrderValid || !this.catalogDatesValid || this.catalogSaving) { return; }
    const fields = {
      name: this.catalogName, description: this.catalogDescription, isActive: this.catalogActive,
      sortOrder: this.catalogSortOrder == null || String(this.catalogSortOrder) === '' ? 0 : Number(this.catalogSortOrder),
      effectiveStartDate: this.catalogStart || null, effectiveEndDate: this.catalogEnd || null,
    };
    const request = this.editingCatalog
      ? this.categories.updateCatalog({ ...this.editingCatalog, ...fields })
      : this.categories.createCatalog(fields);
    this.catalogSaving = true;
    request.subscribe({
      next: saved => {
        this.catalogSaving = false;
        this.displayCatalog = false;
        this.toast('success', this.editingCatalog ? 'Catalog saved' : 'Catalog created', saved.name);
        this.load();
      },
      // The server's refusal (a name taken, active categories left in it): in the dialog and as a toast.
      error: (err: Error) => {
        this.catalogSaving = false;
        this.catalogError = err.message;
        this.toast('error', 'Catalog not saved', err.message);
      },
    });
  }

  deleteCatalog(catalog: CatalogSummary): void {
    this.checkThenDelete(catalog.id, this.categories.catalogDeleteBlock(catalog.id), 'Cannot delete this catalog',
      `Delete the catalog "${catalog.name}"?`, () => this.categories.deleteCatalog(catalog.id), 'Catalog deleted', catalog.name);
  }

  /**
   * Asks the server whether the record can go (block), then the user, then deletes it and reads the page again.
   * The server checks again on the delete, so a change made elsewhere in between is refused with its reason too.
   */
  private checkThenDelete(id: string, block$: Observable<string | null>, blockedSummary: string, question: string,
    remove: () => Observable<void>, doneSummary: string, name: string): void {
    if (this.busyId) { return; }
    this.busyId = id;
    block$.pipe(
      switchMap(block => {
        if (block) { this.toast('error', blockedSummary, block); return of(false); }
        if (!confirm(question)) { return of(false); }
        return remove().pipe(map(() => true));
      }),
      finalize(() => { this.busyId = null; }),
    ).subscribe({
      next: deleted => {
        if (!deleted) { return; }
        this.toast('success', doneSummary, name);
        this.load();
      },
      error: (err: Error) => this.toast('error', 'Not deleted', err.message),
    });
  }

  private toast(severity: 'success' | 'warn' | 'error', summary: string, detail: string): void {
    this.messageService.add({ severity, summary, detail, life: severity === 'success' ? 4000 : 6000 });
  }
}
