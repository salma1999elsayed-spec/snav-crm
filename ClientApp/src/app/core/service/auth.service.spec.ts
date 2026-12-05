import { TestBed } from '@angular/core/testing';
import { rememberSignedInUser } from '../../pages/CRM/shared/user-display.util';
import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { NgZone } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AuthInterceptor } from '../interceptor/auth.interceptor';
import { AUTH_TRANSPORT_HEADER, AuthError, AuthService, authUrl, refreshDelayMs } from './auth.service';
import { AuthSessionStore } from '../auth/auth-session.store';
import {
    AUTH_CHANNEL_NAME, AuthChannel, AuthMessage, LEGACY_REFRESH_TOKEN_KEY, RefreshLock, SESSION_FLAG_KEY, SessionFlagStorage,
} from '../auth/refresh-token.storage';
import {
    ImmediateRefreshLock, TEST_TENANT, TEST_USER, clearAuthStorage, rememberSession, settle, staffToken, tokenResponse,
} from '../auth/auth.testing';

/** Waits for BroadcastChannel delivery (a task in another "tab"). */
const delivered = () => new Promise(resolve => setTimeout(resolve, 50));

/** The next request to url, waiting for it up to ms (a BroadcastChannel message and a Web Lock come first). */
async function nextRequest(http: HttpTestingController, url: string, ms = 2000): Promise<TestRequest> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const found = http.match(url); // match() takes the requests it returns off the open list
        if (found.length === 1) { return found[0]; }
        if (found.length > 1) { throw new Error(`Expected one request to ${url}, found ${found.length}.`); }
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    return http.expectOne(url); // fails with the usual message
}

/** Login, refresh and logout go out in cookie transport: the header and credentials, never a refresh token. */
function expectCookieTransport(request: TestRequest): void {
    expect(request.request.headers.get(AUTH_TRANSPORT_HEADER)).toBe('cookie');
    expect(request.request.withCredentials).toBeTrue();
}

