import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, delay, of, throwError } from 'rxjs';
import { AuditLogComponent, filterOf } from './audit-log.component';
import { AuditLogFilter, AuditLogItem, AuditLogPage, AuditLogService, FileDownloader } from './audit-log.service';
import { SETTINGS_ROUTES } from '../settings.module';
import { adminGuard } from '../../../../core/guard/auth.guard';

const ROW: AuditLogItem = {
    id: 'r1', createdAt: '2026-11-28T10:00:00Z', action: 'Update', actorType: 'User', actorId: 'u1',
    actorEmail: 'admin@example.com', actorName: 'Ada Admin', ipAddress: '203.0.113.7', entityName: 'Account',
    entityId: 'acc-1', changes: [{ field: 'Name', old: 'Old Co', new: 'New Co' }], correlationId: 'c1',
};
const FAILED_LOGIN: AuditLogItem = {
    ...ROW, id: 'r2', action: 'LoginFailed', actorName: null, entityName: null, entityId: null, ipAddress: null,
    changes: [{ field: 'Reason', old: null, new: 'WrongPassword' }],
};
const page = (items: AuditLogItem[], totalItems = items.length): AuditLogPage =>
    ({ items, pageIndex: 1, pageSize: 50, totalItems, totalPages: Math.ceil(totalItems / 50) });
const problem = (status: number, body: object) =>
    new HttpErrorResponse({ status, error: new Blob([JSON.stringify(body)], { type: 'application/problem+json' }) });

