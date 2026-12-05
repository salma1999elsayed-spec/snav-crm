import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, Subscription, finalize, forkJoin, of, switchMap } from 'rxjs';

import { CatalogSummary, Category, CategoryNode } from './category.models';
import { CategoryService } from './category.service';

/** Option values for "create one here instead" in the two pickers. */
const NEW = '__new__';

/**
 * New Category / Edit Category.
 *
 * A category needs a catalog, so the catalog picker offers "+ New Catalog" for when none fits,
 * and the parent picker offers "+ New Parent Category" to create a top-level category of that
 * catalog in the same step. Whatever is new is created first, then the category under it.
 */
@Component({
  selector: 'crm-category-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, DialogModule, InputTextModule],
  template: `
<p-dialog [visible]="visible" (visibleChange)="visibleChange.emit($event)" [modal]="true"
  [style]="{width: '560px'}" [breakpoints]="{'600px': '95vw'}" appendTo="body"
  [header]="editing ? 'Edit Category' : 'New Category'">
  <div class="p-fluid px-2">
    <div class="cd-alert mb-3" *ngIf="error">
      <i class="pi pi-exclamation-circle me-2"></i><span>{{ error }}</span>
    </div>

    <div class="text-muted small mb-3" *ngIf="listsLoading" data-test="category-lists-loading">
      <i class="pi pi-spin pi-spinner me-1"></i>Loading the catalogs and categories...
    </div>
    <div class="cd-alert mb-3" *ngIf="!listsLoading && listsError" role="alert" data-test="category-lists-error">
      <i class="pi pi-exclamation-circle me-2"></i>
      <span>The catalogs and categories could not be read from the server: {{ listsError }}
        <a class="cd-retry" (click)="loadLists()">Try again</a></span>
    </div>

    <div class="mb-3">
      <label class="cd-label required" for="cd-name">Category Name</label>
      <input id="cd-name" pInputText maxlength="150" [(ngModel)]="name"
        [class.field-error]="submitted && !name.trim()">
      <small class="field-error-msg" *ngIf="submitted && !name.trim()">Enter a category name.</small>
    </div>

    <div class="mb-3">
      <label class="cd-label required" for="cd-catalog">Catalog</label>
      <select id="cd-catalog" class="cd-select" [(ngModel)]="catalogId" (ngModelChange)="onCatalogChange()"
        [class.field-error]="submitted && !catalogChosen">
        <option value="">-- Select Catalog --</option>
        <option *ngFor="let c of catalogs; trackBy: trackById" [value]="c.id">{{ c.name }}{{ c.isActive ? '' : ' (inactive)' }}</option>
        <option [value]="NEW">+ New Catalog</option>
      </select>
      <small class="field-error-msg" *ngIf="submitted && !catalogChosen">
        Every category belongs to a catalog. Choose one or create a new one.
      </small>
      <small class="text-muted d-block mt-1" *ngIf="!catalogs.length && catalogId !== NEW">
        There are no catalogs yet. Choose "+ New Catalog" to create the first one.
      </small>
      <div class="cd-inline" *ngIf="catalogId === NEW">
        <label class="cd-label required" for="cd-new-catalog">New Catalog Name</label>
        <input id="cd-new-catalog" pInputText maxlength="150" [(ngModel)]="newCatalogName"
          [class.field-error]="submitted && !newCatalogName.trim()">
      </div>
    </div>

    <div class="mb-3">
      <label class="cd-label" for="cd-parent">Parent Category</label>
      <select id="cd-parent" class="cd-select" [(ngModel)]="parentId" [disabled]="!catalogId">
        <option value="">None — top-level category</option>
        <option *ngFor="let p of parentOptions; trackBy: trackById" [value]="p.id">{{ p.path }}</option>
        <option [value]="NEW">+ New Parent Category</option>
      </select>
      <small class="text-muted d-block mt-1" *ngIf="!catalogId">Choose a catalog first.</small>
      <div class="cd-inline" *ngIf="parentId === NEW">
        <label class="cd-label required" for="cd-new-parent">New Parent Category Name</label>
        <input id="cd-new-parent" pInputText maxlength="150" [(ngModel)]="newParentName"
          [class.field-error]="submitted && !newParentName.trim()">
        <small class="text-muted d-block mt-1">Created as a top-level category of the catalog.</small>
      </div>
    </div>

    <div class="mb-3">
      <label class="cd-label" for="cd-desc">Description</label>
      <textarea id="cd-desc" rows="3" class="cd-textarea" [(ngModel)]="description"></textarea>
    </div>

    <div class="mb-3">
      <label class="cd-label" for="cd-sort">Sort Order</label>
      <input id="cd-sort" pInputText type="number" min="0" step="1" [(ngModel)]="sortOrder"
        [class.field-error]="submitted && !sortOrderValid" placeholder="0">
      <small class="field-error-msg" *ngIf="submitted && !sortOrderValid">Enter a whole number, 0 or more.</small>
      <small class="text-muted d-block mt-1" *ngIf="!submitted || sortOrderValid">Lower shows first among its sibling categories.</small>
    </div>

    <div class="d-flex align-items-center gap-2">
      <p-checkbox [binary]="true" [(ngModel)]="isActive" inputId="cd-active"></p-checkbox>
      <label for="cd-active" class="mb-0 small">Active</label>
    </div>
  </div>

  <ng-template pTemplate="footer">
    <button pButton label="Cancel" class="p-button-text p-button-secondary"
      (click)="visibleChange.emit(false)"></button>
    <button pButton [label]="saving ? 'Saving...' : 'Save'" class="p-button-primary"
      [disabled]="saving || listsLoading || !!listsError" (click)="save()"></button>
  </ng-template>
</p-dialog>
`,
  styles: [`
.cd-label { font-size: .75rem; font-weight: 600; color: var(--brand-text); margin-bottom: 6px; display: block; }
.cd-label.required::before { content: "* "; color: var(--brand-danger); }
.cd-select, .cd-textarea {
  width: 100%; padding: 7px 10px; border: 1px solid var(--brand-border); border-radius: 4px; font-size: .8rem;
  outline: none; background: #fff;
}
.cd-select:focus, .cd-textarea:focus { border-color: var(--brand-primary); box-shadow: 0 0 0 .2rem rgba(var(--brand-primary-rgb),.15); }
.cd-select:disabled { background: var(--brand-surface-subtle); color: var(--brand-text-secondary); }
.cd-select.field-error, input.field-error { border: 1px solid var(--brand-danger) !important; background-color: var(--brand-danger-tint); }
.field-error-msg { color: var(--brand-danger); font-size: 11px; display: block; margin-top: 4px; }
.cd-inline { margin-top: 10px; padding: 10px 12px; border-left: 3px solid var(--brand-primary); background: var(--brand-primary-tint); border-radius: 0 4px 4px 0; }
.cd-alert {
  display: flex; align-items: flex-start; padding: 10px 12px; border-radius: 4px; font-size: .78rem;
  background: var(--brand-danger-tint); border: 1px solid #f5c2c7; color: #a4001a;
}
.cd-retry { margin-left: 6px; color: var(--brand-primary); cursor: pointer; text-decoration: underline; }
`],
})
export class CategoryDialogComponent implements OnChanges, OnDestroy {
  readonly NEW = NEW;

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** The category being edited, or null for a new one. */
  @Input() editing: Category | null = null;
  /** Catalog to pre-select for a new category. */
  @Input() presetCatalogId = '';
  @Output() saved = new EventEmitter<Category>();

