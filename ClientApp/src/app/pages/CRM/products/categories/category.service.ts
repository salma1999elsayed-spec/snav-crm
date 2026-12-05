import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, forkJoin, from, map, mergeMap, of, shareReplay, switchMap, tap, throwError, toArray } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../../api/crm-api.contract';
import { toIsoTimestamp } from '../../crm-payload.util';
import { CrmPageApi } from '../../shared/server-paging';
import { catalogErrorText, idGroups, pageFor } from '../catalog.service';
import {
  Catalog, CatalogSummary, Category, CategoryNode, ProductCategoryLink, ProductCategoryRow,
} from './category.models';

/** Products added to a category at once by "Assign Category". */
const LINK_WRITES_AT_ONCE = 4;

/** A category as the server lists it: with how many products and subcategories it has. */
type ServerCategory = Category & { productCount: number; subCategoryCount: number };

/**
 * The only thing components talk to for catalogs, categories and "Add to Category" (the CRM service's CRMCatalogs,
 * CRMCategories and CRMProductCategories). Everything is read from the server when a screen needs it and written to
 * it directly; nothing is kept on the device.
 *
 *  - A tenant has a few catalogs and categories, so each list is read whole, with the server's counts, and shared in
 *    memory by the screens and dialogs open at once. A write here, or refresh() when a screen opens, drops it; a
 *    failed read is not kept, so the next caller asks again.
 *  - The links between products and categories are never read whole: a product's own, or those of the products
 *    being assigned to one category.
 *  - The server checks every rule (unique names, the tree, active catalogs and parents, what a delete would leave
 *    behind). Only what needs no data is checked here first. Every error carries the server's reason as its message.
 */
@Injectable({ providedIn: 'root' })
export class CategoryService {

  private catalogs$?: Observable<CatalogSummary[]>;
  private categories$?: Observable<ServerCategory[]>;

  constructor(private http: HttpClient, private pages: CrmPageApi) { }

  // ── reads ──────────────────────────────────────────────────────────────────

  /** Every catalog by Sort Order, then name, with how many categories the server says it holds. */
  catalogs(): Observable<CatalogSummary[]> {
    if (!this.catalogs$) {
      const read$: Observable<CatalogSummary[]> = this.readAll('Catalogs', catalogFromServer).pipe(
        map(rows => rows.filter(c => !!c.id).sort(bySortThenName)),
        tap({ error: () => { if (this.catalogs$ === read$) { this.catalogs$ = undefined; } } }),
        shareReplay(1),
      );
      this.catalogs$ = read$;
    }
    return this.catalogs$;
  }

  /** Every category in tree order: catalog by catalog, each parent followed by its children, with the server's counts. */
  tree(): Observable<CategoryNode[]> {
    return forkJoin([this.catalogs(), this.categories()]).pipe(map(([catalogs, categories]) => buildTree(catalogs, categories)));
  }

  /** Reads the catalogs and categories again the next time they are asked for: when a screen opens on them. */
  refresh(): void {
    this.catalogs$ = undefined;
    this.categories$ = undefined;
  }

  /** The categories one product is in (its links, read by ProductId), each with its full path. */
  categoriesForProduct(productId: string): Observable<ProductCategoryRow[]> {
    if (!productId) { return of([]); }
    return forkJoin([this.readAll('ProductCategories', linkFromServer, { ProductId: productId }), this.tree()]).pipe(
      map(([links, tree]) => links
        .filter(l => l.productId === productId)
        .map(l => {
          const node = tree.find(n => n.id === l.categoryId);
          // A category the tree does not have yet (made since it was read) is named as the link names it.
          return {
            linkId: l.id, categoryId: l.categoryId,
            categoryPath: node?.path ?? l.categoryName ?? '',
            catalogId: node?.catalogId ?? l.catalogId ?? '',
            catalogName: node?.catalogName ?? l.catalogName ?? '',
          };
        })
        .sort((a, b) => (a.catalogName + a.categoryPath).localeCompare(b.catalogName + b.categoryPath))),
      catchError(fromServer),
    );
  }

  private categories(): Observable<ServerCategory[]> {
    if (!this.categories$) {
      const read$: Observable<ServerCategory[]> = this.readAll('Categories', categoryFromServer).pipe(
        map(rows => rows.filter(c => !!c.id)),
        tap({ error: () => { if (this.categories$ === read$) { this.categories$ = undefined; } } }),
        shareReplay(1),
      );
      this.categories$ = read$;
    }
    return this.categories$;
  }

  // ── catalogs ───────────────────────────────────────────────────────────────

