import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';

import { CategoriesPageComponent } from './categories-page.component';

describe('CategoriesPageComponent', () => {
  let fixture: ComponentFixture<CategoriesPageComponent>;
  let component: CategoriesPageComponent;
  let http: HttpTestingController;

  const HW = 'a0a0a0a0-0000-4000-8000-000000000001';
  const LAPTOPS = 'b0b0b0b0-0000-4000-8000-000000000001';
  const GAMING = 'b0b0b0b0-0000-4000-8000-000000000002';
  const CATALOGS = [{ id: HW, name: 'Hardware', isActive: true, sortOrder: 0, categoryCount: 2 }];
  const CATEGORIES = [
    { id: LAPTOPS, name: 'Laptops', catalogId: HW, parentCategoryId: '', isActive: true, productCount: 0, subCategoryCount: 1 },
    { id: GAMING, name: 'Gaming', catalogId: HW, parentCategoryId: LAPTOPS, isActive: true, productCount: 0, subCategoryCount: 0 },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CategoriesPageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CategoriesPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const ok = (data: unknown) => ({ status: 200, errors: {}, data });
  const one = (method: string, url: string): TestRequest => http.expectOne(r => r.method === method && r.url.endsWith(url));
  const serve = (categories = CATEGORIES) => {
    one('POST', '/Catalogs/v1/all').flush(ok({ items: CATALOGS }));
    one('POST', '/Categories/v1/all').flush(ok({ items: categories }));
    fixture.detectChanges();
  };
  const el = () => fixture.nativeElement as HTMLElement;

  it('shows a loader while it reads the catalogs and categories from the server, then the tree with its counts', () => {
    expect(el().querySelector('[data-test="categories-loading"]')).not.toBeNull();
    expect(el().querySelectorAll('tbody tr').length).toBe(0);

    serve();
    expect(el().querySelector('[data-test="categories-loading"]')).toBeNull();
    expect(component.catalogs.map(c => [c.name, c.categoryCount])).toEqual([['Hardware', 2]]);
    expect(component.nodes.map(n => [n.path, n.subCategoryCount])).toEqual([['Laptops', 1], ['Laptops › Gaming', 0]]);
    expect(el().querySelectorAll('tbody tr').length).toBe(3);
  });

  it('says why they could not be read, shows none of them, and reads again on Try again', () => {
    one('POST', '/Catalogs/v1/all').flush({ title: 'The server is down.' }, { status: 503, statusText: 'Service Unavailable' });
    // The categories' read, no longer waited for.
    http.match(r => r.url.endsWith('/Categories/v1/all'));
    fixture.detectChanges();
    expect(el().querySelector('[data-test="categories-error"]')?.textContent).toContain('The server is down.');
    expect(el().querySelectorAll('tbody tr').length).toBe(0);

    component.load();
    serve();
    expect(el().querySelector('[data-test="categories-error"]')).toBeNull();
    expect(component.nodes.length).toBe(2);
  });

  it('asks the server whether a category can go before asking the user, and reads the page again after the delete', () => {
    serve();
    const toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
    const ask = spyOn(window, 'confirm').and.returnValue(true);

    // Laptops has a subcategory, as the server counts it now: refused with the reason, nothing deleted.
    component.deleteCategory(component.nodes[0]);
    one('GET', `/Categories/v1/${LAPTOPS}`).flush(ok(CATEGORIES[0]));
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({
      severity: 'error', detail: 'This category has 1 subcategory. Delete or move them first.',
    }));
    expect(ask).not.toHaveBeenCalled();
    expect(component.busyId).toBeNull();

    component.deleteCategory(component.nodes[1]);
    one('GET', `/Categories/v1/${GAMING}`).flush(ok(CATEGORIES[1]));
    expect(ask).toHaveBeenCalledOnceWith('Delete the category "Laptops › Gaming"?');
    one('DELETE', `/Categories/v1/${GAMING}`).flush(ok(null));
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Category deleted' }));

    serve([{ ...CATEGORIES[0], subCategoryCount: 0 }]);
    expect(component.nodes.map(n => n.name)).toEqual(['Laptops']);
  });

  it("keeps the catalog dialog open with the server's reason when it refuses the save", () => {
    serve();
    spyOn(fixture.debugElement.injector.get(MessageService), 'add');
    component.openCatalog(null);
    component.catalogName = 'Hardware';
    component.saveCatalog();
    one('POST', '/Catalogs/v1/').flush({ status: 409, title: 'Conflict', data: null, errors: { Conflict: 'A catalog named "Hardware" already exists.' } });
    expect(component.displayCatalog).toBeTrue();
    expect(component.catalogError).toBe('A catalog named "Hardware" already exists.');
  });
});