  catalogs: CatalogSummary[] = [];
  private tree: CategoryNode[] = [];

  name = '';
  description = '';
  catalogId = '';
  newCatalogName = '';
  parentId = '';
  newParentName = '';
  isActive = true;
  sortOrder: number | null = 0;

  submitted = false;
  saving = false;
  error = '';
  /** The pickers' catalogs and categories are being read, and why they could not be ('' when they were). */
  listsLoading = false;
  listsError = '';

  private listsSub?: Subscription;

  constructor(private categories: CategoryService) { }

  ngOnChanges(): void {
    // Reset the form each time the dialog opens, for the record it opens on, and read its pickers' choices.
    if (!this.visible) { return; }
    this.loadLists();
    const c = this.editing;
    this.name = c?.name ?? '';
    this.description = c?.description ?? '';
    this.catalogId = c?.catalogId ?? this.presetCatalogId ?? '';
    this.parentId = c?.parentCategoryId ?? '';
    this.isActive = c ? c.isActive : true;
    this.sortOrder = c?.sortOrder ?? 0;
    this.newCatalogName = '';
    this.newParentName = '';
    this.submitted = false;
    this.saving = false;
    this.error = '';
  }

  ngOnDestroy(): void {
    this.listsSub?.unsubscribe();
  }

  /**
   * By id, not by object: every read gives new objects, and a replaced option takes the select's value with it when
   * the animation renderer removes the old one after change detection.
   */
  trackById(_: number, row: { id: string }): string { return row.id; }