  createCatalog(input: {
    name: string; description?: string; isActive?: boolean;
    sortOrder?: number | null; effectiveStartDate?: string | null; effectiveEndDate?: string | null;
  }): Observable<Catalog> {
    const draft: Catalog = {
      id: '', name: (input.name || '').trim(), description: clean(input.description), isActive: input.isActive !== false,
      sortOrder: wholeOrZero(input.sortOrder),
      effectiveStartDate: input.effectiveStartDate || null, effectiveEndDate: input.effectiveEndDate || null,
    };
    const problem = catalogProblem(draft);
    if (problem) { return fail(problem); }
    return this.write(this.http.post<unknown>(getUrl('Catalogs'), catalogToServer(draft, false)), catalogFromServer);
  }

  updateCatalog(catalog: Catalog): Observable<Catalog> {
    const next: Catalog = {
      ...catalog, name: (catalog.name || '').trim(), description: clean(catalog.description), sortOrder: wholeOrZero(catalog.sortOrder),
      effectiveStartDate: catalog.effectiveStartDate || null, effectiveEndDate: catalog.effectiveEndDate || null,
    };
    const problem = catalogProblem(next);
    if (problem) { return fail(problem); }
    return this.write(this.http.put<unknown>(getUrl('Catalogs'), { id: next.id, ...catalogToServer(next, true) }), catalogFromServer);
  }

  /** Why this catalog cannot be deleted (it still has categories, as the server counts them now), or null when it can. */
  catalogDeleteBlock(id: string): Observable<string | null> {
    return this.http.get<unknown>(getUrl('Catalogs') + id).pipe(
      map(body => {
        const count = Number(unwrapEnvelope<any>(body)?.categoryCount) || 0;
        return count ? `This catalog still has ${count} categor${count === 1 ? 'y' : 'ies'}. Delete or move them first.` : null;
      }),
      catchError(fromServer),
    );
  }

  /** Deletes an empty catalog; the server refuses one with categories, with its reason. */
  deleteCatalog(id: string): Observable<void> {
    return this.write(this.http.delete<unknown>(getUrl('Catalogs') + id), () => undefined);
  }

  // ── categories ─────────────────────────────────────────────────────────────

  createCategory(input: {
    name: string; description?: string; catalogId: string; parentCategoryId?: string | null; isActive?: boolean;
    sortOrder?: number | null;
  }): Observable<Category> {
    const draft: Category = {
      id: '',
      name: (input.name || '').trim(),
      description: clean(input.description),
      catalogId: input.catalogId,
      parentCategoryId: input.parentCategoryId || null,
      isActive: input.isActive !== false,
      sortOrder: wholeOrZero(input.sortOrder),
    };
    const problem = categoryProblem(draft);
    if (problem) { return fail(problem); }
    return this.write(this.http.post<unknown>(getUrl('Categories'), categoryToServer(draft)), categoryFromServer);
  }

  updateCategory(category: Category): Observable<Category> {
    const next: Category = {
      ...category,
      name: (category.name || '').trim(),
      description: clean(category.description),
      parentCategoryId: category.parentCategoryId || null,
      sortOrder: wholeOrZero(category.sortOrder),
    };
    const problem = categoryProblem(next);
    if (problem) { return fail(problem); }
    return this.write(this.http.put<unknown>(getUrl('Categories'), { ...categoryToServer(next), id: next.id }), categoryFromServer);
  }

  /**
   * Why this category cannot be deleted, or null when it can: one with subcategories or products in it is refused
   * (no orphans, and no product silently leaves it). Read from the server, which refuses the delete the same way.
   */
  categoryDeleteBlock(id: string): Observable<string | null> {
    return this.http.get<unknown>(getUrl('Categories') + id).pipe(
      map(body => {
        const row = unwrapEnvelope<any>(body);
        const children = Number(row?.subCategoryCount) || 0;
        if (children) { return `This category has ${children} subcategor${children === 1 ? 'y' : 'ies'}. Delete or move them first.`; }
        const products = Number(row?.productCount) || 0;
        return products
          ? `This category has ${products} product${products === 1 ? '' : 's'} in it. Take ${products === 1 ? 'it' : 'them'} out of the category first.`
          : null;
      }),
      catchError(fromServer),
    );
  }

  /** Deletes an empty category (categoryDeleteBlock); the server refuses any other, with its reason. */
  deleteCategory(id: string): Observable<void> {
    return this.write(this.http.delete<unknown>(getUrl('Categories') + id), () => undefined);
  }

