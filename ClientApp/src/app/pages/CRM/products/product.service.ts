import { Injectable } from '@angular/core';
import { Observable, map, of, switchMap, throwError } from 'rxjs';
import type { CrmPricebookEntry, CrmProduct } from '../leads/crm-data.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { CrmPageApi } from '../shared/server-paging';
import { Product, ProductOpportunityUsage } from './product.models';
import { ProductCatalogApiService } from './product-catalog-api.service';
import { CatalogService } from './catalog.service';

/** Add Standard Price: the price in the chosen book; standardPrice only when that book is in another currency. */
export interface AddStandardPriceRequest {
  productId: string;
  pricebookId: string;
  standardBookId: string;
  price: number;
  standardPrice?: number | null;
}

export interface AddStandardPriceResult {
  /** The product's price in the Standard Price Book now. */
  standardPrice: number;
  entries: CrmPricebookEntry[];
}

/** What a new product saved: its id, and whether its Standard Price Book entry was made (and why not). */
export interface ProductCreateResult {
  id: string;
  standardEntryCreated: boolean;
  /** Why the standard price was not saved although the product was; '' otherwise. */
  standardPriceError: string;
}

/**
 * What the product screens talk to for products. Every read and write goes to the server (CatalogService) when
 * the screen asks; nothing is kept here. A refusal comes back as the error, with the server's reason.
 */
@Injectable({ providedIn: 'root' })
export class ProductService {

  constructor(
    // The deals selling a product, read from the server when its screens ask.
    private dealProducts: OpportunityProductApiService,
    private pageApi: CrmPageApi,
    private catalog: CatalogService,
    private catalogApi: ProductCatalogApiService,
  ) { }

