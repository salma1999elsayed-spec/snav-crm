import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from 'src/environments/environment';
import { AuthSessionStore } from '../auth/auth-session.store';
import { SessionFlagStorage } from '../auth/refresh-token.storage';
import { DEV_USER_STORAGE_KEY, DevUserSwitchService } from './dev-user-switch.service';

/** An unsigned JWT with the claims the app reads (the browser never checks signatures). */
function jwt(claims: Record<string, unknown>): string {
    const part = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `${part({ alg: 'none' })}.${part(claims)}.sig`;
}

const ADMIN_ID = '0d5e7a01-0000-4000-8000-000000000004';
const adminToken = (minutes = 15) => jwt({
    sub: ADMIN_ID, tid: 't1', utype: 'InternalStaff', role: ['CRM.Admin'], name: 'Dev Workspace Admin',
    email: 'admin@example.com', exp: Math.floor(Date.now() / 1000) + minutes * 60,
});

describe('DevUserSwitchService (development only)', () => {
    let service: DevUserSwitchService;
    let store: AuthSessionStore;
    let http: HttpTestingController;
    let hasRealSession: boolean;
    const originalMode = environment.devAuthMode;

    const answer = (token = adminToken()) => {
        const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/api/dev/token'));
        expect(req.request.body).toEqual({ user: 'admin' });
        req.flush({ accessToken: token, tokenType: 'Bearer', expiresAtUtc: '', userId: ADMIN_ID, email: 'admin@example.com', tenantId: 't1', userType: 'InternalStaff' });
    };

    beforeEach(() => {
        environment.devAuthMode = 'backend-auto-sign-in';
        hasRealSession = false;
        try { sessionStorage.removeItem(DEV_USER_STORAGE_KEY); } catch { /* blocked */ }
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(),
                { provide: SessionFlagStorage, useValue: { hasSession: () => hasRealSession } }],
        });
        service = TestBed.inject(DevUserSwitchService);
        store = TestBed.inject(AuthSessionStore);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        service.ngOnDestroy();
        store.clear();
        http.verify();
        environment.devAuthMode = originalMode;
        try { sessionStorage.removeItem(DEV_USER_STORAGE_KEY); } catch { /* blocked */ }
    });

    it('asks /api/dev/token for admin without a password and makes it the session', async () => {
        const done = service.switchTo('admin');
        answer();
        const session = await done;
        expect(session.roles).toEqual(['CRM.Admin']);
        expect(store.session?.userId).toBe(ADMIN_ID);
        expect(service.current).toBe('admin');
        expect(sessionStorage.getItem(DEV_USER_STORAGE_KEY)).toBe('admin'); // the name only, never the token
    });

    it('goes back to the auto sign-in user, and a sign-out ends the switch', async () => {
        const done = service.switchTo('admin');
        answer();
        await done;
        service.backToAutoSignIn();
        expect(store.session).toBeNull();
        expect(service.current).toBeNull();
        expect(sessionStorage.getItem(DEV_USER_STORAGE_KEY)).toBeNull();

        const again = service.switchTo('admin');
        answer();
        await again;
        store.clear(); // Log out, or a refused refresh
        expect(service.current).toBeNull();
        expect(sessionStorage.getItem(DEV_USER_STORAGE_KEY)).toBeNull();
    });

    it('switches again after a reload, unless a real sign-in is being resumed', async () => {
        sessionStorage.setItem(DEV_USER_STORAGE_KEY, 'admin');
        const restored = service.restore();
        answer();
        await restored;
        expect(store.session?.userId).toBe(ADMIN_ID);

        store.clear();
        sessionStorage.setItem(DEV_USER_STORAGE_KEY, 'admin');
        hasRealSession = true;
        await service.restore();
        http.expectNone(r => r.url.endsWith('/api/dev/token'));
        expect(store.session).toBeNull();
    });

    it('fetches a new token a minute before the current one expires', fakeAsync(() => {
        void service.switchTo('admin');
        answer(adminToken(2));
        tick();
        tick(60_000 + 1_000);
        answer();
        tick();
        expect(service.current).toBe('admin');
        service.backToAutoSignIn(); // the next renewal is scheduled: stop it
    }));

    it('is not offered, and refuses, outside backend-auto-sign-in mode', async () => {
        environment.devAuthMode = 'real';
        expect(service.available).toBeFalse();
        await expectAsync(service.switchTo('admin')).toBeRejected();
        http.expectNone(r => r.url.endsWith('/api/dev/token'));
    });
});
