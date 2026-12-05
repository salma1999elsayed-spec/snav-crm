import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { catchError, firstValueFrom, Observable, shareReplay, Subject, tap, throwError, timeout } from 'rxjs';
import { rememberSignedInUser } from '../../pages/CRM/shared/user-display.util';
import { getBaseUrl } from 'src/environments/environment';
import { AuthSession, AuthSessionStore } from '../auth/auth-session.store';
import { AuthChannel, AuthMessage, RefreshLock, SessionFlagStorage } from '../auth/refresh-token.storage';
import { authMode } from '../interceptor/auth.utils';
import { SUPPRESS_AUTH_REDIRECT } from '../interceptor/error-handler.interceptor';

/** Whose profile is cached while signed out in backend-auto-sign-in mode (the API's dev user). */
const AUTO_SIGN_IN_USER = '(auto sign-in)';

/** The user a profile belongs to: the session's user, the auto-sign-in user, or nobody. */
function profileOwner(session: AuthSession | null): string | null {
    return session?.userId ?? (authMode() === 'backend-auto-sign-in' ? AUTO_SIGN_IN_USER : null);
}

// ---- the API's /api/auth contracts ----

/**
 * 200 of /login and /refresh in cookie transport (`X-Auth-Transport: cookie`): the access token. The refresh token
 * is set as the HttpOnly `mycrm_rt` cookie and never reaches this app.
 */
export interface AccessTokenResponse {
    accessToken: string;
    tokenType: string;
    expiresAtUtc: string;
    refreshTokenExpiresAtUtc: string;
    userId: string;
    tenantId: string;
    userType: string;
}

/** Header (and value) that asks /login, /refresh and /logout for the refresh cookie instead of body tokens. */
export const AUTH_TRANSPORT_HEADER = 'X-Auth-Transport';
export const COOKIE_TRANSPORT = 'cookie';

export interface SignupRequest {
    companyName: string;
    slug?: string | null;
    email: string;
    password: string;
    displayName?: string | null;
}

/**
 * 202 of /signup (also for an address that already has an account). devConfirmation: only from an API running in
 * Development, for a new workspace: what the confirmation e-mail's link carries.
 */
export interface SignupResult { status: string; message: string; devConfirmation?: { userId: string; token: string } | null; }

/** 200 of /confirm-email: the activated workspace. */
export interface ConfirmEmailResult { tenantId: string; slug: string; status: string; }

/** 200 of /accept-invite. */
export interface AcceptInviteResult { status: string; userId: string; email: string; tenantId: string; }

/** 200 of GET /api/auth/me: the signed-in user and their workspace, as the database has them now. */
export interface CurrentUser {
    userId: string;
    email: string | null;
    displayName: string | null;
    userType: string;
    roles: string[];
    tenant: { id: string; name: string; slug: string; status: string };
    /** A portal customer's CRM contact; null for staff. */
    contactId: string | null;
}

/** ok: new tokens. invalid: the sign-in is over (signed out). unavailable: the API could not be reached; still signed in. */
export type RefreshResult = 'ok' | 'invalid' | 'unavailable';

/** A refused /api/auth call: the API's problem details (title such as InvalidCredentials, field errors). */
export class AuthError extends Error {
    constructor(
        readonly status: number,
        readonly title: string | null,
        readonly detail: string | null,
        readonly errors: Record<string, string[]>,
        readonly retryAfterSeconds: number | null,
    ) {
        super(detail || title || `Request failed (${status})`);
        this.name = 'AuthError';
    }

