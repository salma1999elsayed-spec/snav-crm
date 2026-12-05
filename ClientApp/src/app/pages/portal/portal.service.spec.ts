import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpClient, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { PortalService, portalErrorMessage, portalUrl } from './portal.service';
import { AuthInterceptor } from '../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../core/auth/auth.testing';

describe('PortalService', () => {
    let portal: PortalService;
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
        portal = TestBed.inject(PortalService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken({ utype: 'PortalCustomer' }));
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const inTenant = (path: string) => portalUrl(path).replace('__tenant__', TEST_TENANT);

    it('calls api/{the user\'s tenant}/portal/v1/... with the access token', async () => {
        const done = firstValueFrom(portal.cases());
        const request = http.expectOne(inTenant('cases'));
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        request.flush([{ id: 'c1', subject: 'S', status: 'New', priority: 'Low', createdAt: '2026-11-27T10:00:00Z' }]);
        expect((await done).length).toBe(1);
    });

    it('opens a case with a trimmed subject and Medium by default', async () => {
        const done = firstValueFrom(portal.openCase({ subject: '  Printer offline  ', description: '   ' }));
        const request = http.expectOne(inTenant('cases'));
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ subject: 'Printer offline', description: null, priority: 'Medium' });
        request.flush({ id: 'new' }, { status: 201, statusText: 'Created' });
        expect((await done).id).toBe('new');
    });

    it('reads one case, the invoices and the profile', async () => {
        const one = firstValueFrom(portal.getCase('a/b'));
        http.expectOne(inTenant('cases/a%2Fb')).flush({ id: 'a/b' });
        expect((await one).id).toBe('a/b');

        const invoices = firstValueFrom(portal.invoices());
        http.expectOne(inTenant('invoices')).flush(null);
        expect(await invoices).toEqual([]);
    });

    it('asks for the profile once while it is known, and again after a failure', async () => {
        const profile = { contact: { id: 'k1', fullName: 'Mona Adel' }, account: null };
        const first = firstValueFrom(portal.me());
        const second = firstValueFrom(portal.me());
        http.expectOne(inTenant('me')).flush(profile);
        expect((await first).contact.fullName).toBe('Mona Adel');
        expect(await second).toEqual(await first);
        await firstValueFrom(portal.me());
        http.expectNone(inTenant('me'));

        portal.reset();
        const failing = firstValueFrom(portal.me()).catch(e => e);
        http.expectOne(inTenant('me')).flush({ title: 'PortalAccessUnavailable' }, { status: 403, statusText: 'Forbidden' });
        expect((await failing).status).toBe(403);
        const retry = firstValueFrom(portal.me());
        http.expectOne(inTenant('me')).flush(profile); // not kept
        await retry;
    });

    it('forgets the profile when another user signs in', async () => {
        const first = firstValueFrom(portal.me());
        http.expectOne(inTenant('me')).flush({ contact: { id: 'k1' }, account: null });
        await first;
        store.set(staffToken({ utype: 'PortalCustomer', sub: 'someone-else' }));
        const next = firstValueFrom(portal.me());
        http.expectOne(inTenant('me')).flush({ contact: { id: 'k2' }, account: null });
        expect((await next).contact.id).toBe('k2');
    });

    it('explains failures without revealing other customers\' records', () => {
        const error = (status: number, title?: string) => new HttpErrorResponse({ status, error: title ? { title } : null });
        expect(portalErrorMessage(error(403, 'PortalAccessUnavailable'))).toContain('portal access is not active');
        expect(portalErrorMessage(error(404), 'this case')).toBe('We could not find this case.');
        expect(portalErrorMessage(error(0))).toContain('cannot be reached');
        expect(portalErrorMessage(error(500), 'your invoices')).toContain('your invoices');
    });
});

describe('the staff shell on portal pages', () => {
    it('is not rendered on /portal or /auth', async () => {
        const { hidesStaffShell } = await import('../../layout/default-layout/default-layout.component');
        expect(hidesStaffShell('/portal')).toBeTrue();
        expect(hidesStaffShell('/portal/cases/1')).toBeTrue();
        expect(hidesStaffShell('/auth/login')).toBeTrue();
        expect(hidesStaffShell('/crm/leads')).toBeFalse();
        expect(hidesStaffShell('/portals')).toBeFalse();
    });
});
