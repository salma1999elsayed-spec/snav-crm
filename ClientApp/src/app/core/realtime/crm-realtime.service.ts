import { Injectable, InjectionToken, NgZone, OnDestroy, inject } from '@angular/core';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { BehaviorSubject, Observable, Subject, Subscription, distinctUntilChanged, filter, map } from 'rxjs';
import { environment, getBaseUrl } from 'src/environments/environment';
import { AuthSessionStore } from '../auth/auth-session.store';
import { authMode } from '../interceptor/auth.utils';

// ---- the hub's events (Services/CRM/Realtime/CrmHub.cs): ids, reasons, times; never message text ----

export interface ConversationUpdatedHint { conversationId: string; reason: string; at: string }
export interface MessageCreatedHint { conversationId: string; messageId: string; direction: 'Inbound' | 'Outbound'; at: string }
export interface MessageStatusChangedHint { conversationId: string; messageId: string; deliveryStatus: string; at: string }
export interface NotificationCreatedHint { notificationId: string; targetEntityName: string | null; targetEntityId: string | null; at: string }
/** Reload what you show: the connection is back after a gap, or (while disconnected) the fallback poll ticked. */
export interface ResyncHint { reason: 'reconnected' | 'poll' }

export interface RealtimeEventMap {
    conversationUpdated: ConversationUpdatedHint;
    messageCreated: MessageCreatedHint;
    messageStatusChanged: MessageStatusChangedHint;
    notificationCreated: NotificationCreatedHint;
    resync: ResyncHint;
}
export type RealtimeEventType = keyof RealtimeEventMap;
export type RealtimeEvent = { [K in RealtimeEventType]: { type: K; data: RealtimeEventMap[K] } }[RealtimeEventType];

/** The hub's own events (resync is the service's). */
export const HUB_EVENTS = ['conversationUpdated', 'messageCreated', 'messageStatusChanged', 'notificationCreated'] as const;

/** idle: not started or signed out; polling: disconnected, the fallback poll runs and reconnecting is retried. */
export type RealtimeStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'polling';

/** SignalR's own reconnect: right away, then after 2, 5, 10 and 30 seconds; after that the fallback poll takes over. */
export const RECONNECT_DELAYS_MS = [0, 2_000, 5_000, 10_000, 30_000];
/** While disconnected: how often screens are told to reload, and a new connection is tried. */
export const POLL_INTERVAL_MS = 30_000;
/** After a connection closes (a token that expired, say): the first new try. */
export const RETRY_AFTER_CLOSE_MS = 1_000;

/** What the service needs of a hub connection (SignalR's HubConnection is one); tests give a fake. */
export interface RealtimeConnection {
    start(): Promise<void>;
    stop(): Promise<void>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on(method: string, handler: (...args: any[]) => void): void;
    onreconnecting(callback: (error?: Error) => void): void;
    onreconnected(callback: (connectionId?: string) => void): void;
    onclose(callback: (error?: Error) => void): void;
}

/** Builds a connection to url; accessToken is asked for on every (re)connect, so it is always the current one. */
export type RealtimeConnectionFactory = (url: string, accessToken: () => string) => RealtimeConnection;

export function signalRConnection(url: string, accessToken: () => string): RealtimeConnection {
    return new HubConnectionBuilder()
        // An empty token sends none: in backend-auto-sign-in mode the API signs the request in.
        .withUrl(url, { accessTokenFactory: accessToken })
        .withAutomaticReconnect(RECONNECT_DELAYS_MS)
        .configureLogging(LogLevel.Warning)
        .build();
}

export const REALTIME_CONNECTION_FACTORY = new InjectionToken<RealtimeConnectionFactory>('REALTIME_CONNECTION_FACTORY', {
    providedIn: 'root',
    factory: () => signalRConnection,
});

/**
 * The hub's address: /hubs/crm on the API's origin, with the workspace (the API checks it is the token's). A base of
 * "/api" (behind the reverse proxy) means the page's own origin, so the proxy must pass /hubs/crm (and WebSockets).
 */
export function hubUrl(tenantId: string, base = getBaseUrl()): string {
    const origin = base.replace(/\/+$/, '').replace(/\/api$/i, '');
    return `${origin}/hubs/crm?tenant=${encodeURIComponent(tenantId)}`;
}

/**
 * The real-time hints of /hubs/crm, for screens that show conversations and notifications. Call start() (it is safe
 * to call more than once): the service then follows the sign-in. Signed in, it connects as that user, to their
 * workspace; another user or workspace, it reconnects; signed out, it disconnects (in backend-auto-sign-in mode a
 * signed-out visitor counts as the API's dev user). A refreshed token needs nothing: the current token is used on
 * every (re)connect, and the API closes a connection whose token expired, so it comes back with the new one.
 *
 * SignalR reconnects by itself for a while; when it gives up, or cannot connect at all, the service polls:
 * `resync` every 30 seconds (screens reload) and a new connection is tried each time. Back online, one more
 * `resync` ('reconnected') covers what was missed. The hints are only hints: what a user may see is decided by the
 * API when a screen reloads.
 */
