import { Observable } from 'rxjs';
import { CatalogStub, catalogStub } from '../products/catalog.testing';
import { SalesServerStub } from '../quotes/sales-server.testing';
import { PriceBookService } from './price-book.service';

/** The stubs answer at once, so each call has settled when subscribe returns. */
function settle<T>(source: Observable<T>): T {
  let value!: T;
  source.subscribe(v => { value = v; }).unsubscribe();
  return value;
}

const OPP = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

describe('PriceBookService', () => {
  let catalog: CatalogStub;
  let server: SalesServerStub;
  let service: PriceBookService;

  beforeEach(() => {
    const stub = catalogStub();
    catalog = stub;
    server = new SalesServerStub(stub);
    server.deal(OPP, { name: 'Deal', priceBookId: 'pb-standard' });
    service = new PriceBookService(stub, server.dealProductApi);
  });

  /** The deal on the Standard Price Book: 2 Enterprise licences at 10% off, 3 basic trainings and a support contract — 104,000. */
  function sellOnStandard(): void {
    server.seedDealLine(OPP, 'pbe-1', 2, 50000, 10);
    server.seedDealLine(OPP, 'pbe-4', 3, 2000);
    server.seedDealLine(OPP, 'pbe-6', 1, 8000);
  }

  const lines = () => server.dealLines.filter(l => l.opportunityId === OPP)
    .map(i => [i.productId, i.pricebookEntryId, i.quantity, i.unitPrice, i.discount, i.totalPrice]);

  describe('switching an opportunity price book', () => {
    it("plans the switch from the new book's prices of the deal's own products (read from the server), writing nothing", () => {
      sellOnStandard();
      const before = lines();
      const read = spyOn(catalog, 'sellableEntriesForProducts').and.callThrough();

      const plan = settle(service.planOpportunitySwitch(OPP, 'pb-egypt-2025'));

      expect(read).toHaveBeenCalledOnceWith('pb-egypt-2025', ['prod-1', 'prod-4', 'prod-6']);
      expect(plan.kept.map(i => [i.productId, i.pricebookEntryId, i.quantity, i.unitPrice, i.discount, i.totalPrice])).toEqual([
        ['prod-1', 'pbe-7', 2, 800000, 10, 1440000],
        ['prod-4', 'pbe-10', 3, 35000, 0, 105000],
      ]);
      expect(plan.removed.map(r => r.productName)).toEqual(['Annual Support Contract']);
      expect([plan.amountBefore, plan.amountAfter]).toEqual([104000, 1545000]);
      expect(lines()).toEqual(before);
      expect(server.writes).toEqual([]);
    });

    it('asks the catalogue for nothing when the deal has no products', () => {
      const read = spyOn(catalog, 'sellableEntriesForProducts').and.callThrough();
      const plan = settle(service.planOpportunitySwitch(OPP, 'pb-egypt-2025'));
      expect(read).not.toHaveBeenCalled();
      expect(plan.kept).toEqual([]);
    });

    it('moves Standard to Custom on the server: re-prices what the book sells, removes the rest, and the server rolls the amount up', () => {
      sellOnStandard();
      const plan = settle(service.planOpportunitySwitch(OPP, 'pb-egypt-2025'));

      const moved = settle(service.applyOpportunitySwitch(OPP, plan));

      expect(lines()).toEqual([
        ['prod-1', 'pbe-7', 2, 800000, 10, 1440000],
        ['prod-4', 'pbe-10', 3, 35000, 0, 105000],
      ]);
      expect(moved.length).toBe(2);
      expect(server.deals.get(OPP)!.amount).toBe(1545000);
    });

    it('moves a Custom book back to Standard at the Standard prices', () => {
      sellOnStandard();
      settle(service.applyOpportunitySwitch(OPP, settle(service.planOpportunitySwitch(OPP, 'pb-gulf-premium'))));
      expect(lines()).toEqual([['prod-1', 'pbe-12', 2, 65000, 10, 117000]]);

      settle(service.applyOpportunitySwitch(OPP, settle(service.planOpportunitySwitch(OPP, 'pb-standard'))));

      expect(lines()).toEqual([['prod-1', 'pbe-1', 2, 50000, 10, 90000]]);
      expect(server.deals.get(OPP)!.amount).toBe(90000);
    });

    it('treats an inactive entry, or an inactive product, in the new book as not sold', () => {
      sellOnStandard();
      catalog.data.entries = catalog.data.entries.map(e => e.id === 'pbe-10' ? { ...e, isActive: false } : e);
      catalog.data.products = catalog.data.products.map(p => p.id === 'prod-1' ? { ...p, active: false } : p);

      const plan = settle(service.planOpportunitySwitch(OPP, 'pb-egypt-2025'));
      settle(service.applyOpportunitySwitch(OPP, plan));

      expect(plan.kept).toEqual([]);
      expect(plan.removed.length).toBe(3);
      expect(lines()).toEqual([]);
    });
  });

  it('names each book a product is in', () => {
    expect(settle(service.entriesForProduct('prod-6')).map(e => [e.priceBookId, e.priceBookName, e.listPrice]))
      .toEqual([['pb-standard', 'Standard Price Book', 8000]]);
  });

  it('stops an entry following the standard price once a price is typed for it', () => {
    const gulf = catalog.data.entries.find(e => e.id === 'pbe-12')!;
    catalog.data.entries = catalog.data.entries.map(e => e.id === gulf.id ? { ...e, useStandardPrice: true, listPrice: 50000 } : e);
    const saved = settle(service.updateEntry(service.toEntry({ ...gulf, useStandardPrice: true, listPrice: 50000 }), { listPrice: 61000, isActive: true }));
    expect([saved.listPrice, saved.useStandardPrice]).toEqual([61000, false]);
  });
});
