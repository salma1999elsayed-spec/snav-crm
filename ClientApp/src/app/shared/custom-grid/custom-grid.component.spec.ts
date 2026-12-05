import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../pages/CRM/permission/permission.testing';
import { CustomGridModule2 } from './custom-grid.component';

import { CustomGridComponent } from './custom-grid.component';

describe('CustomGridComponent', () => {
  let component: CustomGridComponent;
  let fixture: ComponentFixture<CustomGridComponent>;
  // The tests grant every permission.

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      // Declared by CustomGridModule2 (same file), so the test uses that module.
      imports: [CustomGridModule2],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(CustomGridComponent);
    component = fixture.componentInstance;
    component.columnConfiguration = { columns: [], hasAction: false };
    component.gridInfo = { title: 'Test grid' };
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('row edits from the page (addnewItem, updateItem, deleteItem)', () => {
    let loaded: any[];

    beforeEach(() => {
      loaded = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
      component.filteredData = loaded;
      component.totalRecords = 30; // the server's total; this page shows two
    });

    it('addnewItem puts the row first, counts it, and gives the table a new array', () => {
      component.addnewItem({ id: 'c', name: 'C' });
      expect(component.filteredData.map(r => r.id)).toEqual(['c', 'a', 'b']);
      expect(component.totalRecords).toBe(31);
      expect(component.filteredData).not.toBe(loaded);
      expect(loaded.length).toBe(2); // the loaded page is not changed in place
    });

    it('updateItem merges into the row with that id only; an id not on this page changes nothing', () => {
      component.updateItem({ name: 'B (edited)', extra: 1 }, 'b');
      expect(component.filteredData).toEqual([{ id: 'a', name: 'A' }, { id: 'b', name: 'B (edited)', extra: 1 }]);
      expect(component.filteredData).not.toBe(loaded);
      expect(loaded[1].name).toBe('B');

      const before = component.filteredData;
      component.updateItem({ name: 'Z' }, 'zzz');
      expect(component.filteredData).toBe(before);
      expect(component.totalRecords).toBe(30);
    });

    it('deleteItem removes the row with that id and lowers the total only by what it removed', () => {
      component.deleteItem({ id: 'a' });
      expect(component.filteredData.map(r => r.id)).toEqual(['b']);
      expect(component.totalRecords).toBe(29);

      component.deleteItem({ id: 'not-here' });
      expect(component.filteredData.map(r => r.id)).toEqual(['b']);
      expect(component.totalRecords).toBe(29);

      component.totalRecords = 0;
      component.deleteItem({ id: 'b' });
      expect(component.totalRecords).toBe(0); // never below zero
      expect(() => component.deleteItem(null)).not.toThrow();
    });
  });
});