  // ── "Add to Category" ──────────────────────────────────────────────────────

  /** Puts a product in a category; the server refuses one already in it, with its reason. */
  addProductToCategory(productId: string, categoryId: string): Observable<ProductCategoryLink> {
    if (!productId) { return fail('Choose a product.'); }
    if (!categoryId) { return fail('Choose a category.'); }
    return this.write(this.http.post<unknown>(getUrl('ProductCategories'), { productId, categoryId }), linkFromServer);
  }

  /**
   * "Assign Category" for several products at once. The ones already in the category are read from the server (its
   * links for these products only) and left as they are; each of the rest is added on its own, so one refused does
   * not stop the others. The result says how many went in, and why the refused were refused.
   */
  addProductsToCategory(productIds: string[], categoryId: string): Observable<{ added: number; already: number; failed: string[] }> {
    const groups = idGroups(productIds);
    if (!groups.length) { return of({ added: 0, already: 0, failed: [] }); }
    if (!categoryId) { return fail('Choose a category.'); }
    return forkJoin(groups.map(group => this.pages.page<any>('ProductCategories', 1, pageFor(group),
      { filters: { CategoryId: categoryId, ProductId: { value: group.join(','), op: 'in' } } }))).pipe(
      catchError(fromServer),
      switchMap(pages => {
        const inIt = new Set(pages.flatMap(p => p.items).map(linkFromServer)
          .filter(l => l.categoryId === categoryId).map(l => l.productId));
        const todo = groups.flat().filter(id => !inIt.has(id));
        const already = groups.flat().length - todo.length;
        if (!todo.length) { return of({ added: 0, already, failed: [] }); }
        return from(todo).pipe(
          mergeMap(id => this.addProductToCategory(id, categoryId).pipe(
            map(() => null as string | null),
            catchError((err: Error) => of(err?.message || id)),
          ), LINK_WRITES_AT_ONCE),
          toArray(),
          map(results => {
            const failed = results.filter((r): r is string => !!r);
            return { added: todo.length - failed.length, already, failed };
          }),
        );
      }),
    );
  }

  /** Takes the product out of the category; both stay. */
  removeProductFromCategory(linkId: string): Observable<void> {
    return this.write(this.http.delete<unknown>(getUrl('ProductCategories') + linkId), () => undefined);
  }

  // ── server ─────────────────────────────────────────────────────────────────

  /** `POST {entity}/all`, with GetAll filters (CatalogId, ProductId, CategoryId) when given. */
  private readAll<T>(entity: string, read: (row: any) => T, filters?: Record<string, string>): Observable<T[]> {
    const body = filters
      ? { filters: Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, { value }])) }
      : {};
    return this.http.post<unknown>(getUrl(entity) + 'all', body).pipe(
      map(answer => unwrapItems<any>(answer).map(read)),
      catchError(fromServer),
    );
  }

  /**
   * Sends a write and reads the server's answer. Whatever it took, the lists and counts read before are dropped, so
   * the next screen to ask reads the server's state; a refusal errors with the server's reason.
   */
  private write<T>(request: Observable<unknown>, read: (row: any) => T): Observable<T> {
    return request.pipe(
      map(body => read(unwrapEnvelope<any>(body))),
      tap(() => this.refresh()),
      catchError(fromServer),
    );
  }
}

// ── helpers ──────────────────────────────────────────────────────────────────

