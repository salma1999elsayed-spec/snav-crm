/**
 * Where the Products pages live: inside the CRM tab bar (LeadsModule), the one CRM area the shell
 * mounts for them. /crm/products is not a shell route (its ProductsModule is exposed but not
 * mounted), so every link goes here; the old /crm/leads/product-leads redirects to it.
 */
export const PRODUCTS_URL = '/crm/leads/products';

/** A product's page. */
export function productLink(id: string): string[] {
  return [PRODUCTS_URL, id];
}

export const PRODUCT_CATEGORIES_URL = `${PRODUCTS_URL}/categories`;