@Injectable({ providedIn: 'root' })
export class CrmRealtimeService implements OnDestroy {
    private readonly store = inject(AuthSessionStore);
    private readonly zone = inject(NgZone);
    private readonly createConnection = inject(REALTIME_CONNECTION_FACTORY);

    private readonly eventsSubject = new Subject<RealtimeEvent>();
    private readonly statusSubject = new BehaviorSubject<RealtimeStatus>('idle');
    private sessionSubscription: Subscription | null = null;
    private connection: RealtimeConnection | null = null;
    private tenantId: string | null = null;
    private pollTimer: ReturnType<typeof setInterval> | null = null;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;

    /** Every hint, and the service's resync ticks. */
    readonly events$: Observable<RealtimeEvent> = this.eventsSubject.asObservable();

    readonly status$: Observable<RealtimeStatus> = this.statusSubject.pipe(distinctUntilChanged());

    get status(): RealtimeStatus { return this.statusSubject.value; }

    /** One kind of event's data. */
    on<K extends RealtimeEventType>(type: K): Observable<RealtimeEventMap[K]> {
        return this.events$.pipe(
            filter((event): event is Extract<RealtimeEvent, { type: K }> => event.type === type),
            map(event => event.data as RealtimeEventMap[K]),
        );
    }

    /** Follows the sign-in from now on (idempotent). */
    start(): void {
        if (this.sessionSubscription) { return; }
        this.sessionSubscription = this.store.session$.pipe(
            map(session => session
                ? `${session.tenantId}|${session.userId}`
                : authMode() === 'backend-auto-sign-in' ? `${environment.localTenant}|auto` : null),
            distinctUntilChanged(),
        ).subscribe(key => {
            void this.disconnect();
            if (key) {
                this.tenantId = key.split('|')[0];
                void this.open();
            }
        });
    }

    /** Stops following the sign-in and disconnects. */
    stop(): void {
        this.sessionSubscription?.unsubscribe();
        this.sessionSubscription = null;
        void this.disconnect();
    }

    ngOnDestroy(): void {
        this.stop();
    }

    /** A new connection to the current workspace (unless one is connecting or connected); on failure, the fallback poll. */
    private async open(): Promise<void> {
        const tenantId = this.tenantId;
        if (!tenantId || this.connection) { return; }
        const wasPolling = this.pollTimer !== null;
        const connection = this.createConnection(hubUrl(tenantId), () => this.store.accessToken ?? '');
        this.connection = connection;
        const current = () => this.connection === connection;
        for (const method of HUB_EVENTS) {
            connection.on(method, (payload: unknown) => {
                if (current()) { this.emit({ type: method, data: payload } as RealtimeEvent); }
            });
        }
        connection.onreconnecting(() => { if (current()) { this.setStatus('reconnecting'); } });
        connection.onreconnected(() => {
            if (!current()) { return; }
            this.setStatus('connected');
            this.emit({ type: 'resync', data: { reason: 'reconnected' } });
        });
        connection.onclose(() => {
            if (!current()) { return; }
            this.connection = null;
            this.startPolling(RETRY_AFTER_CLOSE_MS);
        });
        if (!wasPolling) { this.setStatus('connecting'); }

        try {
            await this.zone.runOutsideAngular(() => connection.start());
            if (!current()) { return; } // signed out or switched while connecting
            this.stopPolling();
            this.setStatus('connected');
            if (wasPolling) { this.emit({ type: 'resync', data: { reason: 'reconnected' } }); }
        } catch {
            if (current()) {
                this.connection = null;
                this.startPolling(POLL_INTERVAL_MS);
            }
        }
    }

    private async disconnect(): Promise<void> {
        this.stopPolling();
        this.tenantId = null;
        const connection = this.connection;
        this.connection = null;
        this.setStatus('idle');
        if (connection) {
            try { await connection.stop(); } catch { /* already gone */ }
        }
    }

    /** Polling: resync and a new try every POLL_INTERVAL_MS; the first try after firstTryMs. */
    private startPolling(firstTryMs: number): void {
        this.setStatus('polling');
        if (this.pollTimer !== null) { return; }
        this.zone.runOutsideAngular(() => {
            this.retryTimer = setTimeout(() => { this.retryTimer = null; void this.open(); }, firstTryMs);
            this.pollTimer = setInterval(() => {
                this.emit({ type: 'resync', data: { reason: 'poll' } });
                void this.open();
            }, POLL_INTERVAL_MS);
        });
    }

    private stopPolling(): void {
        if (this.pollTimer !== null) { clearInterval(this.pollTimer); this.pollTimer = null; }
        if (this.retryTimer !== null) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    }

    private setStatus(status: RealtimeStatus): void {
        if (this.statusSubject.value !== status) { this.zone.run(() => this.statusSubject.next(status)); }
    }

    private emit(event: RealtimeEvent): void {
        this.zone.run(() => this.eventsSubject.next(event));
    }
}