    static from(error: unknown): AuthError {
        if (!(error instanceof HttpErrorResponse)) {
            return new AuthError(0, null, error instanceof Error ? error.message : 'The request failed.', {}, null);
        }
        const body = error.error && typeof error.error === 'object' ? error.error : {};
        const retryAfter = Number(error.headers?.get('Retry-After'));
        return new AuthError(error.status,
            typeof body.title === 'string' ? body.title : null,
            typeof body.detail === 'string' ? body.detail : null,
            body.errors && typeof body.errors === 'object' ? body.errors : {},
            Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
    }
}

/** Old builds kept the access token in localStorage under this key; it is removed on start. */
const LEGACY_ACCESS_TOKEN_KEY = 'accessToken';

const REQUEST_TIMEOUT_MS = 15_000;
const RETRY_AFTER_UNAVAILABLE_MS = 30_000;

/** When to refresh an access token that expires at expiresAt: a minute before, but not in a tight loop. */
export function refreshDelayMs(expiresAt: Date, now = Date.now()): number {
    const left = expiresAt.getTime() - now;
    return Math.max(left - 60_000, left / 2, 1_000);
}

/** The /api/auth/{path} URL (the base may already end in /api, as behind nginx). */
export function authUrl(path: string): string {
    const base = getBaseUrl().replace(/\/+$/, '');
    return `${base.endsWith('/api') ? base : `${base}/api`}/auth/${path}`;
}

/**
 * Sign-in against the MyCRM API (/api/auth/*), in cookie transport: login, refresh and logout send
 * `X-Auth-Transport: cookie` with credentials, and the refresh token lives only in the API's HttpOnly `mycrm_rt`
 * cookie. The access token is kept in memory only (AuthSessionStore). localStorage holds just a non-secret flag
 * (SessionFlagStorage), so a reload resumes the sign-in and a signed-out visitor costs no refresh call.
 *
 * Refresh tokens rotate and the API ends the whole sign-in when an old one comes back, so refreshes are
 * single-flight in this tab and run under a cross-tab lock (RefreshLock); the browser attaches the newest cookie
 * when the request goes out. Tabs tell each other about sign-in and sign-out (AuthChannel). The access token is
 * refreshed about a minute before it expires. A refresh token stored by an older build is moved into the cookie
 * once, on start.
 */
@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
    /** Emits when the sign-in ended without this tab asking: signed out in another tab, or the refresh was refused. */
    readonly signedOut$ = new Subject<void>();

    private refreshInFlight: Promise<RefreshResult> | null = null;
    private refreshTimer: ReturnType<typeof setTimeout> | null = null;
    private stopListening: (() => void) | null = null;
    private profileCache: { owner: string; profile$: Observable<CurrentUser> } | null = null;

    constructor(
        private readonly http: HttpClient,
        private readonly store: AuthSessionStore,
        private readonly flag: SessionFlagStorage,
        private readonly lock: RefreshLock,
        private readonly zone: NgZone,
        private readonly channel: AuthChannel,
    ) {
        // Another user (or nobody) signed in: forget the previous user's profile at once. Token refreshes of the
        // same user keep it.
        this.store.session$.subscribe(session => {
            if (this.profileCache && this.profileCache.owner !== profileOwner(session)) {
                this.profileCache = null;
            }
        });
    }

    get session$(): Observable<AuthSession | null> { return this.store.session$; }

    get session(): AuthSession | null { return this.store.session; }

    /** The access token, from memory; null when signed out. */
    get accessToken(): string | null { return this.store.accessToken; }

    get isSignedIn(): boolean { return this.store.isSignedIn; }

    /**
     * Whether a refresh can resume a sign-in: this browser has one (the session flag, or this tab is signed in, which
     * covers blocked storage), or a refresh token from an older build is still waiting to move into the cookie.
     */
    get hasSession(): boolean {
        return this.store.isSignedIn || this.flag.hasSession() || !!this.flag.legacyRefreshToken();
    }