  /**
   * The catalogs and the category tree for the two pickers: what the screen behind the dialog has just read, or the
   * server's lists when a write since has dropped them.
   */
  loadLists(): void {
    this.listsSub?.unsubscribe();
    this.listsLoading = true;
    this.listsError = '';
    this.listsSub = forkJoin([this.categories.catalogs(), this.categories.tree()])
      .pipe(finalize(() => { this.listsLoading = false; }))
      .subscribe({
        next: ([catalogs, tree]) => {
          this.catalogs = catalogs;
          this.tree = tree;
        },
        error: (err: Error) => {
          this.catalogs = [];
          this.tree = [];
          this.listsError = err.message;
        },
      });
  }

  /** Blank is 0; otherwise a whole number of 0 or more. */
  get sortOrderValid(): boolean {
    const v = this.sortOrder;
    return v == null || String(v) === '' || (Number.isInteger(Number(v)) && Number(v) >= 0);
  }

  get catalogChosen(): boolean {
    return this.catalogId === NEW ? !!this.newCatalogName.trim() : !!this.catalogId;
  }

  /** The chosen catalog's categories, minus this one and everything under it when editing. */
  get parentOptions(): CategoryNode[] {
    if (!this.catalogId || this.catalogId === NEW) { return []; }
    const excluded = new Set<string>();
    if (this.editing) {
      excluded.add(this.editing.id);
      // Tree order puts every descendant right after its ancestor, so one pass collects them.
      this.tree.forEach(n => { if (n.parentCategoryId && excluded.has(n.parentCategoryId)) { excluded.add(n.id); } });
    }
    return this.tree.filter(n => n.catalogId === this.catalogId && !excluded.has(n.id));
  }

  onCatalogChange(): void {
    // A parent from another catalog is never valid.
    if (this.parentId !== NEW) { this.parentId = ''; }
  }

  save(): void {
    this.submitted = true;
    this.error = '';
    const newParentMissing = this.parentId === NEW && !this.newParentName.trim();
    if (!this.name.trim() || !this.catalogChosen || newParentMissing || !this.sortOrderValid) { return; }

    this.saving = true;
    let created = false;
    const catalogId$: Observable<string> = this.catalogId === NEW
      ? this.categories.createCatalog({ name: this.newCatalogName }).pipe(switchMap(c => {
        // Remember it, so a failure further on does not offer to create it a second time.
        this.catalogId = c.id;
        created = true;
        return of(c.id);
      }))
      : of(this.catalogId);

    catalogId$.pipe(
      switchMap(catalogId => (this.parentId === NEW
        ? this.categories.createCategory({ name: this.newParentName, catalogId }).pipe(switchMap(p => {
          this.parentId = p.id;
          created = true;
          return of(p.id);
        }))
        : of(this.parentId || null)
      ).pipe(switchMap(parentCategoryId => {
        const fields = {
          name: this.name, description: this.description, catalogId, parentCategoryId, isActive: this.isActive,
          sortOrder: this.sortOrder == null || String(this.sortOrder) === '' ? 0 : Number(this.sortOrder),
        };
        return this.editing
          ? this.categories.updateCategory({ ...this.editing, ...fields })
          : this.categories.createCategory(fields);
      }))),
    ).subscribe({
      next: category => {
        this.saving = false;
        this.saved.emit(category);
        this.visibleChange.emit(false);
      },
      error: (err: Error) => {
        this.saving = false;
        this.error = err?.message || 'The category could not be saved.';
        // A catalog or parent made on the way is on the server now: the pickers read it, so it shows as chosen.
        if (created) { this.loadLists(); }
      },
    });
  }
}
