/**
 * Catalogs, categories and the products placed in them ("Products & Categories").
 *
 * A category always belongs to one catalog and may sit under a parent category of the same
 * catalog. A product can be in any number of categories.
 */

export interface Catalog {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  /** Display priority: lower first, then by name (0 when unset). */
  sortOrder?: number;
  /** Seasonal targeting, both optional ('yyyy-MM-dd'): in effect from / until these days. */
  effectiveStartDate?: string | null;
  effectiveEndDate?: string | null;
}

/** Where a catalog stands against its effective dates today. */
export type CatalogSeason = 'always' | 'scheduled' | 'current' | 'ended';

export function catalogSeason(c: Pick<Catalog, 'effectiveStartDate' | 'effectiveEndDate'>, today = new Date()): CatalogSeason {
  if (!c.effectiveStartDate && !c.effectiveEndDate) { return 'always'; }
  const day = today.toISOString().slice(0, 10);
  if (c.effectiveStartDate && day < c.effectiveStartDate) { return 'scheduled'; }
  if (c.effectiveEndDate && day > c.effectiveEndDate) { return 'ended'; }
  return 'current';
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  catalogId: string;
  /** Null for a top-level category of its catalog. */
  parentCategoryId: string | null;
  isActive: boolean;
  /** Display priority among its siblings: lower first, then by name (0 when unset). */
  sortOrder?: number;
}

export interface ProductCategoryLink {
  id: string;
  productId: string;
  categoryId: string;
  /** As the server names the link's category and its catalog. */
  categoryName?: string;
  catalogId?: string;
  catalogName?: string;
}

/** A category with what the UI shows next to it, in tree order. */
export interface CategoryNode extends Category {
  catalogName: string;
  /** 0 for a top-level category. */
  depth: number;
  /** "Hardware › Laptops › Gaming", for pickers where the tree is flattened. */
  path: string;
  /** As the server counts them. */
  productCount: number;
  subCategoryCount: number;
}

export interface CatalogSummary extends Catalog {
  /** As the server counts them. */
  categoryCount: number;
}

/** A category a product is in, for the product's Categories tab. */
export interface ProductCategoryRow {
  linkId: string;
  categoryId: string;
  categoryPath: string;
  catalogId: string;
  catalogName: string;
}
