import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { CatalogService } from '../products/catalog.service';
import { quoteNumberOf } from '../quotes/quote-api.service';
import { CrmPageApi, ServerPage } from '../shared/server-paging';
import { ORDER_STATUSES, Order, OrderItem, OrderStatus } from './order.models';
import { postGetAll } from '../api/crm-get-all';

/** What a new order is made of; the server gives it its id. With a quote, the server copies the quote's lines into it. */
export interface NewServerOrder {
  orderNumber: string;
  accountId: string;
  opportunityId: string | null;
  quoteId: string | null;
  contractId: string | null;
  status: OrderStatus;
  /** ISO. */
  orderDate: string | null;
}

/**
 * What an order update sends (UpdateOrderRequest). The server sets the order date to what is sent, so the date it
 * holds goes back each time. `contractId`: left out keeps the contract, '' takes the order off it.
 */
export interface ServerOrderUpdate {
  id: string;
  status: OrderStatus;
  orderDate: string | null;
  contractId?: string;
}

/** A line to put on a Draft order. */
export interface NewServerOrderLine {
  orderId: string;
  pricebookEntryId: string;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export type ServerOrderLineUpdate = Pick<NewServerOrderLine, 'quantity' | 'unitPrice' | 'discount'> & { id: string };

/** How many of a deal's orders are read to find its open one: a deal has a handful at most. */
const DEAL_ORDERS_PAGE = 100;

/** A server id (a Guid that is not the empty one). */
export function isRealId(id: unknown): id is string {
  return typeof id === 'string' && GUID_PATTERN.test(id) && /[1-9a-f]/i.test(id.replace(/-/g, ''));
}

/**
 * A new order's number. The server does not number orders (it keeps what it is sent), so an order made here is
 * ORD- and the first 8 characters of a random id, which no other device can hand out too (the device counter that
 * gave ORD-1001, ORD-1002… is gone).
 */
export function newOrderNumber(): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
  return `ORD-${random.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** An OrderResponse as the screens read it. A list row and a by-id read name the account, opportunity and quote. */
export function orderFromServer(s: any): Order {
  const quoteId = isRealId(s?.quoteId) ? s.quoteId : null;
  const status = (ORDER_STATUSES as readonly string[]).includes(s?.status) ? s.status as OrderStatus : 'Draft';
  const orderDate = serverTimestamp(s?.orderDate) ?? null;
  return {
    id: String(s?.id ?? ''),
    orderNumber: s?.orderNumber || '',
    opportunityId: isRealId(s?.opportunityId) ? s.opportunityId : '',
    opportunityName: s?.opportunityName || '',
    accountId: isRealId(s?.accountId) ? s.accountId : '',
    accountName: s?.accountName || '',
    quoteId,
    // A CRM quote is named from its id (quoteNumberOf), as the quote screens name it.
    quoteNumber: s?.quoteNumber || (quoteId ? quoteNumberOf(quoteId) : null),
    contractId: isRealId(s?.contractId) ? s.contractId : null,
    priceBookId: isRealId(s?.priceBookId) ? s.priceBookId : '',
    currency: s?.currencyCode || 'USD',
    status,
    totalAmount: Number(s?.totalAmount) || 0,
    items: [],
    orderDate,
    createdDate: serverTimestamp(s?.createdAt) ?? orderDate ?? '',
    invoiced: !!s?.invoiced,
  };
}

/** An OrderLineItemResponse, its product taken from its price book entry where the server names none. */
export function orderLineFromServer(s: any, entries: Map<string, { productId: string; productName?: string; productCode?: string }>, orderId = ''): OrderItem {
  const entryId = isRealId(s?.pricebookEntryId) ? s.pricebookEntryId : '';
  const entry = entries.get(entryId);
  return {
    id: String(s?.id ?? ''),
    orderId: s?.orderId || orderId,
    productId: entry?.productId ?? '',
    productName: s?.productName || entry?.productName || '',
    productCode: s?.productCode || entry?.productCode || '',
    priceBookEntryId: entryId,
    quantity: Number(s?.quantity) || 0,
    unitPrice: Number(s?.unitPrice) || 0,
    discount: Number(s?.discount) || 0,
    totalPrice: Number(s?.totalPrice) || 0,
  };
}

/**
 * Orders and their lines on the CRM server (CRMOrders, CRMOrderLineItems), read when a screen needs them and written
 * to it directly. Nothing is kept on the device. A failed call errors with the server's reason (catalogErrorText
 * reads it), so the screen says why instead of showing an old copy.
 */
@Injectable({ providedIn: 'root' })
export class OrderApiService {

  constructor(private http: HttpClient, private pageApi: CrmPageApi, private catalog: CatalogService) { }

  /**
   * An order by id. A CRM order is read as one row of Orders/page, which names its account, opportunity and quote and
   * says whether it is invoiced (GET by id names only the account). Null when the server has none.
   */
  get(id: string): Observable<Order | null> {
    if (!isRealId(id)) { return of(null); }
    return this.pageApi.page('Orders', 1, 6, { filters: { Id: { value: id, op: 'in' } } }, { strict: true }).pipe(
      switchMap(page => {
        const row = page.items.find((o: any) => o?.id === id);
        return of(row ? orderFromServer(row) : null);
      }),
    );
  }

  /**
   * An order's lines (OrderLineItems/GetAll { orderId }). A line names its
   * product only through its price book entry, which is read by id (CatalogService.entryLookup, kept in memory).
   */
  lines(orderId: string): Observable<OrderItem[]> {
    if (!isRealId(orderId)) { return of([]); }
    return postGetAll(this.http, 'OrderLineItems', { orderId }).pipe(
      map(body => unwrapItems<any>(body)),
      switchMap(rows => {
        const entryIds = rows.map(r => r?.pricebookEntryId).filter(isRealId);
        return (entryIds.length ? this.catalog.entryLookup(entryIds) : of(new Map()))
          .pipe(map(entries => rows.map(r => orderLineFromServer(r, entries, orderId))));
      }),
    );
  }

  /**
   * A deal's orders, newest first: a page of Orders by OpportunityId (Orders/GetAll takes an account only, so it
   * would list every order of the tenant).
   */
  forOpportunity(opportunityId: string): Observable<Order[]> {
    if (!isRealId(opportunityId)) { return of([]); }
    return this.pageApi.page('Orders', 1, DEAL_ORDERS_PAGE, { filters: { OpportunityId: opportunityId } })
      .pipe(map(page => page.items.map(orderFromServer)));
  }

  /**
   * The first page of an account's orders (newest first) and how many it has.
   */
  forAccount(accountId: string, pageSize = 6): Observable<ServerPage<Order>> {
    if (!isRealId(accountId)) { return of({ items: [], total: 0 }); }
    return this.pageApi.page('Orders', 1, pageSize, { filters: { AccountId: accountId } })
      .pipe(map(page => ({ items: page.items.map(orderFromServer), total: page.total })));
  }

  create(order: NewServerOrder): Observable<Order> {
    return this.http.post<unknown>(getUrl('Orders'), {
      orderNumber: order.orderNumber,
      accountId: order.accountId,
      // Optional references go as "": the server reads "" as none.
      opportunityId: order.opportunityId || '',
      contractId: order.contractId || '',
      quoteId: order.quoteId || '',
      status: order.status,
      orderDate: order.orderDate,
    }).pipe(map(body => orderFromServer(saved(unwrapEnvelope<any>(body), 'order'))));
  }

  /** Status, order date and (when given) contract. The answer carries no names: the caller keeps the ones it shows. */
  update(change: ServerOrderUpdate): Observable<Order> {
    return this.http.put<unknown>(getUrl('Orders'), {
      id: change.id, status: change.status, orderDate: change.orderDate,
      ...(change.contractId !== undefined ? { contractId: change.contractId } : {}),
    }).pipe(map(body => orderFromServer(saved(unwrapEnvelope<any>(body) ?? { id: change.id, status: change.status }, 'order'))));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Orders') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }

  /** A line on a Draft order (the server refuses one on any other); it re-totals the order. */
  addLine(line: NewServerOrderLine): Observable<OrderItem> {
    return this.http.post<unknown>(getUrl('OrderLineItems'), {
      orderId: line.orderId, pricebookEntryId: line.pricebookEntryId,
      quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
    }).pipe(map(body => orderLineFromServer(saved(unwrapEnvelope<any>(body), 'order line'), new Map(), line.orderId)));
  }

  updateLine(line: ServerOrderLineUpdate): Observable<OrderItem> {
    return this.http.put<unknown>(getUrl('OrderLineItems'), {
      id: line.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), discount: Number(line.discount) || 0,
    }).pipe(map(body => orderLineFromServer(unwrapEnvelope<any>(body) ?? line, new Map())));
  }

  removeLine(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('OrderLineItems') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }
}

/** A created or saved row, which must carry the server's id. */
function saved(row: any, what: string): any {
  if (!isRealId(row?.id)) { throw new Error(`The server answered without the ${what}.`); }
  return row;
}
