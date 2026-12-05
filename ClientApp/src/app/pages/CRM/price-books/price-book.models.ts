/**
 * Price Book domain models.
 *
 * These are the shapes the UI and PriceBookService speak. They intentionally use the
 * `priceBookId` spelling from the specification, while the catalogue records behind the
 * service (CrmPricebookEntry, read by CatalogService) use `pricebookId` — PriceBookService
 * translates between the two.
 *
 * The records are the CRM server's (PriceBooks, PricebookEntries), read when a screen needs
 * them; nothing is kept on the device.
 */

export interface PriceBook {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  /** Exactly one record in the system carries this. It cannot be created or deleted. */
  isStandard: boolean;
}

export interface PriceBookEntry {
  id: string;
  priceBookId: string;
  priceBookName?: string;
  productId: string;
  productName?: string;
  productCode?: string;
  /** The price this product carries inside this particular Price Book. */
  listPrice: number;
  /** When true the listPrice is inherited from the Standard Price Book. */
  useStandardPrice: boolean;
  isActive: boolean;
}

export interface OpportunityLineItem {
  id?: string;
  opportunityId: string;
  priceBookEntryId: string;
  productId: string;
  productName: string;
  quantity: number;
  /** Overridable at the deal level; defaults to the entry's listPrice. */
  unitPrice: number;
  /** Percentage, 0–100. */
  discount: number;
  /** quantity × unitPrice × (1 − discount / 100), to the cent. */
  totalPrice: number;
}

/** A product as offered by the product catalogue, for the "Add Products" picker. */
export interface PriceBookProductOption {
  id: string;
  name: string;
  code: string;
  /** Price from the Standard Price Book, or null when the product is not in it. */
  standardPrice: number | null;
}

/** Why a Price Book cannot be deleted, or null when it can. */
export type DeleteBlockReason = string | null;
