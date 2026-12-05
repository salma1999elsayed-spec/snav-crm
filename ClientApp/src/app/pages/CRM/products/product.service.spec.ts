import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ProductService } from './product.service';
import { ProductCatalogApiService, entryFromServer } from './product-catalog-api.service';
import { CrmPricebookEntry } from '../leads/crm-data.service';
import { OpportunityProductApiService } from '../opportunities/opportunity-product-api.service';
import { SalesServerStub } from '../quotes/sales-server.testing';
import { CrmPageApi } from '../shared/server-paging';
import { CatalogStub, provideCatalogStub } from './catalog.testing';

describe('ProductService.addStandardPrice', () => {
  const PRODUCT = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const STD = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
  const CUSTOM = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2';
  /** The product's entries on the server before the save. */
  let existing: any[];
  let calls: string[];
  let catalogApi: jasmine.SpyObj<ProductCatalogApiService>;
  let service: ProductService;

  const answer = (e: CrmPricebookEntry, id: string) => of({ ...e, id });

  beforeEach(() => {
    existing = [];
    calls = [];
    catalogApi = jasmine.createSpyObj<ProductCatalogApiService>('ProductCatalogApiService', ['createEntry', 'updateEntry', 'entries']);
    catalogApi.entries.and.callFake(() => of(existing.map(entryFromServer)));
    catalogApi.createEntry.and.callFake((e, useStandard) => { calls.push(`create ${e.pricebookId} ${e.listPrice} ${useStandard}`); return answer(e, 'new-' + e.pricebookId); });
    catalogApi.updateEntry.and.callFake((e, useStandard) => { calls.push(`update ${e.id} ${e.listPrice} ${useStandard}`); return answer(e, e.id); });
    TestBed.configureTestingModule({
      providers: [
        { provide: OpportunityProductApiService, useValue: new SalesServerStub().dealProductApi },
        { provide: CrmPageApi, useValue: {} },
        provideCatalogStub(),
        { provide: ProductCatalogApiService, useValue: catalogApi },
      ],
    });
    service = TestBed.inject(ProductService);
  });

  it('creates the Standard Price Book entry on the server, and answers with what it saved', () => {
    let result: any;
    service.addStandardPrice({ productId: PRODUCT, pricebookId: STD, standardBookId: STD, price: 150 }).subscribe(r => result = r);
    expect(calls).toEqual([`create ${STD} 150 false`]);
    expect(result.standardPrice).toBe(150);
    expect(result.entries).toEqual([jasmine.objectContaining({ id: 'new-' + STD, listPrice: 150 })]);
  });

  it('for another book: the standard entry first, then that book\'s entry following it', () => {
    service.addStandardPrice({ productId: PRODUCT, pricebookId: CUSTOM, standardBookId: STD, price: 80 }).subscribe();
    expect(calls).toEqual([`create ${STD} 80 false`, `create ${CUSTOM} 80 true`]);
  });

  it('a book in another currency keeps its own list price; the standard price is the one given for it', () => {
    let result: any;
    service.addStandardPrice({ productId: PRODUCT, pricebookId: CUSTOM, standardBookId: STD, price: 300, standardPrice: 80 })
      .subscribe(r => result = r);
    expect(calls).toEqual([`create ${STD} 80 false`, `create ${CUSTOM} 300 false`]);
    expect(result.standardPrice).toBe(80);
  });

  it('updates and reactivates an entry the product already has, rather than adding a second one', () => {
    existing = [{ id: 'old-std', priceBookId: STD, productId: PRODUCT, listPrice: 1, isActive: false }];
    service.addStandardPrice({ productId: PRODUCT, pricebookId: STD, standardBookId: STD, price: 20 }).subscribe();
    expect(calls).toEqual(['update old-std 20 false']);
    expect(catalogApi.updateEntry.calls.mostRecent().args[0].isActive).toBeTrue();
  });

  it("passes the server's refusal on", () => {
    catalogApi.createEntry.and.returnValue(throwError(() => new Error('No.')));
    let failed: any;
    service.addStandardPrice({ productId: PRODUCT, pricebookId: STD, standardBookId: STD, price: 20 }).subscribe({ error: e => failed = e });
    expect(failed?.message).toBe('No.');
  });

  it('refuses a negative price before asking the server', () => {
    let failed = false;
    service.addStandardPrice({ productId: PRODUCT, pricebookId: STD, standardBookId: STD, price: -1 }).subscribe({ error: () => failed = true });
    expect(failed).toBeTrue();
    expect(calls).toEqual([]);
  });
});