  /** The screens' Product, with its price in the Standard Price Book when given. */
  toProduct(p: CrmProduct, standardPrice?: number): Product {
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      family: p.family,
      description: p.description,
      isActive: p.active,
      standardPrice,
      sku: p.sku,
    };
  }

  /** True when another product already uses this code, which must stay unique (asked of the server). */
  isCodeTaken(code: string, exceptId?: string): Observable<boolean> {
    return this.catalog.isCodeTaken(code, exceptId);
  }

  /**
   * Creates the product on the server and, when a standard price is given, its Standard Price Book entry: a product
   * without one is unsellable, so leaving that to a second manual step is how products end up invisible to every
   * opportunity.
   */
  create(input: {
    name: string; code: string; family: string; sku?: string;
    description?: string; isActive: boolean; standardPrice?: number | null;
  }): Observable<ProductCreateResult> {
    return this.catalog.createProduct({
      name: input.name.trim(),
      code: input.code.trim(),
      // SKU is its own field; left blank it falls back to the code.
      sku: (input.sku || '').trim() || input.code.trim(),
      description: (input.description || '').trim(),
      family: input.family,
      active: input.isActive,
    }, input.standardPrice).pipe(map(created => ({
      id: created.product.id,
      standardEntryCreated: !!created.standardEntry,
      standardPriceError: created.standardPriceError,
    })));
  }

  /**
   * Saves the product on the server, then keeps its Standard Price Book entry in step with the price shown on it
   * (creating the entry when the product never had one).
   */
  update(product: Product): Observable<void> {
    return this.catalog.updateProduct({
      id: product.id,
      name: product.name.trim(),
      code: product.code.trim(),
      sku: (product.sku || '').trim() || product.code.trim(),
      family: product.family,
      description: (product.description || '').trim(),
      active: product.isActive,
    }).pipe(switchMap(() => product.standardPrice == null ? of(void 0) : this.saveStandardPrice(product.id, Number(product.standardPrice))));
  }

  private saveStandardPrice(productId: string, price: number): Observable<void> {
    return this.catalog.standardPricebook().pipe(
      switchMap(standard => !standard ? of(void 0) : this.catalog.entriesPage(standard.id, 1, 6,
        { filters: { ProductId: productId } }).pipe(
        switchMap(page => {
          const entry = page.items[0];
          if (entry) { return entry.listPrice === price ? of(entry) : this.catalog.updateEntry(entry, { listPrice: price }); }
          return this.catalog.addEntry(standard.id, productId, price);
        }),
        map(() => undefined))),
    );
  }

  /**
   * Flips the active flag on the server. Deactivating hides the product from every "Add Products" picker but
   * deliberately leaves price book entries and opportunity line items alone: deals already sold on it must keep
   * their prices and totals.
   */
  setActive(id: string, isActive: boolean): Observable<void> {
    return this.catalog.setProductActive(id, isActive).pipe(map(() => undefined));
  }

  /**
   * Add Standard Price, on the server: the product's Standard Price Book entry and, when another book is chosen, its
   * entry there too (a custom book takes a product only once it has a standard price). An entry the product already
   * has in a book is updated and made active again. Errors carry the server's reason.
   */
  addStandardPrice(req: AddStandardPriceRequest): Observable<AddStandardPriceResult> {
    const price = Number(req.price);
    const standardPrice = req.pricebookId === req.standardBookId ? price : Number(req.standardPrice ?? price);
    if (!(price >= 0) || !(standardPrice >= 0)) { return throwError(() => new Error('Enter a price of 0 or more.')); }
    const blank = (pricebookId: string): CrmPricebookEntry => ({
      id: '', pricebookId, productId: req.productId, productName: '', productCode: '', listPrice: 0, isActive: true, useStandardPrice: false,
    });
    const save = (current: CrmPricebookEntry | undefined, pricebookId: string, listPrice: number, useStandardPrice: boolean) => {
      const entry = { ...(current ?? blank(pricebookId)), listPrice, isActive: true, useStandardPrice };
      return current?.id ? this.catalogApi.updateEntry(entry, useStandardPrice) : this.catalogApi.createEntry(entry, useStandardPrice);
    };
    return this.catalogApi.entries({ productId: req.productId }).pipe(
      switchMap(existing => {
        const inBook = (bookId: string) => existing.find(e => e.pricebookId === bookId);
        return save(inBook(req.standardBookId), req.standardBookId, standardPrice, false).pipe(
          switchMap(standard => req.pricebookId === req.standardBookId
            ? of([standard])
            // Same currency as the Standard book: the entry follows the standard price, as one price was given.
            : save(inBook(req.pricebookId), req.pricebookId, price, req.standardPrice == null).pipe(map(custom => [standard, custom]))),
        );
      }),
      map(entries => ({ standardPrice, entries })),
    );
  }

  /** Deletes a product on the server (it refuses one in a price book), with the server's reason when refused. */
  delete(id: string): Observable<void> {
    return this.catalog.deleteProduct(id);
  }

  /**
   * What deactivating this product would leave in place, so the UI can say so: its price book entries, and how many
   * deal lines sell it (the server counts the OpportunityProducts of those entries).
   */
  getDeactivationImpact(id: string): Observable<{ priceBooks: number; openLineItems: number }> {
    return this.catalog.entriesForProduct(id).pipe(
      switchMap(entries => this.dealProducts.forEntries(entries.map(e => e.id), 6).pipe(
        map(page => ({ priceBooks: entries.length, openLineItems: page.total })))),
    );
  }

  /**
   * Opportunities selling this product — the product's history tab. The deal lines of its entries (a page of
   * OpportunityProducts by PricebookEntryId), then those deals by id for their names, accounts and stages.
   */
  opportunitiesUsing(productId: string): Observable<ProductOpportunityUsage[]> {
    return this.catalog.entriesForProduct(productId).pipe(
      switchMap(entries => this.dealProducts.forEntries(entries.map(e => e.id))),
      switchMap(page => {
        const ids = [...new Set(page.items.map(i => i.opportunityId).filter(Boolean))];
        if (!ids.length) { return of([] as ProductOpportunityUsage[]); }
        return this.pageApi.page('Opportunitys', 1, Math.max(ids.length, 6), { filters: { Id: { value: ids.join(','), op: 'in' } } }).pipe(
          map(deals => {
            const byId = new Map(deals.items.map((d: any) => [d.id, d]));
            return page.items.map(i => {
              const deal: any = byId.get(i.opportunityId);
              return {
                opportunityId: i.opportunityId,
                opportunityName: deal?.description || deal?.name || 'Unknown opportunity',
                accountName: deal?.$names?.account || deal?.account || '—',
                stage: deal?.opportunityStage || deal?.$names?.opportunityStage || '—',
                quantity: i.quantity,
                unitPrice: i.unitPrice,
                totalPrice: i.totalPrice,
              };
            });
          }));
      }),
    );
  }
}
