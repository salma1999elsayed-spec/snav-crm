import { TestBed, discardPeriodicTasks, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { AuthSessionStore } from '../auth/auth-session.store';
import { TEST_TENANT, TEST_USER, staffToken } from '../auth/auth.testing';
import {
    CrmRealtimeService, POLL_INTERVAL_MS, REALTIME_CONNECTION_FACTORY, RETRY_AFTER_CLOSE_MS, RealtimeConnection, RealtimeEvent,
    RealtimeStatus, hubUrl, signalRConnection,
} from './crm-realtime.service';

/** A hub connection the test drives: start() resolves or fails as told; handlers can be fired. */
class FakeConnection implements RealtimeConnection {
    readonly handlers = new Map<string, (payload: unknown) => void>();
    reconnecting?: () => void;
    reconnected?: () => void;
    closed?: (error?: Error) => void;
    started = 0;
    stopped = 0;

    constructor(readonly url: string, readonly token: () => string, private readonly fails: boolean) { }

    start(): Promise<void> {
        this.started++;
        return this.fails ? Promise.reject(new Error('Failed to connect')) : Promise.resolve();
    }
    stop(): Promise<void> { this.stopped++; return Promise.resolve(); }
    on(method: string, handler: (payload: unknown) => void): void { this.handlers.set(method, handler); }
    onreconnecting(callback: () => void): void { this.reconnecting = callback; }
    onreconnected(callback: () => void): void { this.reconnected = callback; }
    onclose(callback: (error?: Error) => void): void { this.closed = callback; }
    fire(method: string, payload: unknown): void { this.handlers.get(method)!(payload); }
}

describe('CrmRealtimeService', () => {
    let service: CrmRealtimeService;
    let store: AuthSessionStore;
    let connections: FakeConnection[];
    /** Whether the next connections fail to start. */
    let failing: boolean;
    let events: RealtimeEvent[];
    let statuses: RealtimeStatus[];
    const mode = environment.devAuthMode;

    const latest = () => connections[connections.length - 1];

    beforeEach(() => {
        environment.devAuthMode = 'real';
        connections = [];
        failing = false;
        TestBed.configureTestingModule({
            providers: [{
                provide: REALTIME_CONNECTION_FACTORY,
                useValue: (url: string, token: () => string) => {
                    const connection = new FakeConnection(url, token, failing);
                    connections.push(connection);
                    return connection;
                },
            }],
        });
        service = TestBed.inject(CrmRealtimeService);
        store = TestBed.inject(AuthSessionStore);
        events = [];
        statuses = [];
        service.events$.subscribe(e => events.push(e));
        service.status$.subscribe(s => statuses.push(s));
    });

    afterEach(() => {
        service.stop();
        store.clear();
        environment.devAuthMode = mode;
    });

    it('builds the hub address on the API origin, with the workspace', () => {
        expect(hubUrl('t-1', 'http://localhost:5041')).toBe('http://localhost:5041/hubs/crm?tenant=t-1');
        expect(hubUrl('t-1', 'http://localhost:5041/')).toBe('http://localhost:5041/hubs/crm?tenant=t-1');
        expect(hubUrl('t 1', '/api')).toBe('/hubs/crm?tenant=t%201'); // behind the proxy: the page's origin
        expect(hubUrl('t-1', 'https://crm.example.com/api')).toBe('https://crm.example.com/hubs/crm?tenant=t-1');
    });

    it('makes a real SignalR connection by default', () => {
        const connection = signalRConnection('http://localhost:5041/hubs/crm?tenant=t-1', () => '');
        expect(typeof connection.start).toBe('function');
        expect(typeof connection.onreconnected).toBe('function');
    });

    it('does nothing until started, and nothing while signed out (real sign-in)', fakeAsync(() => {
        store.set(staffToken());
        flushMicrotasks();
        expect(connections.length).toBe(0);
        store.clear();
        service.start();
        flushMicrotasks();
        expect(connections.length).toBe(0);
        expect(service.status).toBe('idle');
    }));

    it('connects as the signed-in user to their workspace, with the current token on every (re)connect', fakeAsync(() => {
        const first = staffToken();
        store.set(first);
        service.start();
        service.start(); // idempotent
        flushMicrotasks();
        expect(connections.length).toBe(1);
        expect(latest().url).toContain(`/hubs/crm?tenant=${TEST_TENANT}`);
        expect(latest().token()).toBe(first);
        expect(service.status).toBe('connected');
        expect(statuses).toEqual(['idle', 'connecting', 'connected']);

        // A refreshed token for the same user: no new connection; the next (re)connect uses it.
        const refreshed = staffToken({ name: 'Refreshed' });
        store.set(refreshed);
        flushMicrotasks();
        expect(connections.length).toBe(1);
        expect(latest().token()).toBe(refreshed);
    }));

    it('passes the hub\'s hints on, by type', fakeAsync(() => {
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        const reasons: string[] = [];
        service.on('conversationUpdated').subscribe(h => reasons.push(h.reason));

        latest().fire('conversationUpdated', { conversationId: 'c1', reason: 'assigned', at: '2026-11-28T10:00:00Z' });
        latest().fire('messageCreated', { conversationId: 'c1', messageId: 'm1', direction: 'Inbound', at: '2026-11-28T10:00:00Z' });
        latest().fire('messageStatusChanged', { conversationId: 'c1', messageId: 'm2', deliveryStatus: 'Sent', at: '2026-11-28T10:00:00Z' });
        latest().fire('notificationCreated', { notificationId: 'n1', targetEntityName: 'Conversation', targetEntityId: 'c1', at: '2026-11-28T10:00:00Z' });

        expect(events.map(e => e.type)).toEqual(['conversationUpdated', 'messageCreated', 'messageStatusChanged', 'notificationCreated']);
        expect(reasons).toEqual(['assigned']);
        expect(latest().handlers.size).toBe(4);
    }));

    it('follows SignalR\'s own reconnect and asks screens to reload when it is back', fakeAsync(() => {
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        latest().reconnecting!();
        expect(service.status).toBe('reconnecting');
        latest().reconnected!();
        expect(service.status).toBe('connected');
        expect(events).toEqual([{ type: 'resync', data: { reason: 'reconnected' } }]);
        expect(connections.length).toBe(1);
    }));

    it('polls while it cannot connect, retries each time, and stops polling once connected', fakeAsync(() => {
        failing = true;
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        expect(service.status).toBe('polling');
        expect(connections.length).toBe(1);

        tick(POLL_INTERVAL_MS); // the poll: reload, and a new try (still failing)
        flushMicrotasks();
        expect(events.filter(e => e.type === 'resync').map(e => (e.data as { reason: string }).reason)).toContain('poll');
        expect(connections.length).toBeGreaterThanOrEqual(2);
        expect(service.status).toBe('polling');

        failing = false;
        const tries = connections.length;
        tick(POLL_INTERVAL_MS);
        flushMicrotasks();
        expect(connections.length).toBe(tries + 1);
        expect(service.status).toBe('connected');
        expect(events[events.length - 1]).toEqual({ type: 'resync', data: { reason: 'reconnected' } });

        const settled = events.length;
        tick(POLL_INTERVAL_MS * 3); // polling has stopped
        expect(events.length).toBe(settled);
        expect(connections.length).toBe(tries + 1);
    }));

    it('opens a new connection soon after one closes (an expired token, SignalR giving up)', fakeAsync(() => {
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        const old = latest();
        old.closed!(new Error('Server closed the connection'));
        expect(service.status).toBe('polling');
        tick(RETRY_AFTER_CLOSE_MS);
        flushMicrotasks();
        expect(connections.length).toBe(2);
        expect(service.status).toBe('connected');
        old.fire('conversationUpdated', { conversationId: 'stale', reason: 'read', at: '' }); // the old one is ignored
        expect(events.some(e => e.type === 'conversationUpdated')).toBeFalse();
        discardPeriodicTasks();
    }));

    it('reconnects for another user or workspace, and disconnects on sign-out', fakeAsync(() => {
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        const first = latest();

        store.set(staffToken({ sub: 'bbbbbbbb-0000-4000-8000-000000000002', tid: 'other-tenant' }));
        flushMicrotasks();
        expect(first.stopped).toBe(1);
        expect(connections.length).toBe(2);
        expect(latest().url).toContain('tenant=other-tenant');

        store.clear();
        flushMicrotasks();
        expect(latest().stopped).toBe(1);
        expect(service.status).toBe('idle');
        tick(POLL_INTERVAL_MS * 2);
        expect(connections.length).toBe(2); // signed out: no retries
    }));

    it('in backend-auto-sign-in mode, connects a signed-out visitor to the dev workspace without a token', fakeAsync(() => {
        environment.devAuthMode = 'backend-auto-sign-in';
        service.start();
        flushMicrotasks();
        expect(connections.length).toBe(1);
        expect(latest().url).toContain(`tenant=${environment.localTenant}`);
        expect(latest().token()).toBe('');
        expect(service.status).toBe('connected');
    }));

    it('stop() disconnects and stops following the sign-in', fakeAsync(() => {
        store.set(staffToken());
        service.start();
        flushMicrotasks();
        service.stop();
        flushMicrotasks();
        expect(latest().stopped).toBe(1);
        store.set(staffToken({ sub: TEST_USER, name: 'Again' }));
        store.set(staffToken({ sub: 'cccccccc-0000-4000-8000-000000000003' }));
        flushMicrotasks();
        expect(connections.length).toBe(1);
        expect(service.status).toBe('idle');
    }));
});
