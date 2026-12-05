import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { CategoryDialogComponent } from './category-dialog.component';
import { CatalogSummary, Category, CategoryNode } from './category.models';
import { CategoryService } from './category.service';

describe('CategoryDialogComponent', () => {
  let fixture: ComponentFixture<CategoryDialogComponent>;

  const HW = 'a0a0a0a0-0000-4000-8000-000000000001';
  const SW = 'a0a0a0a0-0000-4000-8000-000000000002';
  const LAPTOPS = 'b0b0b0b0-0000-4000-8000-000000000001';
  const GAMING = 'b0b0b0b0-0000-4000-8000-000000000002';
  const OFFICE = 'b0b0b0b0-0000-4000-8000-000000000003';

  // New objects on every read, as the server's lists give once a write has dropped what the service held.
  const categories = {
    catalogs: () => of([
      { id: HW, name: 'Hardware', isActive: true },
      { id: SW, name: 'Software', isActive: true },
    ] as CatalogSummary[]),
    tree: () => of([
      { id: LAPTOPS, name: 'Laptops', path: 'Laptops', catalogId: HW, parentCategoryId: null },
      { id: GAMING, name: 'Gaming', path: 'Laptops › Gaming', catalogId: HW, parentCategoryId: LAPTOPS },
      { id: OFFICE, name: 'Office', path: 'Laptops › Office', catalogId: HW, parentCategoryId: LAPTOPS },
    ] as CategoryNode[]),
  };

  const gaming = {
    id: GAMING, name: 'Gaming', description: '', catalogId: HW, parentCategoryId: LAPTOPS, isActive: true, sortOrder: 0,
  } as Category;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CategoryDialogComponent],
      providers: [provideNoopAnimations(), { provide: CategoryService, useValue: categories }],
    });
    fixture = TestBed.createComponent(CategoryDialogComponent);
  });

  afterEach(() => fixture.destroy());

  const select = (id: string): HTMLSelectElement => fixture.debugElement.query(By.css(id)).nativeElement;
  const settle = () => {
    fixture.detectChanges();
    flush();
    fixture.detectChanges();
  };
  const show = (editing: Category | null) => {
    fixture.componentRef.setInput('editing', editing);
    fixture.componentRef.setInput('visible', true);
    settle();
  };
  const hide = () => {
    fixture.componentRef.setInput('visible', false);
    settle();
  };

  it('shows the saved catalog and parent each time the same subcategory is opened', fakeAsync(() => {
    show(gaming);
    expect(select('#cd-catalog').value).toBe(HW);
    expect(select('#cd-parent').value).toBe(LAPTOPS);

    hide();
    show(gaming);
    expect(select('#cd-catalog').value).toBe(HW);
    expect(select('#cd-parent').value).toBe(LAPTOPS);
  }));

  it('keeps the options and what they show when the lists are read again', fakeAsync(() => {
    show(gaming);
    const catalog = select('#cd-catalog').selectedOptions[0];
    const parent = select('#cd-parent').selectedOptions[0];

    fixture.componentInstance.loadLists();
    settle();

    expect(select('#cd-catalog').selectedOptions[0]).toBe(catalog);
    expect(select('#cd-parent').selectedOptions[0]).toBe(parent);
    expect(select('#cd-catalog').value).toBe(HW);
    expect(select('#cd-parent').value).toBe(LAPTOPS);
  }));
});
