import { HttpClient } from '@angular/common/http';
import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { environment, getBaseUrl } from 'src/environments/environment';
import { AuthSession, AuthSessionStore } from '../auth/auth-session.store';
import { SessionFlagStorage } from '../auth/refresh-token.storage';
import { authMode } from '../interceptor/auth.utils';

/** 200 of POST /api/dev/token (Development only). */
export interface DevTokenResponse {
    accessToken: string;
    tokenType: string;
    expiresAtUtc: string;
    userId: string;
    email: string;
    tenantId: string;
    userType: string;
}

/** The dev users the API's /api/dev/token knows (DevAuth.cs). */
export type DevUserKey = 'manager' | 'rep' | 'admin' | 'portal';

/** This tab's switched dev user, by name only (never the token): a reload switches again. */
export const DEV_USER_STORAGE_KEY = 'mycrm.devUser';

const REQUEST_TIMEOUT_MS = 15_000;

/** The POST /api/dev/token URL (the base may already end in /api, as behind nginx). */
export function devTokenUrl(): string {
    const base = getBaseUrl().replace(/\/+$/, '');
    return `${base.endsWith('/api') ? base : `${base}/api`}/dev/token`;
}

/**
 * Development only (backend-auto-sign-in mode, never a production build): switches this tab to another dev user,
 * e.g. "admin" to open the workspace-admin pages (Settings › Channels), without a password. It asks the API's
 * POST /api/dev/token for that user's access token and puts it in the session (AuthSessionStore), so every request
 * carries it and the guards, the permissions and the user menu follow. The token is in memory only, as usual; the
 * user's name is kept in sessionStorage so a reload switches again. A new token is fetched a minute before the
 * current one expires (they last 15 minutes). "Back" drops the token: the API's auto sign-in user again. A sign-out,
 * or a real sign-in as someone else, ends the switch.
 */
@Injectable({ providedIn: 'root' })
export class DevUserSwitchService implements OnDestroy {
    /** The dev user this tab switched to; null when it shows the API's auto sign-in user (or a real sign-in). */
    current: DevUserKey | null = null;
    private currentUserId: string | null = null;
    private renewTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(
        private readonly http: HttpClient,
        private readonly store: AuthSessionStore,
        private readonly flag: SessionFlagStorage,
        private readonly zone: NgZone,
    ) {
        // Signed out (Log out, a refused refresh) or signed in as someone else: the switch is over.
        this.store.session$.subscribe(session => {
            if (this.current && session?.userId !== this.currentUserId) { this.forget(); }
        });
    }

    /** Whether switching is offered: a development build whose API signs requests in as its dev user. */
    get available(): boolean {
        return !environment.production && authMode() === 'backend-auto-sign-in';
    }

    /**
     * Switches this tab to a dev user (POST /api/dev/token with { user }). Throws when switching is not offered or
     * the API refuses (an unknown user, or an API not in Development: the endpoint does not exist there).
     */
    async switchTo(user: DevUserKey): Promise<AuthSession> {
        if (!this.available) { throw new Error('Switching dev users is only available in development.'); }
        const response = await firstValueFrom(
            this.http.post<DevTokenResponse>(devTokenUrl(), { user }).pipe(timeout(REQUEST_TIMEOUT_MS)));
        // Set before the session changes, so the session$ listener above sees the new user as this switch.
        this.current = user;
        this.currentUserId = response.userId;
        const session = this.store.set(response.accessToken);
        if (!session) {
            this.forget();
            throw new Error('The API returned a token this app cannot read.');
        }
        this.currentUserId = session.userId;
        this.remember(user);
        this.scheduleRenewal(session.expiresAt);
        return session;
    }

    /** Back to the API's auto sign-in user: the switched token is dropped. */
    backToAutoSignIn(): void {
        const wasSwitched = !!this.current;
        this.forget();
        if (wasSwitched) { this.store.clear(); }
    }

    /**
     * On start (APP_INITIALIZER): switches again to the dev user this tab had, unless a real sign-in is being resumed
     * (it takes precedence). Never throws: without the API the tab is the auto sign-in user.
     */
    async restore(): Promise<void> {
        const user = this.remembered();
        if (!user || !this.available || this.flag.hasSession()) { return; }
        try { await this.switchTo(user); } catch { this.forget(); }
    }

    ngOnDestroy(): void {
        this.clearTimer();
    }

    private scheduleRenewal(expiresAt: Date): void {
        this.clearTimer();
        const delay = Math.max(expiresAt.getTime() - Date.now() - 60_000, 5_000);
        const user = this.current;
        // Outside Angular so a pending timer never keeps the app "unstable".
        this.zone.runOutsideAngular(() => {
            this.renewTimer = setTimeout(() => this.zone.run(() => {
                this.renewTimer = null;
                if (user && this.current === user) { void this.switchTo(user).catch(() => this.backToAutoSignIn()); }
            }), delay);
        });
    }

    private forget(): void {
        this.clearTimer();
        this.current = null;
        this.currentUserId = null;
        this.remember(null);
    }

    private clearTimer(): void {
        if (this.renewTimer !== null) {
            clearTimeout(this.renewTimer);
            this.renewTimer = null;
        }
    }

    private remember(user: DevUserKey | null): void {
        try {
            if (user) { sessionStorage.setItem(DEV_USER_STORAGE_KEY, user); }
            else { sessionStorage.removeItem(DEV_USER_STORAGE_KEY); }
        } catch { /* storage blocked: the switch lasts until a reload */ }
    }

    private remembered(): DevUserKey | null {
        try {
            const value = sessionStorage.getItem(DEV_USER_STORAGE_KEY);
            return value === 'manager' || value === 'rep' || value === 'admin' || value === 'portal' ? value : null;
        } catch { return null; }
    }
}