describe('ProductService on the server', () => {
  let catalog: CatalogStub;
  let server: SalesServerStub;
  let service: ProductService;
  /** The deals the server lists, by id, for the product's Opportunities tab. */
  let deals: any[];

  beforeEach(() => {
    catalog = new CatalogStub();
    server = new SalesServerStub(catalog);
    deals = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: OpportunityProductApiService, useValue: server.dealProductApi },
        {
          provide: CrmPageApi, useValue: {
            page: (entity: string, _i: number, _s: number, query: any) => {
              const ids = String(query?.filters?.Id?.value ?? '').split(',');
              return of({ items: entity === 'Opportunitys' ? deals.filter(d => ids.includes(d.id)) : [], total: 0 });
            },
          },
        },
        { provide: ProductCatalogApiService, useValue: {} },
        provideCatalogStub(catalog),
      ],
    });
    service = TestBed.inject(ProductService);
  });

  it('creates a product with its Standard Price Book entry', () => {
    let result: any;
    service.create({ name: ' Router ', code: 'RT-1', family: 'Hardware', isActive: true, standardPrice: 75 }).subscribe(r => result = r);
    const made = catalog.data.products.find(p => p.code === 'RT-1')!;
    expect(made.name).toBe('Router');
    expect(made.sku).toBe('RT-1');
    expect(result).toEqual({ id: made.id, standardEntryCreated: true, standardPriceError: '' });
    expect(catalog.data.entries.find(e => e.productId === made.id)).toEqual(jasmine.objectContaining({ pricebookId: 'pb-standard', listPrice: 75 }));
  });

  it('saves a product and moves its standard price, the books following it with it', () => {
    catalog.updateEntry(catalog.data.entries.find(e => e.id === 'pbe-12')!, { useStandardPrice: true }).subscribe();
    service.update({ id: 'prod-1', name: 'CRM Enterprise', code: 'CRM-ENT-001', family: 'Software', isActive: true, standardPrice: 52000 }).subscribe();
    expect(catalog.data.products.find(p => p.id === 'prod-1')!.name).toBe('CRM Enterprise');
    expect(catalog.data.entries.find(e => e.id === 'pbe-1')!.listPrice).toBe(52000);
    expect(catalog.data.entries.find(e => e.id === 'pbe-12')!.listPrice).toBe(52000);
  });

  it('counts what deactivating would leave in place: its price books and the deal lines selling it, on the server', () => {
    server.seedDealLine('deal-a', 'pbe-1', 1);
    server.seedDealLine('deal-b', 'pbe-7', 2);
    server.seedDealLine('deal-b', 'pbe-2', 2);
    let impact: any;
    service.getDeactivationImpact('prod-1').subscribe(i => impact = i);
    expect(impact).toEqual({ priceBooks: 4, openLineItems: 2 });
  });

  it("lists the deals selling the product, named as the server names them", () => {
    server.seedDealLine('deal-a', 'pbe-1', 2, 50000, 10);
    deals = [{ id: 'deal-a', description: 'Veynor Renewal', account: 'Veynor', opportunityStage: 'Negotiate' }];
    let usage: any[] = [];
    service.opportunitiesUsing('prod-1').subscribe(u => usage = u);
    expect(usage).toEqual([{
      opportunityId: 'deal-a', opportunityName: 'Veynor Renewal', accountName: 'Veynor', stage: 'Negotiate',
      quantity: 2, unitPrice: 50000, totalPrice: 90000,
    }]);
  });
});
