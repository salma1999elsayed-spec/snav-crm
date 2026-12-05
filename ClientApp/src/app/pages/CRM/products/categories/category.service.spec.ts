import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';

import { Catalog, CatalogSummary, CategoryNode, ProductCategoryRow } from './category.models';
import { CategoryService } from './category.service';

describe('CategoryService', () => {
  let service: CategoryService;
  let http: HttpTestingController;

  const HW = 'a0a0a0a0-0000-4000-8000-000000000001';
  const SEASONAL = 'a0a0a0a0-0000-4000-8000-000000000002';
  const LAPTOPS = 'b0b0b0b0-0000-4000-8000-000000000001';
  const GAMING = 'b0b0b0b0-0000-4000-8000-000000000002';
  const PRODUCT = 'c0c0c0c0-0000-4000-8000-000000000001';
  const P2 = 'c0c0c0c0-0000-4000-8000-000000000002';
  const P3 = 'c0c0c0c0-0000-4000-8000-000000000003';
  const LINK = 'd0d0d0d0-0000-4000-8000-000000000001';

  /** The server's lists: Seasonal sorts after Hardware by Sort Order, Gaming sits under Laptops. */
  const CATALOGS = [
    { id: SEASONAL, name: 'Seasonal', isActive: true, sortOrder: 5, categoryCount: 0,
      effectiveStartDate: '2027-02-01T00:00:00Z', effectiveEndDate: '2027-03-01T00:00:00Z' },
    { id: HW, name: 'Hardware', isActive: true, sortOrder: 1, categoryCount: 2 },
  ];
  const CATEGORIES = [
    { id: GAMING, name: 'Gaming', catalogId: HW, parentCategoryId: LAPTOPS, isActive: true, sortOrder: 0, productCount: 3, subCategoryCount: 0 },
    { id: LAPTOPS, name: 'Laptops', catalogId: HW, parentCategoryId: '', isActive: true, sortOrder: 0, productCount: 1, subCategoryCount: 1 },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CategoryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const ok = (data: unknown) => ({ status: 200, errors: {}, data });
  const refused = (message: string) => ({ status: 409, title: 'Conflict', data: null, errors: { Conflict: message } });
  const all = (entity: string): TestRequest => http.expectOne(r => r.method === 'POST' && r.url.endsWith(`/${entity}/v1/all`));
  const write = (method: string, url: string): TestRequest => http.expectOne(r => r.method === method && r.url.endsWith(url));
  const serveLists = () => {
    all('Catalogs').flush(ok({ items: CATALOGS }));
    all('Categories').flush(ok({ items: CATEGORIES }));
  };

  it('reads the catalogs and categories from the server once for every caller, in tree order with its counts', () => {
    let catalogs: CatalogSummary[] = [];
    let tree: CategoryNode[] = [];
    service.catalogs().subscribe(c => catalogs = c);
    service.tree().subscribe(t => tree = t);
    serveLists();

    expect(catalogs.map(c => [c.name, c.sortOrder, c.categoryCount])).toEqual([['Hardware', 1, 2], ['Seasonal', 5, 0]]);
    expect([catalogs[1].effectiveStartDate, catalogs[1].effectiveEndDate]).toEqual(['2027-02-01', '2027-03-01']);
    expect(tree.map(n => [n.path, n.depth, n.catalogName, n.productCount, n.subCategoryCount])).toEqual([
      ['Laptops', 0, 'Hardware', 1, 1],
      ['Laptops › Gaming', 1, 'Hardware', 3, 0],
    ]);

    // Shared until a screen opens on them again.
    service.tree().subscribe();
    http.expectNone(r => r.url.endsWith('/all'));
    service.refresh();
    service.catalogs().subscribe();
    all('Catalogs').flush(ok({ items: [] }));
  });

  it('keeps no failed read, and says why it failed', () => {
    let error = '';
    service.catalogs().subscribe({ error: (e: Error) => error = e.message });
    all('Catalogs').flush({ title: 'The database is down.' }, { status: 503, statusText: 'Service Unavailable' });
    expect(error).toBe('The database is down.');

    // The next caller asks the server again.
    let catalogs: CatalogSummary[] | undefined;
    service.catalogs().subscribe(c => catalogs = c);
    all('Catalogs').flush(ok({ items: CATALOGS }));
    expect(catalogs?.length).toBe(2);
  });

  it("reads one product's categories by its id, each with its path", () => {
    let rows: ProductCategoryRow[] = [];
    service.categoriesForProduct(PRODUCT).subscribe(r => rows = r);
    const links = all('ProductCategories');
    expect(links.request.body).toEqual({ filters: { ProductId: { value: PRODUCT } } });
    links.flush(ok({ items: [{ id: LINK, productId: PRODUCT, categoryId: GAMING, categoryName: 'Gaming', catalogId: HW, catalogName: 'Hardware' }] }));
    serveLists();
    expect(rows).toEqual([{ linkId: LINK, categoryId: GAMING, categoryPath: 'Laptops › Gaming', catalogId: HW, catalogName: 'Hardware' }]);
  });

  it('checks what needs no data before asking the server', async () => {
    await expectAsync(firstValueFrom(service.createCatalog({ name: '  ' }))).toBeRejectedWithError(/Enter a catalog name/);
    await expectAsync(firstValueFrom(service.createCatalog({ name: 'X', sortOrder: -1 }))).toBeRejectedWithError(/whole number, 0 or more/);
    await expectAsync(firstValueFrom(service.createCatalog({ name: 'Ramadan', effectiveStartDate: '2027-03-01', effectiveEndDate: '2027-02-01' })))
      .toBeRejectedWithError(/end date cannot be before/);
    await expectAsync(firstValueFrom(service.createCategory({ name: 'Orphan', catalogId: '' }))).toBeRejectedWithError(/must belong to a catalog/);
    await expectAsync(firstValueFrom(service.addProductToCategory('', GAMING))).toBeRejectedWithError(/Choose a product/);
  });

  it("creates a catalog with its Sort Order and days, takes the server's answer, and reads the lists again after", () => {
    service.catalogs().subscribe();
    all('Catalogs').flush(ok({ items: [] }));

    let saved: Catalog | undefined;
    service.createCatalog({ name: ' Ramadan ', sortOrder: 3, effectiveStartDate: '2027-02-01', effectiveEndDate: '2027-03-01' })
      .subscribe(c => saved = c);
    const post = write('POST', '/Catalogs/v1/');
    expect(post.request.body).toEqual({
      name: 'Ramadan', description: '', isActive: true, sortOrder: 3,
      effectiveStartDate: '2027-02-01T00:00:00.000Z', effectiveEndDate: '2027-03-01T00:00:00.000Z',
    });
    post.flush(ok({ ...CATALOGS[0], name: 'Ramadan', sortOrder: 3 }));
    expect(saved).toEqual(jasmine.objectContaining({ id: SEASONAL, name: 'Ramadan', sortOrder: 3, effectiveStartDate: '2027-02-01', effectiveEndDate: '2027-03-01' }));

    // The list read before the write is not shown again.
    service.catalogs().subscribe();
    all('Catalogs').flush(ok({ items: CATALOGS }));
  });

  it('saves a catalog edit asking the server to empty the date the form left blank', () => {
    service.updateCatalog({ id: SEASONAL, name: 'Ramadan', isActive: true, sortOrder: 3, effectiveStartDate: '2027-02-01', effectiveEndDate: null })
      .subscribe();
    const put = write('PUT', '/Catalogs/v1/');
    expect(put.request.body).toEqual(jasmine.objectContaining({
      id: SEASONAL, name: 'Ramadan', sortOrder: 3, effectiveStartDate: '2027-02-01T00:00:00.000Z', clearEffectiveDates: true,
    }));
    expect(put.request.body.effectiveEndDate).toBeUndefined();
    put.flush(ok({ ...CATALOGS[0], effectiveEndDate: null }));
  });

  it('creates a top-level category and moves one under a parent, with their Sort Order', () => {
    service.createCategory({ name: 'Phones', catalogId: HW, sortOrder: 2 }).subscribe();
    const post = write('POST', '/Categories/v1/');
    expect(post.request.body).toEqual({ name: 'Phones', description: '', catalogId: HW, parentCategoryId: '', isActive: true, sortOrder: 2 });
    post.flush(ok({ id: GAMING, name: 'Phones', catalogId: HW, isActive: true, sortOrder: 2 }));

    service.updateCategory({ id: GAMING, name: 'Gaming', catalogId: HW, parentCategoryId: LAPTOPS, isActive: true, sortOrder: 1 }).subscribe();
    const put = write('PUT', '/Categories/v1/');
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: GAMING, parentCategoryId: LAPTOPS, sortOrder: 1 }));
    put.flush(ok(CATEGORIES[0]));
  });

  it("shows the server's reason when it refuses a write", () => {
    let error = '';
    service.createCatalog({ name: 'Hardware' }).subscribe({ error: (e: Error) => error = e.message });
    write('POST', '/Catalogs/v1/').flush(refused('A catalog named "Hardware" already exists.'));
    expect(error).toBe('A catalog named "Hardware" already exists.');
  });

  it('asks the server what a delete would leave behind', () => {
    let block: string | null | undefined;
    service.catalogDeleteBlock(HW).subscribe(b => block = b);
    write('GET', `/Catalogs/v1/${HW}`).flush(ok(CATALOGS[1]));
    expect(block).toBe('This catalog still has 2 categories. Delete or move them first.');

    service.categoryDeleteBlock(LAPTOPS).subscribe(b => block = b);
    write('GET', `/Categories/v1/${LAPTOPS}`).flush(ok(CATEGORIES[1]));
    expect(block).toBe('This category has 1 subcategory. Delete or move them first.');

    service.categoryDeleteBlock(GAMING).subscribe(b => block = b);
    write('GET', `/Categories/v1/${GAMING}`).flush(ok({ ...CATEGORIES[0], productCount: 1 }));
    expect(block).toBe('This category has 1 product in it. Take it out of the category first.');

    service.categoryDeleteBlock(GAMING).subscribe(b => block = b);
    write('GET', `/Categories/v1/${GAMING}`).flush(ok({ ...CATEGORIES[0], productCount: 0 }));
    expect(block).toBeNull();
  });

  it("deletes on the server, which refuses with its reason what a delete would leave behind", () => {
    let error = '';
    service.deleteCatalog(HW).subscribe({ error: (e: Error) => error = e.message });
    write('DELETE', `/Catalogs/v1/${HW}`).flush(refused('This catalog still has 2 categories. Delete or move them first.'));
    expect(error).toBe('This catalog still has 2 categories. Delete or move them first.');

    let deleted = false;
    service.deleteCategory(GAMING).subscribe(() => deleted = true);
    write('DELETE', `/Categories/v1/${GAMING}`).flush(ok(null));
    expect(deleted).toBeTrue();
  });

  it('assigns several products to a category, reading only which of them are in it already', () => {
    let result: unknown;
    service.addProductsToCategory([PRODUCT, P2, P3, P2], GAMING).subscribe(r => result = r);
    const inIt = write('POST', '/ProductCategories/v1/page');
    expect(inIt.request.body.filters).toEqual({
      CategoryId: { value: GAMING, conOp: 0 }, ProductId: { value: [PRODUCT, P2, P3].join(','), conOp: 3 },
    });
    inIt.flush(ok({ items: [{ id: LINK, productId: PRODUCT, categoryId: GAMING }], pageInfo: { totalItems: 1 } }));

    const posts = http.match(r => r.method === 'POST' && r.url.endsWith('/ProductCategories/v1/'));
    expect(posts.map(p => p.request.body)).toEqual([{ productId: P2, categoryId: GAMING }, { productId: P3, categoryId: GAMING }]);
    posts[0].flush(ok({ id: 'd0d0d0d0-0000-4000-8000-000000000002', productId: P2, categoryId: GAMING }));
    posts[1].flush({ status: 400, title: 'ValidationException', data: null, errors: { message: 'The selected product does not exist.' } });
    expect(result).toEqual({ added: 1, already: 1, failed: ['The selected product does not exist.'] });
  });

  it('takes a product out of a category on the server', () => {
    let removed = false;
    service.removeProductFromCategory(LINK).subscribe(() => removed = true);
    write('DELETE', `/ProductCategories/v1/${LINK}`).flush(ok(null));
    expect(removed).toBeTrue();
  });
});
