import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Observable, delay, of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../pages/CRM/permission/permission.testing';
import { cellOperations } from './custom-grid-models/CellOperations';
import { CustomGridComponent } from './custom-grid.component';

/** A list page built on app-custom-grid2 (department, inbox, meetings, users). */
export interface GridPage {
    customGrid: CustomGridComponent;
    onEventChange(event: any): void;
    getSevedItems(event: any): void;
}

interface GridPageService {
    LoadDate(event: any): Observable<any>;
    delete(id: any): Observable<any>;
}

export interface GridPageCase {
    name: string;
    /** The NgModule that declares the page (compiled with its real imports, the grid included). */
    module: Type<unknown>;
    page: Type<GridPage>;
    /** The page's dataService class. */
    service: Type<GridPageService>;
    /** More stubs the page needs to finish loading (e.g. ModuleParameterService). */
    setup?: () => void;
}

/**
 * The grid row flows of a list page: after the server confirms a delete the row goes, an added row comes first,
 * a saved row is merged in, and the paginator's total follows. Runs the page with its real grid; only the page's
 * service (rows, delete) and the confirmation dialog (accepted at once) are stubbed.
 */
export function describeGridPageEdits(c: GridPageCase): void {
    describe(`${c.name}: grid rows after add, update and delete`, () => {
        const TOTAL = 12; // on the server, more than this page shows
        let fixture: ComponentFixture<GridPage>;
        let page: GridPage;
        let service: GridPageService;
        let toast: jasmine.Spy;

        beforeEach(async () => {
            TestBed.configureTestingModule({
                imports: [c.module],
                providers: [
                    provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
                    MessageService, ConfirmationService, provideAllPermissions(),
                ],
            });
            service = TestBed.inject(c.service);
            // Answers later, as the HTTP call does (the table asks while it is being rendered).
            spyOn(service, 'LoadDate').and.callFake(() => of({
                Data: [{ id: 'r1', name: 'One' }, { id: 'r2', name: 'Two' }], TotalCount: TOTAL,
            }).pipe(delay(0)));
            const confirmation = TestBed.inject(ConfirmationService);
            spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => {
                options.accept?.();
                return confirmation;
            });
            toast = spyOn(TestBed.inject(MessageService), 'add');
            c.setup?.();

            fixture = TestBed.createComponent(c.page);
            page = fixture.componentInstance;
            for (let i = 0; i < 3; i++) { // async ngOnInit, then the grid appears and loads its first page
                fixture.detectChanges();
                await fixture.whenStable();
            }
            fixture.detectChanges();
        });

        const grid = () => page.customGrid;
        const ids = () => grid().filteredData.map(row => row.id);
        const shownRows = () => (fixture.nativeElement as HTMLElement).querySelectorAll('app-custom-grid2 tbody tr').length;

        it('shows the rows the service loaded', () => {
            expect(grid()).withContext('the @ViewChild grid').toEqual(jasmine.any(CustomGridComponent));
            expect(ids()).toEqual(['r1', 'r2']);
            expect(grid().totalRecords).toBe(TOTAL);
            expect(shownRows()).toBe(2);
        });

        it('delete: once confirmed and done on the server, the row goes and the total drops', () => {
            const remove = spyOn(service, 'delete').and.returnValue(of({}));
            expect(() => page.onEventChange({ operationType: cellOperations.delete, item: grid().filteredData[0] })).not.toThrow();
            fixture.detectChanges();
            expect(remove).toHaveBeenCalledOnceWith('r1');
            expect(ids()).toEqual(['r2']);
            expect(grid().totalRecords).toBe(TOTAL - 1);
            expect(shownRows()).toBe(1);
            expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
        });

        it('delete refused by the server: the row stays', () => {
            spyOn(service, 'delete').and.returnValue(throwError(() => ({ status: 409, error: 'In use' })));
            page.onEventChange({ operationType: cellOperations.delete, item: grid().filteredData[1] });
            fixture.detectChanges();
            expect(ids()).toEqual(['r1', 'r2']);
            expect(grid().totalRecords).toBe(TOTAL);
            expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
        });

        it('add: a saved new row is shown first and counted', () => {
            expect(() => page.getSevedItems({ operation: cellOperations.add, item: { id: 'r3', name: 'Three' } })).not.toThrow();
            fixture.detectChanges();
            expect(ids()).toEqual(['r3', 'r1', 'r2']);
            expect(grid().totalRecords).toBe(TOTAL + 1);
            expect(shownRows()).toBe(3);
        });

        it('update: a saved row is merged into its own row only', () => {
            expect(() => page.getSevedItems({ operation: cellOperations.update, item: { id: 'r2', name: 'Two (edited)' } })).not.toThrow();
            fixture.detectChanges();
            expect(grid().filteredData).toEqual([{ id: 'r1', name: 'One' }, { id: 'r2', name: 'Two (edited)' }]);
            expect(grid().totalRecords).toBe(TOTAL);
        });
    });
}