describe('AuthService', () => {
    // The user /api/auth/me named is remembered for the pages (dev auto sign-in): not carried into other specs.
    afterEach(() => rememberSignedInUser(null));
    let auth: AuthService;
    let http: HttpTestingController;

    const configure = (lock: RefreshLock = new ImmediateRefreshLock()) => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(), { provide: RefreshLock, useValue: lock }],
        });
        auth = TestBed.inject(AuthService);
        http = TestBed.inject(HttpTestingController);
    };

    beforeEach(() => clearAuthStorage());
    afterEach(() => {
        http?.verify();
        clearAuthStorage();
        TestBed.inject(AuthSessionStore).clear();
    });

    it('signs in in cookie transport: session from the claims, access token in memory, only a flag in localStorage', async () => {
        configure();
        const access = staffToken({ role: ['CRM.Admin'] });
        const signIn = auth.login('staff@example.com', 'pw');
        const request = http.expectOne(authUrl('login'));
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ email: 'staff@example.com', password: 'pw' });
        expectCookieTransport(request);
        request.flush(tokenResponse(access));

        const session = await signIn;
        expect(session.userId).toBe(TEST_USER);
        expect(session.tenantId).toBe(TEST_TENANT);
        expect(session.roles).toEqual(['CRM.Admin']);
        expect(auth.accessToken).toBe(access);
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBe('1');
        expect(localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull();
        expect(Object.values({ ...localStorage })).not.toContain(access);
    });

    it('turns a refused sign-in into an AuthError with the problem details', async () => {
        configure();
        const signIn = auth.login('x@example.com', 'wrong');
        http.expectOne(authUrl('login')).flush(
            { title: 'InvalidCredentials', detail: 'The e-mail or password is incorrect.', status: 401 },
            { status: 401, statusText: 'Unauthorized' });
        const error = await signIn.catch(e => e);
        expect(error).toEqual(jasmine.any(AuthError));
        expect(error.status).toBe(401);
        expect(error.title).toBe('InvalidCredentials');
        expect(auth.isSignedIn).toBeFalse();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
    });

    it('reports field errors and Retry-After', async () => {
        configure();
        const signup = auth.signup({ companyName: '', email: 'bad', password: 'short' });
        http.expectOne(authUrl('signup')).flush({ title: 'One or more validation errors occurred.', errors: { email: ['A valid e-mail address is required.'] } },
            { status: 400, statusText: 'Bad Request' });
        expect((await signup.catch(e => e)).errors['email']).toEqual(['A valid e-mail address is required.']);

        const forgot = auth.forgotPassword('a@example.com');
        http.expectOne(authUrl('forgot-password')).flush({ title: 'TooManyRequests' },
            { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '60' } });
        expect((await forgot.catch(e => e)).retryAfterSeconds).toBe(60);
    });

    it('calls the account endpoints with their bodies, without cookie transport', async () => {
        configure();
        const calls: [Promise<unknown>, string, unknown, object | null][] = [
            [auth.confirmEmail('u1', 't1'), 'confirm-email', { userId: 'u1', token: 't1' }, { tenantId: TEST_TENANT, slug: 's', status: 'Active' }],
            [auth.acceptInvite('u2', 't2', 'pw2'), 'accept-invite', { userId: 'u2', token: 't2', password: 'pw2' }, { status: 'Active' }],
            [auth.forgotPassword('a@example.com'), 'forgot-password', { email: 'a@example.com' }, { message: 'sent' }],
            [auth.resetPassword('u3', 't3', 'pw3'), 'reset-password', { userId: 'u3', token: 't3', password: 'pw3' }, null],
        ];
        for (const [promise, path, body, response] of calls) {
            const request = http.expectOne(authUrl(path));
            expect(request.request.body).withContext(path).toEqual(body);
            expect(request.request.headers.has(AUTH_TRANSPORT_HEADER)).withContext(path).toBeFalse();
            expect(request.request.withCredentials).withContext(path).toBeFalse();
            request.flush(response, { status: path === 'reset-password' ? 204 : 200, statusText: 'OK' });
            await promise;
        }
        expect(auth.isSignedIn).toBeFalse(); // none of them signs in
    });

    it('sends one refresh for concurrent callers, by cookie, with no token in the body', async () => {
        configure();
        rememberSession();
        const first = auth.refresh();
        const second = auth.refresh();
        const request = http.expectOne(authUrl('refresh')); // exactly one
        expectCookieTransport(request);
        expect(request.request.body).toEqual({});
        request.flush(tokenResponse(staffToken()));
        expect(await Promise.all([first, second])).toEqual(['ok', 'ok']);

        // A later refresh is a new request.
        const third = auth.refresh();
        http.expectOne(authUrl('refresh')).flush(tokenResponse(staffToken()));
        expect(await third).toBe('ok');
    });

    it('refreshes only once it holds the cross-tab lock, and only if a sign-in is still there', async () => {
        // A lock held by "another tab".
        let release!: () => void;
        const held = new Promise<void>(resolve => release = resolve);
        const lock = new ImmediateRefreshLock();
        lock.run = <T>(work: () => Promise<T>) => held.then(work);
        configure(lock);
        rememberSession();

        const refreshing = auth.refresh();
        await settle();
        http.expectNone(authUrl('refresh')); // waiting for the lock
        release();
        await settle();
        http.expectOne(authUrl('refresh')).flush(tokenResponse(staffToken())); // the browser sends the cookie as it is now
        expect(await refreshing).toBe('ok');
    });

    it('does not refresh after the lock when the other tab signed out meanwhile', async () => {
        let release!: () => void;
        const held = new Promise<void>(resolve => release = resolve);
        const lock = new ImmediateRefreshLock();
        lock.run = <T>(work: () => Promise<T>) => held.then(work);
        configure(lock);
        rememberSession();

        const refreshing = auth.refresh();
        await settle();
        localStorage.removeItem(SESSION_FLAG_KEY); // the other tab logged out while this one waited
        release();
        expect(await refreshing).toBe('invalid');
        http.expectNone(authUrl('refresh'));
    });

    it('signs out when the refresh is refused, clears the flag, and tells listeners and the other tabs', async () => {
        configure();
        rememberSession();
        TestBed.inject(AuthSessionStore).set(staffToken());
        const posted = spyOn(TestBed.inject(AuthChannel), 'post');
        let signedOut = 0;
        auth.signedOut$.subscribe(() => signedOut++);

        const refreshing = auth.refresh();
        http.expectOne(authUrl('refresh')).flush({ title: 'InvalidRefreshToken' }, { status: 401, statusText: 'Unauthorized' });
        expect(await refreshing).toBe('invalid');
        expect(auth.isSignedIn).toBeFalse();
        expect(auth.accessToken).toBeNull();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
        expect(signedOut).toBe(1);
        expect(posted).toHaveBeenCalledWith({ type: 'signed-out' });
    });

    it('stays signed in when the API cannot be reached', async () => {
        configure();
        rememberSession();
        TestBed.inject(AuthSessionStore).set(staffToken());
        const refreshing = auth.refresh();
        http.expectOne(authUrl('refresh')).error(new ProgressEvent('error'), { status: 0 });
        expect(await refreshing).toBe('unavailable');
        expect(auth.isSignedIn).toBeTrue();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBe('1');
    });

    it('logs out: clears memory and the flag first, then ends the sign-in on the server by cookie', async () => {
        configure();
        rememberSession();
        TestBed.inject(AuthSessionStore).set(staffToken());
        const posted = spyOn(TestBed.inject(AuthChannel), 'post');

        const out = auth.logout();
        expect(auth.isSignedIn).toBeFalse();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
        expect(posted).toHaveBeenCalledWith({ type: 'signed-out' });
        const request = http.expectOne(authUrl('logout'));
        expectCookieTransport(request);
        expect(request.request.body).toEqual({});
        request.flush(null, { status: 204, statusText: 'No Content' });
        await out;
    });

    it('logs out locally even when the server call fails, and without a sign-in sends nothing', async () => {
        configure();
        rememberSession();
        const out = auth.logout();
        http.expectOne(authUrl('logout')).error(new ProgressEvent('error'), { status: 0 });
        await expectAsync(out).toBeResolved();

        await auth.logout();
        http.expectNone(authUrl('logout'));
    });

    it('restore() with the session flag: resumes the sign-in, and removes the legacy stored access token', async () => {
        configure();
        localStorage.setItem('accessToken', 'legacy');
        rememberSession();
        const restoring = auth.restore();
        const request = http.expectOne(authUrl('refresh'));
        expectCookieTransport(request);
        expect(request.request.body).toEqual({});
        request.flush(tokenResponse(staffToken()));
        await restoring;
        expect(auth.isSignedIn).toBeTrue();
        expect(localStorage.getItem('accessToken')).toBeNull();
    });

    it('restore() without the flag: a signed-out visitor sends no refresh', async () => {
        configure();
        await auth.restore();
        http.expectNone(authUrl('refresh'));
        expect(auth.isSignedIn).toBeFalse();
        expect(auth.hasSession).toBeFalse();
    });

    it('restore() with the flag the API no longer honours: signed out, flag gone', async () => {
        configure();
        rememberSession();
        const restoring = auth.restore();
        http.expectOne(authUrl('refresh')).flush({ title: 'InvalidRefreshToken' }, { status: 401, statusText: 'Unauthorized' });
        await restoring;
        expect(auth.isSignedIn).toBeFalse();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
    });

    it('restore() moves an older build\'s stored refresh token into the cookie once, then deletes it', async () => {
        configure();
        localStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy-refresh');
        const restoring = auth.restore();
        const request = http.expectOne(authUrl('refresh'));
        expectCookieTransport(request);
        expect(request.request.body).toEqual({ refreshToken: 'legacy-refresh' });
        request.flush(tokenResponse(staffToken()));
        await restoring;
        expect(auth.isSignedIn).toBeTrue();
        expect(localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBe('1');

        // Never again: the next refresh goes by cookie only.
        const next = auth.refresh();
        const again = http.expectOne(authUrl('refresh'));
        expect(again.request.body).toEqual({});
        again.flush(tokenResponse(staffToken()));
        expect(await next).toBe('ok');
    });

    it('a refused legacy token is deleted too, and leaves the visitor signed out', async () => {
        configure();
        localStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy-expired');
        const restoring = auth.restore();
        http.expectOne(authUrl('refresh')).flush({ title: 'InvalidRefreshToken' }, { status: 401, statusText: 'Unauthorized' });
        await restoring;
        expect(auth.isSignedIn).toBeFalse();
        expect(localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull();
        expect(localStorage.getItem(SESSION_FLAG_KEY)).toBeNull();
    });

    it('a legacy token another tab already moved is not sent again (checked once the lock is held)', async () => {
        let release!: () => void;
        const held = new Promise<void>(resolve => release = resolve);
        const lock = new ImmediateRefreshLock();
        lock.run = <T>(work: () => Promise<T>) => held.then(work);
        configure(lock);
        localStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy-refresh');

        const restoring = auth.restore();
        await settle();
        // The other tab moved it into the cookie while this one waited.
        localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
        rememberSession();
        release();
        await settle();
        const request = http.expectOne(authUrl('refresh'));
        expect(request.request.body).toEqual({}); // the cookie, not the old token
        request.flush(tokenResponse(staffToken()));
        await restoring;
    });

    it('refreshes about a minute before the access token expires', () => {
        const now = Date.now();
        expect(refreshDelayMs(new Date(now + 15 * 60_000), now)).toBe(14 * 60_000);
        expect(refreshDelayMs(new Date(now + 90_000), now)).toBe(45_000);  // short tokens: half their life
        expect(refreshDelayMs(new Date(now - 5_000), now)).toBe(1_000);    // already expired: soon, not in a loop
    });
});

