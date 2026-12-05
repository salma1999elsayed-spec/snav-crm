import { Injectable, OnDestroy } from '@angular/core';

/**
 * localStorage key of a non-secret "this browser has a sign-in" flag ("1"). The refresh token itself is in the
 * HttpOnly `mycrm_rt` cookie, which scripts cannot read; the flag only spares signed-out visitors a refresh call.
 */
export const SESSION_FLAG_KEY = 'mycrm.auth.hasSession';

/** Where builds before the refresh cookie kept the refresh token. Read once, moved into the cookie, removed. */
export const LEGACY_REFRESH_TOKEN_KEY = 'mycrm.auth.refreshToken';

/** Web Locks name that serialises refreshes across tabs. */
export const REFRESH_LOCK_NAME = 'mycrm.auth.refresh';

/** BroadcastChannel name the tabs of this origin tell each other about sign-in and sign-out on. */
export const AUTH_CHANNEL_NAME = 'mycrm.auth';

/**
 * The session flag and the legacy refresh token in localStorage. Reads and writes never throw (storage can be
 * blocked): blocked storage only means a reload starts signed out.
 */
@Injectable({ providedIn: 'root' })
export class SessionFlagStorage {
    hasSession(): boolean {
        try { return localStorage.getItem(SESSION_FLAG_KEY) === '1'; } catch { return false; }
    }

    markSignedIn(): void {
        try { localStorage.setItem(SESSION_FLAG_KEY, '1'); } catch { /* storage blocked */ }
    }

    markSignedOut(): void {
        try { localStorage.removeItem(SESSION_FLAG_KEY); } catch { /* nothing stored */ }
    }

    /** A refresh token stored by an older build, still to be moved into the cookie; null when there is none. */
    legacyRefreshToken(): string | null {
        try { return localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY) || null; } catch { return null; }
    }

    clearLegacyRefreshToken(): void {
        try { localStorage.removeItem(LEGACY_REFRESH_TOKEN_KEY); } catch { /* nothing stored */ }
    }
}

/** What one tab tells the others. A sign-in names its user (null when unknown), so a tab of another user can follow. */
export type AuthMessage = { type: 'signed-in'; userId: string | null } | { type: 'signed-out' };

/**
 * Sign-in and sign-out between the tabs of this origin: BroadcastChannel('mycrm.auth'). Without BroadcastChannel
 * (old browsers) it falls back to `storage` events on the session flag, which each write of the flag fires in the
 * other tabs. Messages never reach the tab that sent them.
 */
@Injectable({ providedIn: 'root' })
export class AuthChannel implements OnDestroy {
    private channel: BroadcastChannel | null = null;
    private readonly handlers = new Set<(message: AuthMessage) => void>();
    private started = false;
    private readonly onStorage = (event: StorageEvent) => {
        if (event.key === SESSION_FLAG_KEY || event.key === null) {
            this.emit(event.newValue === '1' ? { type: 'signed-in', userId: null } : { type: 'signed-out' });
        }
    };

    /** Calls the handler for each message from another tab; returns the unsubscribe. */
    listen(handler: (message: AuthMessage) => void): () => void {
        this.start();
        this.handlers.add(handler);
        return () => { this.handlers.delete(handler); };
    }

    /** Tells the other tabs. In the storage fallback the flag write has already done so. */
    post(message: AuthMessage): void {
        try { this.channel?.postMessage(message); } catch { /* channel closed */ }
    }

    ngOnDestroy(): void {
        this.channel?.close();
        this.channel = null;
        if (this.started && typeof window !== 'undefined') {
            window.removeEventListener('storage', this.onStorage);
        }
        this.started = false;
    }

    private start(): void {
        if (this.started || typeof window === 'undefined') { return; }
        this.started = true;
        if (typeof BroadcastChannel !== 'undefined') {
            this.channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
            this.channel.onmessage = (event: MessageEvent) => {
                const message = event.data as AuthMessage | null;
                if (message?.type === 'signed-in' || message?.type === 'signed-out') { this.emit(message); }
            };
        } else {
            window.addEventListener('storage', this.onStorage);
        }
    }

    private emit(message: AuthMessage): void {
        this.handlers.forEach(handler => handler(message));
    }
}

/**
 * Runs one refresh at a time across every tab (Web Locks API). The browser attaches the newest `mycrm_rt` cookie
 * when a request goes out, so a tab that waited sends the token the previous holder received, never a rotated one
 * (the API treats a reused token as stolen and ends the whole sign-in). Without Web Locks (old browsers) it falls
 * back to one at a time within this tab.
 */
@Injectable({ providedIn: 'root' })
export class RefreshLock {
    private tail: Promise<unknown> = Promise.resolve();

    run<T>(work: () => Promise<T>): Promise<T> {
        const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
        if (locks?.request) {
            return locks.request(REFRESH_LOCK_NAME, { mode: 'exclusive' }, () => work()) as Promise<T>;
        }
        const next = this.tail.then(work, work);
        this.tail = next.catch(() => undefined);
        return next;
    }
}
