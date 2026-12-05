import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { decodeJwt } from '../interceptor/auth.utils';

/** The API's user types (claim "utype"). */
export type UserType = 'InternalStaff' | 'PortalCustomer' | 'SystemIntegration';

export const ADMIN_ROLE = 'CRM.Admin';

/** Who is signed in, from the access token's claims. */
export interface AuthSession {
    userId: string;              // sub
    tenantId: string;            // tid
    userType: UserType | string; // utype
    roles: string[];             // role (one value or a list)
    email: string | null;
    name: string | null;
    expiresAt: Date;             // exp of the access token
}

/** The session the claims of an access token describe; null when the token lacks sub, tid, utype or exp. */
export function sessionFromToken(token: string | null | undefined): AuthSession | null {
    const claims = decodeJwt(token);
    if (!claims) { return null; }
    const text = (key: string): string | null => {
        const value = claims[key];
        return typeof value === 'string' && value.trim() ? value.trim() : null;
    };
    const userId = text('sub');
    const tenantId = text('tid');
    const userType = text('utype');
    const exp = claims['exp'];
    if (!userId || !tenantId || !userType || typeof exp !== 'number') { return null; }
    const role = claims['role'];
    const roles = (Array.isArray(role) ? role : typeof role === 'string' ? [role] : [])
        .map(r => String(r).trim()).filter(Boolean);
    return { userId, tenantId, userType, roles, email: text('email'), name: text('name'), expiresAt: new Date(exp * 1000) };
}

// The access token lives in memory only (never in storage). Kept at module level too, for the plain functions
// that need the signed-in user without dependency injection (pages/CRM/shared/user-display.util.ts).
let accessTokenInMemory: string | null = null;

/** The current access token (memory only); null when signed out. */
export function currentAccessToken(): string | null {
    return accessTokenInMemory;
}

/**
 * Holds the signed-in session and its access token in memory. Written by AuthService; read by the interceptor,
 * the guards and PermissionService. Has no dependencies, so anything can inject it.
 */
@Injectable({ providedIn: 'root' })
export class AuthSessionStore {
    private readonly sessionSubject = new BehaviorSubject<AuthSession | null>(null);

    /** The session, and every change to it (null = signed out). */
    readonly session$: Observable<AuthSession | null> = this.sessionSubject.asObservable();

    get session(): AuthSession | null { return this.sessionSubject.value; }

    get accessToken(): string | null { return accessTokenInMemory; }

    get isSignedIn(): boolean { return this.sessionSubject.value !== null; }

    /** Sets the access token and the session it describes; a token that is not a valid session signs out. */
    set(accessToken: string): AuthSession | null {
        const session = sessionFromToken(accessToken);
        accessTokenInMemory = session ? accessToken : null;
        this.sessionSubject.next(session);
        return session;
    }

    clear(): void {
        accessTokenInMemory = null;
        if (this.sessionSubject.value !== null) { this.sessionSubject.next(null); }
    }
}

/** Sets the in-memory access token directly. Tests only: the app goes through AuthService. */
export function setAccessTokenForTesting(token: string | null): void {
    accessTokenInMemory = token;
}
