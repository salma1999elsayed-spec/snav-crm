import { Injectable } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import type { CrmPricebook, CrmPricebookEntry, OpportunityLineItem as CrmLineItem } from '../leads/crm-data.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { PriceBookSwitchPlan, planPriceBookSwitch } from '../shared/line-item-pricing';
import { CatalogService } from '../products/catalog.service';
import { ServerPage } from '../shared/server-paging';
import { PriceBook, PriceBookEntry } from './price-book.models';

/**
 * Price books as the product, quote and opportunity screens speak of them (PriceBook, PriceBookEntry), read from
 * and written to the server through CatalogService when a screen asks. Business rules live here rather than in
 * components, so the screens and the Opportunity integration cannot disagree about them.
 */
@Injectable({ providedIn: 'root' })
export class PriceBookService {

  constructor(private catalog: CatalogService, private dealProducts: OpportunityProductApiService) { }

  // ── translation ────────────────────────────────────────────────────────────

  private toPriceBook(pb: CrmPricebook): PriceBook {
    return {
      id: pb.id,
      name: pb.name,
      description: pb.description,
      isActive: pb.isActive,
      isStandard: pb.isStandard,
    };
  }

  toEntry(e: CrmPricebookEntry, bookName?: string): PriceBookEntry {
    return {
      id: e.id,
      priceBookId: e.pricebookId,
      priceBookName: bookName,
      productId: e.productId,
      productName: e.productName,
      productCode: e.productCode,
      listPrice: e.listPrice,
      useStandardPrice: !!e.useStandardPrice,
      isActive: e.isActive,
    };
  }

  private fromEntry(e: PriceBookEntry): CrmPricebookEntry {
    return {
      id: e.id, pricebookId: e.priceBookId, productId: e.productId, productName: e.productName ?? '',
      productCode: e.productCode ?? '', listPrice: e.listPrice, isActive: e.isActive, useStandardPrice: e.useStandardPrice,
    };
  }

  // ── price books ────────────────────────────────────────────────────────────

  /** Every price book, from the server. */
  list(): Observable<PriceBook[]> {
    return this.catalog.pricebooks().pipe(map(list => list.map(pb => this.toPriceBook(pb))));
  }

  /** Active books only — what the Opportunity "Choose Price Book" dialog offers. */
  listActive(): Observable<PriceBook[]> {
    return this.list().pipe(map(list => list.filter(pb => pb.isActive)));
  }

  // ── entries ────────────────────────────────────────────────────────────────

  /** Every book a given product appears in, named — the Product page's Price Books tab. */
  entriesForProduct(productId: string): Observable<PriceBookEntry[]> {
    return forkJoin([this.catalog.entriesForProduct(productId), this.catalog.pricebooks()]).pipe(
      map(([entries, books]) => entries.map(e => this.toEntry(e, books.find(b => b.id === e.pricebookId)?.name))),
    );
  }

  /**
   * One page of what an opportunity or a quote may sell from a book: active entries whose product is also still
   * active, searched by product name or code. Line items already written against a since-deactivated product keep
   * their prices and totals — this only governs what can be newly added.
   */
  sellableEntriesPage(priceBookId: string, pageIndex: number, pageSize: number, search = ''): Observable<ServerPage<PriceBookEntry>> {
    return this.catalog.sellableEntriesPage(priceBookId, pageIndex, pageSize, search).pipe(
      map(page => ({ items: page.items.map(e => this.toEntry(e)), total: page.total })));
  }

  /** Adds a product to a book on the server; a refusal (already listed, no standard price) carries its reason. */
  addEntry(priceBookId: string, productId: string, listPrice: number): Observable<PriceBookEntry> {
    return this.catalog.addEntry(priceBookId, productId, listPrice).pipe(map(e => this.toEntry(e)));
  }

  /** Saves an entry's list price and active flag. A price typed in a custom book stops it following the standard price. */
  updateEntry(entry: PriceBookEntry, changes: { listPrice: number; isActive: boolean }): Observable<PriceBookEntry> {
    const priceChanged = Number(changes.listPrice) !== Number(entry.listPrice);
    return this.catalog.updateEntry(this.fromEntry(entry), {
      ...changes, ...(priceChanged ? { useStandardPrice: false } : {}),
    }).pipe(map(e => this.toEntry(e, entry.priceBookName)));
  }

  // ── opportunity line items ─────────────────────────────────────────────────

  /**
   * What moving an opportunity to another price book would do to its products, for the
   * confirmation dialog. A product the new book sells stays, at that book's list price with
   * its quantity and discount kept; one it does not sell — or no longer sells — is removed.
   * The deal's products are read from the server, and only they are read from the new book.
   * Nothing is written.
   */
  planOpportunitySwitch(opportunityId: string, toPriceBookId: string): Observable<PriceBookSwitchPlan<CrmLineItem>> {
    return this.dealProducts.list(opportunityId).pipe(
      switchMap(lines => !lines.length
        ? of(planPriceBookSwitch<CrmLineItem>(lines, []))
        : this.catalog.sellableEntriesForProducts(toPriceBookId, lines.map(l => l.productId)).pipe(
          map(entries => planPriceBookSwitch<CrmLineItem>(lines, entries)))),
    );
  }

  /**
   * Moves a deal's products to the new book as planned, on the server: a kept product is sold from the new book's
   * entry (removed and added again, since a line cannot change entry), one the book does not sell is removed. The
   * server re-rolls the deal's amount. The book itself is the deal's own field, saved by the caller with its edit.
   * Emits the deal's products as the server then holds them.
   */
  applyOpportunitySwitch(opportunityId: string, plan: PriceBookSwitchPlan<CrmLineItem>): Observable<CrmLineItem[]> {
    return this.dealProducts.replace(opportunityId, plan.kept);
  }
}
