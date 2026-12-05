import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { ProductDetailComponent } from './product-detail.component';
import { CatalogStub, provideCatalogStub } from '../catalog.testing';

describe('ProductDetailComponent', () => {
  let fixture: ComponentFixture<ProductDetailComponent>;
  let component: ProductDetailComponent;
  let catalog: CatalogStub;
  const params = new BehaviorSubject(convertToParamMap({ id: 'prod-1' }));

  beforeEach(async () => {
    catalog = new CatalogStub();
    params.next(convertToParamMap({ id: 'prod-1' }));
    await TestBed.configureTestingModule({
      imports: [ProductDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        provideAllPermissions(),
        provideCatalogStub(catalog),
      ],
    }).compileComponents();
  });

  const open = () => {
    fixture = TestBed.createComponent(ProductDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const toast = () => spyOn(fixture.debugElement.injector.get(MessageService), 'add');

  it('shows no Created Date: the server does not send one', () => {
    open();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Product SKU');
    expect(text).not.toContain('Created Date');
  });

  it('reads the product by id and its price books from the server, its standard price from the Standard one', () => {
    const product = spyOn(catalog, 'product').and.callThrough();
    open();
    expect(product).toHaveBeenCalledOnceWith('prod-1');
    expect(component.product?.name).toBe('CRM Enterprise License');
    expect(component.product?.standardPrice).toBe(50000);
    expect(component.rows.map(r => [r.priceBookName, r.listPrice, r.isStandardBook])).toEqual([
      ['Standard Price Book', 50000, true], ['Egypt — EGP 2025', 800000, false],
      ['Gulf — Premium Tier', 65000, false], ['Reseller Discount', 40000, false],
    ]);
  });

  it('says why the product could not be read, rather than that it does not exist', () => {
    spyOn(catalog, 'product').and.returnValue(throwError(() => ({ status: 0, error: { title: 'The server could not be reached.' } })));
    open();
    expect(component.product).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="product-error"]').textContent).toContain('could not be reached');
    expect(fixture.nativeElement.textContent).not.toContain('That product could not be found');
  });

  it('adds the product to a book it is not in yet, on the server, and reads its price books again', () => {
    open();
    const added = toast();
    component.openAdd();
    expect(component.availableBooks).toEqual([]);

    params.next(convertToParamMap({ id: 'prod-6' }));
    component.openAdd();
    expect(component.availableBooks.map(b => b.id)).toEqual(['pb-egypt-2025', 'pb-gulf-premium', 'pb-reseller-discount']);
    component.addBookId = 'pb-gulf-premium';
    component.addPrice = 9000;
    component.addToPriceBook();
    expect(catalog.data.entries.find(e => e.pricebookId === 'pb-gulf-premium' && e.productId === 'prod-6')!.listPrice).toBe(9000);
    expect(component.rows.map(r => r.priceBookId)).toContain('pb-gulf-premium');
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Added' }));
  });

  it("reads the product's categories by product, with a loader, and reads them again after adding it to one", () => {
    const HW = 'a0a0a0a0-0000-4000-8000-000000000001';
    const LAPTOPS = 'b0b0b0b0-0000-4000-8000-000000000001';
    const GAMING = 'b0b0b0b0-0000-4000-8000-000000000002';
    const ok = (data: unknown) => ({ status: 200, errors: {}, data });
    const one = (method: string, url: string) => http.expectOne(r => r.method === method && r.url.endsWith(url));
    const serveLists = () => {
      one('POST', '/Catalogs/v1/all').flush(ok({ items: [{ id: HW, name: 'Hardware', isActive: true }] }));
      one('POST', '/Categories/v1/all').flush(ok({ items: [
        { id: LAPTOPS, name: 'Laptops', catalogId: HW, isActive: true },
        { id: GAMING, name: 'Gaming', catalogId: HW, parentCategoryId: LAPTOPS, isActive: true },
      ] }));
    };
    const http = TestBed.inject(HttpTestingController);
    open();
    expect(component.categoriesLoading).toBeTrue();

    const links = one('POST', '/ProductCategories/v1/all');
    expect(links.request.body).toEqual({ filters: { ProductId: { value: 'prod-1' } } });
    links.flush(ok({ items: [{ id: 'link-1', productId: 'prod-1', categoryId: LAPTOPS }] }));
    serveLists();
    expect(component.categoriesLoading).toBeFalse();
    expect(component.categoryRows.map(r => [r.categoryPath, r.catalogName])).toEqual([['Laptops', 'Hardware']]);
    expect(component.addableCategories.map(n => n.path)).toEqual(['Laptops › Gaming']);

    const added = toast();
    component.openAddCategory();
    component.addCategoryId = GAMING;
    component.addToCategory();
    const post = one('POST', '/ProductCategories/v1/');
    expect(post.request.body).toEqual({ productId: 'prod-1', categoryId: GAMING });
    post.flush(ok({ id: 'link-2', productId: 'prod-1', categoryId: GAMING }));
    expect(component.displayAddCategory).toBeFalse();
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Added' }));

    // Read again from the server, not added on the device.
    one('POST', '/ProductCategories/v1/all').flush(ok({ items: [
      { id: 'link-1', productId: 'prod-1', categoryId: LAPTOPS }, { id: 'link-2', productId: 'prod-1', categoryId: GAMING },
    ] }));
    serveLists();
    expect(component.categoryRows.map(r => r.categoryPath)).toEqual(['Laptops', 'Laptops › Gaming']);
  });

  it("says why the product's categories could not be read, and lists none", () => {
    const http = TestBed.inject(HttpTestingController);
    open();
    http.expectOne(r => r.url.endsWith('/ProductCategories/v1/all')).flush({ title: 'The server is down.' }, { status: 503, statusText: 'Service Unavailable' });
    expect(component.categoryRows).toEqual([]);
    expect(component.categoriesError).toBe('The server is down.');
    component.activeTab = 'categories';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="categories-error"]').textContent).toContain('The server is down.');
  });

  it('offers Edit Price on the price books', () => {
    open();
    component.activeTab = 'price-books';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Edit Price');
    expect(fixture.nativeElement.textContent).toContain('Actions');
  });

  it('shows the server\'s reason when it refuses the price', () => {
    open();
    const added = toast();
    spyOn(catalog, 'updateEntry').and.returnValue(throwError(() => ({ status: 400, error: { detail: 'The price book is inactive.' } })));
    component.openEdit(component.rows[3]);
    component.editPrice = 1;
    component.saveEdit();
    expect(component.displayEdit).toBeTrue();
    expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'The price book is inactive.' }));
  });
});
