import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Subject, of, throwError } from 'rxjs';

import { ProductListComponent } from './product-list.component';
import { ProductService } from '../product.service';
import { CategoryService } from '../categories/category.service';
import { CrmPageApi, ServerPageQuery } from '../../shared/server-paging';

describe('ProductListComponent', () => {
  let component: ProductListComponent;
  let fixture: ComponentFixture<ProductListComponent>;
  let lastProductQuery: ServerPageQuery | undefined;
  const rows = [
    { id: 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1', name: 'Laptop', code: 'LT-1', isActive: true },
    { id: 'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', name: 'Mouse', code: 'MS-1', isActive: true },
  ];
  /** The tenant's active price books, as the server sends them. */
  const STD = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
  const WHOLESALE = 'c2c2c2c2-c2c2-42c2-82c2-c2c2c2c2c2c2';
  const RIYAL = 'c3c3c3c3-c3c3-43c3-83c3-c3c3c3c3c3c3';
  const books = [
    { id: RIYAL, name: 'KSA Book', currency: 'SAR', isActive: true, isStandard: false },
    { id: STD, name: 'Standard Price Book', currency: 'USD', isActive: true, isStandard: true },
    { id: WHOLESALE, name: 'Wholesale', currency: 'USD', isActive: true, isStandard: false },
  ];
  const pageApi = {
    page: (entity: string, _i: number, _s: number, query: ServerPageQuery = {}) => {
      if (entity === 'Products') { lastProductQuery = query; return of({ items: rows.map(r => ({ ...r })), total: rows.length }); }
      if (entity === 'PriceBooks') { return of({ items: books, total: books.length }); }
      return of({ items: [], total: 0 });
    },
    count: () => of(0),
  };

  describe('the Standard Price column', () => {
    it('offers no sort: the server cannot sort the list by it', () => {
      fixture.detectChanges();
      const header = (Array.from(fixture.nativeElement.querySelectorAll('th')) as HTMLElement[])
        .find(th => th.textContent!.includes('Standard Price'))!;
      expect(header.classList).not.toContain('sortable');
      expect(header.querySelector('.pi')).toBeNull();

      const asked = lastProductQuery;
      header.click();
      expect(lastProductQuery).toBe(asked);
    });
  });

  beforeEach(async () => {
    lastProductQuery = undefined;
    await TestBed.configureTestingModule({
      imports: [ProductListComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        { provide: CrmPageApi, useValue: pageApi },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ProductListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const toast = () => spyOn(fixture.debugElement.injector.get(MessageService), 'add');

  it('sends the catalog, category and pricing filters to the server', () => {
    component.catalogFilter = 'cat-1';
    component.pricingFilter = 'notPriced';
    component.applyFilters();
    expect(lastProductQuery?.filters).toEqual(jasmine.objectContaining({ CatalogId: 'cat-1', CategoryId: null, Priced: 'false' }));

    // A category narrows further, and the server takes its whole subtree.
    component.categoryFilter = 'ctg-9';
    component.pricingFilter = 'priced';
    component.applyFilters();
    expect(lastProductQuery?.filters).toEqual(jasmine.objectContaining({ CatalogId: null, CategoryId: 'ctg-9', Priced: 'true' }));

    component.clearAdvancedFilters();
    expect(lastProductQuery?.filters).toEqual(jasmine.objectContaining({ CatalogId: null, CategoryId: null, Priced: null }));
  });

  describe('Add Standard Price, from the "Not priced" badge', () => {
    const saved = (standardPrice: number) => of({ standardPrice, entries: [] });

    it('opens on the Standard Price Book in its currency, and saves the price there', () => {
      const add = spyOn(TestBed.inject(ProductService), 'addStandardPrice').and.returnValue(saved(150));
      const added = toast();
      const product = component.paging.items[0];

      component.openStandardPrice(product);
      expect(component.showPriceDialog).toBeTrue();
      expect([component.priceCurrency, component.priceBookId]).toEqual(['USD', STD]);
      expect(component.priceCurrencies).toEqual(['USD', 'SAR']);
      expect(component.priceBooksForCurrency.map(b => b.name)).toEqual(['Standard Price Book', 'Wholesale']);

      component.priceValue = -5;
      component.saveStandardPrice();
      expect(add).not.toHaveBeenCalled();

      component.priceValue = 150;
      component.saveStandardPrice();
      expect(add).toHaveBeenCalledOnceWith({ productId: product.id, pricebookId: STD, standardBookId: STD, price: 150, standardPrice: null });
      expect(component.showPriceDialog).toBeFalse();
      // The row shows the price at once, in the Standard Price Book's currency.
      expect(product.standardPrice).toBe(150);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('$150.00');
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Standard price added' }));
    });

    it('asks for the standard price too when the chosen book is in another currency', () => {
      const add = spyOn(TestBed.inject(ProductService), 'addStandardPrice').and.returnValue(saved(40));
      component.openStandardPrice(component.paging.items[1]);

      component.priceCurrency = 'SAR';
      component.onPriceCurrencyChange();
      expect(component.priceBookId).toBe(RIYAL);
      expect(component.needsStandardPrice).toBeTrue();

      component.priceValue = 150;
      component.saveStandardPrice();
      expect(add).not.toHaveBeenCalled();

      component.priceStandardValue = 40;
      component.saveStandardPrice();
      expect(add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ pricebookId: RIYAL, standardBookId: STD, price: 150, standardPrice: 40 }));
      expect(component.paging.items[1].standardPrice).toBe(40);
    });

    it('a book in the Standard currency takes the one price, with no second field', () => {
      const add = spyOn(TestBed.inject(ProductService), 'addStandardPrice').and.returnValue(saved(99));
      component.openStandardPrice(component.paging.items[0]);
      component.priceBookId = WHOLESALE;
      expect(component.needsStandardPrice).toBeFalse();
      component.priceValue = 99;
      component.saveStandardPrice();
      expect(add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ pricebookId: WHOLESALE, price: 99, standardPrice: null }));
    });

    it('keeps the dialog open and the row Not priced when the server refuses', () => {
      spyOn(TestBed.inject(ProductService), 'addStandardPrice').and.returnValue(throwError(() => ({ error: { detail: 'No.' } })));
      const added = toast();
      const product = component.paging.items[0];
      component.openStandardPrice(product);
      component.priceValue = 10;
      component.saveStandardPrice();
      expect(component.showPriceDialog).toBeTrue();
      expect(component.priceSaving).toBeFalse();
      expect(product.standardPrice).toBeUndefined();
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

  });

  it("reads the standard prices of the page's products only, from the Standard Price Book", () => {
    const page = spyOn(pageApi, 'page').and.callThrough();
    component.applyFilters();
    const entries = page.calls.allArgs().filter(a => a[0] === 'PricebookEntries');
    expect(entries.length).toBe(1);
    expect(entries[0][3]!.filters).toEqual({ ProductId: { value: rows.map(r => r.id).join(','), op: 'in' }, PriceBookId: STD });
  });

  describe('prices arrive after the rows', () => {
    /** The page's price read, held open until the test answers it. */
    const holdPrices = (entries: Subject<{ items: any[]; total: number }>) => {
      const page = pageApi.page;
      spyOn(pageApi, 'page').and.callFake((entity: string, i: number, s: number, q?: ServerPageQuery) =>
        (entity === 'PricebookEntries' ? entries : page(entity, i, s, q)) as any);
    };
    const priceCell = (row: number) => fixture.nativeElement.querySelectorAll('tbody tr')[row].querySelectorAll('td');
    const text = () => fixture.nativeElement.querySelector('tbody').textContent;

    it('shows the products at once, with a spinner where each price will go, then fills the prices in', () => {
      const entries = new Subject<{ items: any[]; total: number }>();
      holdPrices(entries);
      component.applyFilters();
      fixture.detectChanges();

      expect(text()).withContext('the rows do not wait for the prices').toContain('Laptop');
      expect(component.pricesLoading).toBeTrue();
      expect(fixture.nativeElement.querySelectorAll('[data-test="price-loading"]').length).toBe(rows.length);
      expect(text()).withContext('a price not read yet is not "Not priced"').not.toContain('Not priced');

      entries.next({ items: [{ id: 'e1', priceBookId: STD, productId: rows[0].id, listPrice: 1200 }], total: 1 });
      entries.complete();
      fixture.detectChanges();

      expect(component.pricesLoading).toBeFalse();
      expect(fixture.nativeElement.querySelectorAll('[data-test="price-loading"]').length).toBe(0);
      expect(priceCell(0)[0].closest('tr').textContent).toContain('1,200.00');
      expect(priceCell(1)[0].closest('tr').textContent).toContain('Not priced');
    });

    it('keeps the rows when the prices cannot be read, and calls no product Not priced', () => {
      const entries = new Subject<{ items: any[]; total: number }>();
      holdPrices(entries);
      component.applyFilters();
      entries.error({ status: 500 });
      fixture.detectChanges();

      expect(text()).toContain('Laptop');
      expect(component.pricesUnavailable).toBeTrue();
      expect(component.pricesLoading).toBeFalse();
      expect(text()).not.toContain('Not priced');
    });

    it('drops the answer for an older page, so it cannot price the rows now shown', () => {
      const older = new Subject<{ items: any[]; total: number }>();
      const newer = new Subject<{ items: any[]; total: number }>();
      const reads = [older, newer];
      const page = pageApi.page;
      spyOn(pageApi, 'page').and.callFake((entity: string, i: number, s: number, q?: ServerPageQuery) =>
        (entity === 'PricebookEntries' ? reads.shift()! : page(entity, i, s, q)) as any);

      component.applyFilters();
      component.applyFilters();

      expect(older.observed).withContext('the older read is cancelled').toBeFalse();
      older.next({ items: [{ id: 'e1', priceBookId: STD, productId: rows[0].id, listPrice: 1 }], total: 1 });
      expect(component.filtered[0].standardPrice).withContext('its late answer changes nothing').toBeUndefined();
      expect(component.pricesLoading).withContext('the newer read is still waited for').toBeTrue();

      newer.next({ items: [{ id: 'e2', priceBookId: STD, productId: rows[0].id, listPrice: 2 }], total: 1 });
      newer.complete();
      expect(component.filtered[0].standardPrice).toBe(2);
      expect(component.pricesLoading).toBeFalse();
    });
  });

  it('shows why the products could not be read, and none of the page before', () => {
    spyOn(pageApi, 'page').and.returnValue(throwError(() => ({ status: 400, error: { detail: 'The search is too long.' } })) as any);
    component.applyFilters();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(0);
    expect(fixture.nativeElement.querySelector('[data-test="list-error"]').textContent).toContain('The search is too long.');
  });

  it('reads the catalog and category choices from the server when it opens, and says when it could not', () => {
    const http = TestBed.inject(HttpTestingController);
    const ok = (data: unknown) => ({ status: 200, errors: {}, data });
    expect(component.categoriesLoading).toBeTrue();
    http.expectOne(r => r.url.endsWith('/Catalogs/v1/all')).flush(ok({ items: [{ id: 'cat-1', name: 'Hardware', isActive: true }] }));
    http.expectOne(r => r.url.endsWith('/Categories/v1/all')).flush(ok({ items: [{ id: 'ctg-1', name: 'Laptops', catalogId: 'cat-1', isActive: true }] }));
    expect(component.categoriesLoading).toBeFalse();
    expect(component.catalogs.map(c => c.name)).toEqual(['Hardware']);
    expect(component.categoryNodes.map(n => n.catalogName + ' › ' + n.path)).toEqual(['Hardware › Laptops']);

    component.loadCategoryChoices();
    http.expectOne(r => r.url.endsWith('/Catalogs/v1/all')).flush({ title: 'The server is down.' }, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(component.catalogs).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-test="category-choices-error"]').getAttribute('title')).toBe('The server is down.');
  });

  it('assigns the ticked products to a category in one go', () => {
    const assign = spyOn(TestBed.inject(CategoryService), 'addProductsToCategory')
      .and.returnValue(of({ added: 2, already: 0, failed: [] }));
    component.categoryNodes = [{ id: 'ctg-1', name: 'Laptops', path: 'Laptops', catalogName: 'Hardware', catalogId: 'cat-1',
      parentCategoryId: null, isActive: true, depth: 0, productCount: 0, subCategoryCount: 0 }];
    rows.forEach(r => component.toggleSelect(r.id));

    component.openBulkCategory();
    component.bulkCategoryId = 'ctg-1';
    component.saveBulkCategory();
    expect(assign).toHaveBeenCalledOnceWith(rows.map(r => r.id), 'ctg-1');
    expect(component.selectedIds.size).toBe(0);
  });

  it('deletes the ticked products on the server, and says which were refused', () => {
    const service = TestBed.inject(ProductService);
    spyOn(service, 'delete').and.callFake((id: string) => id === rows[0].id
      ? throwError(() => ({ error: { title: 'Product is linked to one or more Price Books and cannot be deleted. Deactivate it instead.' } }))
      : of(void 0));
    spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').and.callFake((c: any) => { c.accept(); return null as any; });
    const added = toast();
    rows.forEach(r => component.toggleSelect(r.id));

    component.bulkDelete();
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '1 product deleted.' }));
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: jasmine.stringMatching(/Laptop: Product is linked/) }));
    // The refused one stays ticked, to deactivate it instead.
    expect([...component.selectedIds]).toEqual([rows[0].id]);
  });
});
