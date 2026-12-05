import { LEGACY_REFRESH_TOKEN_KEY, RefreshLock, SESSION_FLAG_KEY } from './refresh-token.storage';

/** A JWT with these claims (unsigned: the browser only decodes). exp defaults to an hour from now. */
export function testJwt(claims: Record<string, unknown>): string {
    // UTF-8 bytes, base64url, as a real issuer writes them.
    const encode = (value: object) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
        .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}.signature`;
}

export const TEST_TENANT = '11111111-2222-4333-8444-555555555555';
export const TEST_USER = 'aaaaaaaa-0000-4000-8000-000000000001';

/** A staff access token of TEST_TENANT. */
export function staffToken(extra: Record<string, unknown> = {}): string {
    return testJwt({ sub: TEST_USER, tid: TEST_TENANT, utype: 'InternalStaff', email: 'staff@example.com', name: 'Staff User', ...extra });
}

/** The body of /api/auth/login and /refresh in cookie transport (the refresh token is only in the mycrm_rt cookie). */
export function tokenResponse(accessToken: string) {
    return {
        accessToken, tokenType: 'Bearer', expiresAtUtc: new Date(Date.now() + 3600_000).toISOString(),
        refreshTokenExpiresAtUtc: new Date(Date.now() + 14 * 86400_000).toISOString(),
        userId: TEST_USER, tenantId: TEST_TENANT, userType: 'InternalStaff',
    };
}

/** A sign-in this browser remembers (the session flag); the cookie itself is the browser's business. */
export function rememberSession(): void {
    localStorage.setItem(SESSION_FLAG_KEY, '1');
}

/** Forgets every auth key in localStorage (the flag and an older build's refresh token). */
export function clearAuthStorage(): void {
    localStorage.removeItem(SESSION_FLAG_KEY);
    localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY);
}

/** A RefreshLock that runs at once (no Web Locks), so requests go out synchronously in tests. */
export class ImmediateRefreshLock extends RefreshLock {
    override run<T>(work: () => Promise<T>): Promise<T> {
        return work();
    }
}

/** Lets pending promises and zero-delay timers run. */
export function settle(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}
