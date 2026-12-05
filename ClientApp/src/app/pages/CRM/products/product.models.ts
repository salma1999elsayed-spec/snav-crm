/**
 * Product domain models for the Products workflow.
 *
 * The underlying record is CrmProduct (CRM.service.ts), which spells the active flag
 * `active` and carries the standard price as `unitPrice`. ProductService translates, so
 * the UI only ever sees the names below.
 *
 * The records are the CRM server's (Products, PriceBooks, PricebookEntries), read when a screen
 * needs them through CatalogService; nothing is kept on the device.
 */

export interface Product {
  id: string;
  name: string;
  code: string;
  family: string;
  description?: string;
  isActive: boolean;
  /** Price in the Standard Price Book. Undefined when the product has no entry there. */
  standardPrice?: number;
  sku?: string;
}

/**
 * The picklist offered when creating or editing a product.
 *
 * The specification names Hardware / Software / Services / Subscriptions as examples;
 * Training and Support are kept because existing products already use them. Dropping
 * them would leave those records showing a family absent from the list, and silently
 * reassign them on the next save.
 */
export const PRODUCT_FAMILIES = [
  'Hardware',
  'Software',
  'Services',
  'Subscriptions',
  'Training',
  'Support',
] as const;

/** An opportunity that sells this product, for the product's history tab. */
export interface ProductOpportunityUsage {
  opportunityId: string;
  opportunityName: string;
  accountName: string;
  stage: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}
