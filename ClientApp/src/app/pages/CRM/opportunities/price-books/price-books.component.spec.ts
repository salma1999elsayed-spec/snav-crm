import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { PriceBooksComponent } from './price-books.component';
import { OPPORTUNITIES_ROUTES } from '../opportunities.routing';
import { CatalogStub, provideCatalogStub } from '../../products/catalog.testing';

describe('PriceBooksComponent', () => {
  let component: PriceBooksComponent;
  let fixture: ComponentFixture<PriceBooksComponent>;
  let catalog: CatalogStub;
  // The tests grant every permission.

  const configure = async (extra: any[] = []) => {
    catalog = new CatalogStub();
    await TestBed.configureTestingModule({
      imports: [PriceBooksComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
        provideCatalogStub(catalog),
        ...extra,
      ],
    }).compileComponents();
  };

  const open = () => {
    fixture = TestBed.createComponent(PriceBooksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await configure();
    open();
  });

  const toast = () => spyOn(fixture.debugElement.injector.get(MessageService), 'add');
  const book = (id: string) => component.priceBooks.find(b => b.id === id)!;
  const el = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;

  it('reads the price books from the server and opens on the first, with one page of its products', () => {
    expect(component.priceBooks.map(b => b.id)).toEqual(['pb-standard', 'pb-egypt-2025', 'pb-gulf-premium', 'pb-reseller-discount']);
    expect(component.selectedPriceBook?.id).toBe('pb-standard');
    expect(component.entries.map(e => e.id)).toEqual(['pbe-6', 'pbe-1', 'pbe-2', 'pbe-3', 'pbe-5', 'pbe-4']);
    // The family is the product's, read with the page.
    expect(component.getProductFamily('prod-6')).toBe('Support');
  });

  it('counts each book\'s products on the server', () => {
    expect(component.productsCountFor('pb-standard')).toBe(6);
    expect(component.productsCountFor('pb-egypt-2025')).toBe(5);
    expect(component.productsCountFor('pb-gulf-premium')).toBe(3);
  });

  it('searches the selected book\'s products on the server, once typing pauses', fakeAsync(() => {
    const read = spyOn(catalog, 'entriesPage').and.callThrough();
    component.entrySearch = 'training';
    component.onEntrySearch();
    tick(300);
    expect(read).toHaveBeenCalledWith('pb-standard', 1, jasmine.any(Number), { search: 'training' });
    expect(component.entries.map(e => e.productId)).toEqual(['prod-5', 'prod-4']);
    // The count stays the book's, whatever the search.
    expect(component.productsCountFor('pb-standard')).toBe(6);
  }));

  it('shows why the products could not be read, with a retry, and none of the page before', () => {
    spyOn(catalog, 'entriesPage').and.returnValue(throwError(() => ({ status: 502, error: { title: 'Bad Gateway' } })));
    component.selectPriceBook(book('pb-egypt-2025'));
    fixture.detectChanges();
    expect(component.entries).toEqual([]);
    expect(el('[data-test="entries-error"]')!.textContent).toContain('Bad Gateway');
  });

  it('shows why the price books could not be read, with a retry', async () => {
    TestBed.resetTestingModule();
    await configure();
    spyOn(catalog, 'pricebooks').and.returnValue(throwError(() => ({ status: 0, error: { title: 'The server could not be reached.' } })));
    open();
    expect(component.priceBooks).toEqual([]);
    expect(el('[data-test="books-error"]')!.textContent).toContain('could not be reached');
  });

  describe('Add Product', () => {
    it('offers a custom book the priced products it does not have yet, from a server search, and adds one there', () => {
      const added = toast();
      component.selectPriceBook(book('pb-gulf-premium'));
      component.openAddEntry();
      expect(component.pickerProducts.map(p => p.id)).toEqual(['prod-6', 'prod-5', 'prod-4']);

      component.newEntry.productId = 'prod-4';
      component.newEntry.listPrice = 2500;
      component.saveEntry();

      expect(catalog.data.entries.find(e => e.pricebookId === 'pb-gulf-premium' && e.productId === 'prod-4')!.listPrice).toBe(2500);
      expect(component.showEntryModal).toBeFalse();
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: 'Training Package — Basic was added to Gulf — Premium Tier' }));
      expect(component.entries.some(e => e.productId === 'prod-4')).toBeTrue();
      expect(component.productsCountFor('pb-gulf-premium')).toBe(4);
    });

    it('follows the standard price only where the currencies allow it', () => {
      component.selectPriceBook(book('pb-gulf-premium'));
      expect(component.canInheritStandard).toBeTrue();
      component.openAddEntry();
      Object.assign(component.newEntry, { productId: 'prod-6', listPrice: 1, useStandardPrice: true });
      component.saveEntry();
      expect(catalog.data.entries.find(e => e.pricebookId === 'pb-gulf-premium' && e.productId === 'prod-6'))
        .toEqual(jasmine.objectContaining({ listPrice: 8000, useStandardPrice: true }));

      component.selectPriceBook(book('pb-egypt-2025'));
      expect(component.canInheritStandard).toBeFalse();
    });

    it('says why the server refused a product, and keeps the dialog open', () => {
      const added = toast();
      component.selectPriceBook(book('pb-gulf-premium'));
      component.openAddEntry();
      component.newEntry.productId = 'prod-1';
      component.saveEntry();
      expect(component.showEntryModal).toBeTrue();
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', summary: 'Not added', detail: 'This product is already in this price book.' }));
    });

    it('keeps the chosen product selected when a search reads the products again', fakeAsync(() => {
      const list = () => el('[data-test="picker-list"]') as HTMLSelectElement;
      const settle = () => { fixture.detectChanges(); tick(); fixture.detectChanges(); };
      component.selectPriceBook(book('pb-reseller-discount'));
      component.openAddEntry();
      settle();
      const chosen = component.pickerProducts[0].id;
      component.newEntry.productId = chosen;
      settle();
      const option = list().selectedOptions[0];
      expect(option.value).toBe(chosen);

      component.loadPicker();
      settle();

      expect(list().selectedOptions[0]).toBe(option);
      expect(list().value).toBe(chosen);
    }));

    it('offers the Standard Price Book the products with no standard price yet', () => {
      catalog.data.products = [...catalog.data.products,
        { id: 'prod-new', name: 'Router', code: 'RT-1', sku: '', description: '', family: 'Hardware', active: false }];
      component.openAddEntry();
      expect(component.pickerProducts.map(p => component.productLabel(p))).toEqual(['Router (RT-1) (Inactive)']);
    });
  });

  describe('the products of a price book', () => {
    it('shows a list price to the cent, however small', () => {
      catalog.data.entries = catalog.data.entries.map(e => e.id === 'pbe-1' ? { ...e, listPrice: 0.03 } : e.id === 'pbe-2' ? { ...e, listPrice: 349.27 } : e);
      component.entryPaging.load();
      fixture.detectChanges();
      const prices = Array.from(fixture.nativeElement.querySelectorAll('.price-cell strong') as NodeListOf<HTMLElement>).map(p => p.textContent);
      expect(prices).toContain('$0.03');
      expect(prices).toContain('$349.27');
    });

    it('shows no created or modified date: the server keeps neither for a price book', () => {
      component.selectPriceBook(book('pb-standard'));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Last Modified');

      component.activeTab = 'info';
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('Valid From');
      expect(text).not.toContain('Created Date');
      expect(text).not.toContain('Last Modified');
    });

    it('saves a price typed in a custom book as its own, no longer following the standard price', () => {
      catalog.data.entries = catalog.data.entries.map(e => e.id === 'pbe-12' ? { ...e, useStandardPrice: true, listPrice: 50000 } : e);
      component.selectPriceBook(book('pb-gulf-premium'));
      const entry = component.entries.find(e => e.id === 'pbe-12')!;
      component.startEditPrice(entry);
      component.editingPriceValue = 61000;
      component.confirmEditPrice(entry);
      expect(component.entries.find(e => e.id === 'pbe-12')).toEqual(jasmine.objectContaining({ listPrice: 61000, useStandardPrice: false }));
      expect(component.editingPriceEntryId).toBeNull();
    });

    it('takes a product out of the book on the server', () => {
      component.selectPriceBook(book('pb-gulf-premium'));
      component.deleteEntry(component.entries.find(e => e.id === 'pbe-13')!);
      expect(catalog.data.entries.some(e => e.id === 'pbe-13')).toBeFalse();
      expect(component.entries.map(e => e.id)).not.toContain('pbe-13');
      expect(component.productsCountFor('pb-gulf-premium')).toBe(2);
    });
  });

  describe('the price book list actions', () => {
    it('asks before deleting a price book, and never offers the Standard one', () => {
      const del = spyOn(catalog, 'deletePricebook').and.callThrough();
      component.deletePB(book('pb-standard'));
      expect(component.pbToDelete).toBeNull();
      component.deletePB(book('pb-gulf-premium'));
      expect(component.pbToDelete?.id).toBe('pb-gulf-premium');
      expect(del).not.toHaveBeenCalled();
      component.confirmDeletePB();
      expect(del).toHaveBeenCalledOnceWith('pb-gulf-premium');
      expect(component.pbToDelete).toBeNull();
      expect(component.priceBooks.map(b => b.id)).not.toContain('pb-gulf-premium');
    });

    it('cancelling the question deletes nothing', () => {
      const del = spyOn(catalog, 'deletePricebook');
      component.deletePB(book('pb-gulf-premium'));
      component.onDeletePBVisible(false);
      component.confirmDeletePB();
      expect(del).not.toHaveBeenCalled();
    });

    it('clones a book on the server, with its products and list prices, and opens the copy', () => {
      const added = toast();
      component.clonePB(book('pb-gulf-premium'));
      expect(component.selectedPriceBook?.name).toBe('Gulf — Premium Tier (Copy)');
      expect(component.entries.map(e => [e.productId, e.listPrice])).toEqual([['prod-1', 65000], ['prod-2', 32000], ['prod-3', 20000]]);
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'Gulf — Premium Tier was cloned', detail: 'Gulf — Premium Tier (Copy) holds 3 of its products.' }));
    });

    it('creates a book on the server and opens it', () => {
      component.openNewPB();
      Object.assign(component.editPB, { name: 'KSA 2026', currency: 'SAR' });
      component.savePB();
      expect(component.showPBModal).toBeFalse();
      expect(component.selectedPriceBook?.name).toBe('KSA 2026');
      expect(catalog.data.pricebooks.some(b => b.name === 'KSA 2026' && !b.isStandard)).toBeTrue();
    });

    it('keeps the dialog open with the server\'s reason when it refuses a book', () => {
      spyOn(catalog, 'createPricebook').and.returnValue(throwError(() => ({ status: 400, error: { detail: 'A price book needs a currency.' } })));
      const added = toast();
      component.openNewPB();
      component.editPB.name = 'KSA 2026';
      component.savePB();
      expect(component.showPBModal).toBeTrue();
      expect(added).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'A price book needs a currency.' }));
    });
  });

  describe('an empty price book', () => {
    beforeEach(() => {
      component.openNewPB();
      Object.assign(component.editPB, { name: 'jhghj', currency: 'USD' });
      component.savePB();
      fixture.detectChanges();
    });
    const empty = () => el('[data-test="empty-book"]')!;

    it('offers to add a product, and sends people to the Standard Price Book for its standard prices', () => {
      expect(component.selectedPriceBook?.name).toBe('jhghj');
      expect(empty().querySelector('[data-test="add-all-products"]')).toBeNull();
      expect(empty().querySelector('[data-test="add-one-product"]')).not.toBeNull();
      expect(empty().querySelector('[data-test="needs-standard"]')!.textContent).toContain('Open Standard Price Book');
    });
  });

  it('opens on the price book a link names (/price-books/{id}), not the first one', async () => {
    TestBed.resetTestingModule();
    await configure([{ provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'pb-gulf-premium' }) } } }]);
    open();
    expect(component.priceBooks[0]?.id).not.toBe('pb-gulf-premium');
    expect(component.selectedPriceBook?.id).toBe('pb-gulf-premium');
    expect(component.entries.map(e => e.id)).toEqual(['pbe-12', 'pbe-13', 'pbe-14']);
  });

  it('serves Products in the CRM tab bar, the old product-leads address included', () => {
    const products = OPPORTUNITIES_ROUTES.find(r => r.path === 'products');
    expect(products?.component?.name).toBe('ProductListComponent');
    expect(OPPORTUNITIES_ROUTES.find(r => r.path === 'products/:id')?.component?.name).toBe('ProductDetailComponent');
    expect(OPPORTUNITIES_ROUTES.find(r => r.path === 'product-leads')?.redirectTo).toBe('products');
    // categories before :id, or it would be read as a product id
    const paths = OPPORTUNITIES_ROUTES.map(r => r.path);
    expect(paths.indexOf('products/categories')).toBeLessThan(paths.indexOf('products/:id'));
  });
});
