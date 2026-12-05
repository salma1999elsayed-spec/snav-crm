import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, concat, forkJoin, map, of, switchMap, toArray } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';
import type { OpportunityLineItem } from '../leads/crm-data.service';
import { CatalogService, idGroups, pageFor } from '../products/catalog.service';
import { WantedLine, planLineWrites } from '../shared/line-item-pricing';
import { CrmPageApi, ServerPage } from '../shared/server-paging';
import { postGetAll } from '../api/crm-get-all';

/** A product to put on a deal: the entry it is sold from, and its figures. Its names are shown until the server's are read. */
export interface DealLineInput extends WantedLine {
  productId?: string;
  productName?: string;
  productCode?: string;
  description?: string;
}

/** A server id (a Guid that is not the empty one). */
function isRealId(id: unknown): id is string {
  return typeof id === 'string' && GUID_PATTERN.test(id) && /[1-9a-f]/i.test(id.replace(/-/g, ''));
}

type EntryNames = Map<string, { productId: string; productName?: string; productCode?: string }>;

/** An OpportunityProductResponse as the deal pages read it, its product taken from its entry where the server sends none. */
export function dealLineFromServer(s: any, entries: EntryNames, known?: Partial<DealLineInput>): OpportunityLineItem {
  const entry = entries.get(s?.pricebookEntryId);
  return {
    id: String(s?.id ?? ''),
    opportunityId: s?.opportunityId || '',
    pricebookEntryId: s?.pricebookEntryId || '',
    productId: entry?.productId || known?.productId || '',
    productName: s?.productName || entry?.productName || known?.productName || '',
    productCode: s?.productCode || entry?.productCode || known?.productCode || '',
    productFamily: s?.productFamily || '',
    quantity: Number(s?.quantity) || 0,
    unitPrice: Number(s?.unitPrice) || 0,
    discount: Number(s?.discount) || 0,
    totalPrice: Number(s?.totalPrice) || 0,
    description: s?.description ?? known?.description ?? '',
  };
}

/**
 * An opportunity's products on the CRM server (CRMOpportunityProducts), read when a deal opens and written to it
 * directly. The server works out each line's total and rolls the deal's Amount up from them on every write, and raises
 * a discount approval for a discount above the threshold; nothing is kept on the device.
 */
@Injectable({ providedIn: 'root' })
export class OpportunityProductApiService {

  constructor(private http: HttpClient, private catalog: CatalogService, private pageApi: CrmPageApi) { }

  /** One deal's products (OpportunityProducts/GetAll { opportunityId }), not every deal's. */
  list(opportunityId: string): Observable<OpportunityLineItem[]> {
    if (!isRealId(opportunityId)) { return of([]); }
    return postGetAll(this.http, 'OpportunityProducts', { opportunityId }).pipe(
      map(body => unwrapItems<any>(body)),
      switchMap(rows => this.named(rows)),
    );
  }

  /**
   * Deal lines that sell any of these entries (a product's, in every book it is in): one page of them, and how many
   * there are. A page of OpportunityProducts with a PricebookEntryId `in` filter per group of entries.
   */
  forEntries(entryIds: (string | null | undefined)[], pageSize = 200): Observable<ServerPage<OpportunityLineItem>> {
    const groups = idGroups(entryIds.filter(isRealId));
    if (!groups.length) { return of({ items: [], total: 0 }); }
    return forkJoin(groups.map(group => this.pageApi.page('OpportunityProducts', 1, Math.max(pageFor(group), pageSize),
      { filters: { PricebookEntryId: { value: group.join(','), op: 'in' } } }))).pipe(
      switchMap(pages => this.named(pages.flatMap(p => p.items)).pipe(
        map(items => ({ items, total: pages.reduce((sum, p) => sum + p.total, 0) })))),
    );
  }

  add(opportunityId: string, line: DealLineInput): Observable<OpportunityLineItem> {
    return this.http.post<unknown>(getUrl('OpportunityProducts'), {
      opportunityId, pricebookEntryId: line.pricebookEntryId,
      quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
      description: line.description || '',
    }).pipe(map(body => dealLineFromServer(savedRow(unwrapEnvelope<any>(body)), new Map(), line)));
  }

  update(line: Pick<OpportunityLineItem, 'id' | 'quantity' | 'unitPrice' | 'discount' | 'description'> & Partial<OpportunityLineItem>): Observable<OpportunityLineItem> {
    return this.http.put<unknown>(getUrl('OpportunityProducts'), {
      id: line.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
      description: line.description || '',
    }).pipe(map(body => dealLineFromServer(unwrapEnvelope<any>(body) ?? line, new Map(), line)));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('OpportunityProducts') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }

  /**
   * Makes a deal's products the wanted lines with the fewest writes (planLineWrites): a product already on the deal
   * is updated in place, keeping its id and description, a new one is added and one no longer wanted is removed. The
   * writes go one at a time, since each re-rolls the deal's amount on the server. Emits the deal's products as the
   * server then holds them.
   */
  replace(opportunityId: string, wanted: DealLineInput[]): Observable<OpportunityLineItem[]> {
    return this.list(opportunityId).pipe(switchMap(current => {
      const plan = planLineWrites(current, wanted);
      const writes: Observable<unknown>[] = [
        ...plan.update.map(({ current: c, wanted: w }) => this.update({ ...c, quantity: w.quantity, unitPrice: w.unitPrice, discount: w.discount ?? 0 })),
        ...plan.add.map(w => this.add(opportunityId, w)),
        ...plan.remove.map(c => this.remove(c.id)),
      ];
      if (!writes.length) { return of(current); }
      return concat(...writes).pipe(toArray(), switchMap(() => this.list(opportunityId)));
    }));
  }

  /**
   * Server rows with their products from their entries (read by id once, then kept in memory): the server names a
   * line's product only through its entry, and the price book switch matches lines by product.
   */
  private named(rows: any[]): Observable<OpportunityLineItem[]> {
    const entryIds = rows.map(r => r?.pricebookEntryId).filter(isRealId);
    return (entryIds.length ? this.catalog.entryLookup(entryIds) : of(new Map()))
      .pipe(map(entries => rows.map(r => dealLineFromServer(r, entries))));
  }
}

function savedRow(row: any): any {
  if (!isRealId(row?.id)) { throw new Error('The server answered without the new product line.'); }
  return row;
}