function buildTree(catalogs: Catalog[], categories: ServerCategory[]): CategoryNode[] {
  const out: CategoryNode[] = [];
  const placed = new Set<string>();
  const childrenOf = (catalogId: string, parentId: string | null) => categories
    .filter(c => c.catalogId === catalogId && (c.parentCategoryId || null) === parentId)
    .sort(bySortThenName);

  const visit = (c: ServerCategory, catalogName: string, depth: number, parentPath: string) => {
    if (placed.has(c.id)) { return; }
    placed.add(c.id);
    const path = parentPath ? `${parentPath} › ${c.name}` : c.name;
    out.push({ ...c, catalogName, depth, path });
    childrenOf(c.catalogId, c.id).forEach(child => visit(child, catalogName, depth + 1, path));
  };

  [...catalogs].sort(bySortThenName).forEach(catalog => {
    const known = new Set(categories.map(c => c.id));
    categories
      // Top level, or whose parent is gone: either way it starts a branch.
      .filter(c => c.catalogId === catalog.id && (!c.parentCategoryId || !known.has(c.parentCategoryId)))
      .sort(bySortThenName)
      .forEach(c => visit(c, catalog.name, 0, ''));
  });
  return out;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
/** Sort Order first (lower first, unset as 0), then by name: the server's order too. */
const bySortThenName = (a: { name: string; sortOrder?: number }, b: { name: string; sortOrder?: number }) =>
  ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || byName(a, b);
const wholeOrZero = (value: number | null | undefined) => (value == null || String(value) === '' ? 0 : Number(value));

/** Sort Order is a whole number of 0 or more; a catalog's end date is not before its start. */
function metaProblem(r: { sortOrder?: number; effectiveStartDate?: string | null; effectiveEndDate?: string | null }): string | null {
  if (r.sortOrder != null && (!Number.isInteger(r.sortOrder) || r.sortOrder < 0)) { return 'The sort order is a whole number, 0 or more.'; }
  if (r.effectiveStartDate && r.effectiveEndDate && r.effectiveEndDate < r.effectiveStartDate) {
    return 'The effective end date cannot be before its start date.';
  }
  return null;
}

/** What the form alone can say is wrong with a catalog; the rest (a name taken, active categories) is the server's. */
function catalogProblem(c: Catalog): string | null {
  if (!c.name) { return 'Enter a catalog name.'; }
  if (c.name.length > 150) { return 'The catalog name can be at most 150 characters.'; }
  return metaProblem(c);
}

/** What the form alone can say is wrong with a category; the tree and activity rules are the server's. */
function categoryProblem(c: Category): string | null {
  if (!c.name) { return 'Enter a category name.'; }
  if (c.name.length > 150) { return 'The category name can be at most 150 characters.'; }
  if (!c.catalogId) { return 'A category must belong to a catalog.'; }
  return metaProblem(c);
}

const clean = (value?: string | null) => (value || '').trim() || undefined;
const fail = (message: string) => throwError(() => new Error(message));
/** The server's reason for a refused or failed call, as the error's message. */
const fromServer = (err: unknown) => throwError(() => new Error(catalogErrorText(err)));

function categoryToServer(c: Category): Record<string, unknown> {
  return {
    name: c.name,
    description: c.description ?? '',
    catalogId: c.catalogId,
    // An empty string, not Guid.Empty, is what the server reads as "top level".
    parentCategoryId: c.parentCategoryId ?? '',
    isActive: c.isActive,
    sortOrder: wholeOrZero(c.sortOrder),
  };
}

/**
 * A catalog for the server. The effective days go as midnight UTC, which the server keeps as that day. On an update
 * clearEffectiveDates empties a date the form left blank (one not sent); a date that is sent is kept.
 */
function catalogToServer(c: Catalog, update: boolean): Record<string, unknown> {
  return {
    name: c.name, description: c.description ?? '', isActive: c.isActive,
    sortOrder: wholeOrZero(c.sortOrder),
    effectiveStartDate: toIsoTimestamp(c.effectiveStartDate),
    effectiveEndDate: toIsoTimestamp(c.effectiveEndDate),
    ...(update ? { clearEffectiveDates: true } : {}),
  };
}

function catalogFromServer(row: any): CatalogSummary {
  return {
    id: row?.id ?? '', name: row?.name ?? '', description: row?.description || undefined, isActive: row?.isActive !== false,
    sortOrder: Number(row?.sortOrder) || 0,
    effectiveStartDate: dayOf(row?.effectiveStartDate), effectiveEndDate: dayOf(row?.effectiveEndDate),
    categoryCount: Number(row?.categoryCount) || 0,
  };
}

function categoryFromServer(row: any): ServerCategory {
  return {
    id: row?.id ?? '',
    name: row?.name ?? '',
    description: row?.description || undefined,
    catalogId: row?.catalogId ?? '',
    parentCategoryId: row?.parentCategoryId || null,
    isActive: row?.isActive !== false,
    sortOrder: Number(row?.sortOrder) || 0,
    productCount: Number(row?.productCount) || 0,
    subCategoryCount: Number(row?.subCategoryCount) || 0,
  };
}

/** 'yyyy-MM-dd' from the server's date (a string or a protobuf Timestamp), or null. */
function dayOf(value: any): string | null {
  if (!value) { return null; }
  const date = typeof value === 'object' && 'seconds' in value ? new Date(Number(value.seconds) * 1000) : new Date(value);
  return isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function linkFromServer(row: any): ProductCategoryLink {
  return {
    id: row?.id ?? '', productId: row?.productId ?? '', categoryId: row?.categoryId ?? '',
    categoryName: row?.categoryName || undefined, catalogId: row?.catalogId || undefined, catalogName: row?.catalogName || undefined,
  };
}