    /**
     * On start (APP_INITIALIZER): resumes the sign-in (moving an older build's stored refresh token into the cookie
     * first) and follows the other tabs. A signed-out visitor sends nothing. Never throws.
     */
    async restore(): Promise<void> {
        try { localStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY); } catch { /* storage blocked */ }
        this.listen();
        if (this.flag.hasSession() || this.flag.legacyRefreshToken()) {
            await this.refresh();
        }
    }

    /** POST /api/auth/login. Throws AuthError (401 InvalidCredentials, 403 TenantInactive, 429, ...). */
    async login(email: string, password: string): Promise<AuthSession> {
        const response = await this.post<AccessTokenResponse>('login', { email, password }, true);
        this.listen();
        const session = this.apply(response);
        this.channel.post({ type: 'signed-in', userId: session.userId });
        return session;
    }

    /** A new access token (and a rotated refresh cookie). Concurrent calls share one request. */
    refresh(): Promise<RefreshResult> {
        if (!this.refreshInFlight) {
            this.refreshInFlight = this.refreshUnderLock().finally(() => this.refreshInFlight = null);
        }
        return this.refreshInFlight;
    }

    /**
     * GET /api/auth/me: the signed-in user (in backend-auto-sign-in mode, signed out: the API's dev user) and their
     * workspace. Asked once per user and shared; a failure is not kept, so the next call asks again. Fails with
     * AuthError (401 when signed out or the user is no longer available, 403 TenantInactive). Never redirects.
     */
    profile(): Observable<CurrentUser> {
        const owner = profileOwner(this.store.session);
        if (!owner) {
            return throwError(() => new AuthError(401, 'NotSignedIn', 'Not signed in.', {}, null));
        }
        if (this.profileCache?.owner !== owner) {
            const profile$: Observable<CurrentUser> = this.http
                .get<CurrentUser>(authUrl('me'), { context: new HttpContext().set(SUPPRESS_AUTH_REDIRECT, true) })
                .pipe(
                    timeout(REQUEST_TIMEOUT_MS),
                    // Who is signed in, for the pages, when no token says it (dev auto sign-in).
                    tap(user => rememberSignedInUser({ id: user.userId, name: user.displayName || user.email || '' })),
                    catchError(error => {
                        if (this.profileCache?.profile$ === profile$) { this.profileCache = null; }
                        return throwError(() => AuthError.from(error));
                    }),
                    shareReplay({ bufferSize: 1, refCount: false }),
                );
            this.profileCache = { owner, profile$ };
        }
        return this.profileCache.profile$;
    }

    /** Ends this sign-in here and on the server (POST /api/auth/logout); other tabs follow. Never throws. */
    async logout(): Promise<void> {
        rememberSignedInUser(null);
        const hadSession = this.hasSession;
        const legacy = this.flag.legacyRefreshToken(); // not moved into the cookie yet: end its sign-in too
        this.endSession();
        this.channel.post({ type: 'signed-out' });
        if (hadSession) {
            try {
                await this.post<void>('logout', legacy ? { refreshToken: legacy } : {}, true); // the API clears mycrm_rt
            } catch { /* signed out locally either way */ }
        }
    }

    /** Ends the sign-in in this browser only (the API refused it): memory, the session flag and any legacy token. */
    endSession(): void {
        this.clearTimer();
        this.store.clear();
        this.flag.markSignedOut();
        this.flag.clearLegacyRefreshToken();
    }

    /** POST /api/auth/signup → 202. Throws AuthError (400 with field errors, 409 SlugTaken, 429). */
    signup(request: SignupRequest): Promise<SignupResult> {
        return this.post<SignupResult>('signup', request);
    }

    /** POST /api/auth/confirm-email. Throws AuthError (400 InvalidConfirmation, 403 TenantInactive). */
    confirmEmail(userId: string, token: string): Promise<ConfirmEmailResult> {
        return this.post<ConfirmEmailResult>('confirm-email', { userId, token });
    }

    /** POST /api/auth/accept-invite: sets the first password. Throws AuthError (400 InvalidInvitation or field errors). */
    acceptInvite(userId: string, token: string, password: string): Promise<AcceptInviteResult> {
        return this.post<AcceptInviteResult>('accept-invite', { userId, token, password });
    }

    /** POST /api/auth/forgot-password: the same 202 for every address. Throws AuthError only for 429 or no connection. */
    async forgotPassword(email: string): Promise<void> {
        await this.post<unknown>('forgot-password', { email });
    }

    /** POST /api/auth/reset-password → 204 (every sign-in of the user ends). Throws AuthError (400 InvalidResetToken or field errors). */
    async resetPassword(userId: string, token: string, password: string): Promise<void> {
        await this.post<unknown>('reset-password', { userId, token, password });
    }

    ngOnDestroy(): void {
        this.clearTimer();
        this.stopListening?.();
        this.stopListening = null;
    }

    // ---- internals ----

    private refreshUnderLock(): Promise<RefreshResult> {
        return this.lock.run(async () => {
            // Decide only now, holding the lock: while this tab waited, another one may have refreshed (the browser
            // sends the cookie as it stands now), signed out, or already moved the legacy token into the cookie.
            const legacy = this.flag.legacyRefreshToken();
            if (!legacy && !this.flag.hasSession() && !this.store.isSignedIn) {
                this.signOutLocally();
                return 'invalid';
            }
            try {
                // With a cookie the API uses the cookie; the legacy token in the body counts only when there is none.
                const response = await this.post<AccessTokenResponse>('refresh', legacy ? { refreshToken: legacy } : {}, true);
                if (legacy) { this.flag.clearLegacyRefreshToken(); }
                this.apply(response);
                return 'ok';
            } catch (error) {
                if (error instanceof AuthError && (error.status === 401 || error.status === 403)) {
                    // Expired, revoked or reused (401), or the workspace is no longer active (403): for every tab.
                    if (legacy) { this.flag.clearLegacyRefreshToken(); }
                    this.flag.markSignedOut();
                    this.signOutLocally();
                    this.channel.post({ type: 'signed-out' });
                    return 'invalid';
                }
                if (this.store.isSignedIn) { this.schedule(RETRY_AFTER_UNAVAILABLE_MS); }
                return 'unavailable';
            }
        });
    }

    private apply(response: AccessTokenResponse): AuthSession {
        const session = this.store.set(response.accessToken);
        if (!session) {
            throw new AuthError(0, 'InvalidToken', 'The server returned an access token this app cannot read.', {}, null);
        }
        this.flag.markSignedIn();
        this.schedule(refreshDelayMs(session.expiresAt));
        return session;
    }

    private signOutLocally(): void {
        const wasSignedIn = this.store.isSignedIn;
        this.clearTimer();
        this.store.clear();
        if (wasSignedIn) { this.signedOut$.next(); }
    }

    private schedule(delayMs: number): void {
        this.clearTimer();
        // Outside Angular so a pending timer never keeps the app "unstable"; the refresh itself runs inside it.
        this.zone.runOutsideAngular(() => {
            this.refreshTimer = setTimeout(() => this.zone.run(() => { this.refreshTimer = null; void this.refresh(); }), delayMs);
        });
    }

    private clearTimer(): void {
        if (this.refreshTimer !== null) {
            clearTimeout(this.refreshTimer);
            this.refreshTimer = null;
        }
    }

    private listen(): void {
        if (!this.stopListening) {
            this.stopListening = this.channel.listen(message => this.zone.run(() => this.follow(message)));
        }
    }

    /** What another tab did. A refresh elsewhere needs nothing: this tab's next refresh sends the cookie as it is then. */
    private follow(message: AuthMessage): void {
        if (message.type === 'signed-out') {
            this.signOutLocally();
            return;
        }
        const session = this.store.session;
        if (!session || (message.userId && message.userId !== session.userId)) {
            void this.refresh(); // signed in elsewhere (or as someone else): pick that sign-in up
        }
    }

    /** POSTs to /api/auth/{path}; with cookieTransport, as `X-Auth-Transport: cookie` with credentials (the cookie). */
    private async post<T>(path: string, body: unknown, cookieTransport = false): Promise<T> {
        const options = cookieTransport
            ? { headers: new HttpHeaders({ [AUTH_TRANSPORT_HEADER]: COOKIE_TRANSPORT }), withCredentials: true }
            : {};
        try {
            return await firstValueFrom(this.http.post<T>(authUrl(path), body, options).pipe(timeout(REQUEST_TIMEOUT_MS)));
        } catch (error) {
            throw AuthError.from(error);
        }
    }
}