describe('AuditLogComponent (/crm/settings/audit-log)', () => {
    let fixture: ComponentFixture<AuditLogComponent>;
    let component: AuditLogComponent;
    let audit: jasmine.SpyObj<AuditLogService>;
    let downloader: jasmine.SpyObj<FileDownloader>;
    let element: HTMLElement;

    async function create(first = of(page([ROW, FAILED_LOGIN], 120))): Promise<void> {
        audit.page.and.returnValue(first.pipe(delay(0))); // answers later, as HTTP does
        fixture = TestBed.createComponent(AuditLogComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        await settle();
    }

    /** Renders, and waits for answers and for error bodies being read (Blob.text() is not a task whenStable sees). */
    async function settle(): Promise<void> {
        for (let i = 0; i < 2; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise(resolve => setTimeout(resolve));
        }
        fixture.detectChanges();
    }

    const rows = () => Array.from(element.querySelectorAll('[data-test=audit-row]'));
    const text = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const lastPageCall = () => audit.page.calls.mostRecent().args as [AuditLogFilter, number, number];

    beforeEach(() => {
        audit = jasmine.createSpyObj<AuditLogService>('AuditLogService', ['page', 'export']);
        downloader = jasmine.createSpyObj<FileDownloader>('FileDownloader', ['save']);
        TestBed.configureTestingModule({
            imports: [AuditLogComponent],
            providers: [
                provideNoopAnimations(),
                { provide: AuditLogService, useValue: audit },
                { provide: FileDownloader, useValue: downloader },
            ],
        });
    });

    it('loads the first page, newest first as the API sends it, with actor, record and changes', async () => {
        await create();

        expect(audit.page).toHaveBeenCalledTimes(1);
        const [filter, pageIndex, pageSize] = lastPageCall();
        expect([pageIndex, pageSize]).toEqual([1, 50]);
        expect(filter).toEqual(filterOf({ from: null, to: null, action: null, actorId: '', entityName: '', entityId: '' }));

        expect(rows().length).toBe(2);
        const first = rows()[0].textContent!.replace(/\s+/g, ' ');
        expect(first).toContain('Ada Admin');
        expect(first).toContain('User · admin@example.com');
        expect(first).toContain('203.0.113.7');
        expect(first).toContain('Account');
        expect(first).toContain('Name: Old Co → New Co');
        const second = rows()[1].textContent!.replace(/\s+/g, ' ');
        expect(second).toContain('Login failed');
        expect(second).toContain('admin@example.com'); // no name: the e-mail
        expect(second).toContain('Reason: WrongPassword');
        expect(text('.p-paginator-current')).toBe('1–50 of 120');
    });

    it('applies the filters from the first page: whole days, trimmed text, the action', async () => {
        await create();
        component.form = { from: new Date(2026, 10, 1, 15, 30), to: new Date(2026, 10, 3, 8), action: 'Delete',
            actorId: ' u1 ', entityName: 'Account', entityId: '' };
        component.first = 100; // on page 3 before
        audit.page.and.returnValue(of(page([ROW])));

        (element.querySelector('[data-test=apply] button') as HTMLButtonElement).click();
        await settle();

        const [filter, pageIndex] = lastPageCall();
        expect(pageIndex).toBe(1);
        expect(filter.from).toEqual(new Date(2026, 10, 1));  // the start of the "from" day
        expect(filter.to).toEqual(new Date(2026, 10, 4));    // the end of the "to" day (the API's to is exclusive)
        expect(filter.action).toBe('Delete');
        expect(filter.actorId).toBe(' u1 ');                 // trimmed by the service when sent
        expect(filter.entityName).toBe('Account');
        expect(rows().length).toBe(1);
    });

    it('pages through the paginator and changes the page size', async () => {
        await create();
        audit.page.and.returnValue(of(page([ROW], 120)));

        (element.querySelector('.p-paginator-next') as HTMLButtonElement).click();
        await settle();
        expect(lastPageCall().slice(1)).toEqual([2, 50]);

        component.onLazyLoad({ first: 0, rows: 200 });
        expect(lastPageCall().slice(1)).toEqual([1, 200]);
    });

    it('clears the filters and loads again from the first page', async () => {
        await create();
        component.form.entityName = 'Lead';
        component.apply();
        expect(lastPageCall()[0].entityName).toBe('Lead');

        (element.querySelector('[data-test=clear] button') as HTMLButtonElement).click();
        await settle();
        expect(component.form.entityName).toBe('');
        expect(lastPageCall()[0].entityName).toBe('');
    });

    it('keeps only the latest page request when filters change quickly', async () => {
        await create();
        const slow = new Subject<AuditLogPage>();
        audit.page.and.returnValue(slow);
        component.apply();
        audit.page.and.returnValue(of(page([FAILED_LOGIN])));
        component.apply();
        slow.next(page([ROW, ROW, ROW])); // the first answer arrives late: ignored
        await settle();
        expect(rows().length).toBe(1);
        expect(slow.observed).toBeFalse();
    });

    it('exports the applied filters and saves the file under the name it came with', async () => {
        await create();
        component.form.entityId = 'acc-1';
        component.apply();
        component.form.entityId = 'typed-but-not-applied';
        const blob = new Blob(['﻿a,b'], { type: 'text/csv' });
        audit.export.and.returnValue(of({ blob, fileName: 'audit-log-20261128-170056.csv' }));

        (element.querySelector('[data-test=export] button') as HTMLButtonElement).click();
        await settle();

        expect(audit.export).toHaveBeenCalledOnceWith(jasmine.objectContaining({ entityId: 'acc-1' }));
        expect(downloader.save).toHaveBeenCalledOnceWith(blob, 'audit-log-20261128-170056.csv');
        expect(component.exporting).toBeFalse();
        expect(element.querySelector('[data-test=export-error]')).toBeNull();
    });

    it('says why an export was refused (too many rows) and keeps the table', async () => {
        await create();
        audit.export.and.returnValue(throwError(() => problem(400, { title: 'ExportTooLarge',
            detail: 'The filters match 60000 audit rows; one export holds at most 50000. Narrow the date range or add filters.' })));

        component.exportCsv();
        await settle();

        expect(text('[data-test=export-error]')).toContain('The filters match 60000 audit rows');
        expect(downloader.save).not.toHaveBeenCalled();
        expect(component.exporting).toBeFalse();
        expect(rows().length).toBe(2);
    });

    it('says so when the user is no admin, for the page and the export', async () => {
        await create(throwError(() => problem(403, { title: 'Forbidden' })));
        expect(text('[data-test=error]')).toBe('Only workspace administrators can see the audit log.');
        expect(rows().length).toBe(0);
        expect(text('[data-test=empty]')).toContain('No audit rows');

        audit.export.and.returnValue(throwError(() => problem(403, {})));
        component.exportCsv();
        await settle();
        expect(text('[data-test=export-error]')).toBe('Only workspace administrators can see the audit log.');
    });

    it('is reached at settings/audit-log behind adminGuard', () => {
        const route = SETTINGS_ROUTES.find(r => r.path === 'audit-log')!;
        expect(route.canActivate).toEqual([adminGuard]);
        expect(route.data).toEqual({ breadcrumb: 'Audit log' });
        expect(route.loadComponent).toBeDefined();
    });
});
