import { TestBed } from '@angular/core/testing';
import { rememberSignedInUser } from '../../pages/CRM/shared/user-display.util';
import { HTTP_INTERCEPTORS, HttpClient, HttpContext, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment, getBaseUrl, getUrl } from 'src/environments/environment';
import { ANONYMOUS_AUTH_PATHS, AuthInterceptor, LOGIN_URL, isApiUrl, isSkippedUrl } from './auth.interceptor';
import { ErrorHandlerInterceptor, SUPPRESS_AUTH_REDIRECT } from './error-handler.interceptor';
import { authUrl } from '../service/auth.service';
import { AuthSessionStore } from '../auth/auth-session.store';
import { RefreshLock, SESSION_FLAG_KEY } from '../auth/refresh-token.storage';
import { ImmediateRefreshLock, TEST_TENANT, clearAuthStorage, rememberSession, settle, staffToken, tokenResponse } from '../auth/auth.testing';

describe('AuthInterceptor', () => {
    // The user /api/auth/me named is remembered for the pages (dev auto sign-in): not carried into other specs.
    afterEach(() => rememberSignedInUser(null));
    let http: HttpClient;
    let backend: HttpTestingController;
    let store: AuthSessionStore;
    let router: Router;
    const originalMode = environment.devAuthMode;
    const leads = () => `${getUrl('Leads')}page`;
    const leadsIn = (tenant: string) => leads().replace('__tenant__', tenant);

    beforeEach(() => {
        clearAuthStorage();
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: ErrorHandlerInterceptor, multi: true },
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
                { provide: RefreshLock, useValue: new ImmediateRefreshLock() },
            ],
        });
        http = TestBed.inject(HttpClient);
        backend = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        spyOnProperty(router, 'url').and.returnValue('/crm/leads');
    });

    afterEach(() => {
        backend.verify();
        environment.devAuthMode = originalMode;
        store.clear();
        clearAuthStorage();
    });

    const signIn = (token = staffToken()) => {
        store.set(token);
        rememberSession();
        return token;
    };
    const unauthorized = { status: 401, statusText: 'Unauthorized' };

    it('fills in the tenant from the token\'s "tid" and attaches the access token', async () => {
        const token = signIn();
        const done = firstValueFrom(http.post(leads(), {}));
        const request = backend.expectOne(leadsIn(TEST_TENANT));
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        request.flush({ items: [] });
        await done;
    });

    it('signed out in backend-auto-sign-in mode: the dev tenant and no token', async () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        const done = firstValueFrom(http.post(leads(), {}));
        const request = backend.expectOne(leadsIn(environment.localTenant));
        expect(request.request.headers.has('Authorization')).toBeFalse();
        request.flush({});
        await done;
    });

    it('signed out in real mode: no dev tenant', () => {
        environment.devAuthMode = 'real';
        http.post(leads(), {}).subscribe({ error: () => undefined });
        const request = backend.expectOne(leads()); // placeholder left: the API refuses it (401 without a token)
        expect(request.request.headers.has('Authorization')).toBeFalse();
        request.flush({}, { status: 400, statusText: 'Bad Request' });
    });

    it('sends public endpoints and static files as they are', async () => {
        signIn();
        for (const url of [authUrl('login'), `${getBaseUrl()}/api/dev/token`, 'assets/i18n/en.json', './assets/x.json']) {
            expect(isSkippedUrl(url)).withContext(url).toBeTrue();
            const done = firstValueFrom(http.post(url, {}));
            const request = backend.expectOne(url);
            expect(request.request.headers.has('Authorization')).withContext(url).toBeFalse();
            request.flush({});
            await done;
        }
        // A 401 from a public endpoint is not a reason to refresh or redirect.
        const failed = firstValueFrom(http.post(authUrl('login'), {})).catch(e => e);
        backend.expectOne(authUrl('login')).flush({ title: 'InvalidCredentials' }, unauthorized);
        expect((await failed).status).toBe(401);
        backend.expectNone(authUrl('refresh'));
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('sends no token to the anonymous /api/auth endpoints, but sends it to /api/auth/me', async () => {
        const token = signIn();
        for (const path of ANONYMOUS_AUTH_PATHS) {
            const url = authUrl(path);
            expect(isSkippedUrl(url)).withContext(url).toBeTrue();
            expect(isSkippedUrl(`${url}?x=1`)).withContext(`${url}?x=1`).toBeTrue();
            const done = firstValueFrom(http.post(url, {}));
            const request = backend.expectOne(url);
            expect(request.request.headers.has('Authorization')).withContext(url).toBeFalse();
            request.flush({});
            await done;
        }

        for (const url of [authUrl('me'), authUrl('login-history'), authUrl('me/sessions')]) {
            expect(isSkippedUrl(url)).withContext(url).toBeFalse();
        }
        const done = firstValueFrom(http.get(authUrl('me')));
        const request = backend.expectOne(authUrl('me'));
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        request.flush({});
        await done;

        // A 401 from /me is handled like any API call: one refresh, then the retry.
        const retried = firstValueFrom(http.get(authUrl('me')));
        backend.expectOne(authUrl('me')).flush({ title: 'UserUnavailable' }, unauthorized);
        await settle();
        const fresh = staffToken({ name: 'Fresh' });
        backend.expectOne(authUrl('refresh')).flush(tokenResponse(fresh));
        await settle();
        const retry = backend.expectOne(authUrl('me'));
        expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
        retry.flush({ userId: 'u' });
        await retried;
    });

    it('never sends the token to another site', async () => {
        signIn();
        expect(isApiUrl('https://example.org/api/x')).toBeFalse();
        const done = firstValueFrom(http.get('https://example.org/api/x'));
        const request = backend.expectOne('https://example.org/api/x');
        expect(request.request.headers.has('Authorization')).toBeFalse();
        request.flush({});
        await done;
    });

    it('on a 401 refreshes once and sends the request again with the new token', async () => {
        signIn();
        const fresh = staffToken({ name: 'Refreshed' });
        const result = firstValueFrom(http.post<{ ok: boolean }>(leads(), {}));
        backend.expectOne(leadsIn(TEST_TENANT)).flush({}, unauthorized);
        backend.expectOne(authUrl('refresh')).flush(tokenResponse(fresh));
        await settle();
        const retry = backend.expectOne(leadsIn(TEST_TENANT));
        expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
        retry.flush({ ok: true });
        expect(await result).toEqual({ ok: true });
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBe('1');
    });

    it('shares one refresh between parallel 401s', async () => {
        signIn();
        const a = firstValueFrom(http.post(leads(), { n: 1 }));
        const b = firstValueFrom(http.post(leads(), { n: 2 }));
        backend.match(leadsIn(TEST_TENANT)).forEach(r => r.flush({}, unauthorized));
        const refreshes = backend.match(authUrl('refresh'));
        expect(refreshes.length).toBe(1);
        refreshes[0].flush(tokenResponse(staffToken()));
        await settle();
        const retries = backend.match(leadsIn(TEST_TENANT));
        expect(retries.length).toBe(2);
        retries.forEach(r => r.flush({ retried: true }));
        expect(await Promise.all([a, b])).toEqual([{ retried: true }, { retried: true }]);
    });

    it('retries only once: a second 401 goes to the caller', async () => {
        signIn();
        const result = firstValueFrom(http.post(leads(), {})).catch(e => e);
        backend.expectOne(leadsIn(TEST_TENANT)).flush({}, unauthorized);
        backend.expectOne(authUrl('refresh')).flush(tokenResponse(staffToken()));
        await settle();
        backend.expectOne(leadsIn(TEST_TENANT)).flush({}, unauthorized);
        expect((await result).status).toBe(401);
        backend.expectNone(authUrl('refresh'));
    });

    it('when the refresh is refused: ends the session and sends the visitor to sign in, back here afterwards', async () => {
        signIn();
        const result = firstValueFrom(http.post(leads(), {})).catch(e => e);
        backend.expectOne(leadsIn(TEST_TENANT)).flush({}, unauthorized);
        backend.expectOne(authUrl('refresh')).flush({ title: 'InvalidRefreshToken' }, unauthorized);
        expect((await result).status).toBe(401);
        expect(store.isSignedIn).toBeFalse();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
        expect(router.navigate).toHaveBeenCalledWith([LOGIN_URL], { queryParams: { returnUrl: '/crm/leads' } });
    });

    it('without a stored sign-in a 401 goes straight to sign-in, with no refresh', async () => {
        const result = firstValueFrom(http.post(leads(), {})).catch(e => e);
        backend.expectOne(() => true).flush({}, unauthorized);
        expect((await result).status).toBe(401);
        backend.expectNone(authUrl('refresh'));
        expect(router.navigate).toHaveBeenCalledWith([LOGIN_URL], { queryParams: { returnUrl: '/crm/leads' } });
    });

    it('does not redirect a request marked SUPPRESS_AUTH_REDIRECT', async () => {
        signIn();
        const context = new HttpContext().set(SUPPRESS_AUTH_REDIRECT, true);
        const result = firstValueFrom(http.get(leads(), { context })).catch(e => e);
        backend.expectOne(leadsIn(TEST_TENANT)).flush({}, unauthorized);
        backend.expectOne(authUrl('refresh')).flush({}, unauthorized);
        expect((await result).status).toBe(401);
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('leaves the sign-in and storage alone on a 403 (TenantMismatch, TenantInactive, PortalAccessUnavailable)', async () => {
        const token = signIn();
        sessionStorage.setItem('mycrm.test.keep', 'yes');
        try {
            for (const title of ['TenantMismatch', 'TenantInactive', 'PortalAccessUnavailable']) {
                const result = firstValueFrom(http.post(leads(), {})).catch(e => e);
                backend.expectOne(leadsIn(TEST_TENANT)).flush({ title }, { status: 403, statusText: 'Forbidden' });
                const error = await result as HttpErrorResponse;
                expect(error.status).withContext(title).toBe(403);
                expect(error.error.title).toBe(title);
            }
            backend.expectNone(authUrl('refresh'));
            expect(store.accessToken).toBe(token);
            expect(localStorage.getItem(SESSION_FLAG_KEY)).toBe('1');
            expect(sessionStorage.getItem('mycrm.test.keep')).toBe('yes');
            expect(router.navigate).not.toHaveBeenCalled();
        } finally {
            sessionStorage.removeItem('mycrm.test.keep');
        }
    });

    it('refreshes before sending when the access token is about to expire', async () => {
        signIn(staffToken({ exp: Math.floor(Date.now() / 1000) + 5 }));
        const fresh = staffToken();
        const result = firstValueFrom(http.post(leads(), {}));
        backend.expectOne(authUrl('refresh')).flush(tokenResponse(fresh));
        await settle();
        const request = backend.expectOne(leadsIn(TEST_TENANT));
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
        request.flush({});
        await result;
    });
});