describe('AuthService across tabs (BroadcastChannel and Web Locks)', () => {
    // The user /api/auth/me named is remembered for the pages (dev auto sign-in): not carried into other specs.
    afterEach(() => rememberSignedInUser(null));
    let auth: AuthService;
    let http: HttpTestingController;
    let store: AuthSessionStore;
    let otherTab: BroadcastChannel;
    let heard: AuthMessage[];

    beforeEach(async () => {
        clearAuthStorage();
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()], // the real RefreshLock (Web Locks) and AuthChannel
        });
        auth = TestBed.inject(AuthService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        heard = [];
        otherTab = new BroadcastChannel(AUTH_CHANNEL_NAME);
        otherTab.onmessage = event => heard.push(event.data);
        await auth.restore(); // starts listening
    });
    afterEach(() => {
        otherTab.close();
        http.verify();
        store.clear();
        clearAuthStorage();
        TestBed.inject(AuthChannel).ngOnDestroy();
    });

    it('a log out in another tab signs this tab out', async () => {
        rememberSession();
        store.set(staffToken());
        let signedOut = 0;
        auth.signedOut$.subscribe(() => signedOut++);

        otherTab.postMessage({ type: 'signed-out' });
        await delivered();
        expect(auth.isSignedIn).toBeFalse();
        expect(signedOut).toBe(1);
        http.expectNone(authUrl('logout')); // the other tab already told the API
    });

    it('a sign-in in another tab is picked up by a signed-out tab, and a different user replaces this one', async () => {
        rememberSession();
        otherTab.postMessage({ type: 'signed-in', userId: TEST_USER });
        (await nextRequest(http, authUrl('refresh'))).flush(tokenResponse(staffToken()));
        await settle();
        expect(auth.session?.userId).toBe(TEST_USER);

        otherTab.postMessage({ type: 'signed-in', userId: TEST_USER }); // the same user: nothing to do
        await delivered();
        http.expectNone(authUrl('refresh'));

        otherTab.postMessage({ type: 'signed-in', userId: 'someone-else' });
        (await nextRequest(http, authUrl('refresh'))).flush(tokenResponse(staffToken({ sub: 'someone-else' })));
        await settle();
        expect(auth.session?.userId).toBe('someone-else');
    });

    it('tells the other tabs about its own sign-in and log out', async () => {
        const signIn = auth.login('staff@example.com', 'pw');
        http.expectOne(authUrl('login')).flush(tokenResponse(staffToken()));
        await signIn;
        const out = auth.logout();
        http.expectOne(authUrl('logout')).flush(null, { status: 204, statusText: 'No Content' });
        await out;
        await delivered();
        expect(heard).toEqual([{ type: 'signed-in', userId: TEST_USER }, { type: 'signed-out' }]);
    });

    it('two tabs refreshing at once go one after the other under the Web Lock', async () => {
        if (!(navigator as Navigator & { locks?: LockManager }).locks) {
            pending('Web Locks are not available in this browser');
        }
        rememberSession();
        // A second "tab": its own session store and channel, the same browser (HttpClient) and lock name.
        const secondTab = new AuthService(TestBed.inject(HttpClient), new AuthSessionStore(), new SessionFlagStorage(),
            new RefreshLock(), TestBed.inject(NgZone), new AuthChannel());

        try {
            const first = auth.refresh();
            const second = secondTab.refresh();
            const firstRequest = await nextRequest(http, authUrl('refresh'));
            await delivered();
            http.expectNone(authUrl('refresh')); // the other tab waits for the lock
            firstRequest.flush(tokenResponse(staffToken()));
            // Only now, so the browser sends the cookie the first refresh set.
            (await nextRequest(http, authUrl('refresh'))).flush(tokenResponse(staffToken()));
            expect(await Promise.all([first, second])).toEqual(['ok', 'ok']);
        } finally {
            secondTab.ngOnDestroy();
        }
    });
});

