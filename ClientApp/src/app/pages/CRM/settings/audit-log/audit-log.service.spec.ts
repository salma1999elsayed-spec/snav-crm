import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
    AuditLogService, FileDownloader, auditErrorMessage, auditLogUrl, auditParams, defaultExportName, fileNameFrom,
} from './audit-log.service';
import { AuthInterceptor } from '../../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../../core/auth/auth.testing';

const BOM = [0xEF, 0xBB, 0xBF];
const problemBlob = (body: object) => new Blob([JSON.stringify(body)], { type: 'application/problem+json' });

describe('AuditLogService', () => {
    let audit: AuditLogService;
    let http: HttpTestingController;
    let store: AuthSessionStore;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
            ],
        });
        audit = TestBed.inject(AuditLogService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken({ role: 'CRM.Admin' }));
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const inTenant = (path = '') => auditLogUrl(path).replace('__tenant__', TEST_TENANT);

    it('asks api/{tenant}/CRM/AuditLog/v1 for a page with the set filters only, dates in UTC', async () => {
        const from = new Date(2026, 10, 1);
        const done = firstValueFrom(audit.page({ from, to: null, action: 'Update', actorId: '  ', entityName: ' Account ', entityId: '' }, 2, 25));
        const request = http.expectOne(r => r.url === inTenant());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        const params = request.request.params;
        expect(params.keys().sort()).toEqual(['action', 'entityName', 'from', 'pageIndex', 'pageSize']);
        expect(params.get('from')).toBe(from.toISOString());
        expect(params.get('entityName')).toBe('Account');
        expect([params.get('pageIndex'), params.get('pageSize')]).toEqual(['2', '25']);
        request.flush({ items: [], pageIndex: 2, pageSize: 25, totalItems: 0, totalPages: 0 });
        expect((await done).pageIndex).toBe(2);
    });

    it('downloads the export as raw bytes (the BOM kept) with the API\'s file name', async () => {
        const done = firstValueFrom(audit.export({ entityId: 'acc-1' }));
        const request = http.expectOne(r => r.url === inTenant('export'));
        expect(request.request.responseType).toBe('blob');
        expect(request.request.params.get('entityId')).toBe('acc-1');
        expect(request.request.params.has('pageIndex')).toBeFalse();
        request.flush(new Blob([new Uint8Array([...BOM, 0x41, 0x2C, 0x42])], { type: 'text/csv' }), {
            headers: { 'Content-Disposition': `attachment; filename=audit-log-20261128-170056.csv; filename*=UTF-8''audit-log-20261128-170056.csv` },
        });

        const file = await done;
        expect(file.fileName).toBe('audit-log-20261128-170056.csv');
        expect(Array.from(new Uint8Array(await file.blob.arrayBuffer()))).toEqual([...BOM, 0x41, 0x2C, 0x42]);
    });

    it('names the file itself when the header cannot be read (cross-origin, not exposed)', async () => {
        const done = firstValueFrom(audit.export({}));
        http.expectOne(r => r.url === inTenant('export')).flush(new Blob(['x']));
        expect((await done).fileName).toMatch(/^audit-log-\d{8}-\d{6}\.csv$/);
    });

    it('reads file names from Content-Disposition, the UTF-8 form first', () => {
        expect(fileNameFrom(`attachment; filename="plain.csv"`)).toBe('plain.csv');
        expect(fileNameFrom('attachment; filename=bare.csv')).toBe('bare.csv');
        expect(fileNameFrom(`attachment; filename=fallback.csv; filename*=UTF-8''sp%C3%A9cial%20name.csv`)).toBe('spécial name.csv');
        expect(fileNameFrom('attachment')).toBeNull();
        expect(fileNameFrom(null)).toBeNull();
        expect(defaultExportName(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe('audit-log-20260102-030405.csv');
    });

    it('sends nothing for an empty filter', () => {
        expect(auditParams({}).keys()).toEqual([]);
        expect(auditParams({ from: null, actorId: '', action: null }).keys()).toEqual([]);
    });

    it('turns API failures into messages, reading problem bodies of blob responses too', async () => {
        const tooLarge = new HttpErrorResponse({ status: 400, error: problemBlob({
            title: 'ExportTooLarge', detail: 'The filters match 60000 audit rows; one export holds at most 50000.' }) });
        expect(await auditErrorMessage(tooLarge)).toBe('The filters match 60000 audit rows; one export holds at most 50000.');

        const invalid = new HttpErrorResponse({ status: 400, error: { title: 'One or more validation errors occurred.',
            errors: { to: ['\'to\' must be later than \'from\'.'] } } });
        expect(await auditErrorMessage(invalid)).toBe('\'to\' must be later than \'from\'.');

        expect(await auditErrorMessage(new HttpErrorResponse({ status: 400, error: 'not json' }))).toContain('filters are not valid');
        expect(await auditErrorMessage(new HttpErrorResponse({ status: 403, error: problemBlob({ title: 'Forbidden' }) })))
            .toBe('Only workspace administrators can see the audit log.');
        expect(await auditErrorMessage(new HttpErrorResponse({ status: 401 }))).toContain('Sign in again');
        expect(await auditErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('cannot be reached');
        expect(await auditErrorMessage(new HttpErrorResponse({ status: 500 }), 'the export')).toContain('loading the export');
        expect(await auditErrorMessage(new Error('boom'))).toContain('Something went wrong');
    });
});

describe('FileDownloader', () => {
    it('saves through a temporary link with the file name, then frees the blob URL', async () => {
        const blob = new Blob(['a,b'], { type: 'text/csv' });
        const create = spyOn(URL, 'createObjectURL').and.returnValue('blob:audit-test');
        const revoke = spyOn(URL, 'revokeObjectURL');
        let clicked: HTMLAnchorElement | null = null;
        spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) { clicked = this; });

        new FileDownloader().save(blob, 'audit-log-x.csv');

        expect(create).toHaveBeenCalledOnceWith(blob);
        expect(clicked!.download).toBe('audit-log-x.csv');
        expect(clicked!.href).toBe('blob:audit-test');
        expect(document.body.contains(clicked)).toBeFalse(); // the link is gone again
        await new Promise(resolve => setTimeout(resolve));
        expect(revoke).toHaveBeenCalledOnceWith('blob:audit-test');
    });
});
