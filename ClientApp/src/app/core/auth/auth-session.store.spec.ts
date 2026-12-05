import { TestBed } from '@angular/core/testing';
import { AuthSessionStore, currentAccessToken, sessionFromToken } from './auth-session.store';
import { AuthUtils, decodeJwt } from '../interceptor/auth.utils';
import { RefreshLock } from './refresh-token.storage';
import { TEST_TENANT, TEST_USER, staffToken, testJwt } from './auth.testing';

describe('sessionFromToken (JWT claims → session)', () => {
    it('reads sub, tid, utype, role, email, name and exp', () => {
        const exp = Math.floor(Date.now() / 1000) + 900;
        const session = sessionFromToken(testJwt({
            sub: TEST_USER, tid: TEST_TENANT, utype: 'InternalStaff', role: ['CRM.Admin', 'Sales'],
            email: 'a@example.com', name: 'Ünïcødé Name', exp,
        }))!;
        expect(session.userId).toBe(TEST_USER);
        expect(session.tenantId).toBe(TEST_TENANT);
        expect(session.userType).toBe('InternalStaff');
        expect(session.roles).toEqual(['CRM.Admin', 'Sales']);
        expect(session.email).toBe('a@example.com');
        expect(session.name).toBe('Ünïcødé Name');
        expect(session.expiresAt.getTime()).toBe(exp * 1000);
    });

    it('accepts a single role and no role', () => {
        expect(sessionFromToken(staffToken({ role: 'CRM.Admin' }))!.roles).toEqual(['CRM.Admin']);
        expect(sessionFromToken(staffToken())!.roles).toEqual([]);
    });

    it('is null without sub, tid, utype or exp, and for something that is not a JWT', () => {
        for (const missing of ['sub', 'tid', 'utype']) {
            const claims: Record<string, unknown> = { sub: TEST_USER, tid: TEST_TENANT, utype: 'InternalStaff' };
            delete claims[missing];
            expect(sessionFromToken(testJwt(claims))).withContext(missing).toBeNull();
        }
        expect(sessionFromToken(testJwt({ sub: TEST_USER, tid: TEST_TENANT, utype: 'InternalStaff', exp: 'soon' }))).toBeNull();
        expect(sessionFromToken('not-a-jwt')).toBeNull();
        expect(sessionFromToken(null)).toBeNull();
        expect(decodeJwt('a.%%%.c')).toBeNull();
    });

    it('tells expired tokens apart', () => {
        expect(AuthUtils.isTokenExpired(staffToken())).toBeFalse();
        expect(AuthUtils.isTokenExpired(staffToken({ exp: Math.floor(Date.now() / 1000) - 1 }))).toBeTrue();
        expect(AuthUtils.isTokenExpired(staffToken({ exp: Math.floor(Date.now() / 1000) + 5 }), 10)).toBeTrue();
        expect(AuthUtils.isTokenExpired(null)).toBeTrue();
    });
});

describe('AuthSessionStore', () => {
    let store: AuthSessionStore;

    beforeEach(() => store = TestBed.inject(AuthSessionStore));
    afterEach(() => store.clear());

    it('keeps the access token in memory only, with its session', () => {
        const token = staffToken();
        const keysBefore = localStorage.length;
        expect(store.set(token)?.userId).toBe(TEST_USER);
        expect(store.accessToken).toBe(token);
        expect(currentAccessToken()).toBe(token);
        expect(store.isSignedIn).toBeTrue();
        expect(localStorage.length).toBe(keysBefore);
        expect(Object.values({ ...localStorage })).not.toContain(token);
    });

    it('signs out on clear and on a token that is not a session', () => {
        const seen: (string | null)[] = [];
        store.session$.subscribe(s => seen.push(s?.userId ?? null));
        store.set(staffToken());
        store.set('garbage');
        expect(store.isSignedIn).toBeFalse();
        expect(currentAccessToken()).toBeNull();
        expect(seen).toEqual([null, TEST_USER, null]);
    });
});

describe('RefreshLock (Web Locks)', () => {
    it('never runs two refreshes at once', async () => {
        const lock = new RefreshLock();
        const log: string[] = [];
        const job = (name: string) => () => new Promise<string>(resolve => {
            log.push(`${name} start`);
            setTimeout(() => { log.push(`${name} end`); resolve(name); }, 20);
        });
        const results = await Promise.all([lock.run(job('a')), lock.run(job('b'))]);
        expect(results).toEqual(['a', 'b']);
        expect(log).toEqual(['a start', 'a end', 'b start', 'b end']);
    });
});