describe('AuthService.profile() (GET /api/auth/me)', () => {
    // The user /api/auth/me named is remembered for the pages (dev auto sign-in): not carried into other specs.
    afterEach(() => rememberSignedInUser(null));
    let auth: AuthService;
    let http: HttpTestingController;
    let store: AuthSessionStore;
    let router: Router;
    const originalMode = environment.devAuthMode;
    const me = authUrl('me');
    const profileOf = (userId: string, tenantName = 'Acme Trading') => ({
        userId, email: 'staff@example.com', displayName: 'Staff User', userType: 'InternalStaff', roles: [],
        tenant: { id: TEST_TENANT, name: tenantName, slug: 'acme', status: 'Active' }, contactId: null,
    });

    beforeEach(() => {
        environment.devAuthMode = 'real';
        clearAuthStorage();
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
                { provide: RefreshLock, useValue: new ImmediateRefreshLock() },
            ],
        });
        auth = TestBed.inject(AuthService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
    });
    afterEach(() => {
        http.verify();
        store.clear();
        environment.devAuthMode = originalMode;
        clearAuthStorage();
    });

    it('asks once with the access token and shares the answer', async () => {
        const token = staffToken();
        store.set(token);
        const first = firstValueFrom(auth.profile());
        const second = firstValueFrom(auth.profile());
        const request = http.expectOne(me);
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
        request.flush(profileOf(TEST_USER));
        expect((await first).tenant.name).toBe('Acme Trading');
        expect(await second).toEqual(await first);

        await firstValueFrom(auth.profile());
        http.expectNone(me);
        store.set(staffToken({ exp: Math.floor(Date.now() / 1000) + 7200 })); // a refresh of the same user keeps it
        await firstValueFrom(auth.profile());
        http.expectNone(me);
    });

    it('forgets the profile when another user signs in or the session ends', async () => {
        store.set(staffToken());
        const first = firstValueFrom(auth.profile());
        http.expectOne(me).flush(profileOf(TEST_USER));
        await first;

        store.set(staffToken({ sub: 'someone-else' }));
        const next = firstValueFrom(auth.profile());
        http.expectOne(me).flush(profileOf('someone-else', 'Other Co'));
        expect((await next).tenant.name).toBe('Other Co');

        store.clear();
        const signedOut = await firstValueFrom(auth.profile()).catch(e => e);
        expect(signedOut).toEqual(jasmine.any(AuthError));
        expect(signedOut.status).toBe(401);
        http.expectNone(me);
    });

    it('does not keep a failure, and never redirects to sign in', async () => {
        store.set(staffToken());
        const failing = firstValueFrom(auth.profile()).catch(e => e);
        http.expectOne(me).flush({ title: 'TenantInactive' }, { status: 403, statusText: 'Forbidden' });
        const error = await failing;
        expect(error).toEqual(jasmine.any(AuthError));
        expect(error.title).toBe('TenantInactive');
        expect(auth.isSignedIn).toBeTrue(); // a 403 does not end the sign-in

        const retry = firstValueFrom(auth.profile());
        http.expectOne(me).flush(profileOf(TEST_USER));
        await retry;

        // A 401 whose refresh is refused ends the session but, unlike page requests, does not navigate.
        auth.endSession();
        store.set(staffToken({ sub: 'third' }));
        const unauthorized = firstValueFrom(auth.profile()).catch(e => e);
        http.expectOne(me).flush({ title: 'UserUnavailable' }, { status: 401, statusText: 'Unauthorized' });
        await settle();
        http.expectOne(authUrl('refresh')).flush({ title: 'InvalidRefreshToken' }, { status: 401, statusText: 'Unauthorized' });
        expect((await unauthorized).status).toBe(401);
        expect(auth.isSignedIn).toBeFalse();
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('signed out in backend-auto-sign-in mode: asks for the API\'s dev user without a token', async () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        const done = firstValueFrom(auth.profile());
        const request = http.expectOne(me);
        expect(request.request.headers.has('Authorization')).toBeFalse();
        request.flush(profileOf('dev-manager'));
        expect((await done).userId).toBe('dev-manager');

        store.set(staffToken()); // a real sign-in replaces the dev user's profile
        const real = firstValueFrom(auth.profile());
        http.expectOne(me).flush(profileOf(TEST_USER));
        expect((await real).userId).toBe(TEST_USER);
    });
});
