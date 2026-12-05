import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { convertToParamMap, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { NgApexchartsModule } from 'ng-apexcharts';
import { CrmRealtimeService, RealtimeEvent, RealtimeStatus } from '../../../core/realtime/crm-realtime.service';
import {
    CommandCenterComponent, LIVE_REFRESH_DEBOUNCE_MS, amount, duration, emptyForm, formError, formFromParams, formToParams, formToQuery,
} from './command-center.component';
import { ExecutiveQuery, ExecutiveSummary, ExecutiveSummaryService } from './executive-summary.service';

/** Stands in for ApexCharts: the test checks what the page gives the chart. */
@Component({ selector: 'apx-chart', standalone: true, template: '' })
class FakeChartComponent {
    @Input() series: unknown;
    @Input() chart: unknown;
    @Input() xaxis: unknown;
    @Input() plotOptions: unknown;
    @Input() dataLabels: unknown;
    @Input() colors: unknown;
    @Input() yaxis: unknown;
    @Input() tooltip: unknown;
    @Input() legend: unknown;
}

const pipelineRow = (channel: string, over: object = {}) => ({
    channel, openCount: 0, openAmount: 0, weightedAmount: 0, wonCount: 0, wonAmount: 0, lostCount: 0, lostAmount: 0, winRate: null, ...over,
});

const summary = (over: Partial<ExecutiveSummary> = {}): ExecutiveSummary => ({
    generatedAt: '2026-11-29T10:00:00Z',
    filters: { from: null, to: null, ownerId: null, channel: null, highValueThreshold: 10000, thresholdSource: 'default' },
    scope: { allRecords: false, teamSize: 3 },
    pipeline: {
        byChannel: [
            pipelineRow('Web', { wonCount: 2, wonAmount: 3000, lostCount: 1, lostAmount: 4000, winRate: 66.7 }),
            pipelineRow('WhatsApp', { openCount: 2, openAmount: 15000, weightedAmount: 4500, wonCount: 1, wonAmount: 8000, lostCount: 1, lostAmount: 3000, winRate: 50 }),
        ],
        totals: pipelineRow('All', { openCount: 2, openAmount: 15000, weightedAmount: 4500, wonCount: 3, wonAmount: 11000, lostCount: 2, lostAmount: 7000, winRate: 60 }),
    },
    sla: {
        conversations: 7, eligibleConversations: 6, answeredWithinSla: 2, withinSlaPercent: 33.3, answeredConversations: 4,
        medianFirstResponseMinutes: 15.5, leads: 4, leadsTouched: 3, leadsAwaitingFirstTouch: 1, medianSpeedToLeadMinutes: 130,
    },
    risk: {
        breachedConversationCount: 2,
        breachedConversations: [
            { conversationId: 'c2', customer: 'Sara', channelType: 'WhatsApp', channelName: 'Main', status: 'Open', ownerId: 'r1',
                firstInboundAt: null, firstResponseDueAt: null, answered: true, minutesOverdue: 15 },
            { conversationId: 'c3', customer: 'Omar', channelType: 'Email', channelName: 'Mail', status: 'Pending', ownerId: null,
                firstInboundAt: null, firstResponseDueAt: null, answered: false, minutesOverdue: 95 },
        ],
        highValue: [
            { kind: 'AwaitingReply', opportunityId: 'o9', opportunityName: 'Big deal', amount: 20000, sourceChannel: 'Email', ownerId: 'r1',
                lastActivityAt: '2026-11-29T09:30:00Z', daysSinceActivity: 0, conversationId: 'c5', customer: 'Big Buyer' },
            { kind: 'StalledOpportunity', opportunityId: 'o1', opportunityName: 'Quiet deal', amount: 10000, sourceChannel: 'WhatsApp', ownerId: 'r1',
                lastActivityAt: '2026-10-30T10:00:00Z', daysSinceActivity: 30, conversationId: null, customer: null },
        ],
        channelAccounts: [
            { id: 'a1', name: 'Support mail', channelType: 'Email', status: 'Error', lastError: 'Token expired', lastHealthCheckAt: null },
            { id: 'a2', name: 'Sandbox', channelType: 'Sandbox', status: 'Disconnected', lastError: null, lastHealthCheckAt: null },
        ],
    },
    snapshot: {
        byChannel: [{ channel: 'Web', conversations: 0, leads: 1 }, { channel: 'WhatsApp', conversations: 5, leads: 1 }],
        reps: [
            { userId: 'r1', name: 'Rami One', openConversations: 3, breachedOpenConversations: 1, answeredConversations: 4, averageFirstResponseMinutes: 16.5 },
            { userId: 'r2', name: 'Rana Two', openConversations: 2, breachedOpenConversations: 0, answeredConversations: 0, averageFirstResponseMinutes: null },
        ],
        unassignedOpenConversations: 1,
    },
    ...over,
});
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

/** The real-time service as the page sees it: the test fires hints and sets the status. */
class FakeRealtime {
    readonly events = new Subject<RealtimeEvent>();
    readonly events$ = this.events.asObservable();
    readonly statusSubject = new BehaviorSubject<RealtimeStatus>('connected');
    readonly status$ = this.statusSubject.asObservable();
    start = jasmine.createSpy('start');
    stop = jasmine.createSpy('stop');
}

describe('CommandCenterComponent (/crm/command-center)', () => {
    let fixture: ComponentFixture<CommandCenterComponent>;
    let component: CommandCenterComponent;
    let element: HTMLElement;
    let service: jasmine.SpyObj<ExecutiveSummaryService>;
    let answer: () => Observable<ExecutiveSummary>;
    let realtime: FakeRealtime;

    beforeEach(() => {
        answer = () => of(summary());
        service = jasmine.createSpyObj<ExecutiveSummaryService>('ExecutiveSummaryService', ['get', 'brief']);
        service.get.and.callFake(() => answer());
        realtime = new FakeRealtime();
        TestBed.configureTestingModule({
            imports: [CommandCenterComponent],
            providers: [provideRouter([]), { provide: ExecutiveSummaryService, useValue: service }, { provide: CrmRealtimeService, useValue: realtime }],
        });
        TestBed.overrideComponent(CommandCenterComponent, { remove: { imports: [NgApexchartsModule] }, add: { imports: [FakeChartComponent] } });
    });

    function create(): void {
        fixture = TestBed.createComponent(CommandCenterComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
    }
    const one = (selector: string, root: ParentNode = element) => root.querySelector<HTMLElement>(selector);
    const all = (selector: string, root: ParentNode = element) => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const text = (selector: string, root: ParentNode = element) => one(selector, root)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const settle = () => { fixture.detectChanges(); tick(); fixture.detectChanges(); };
    const set = (selector: string, value: string) => {
        const input = one(selector) as HTMLInputElement | HTMLSelectElement;
        input.value = value;
        input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
        fixture.detectChanges();
    };
    const lastQuery = (): ExecutiveQuery => service.get.calls.mostRecent().args[0]!;

    it('loads the whole view and shows the pipeline, with its chart', fakeAsync(() => {
        create();
        expect(lastQuery()).toEqual({ from: null, to: null, ownerId: null, channel: null, highValueThreshold: null });
        expect(text('[data-test=scope]')).toContain('Your team (3 people)');
        expect(text('[data-test=kpi-open]')).toBe('15,000');
        expect(text('[data-test=kpi-weighted]')).toBe('4,500');
        expect(text('[data-test=kpi-won]')).toBe('11,000');
        expect(text('[data-test=kpi-lost]')).toBe('2');
        expect(text('[data-test=kpi-winrate]')).toBe('60%');
        const rows = all('[data-test=pipeline-row]');
        expect(rows.map(r => r.getAttribute('data-channel'))).toEqual(['Web', 'WhatsApp']);
        expect(text('[data-test=row-winrate]', rows[0])).toBe('66.7%');
        expect(rows[0].textContent).toContain('Web form');
        const chart = fixture.debugElement.query(d => d.componentInstance instanceof FakeChartComponent).componentInstance as FakeChartComponent;
        expect(chart.series).toEqual([
            { name: 'Open pipeline', data: [0, 15000] }, { name: 'Weighted', data: [0, 4500] }, { name: 'Won', data: [3000, 8000] },
        ]);
        expect(chart.xaxis).toEqual({ categories: ['Web form', 'WhatsApp'] });
        expect(text('[data-test=threshold]')).toBe('High value means 10,000 or more (default).');
    }));

    it('shows SLA and speed to lead as readable durations and shares', fakeAsync(() => {
        create();
        expect(text('[data-test=kpi-first-response]')).toBe('16 min');
        expect(text('[data-test=kpi-within-sla]')).toBe('33.3%');
        expect(text('[data-test=kpi-speed]')).toBe('2 h 10 min');
        expect(text('[data-test=kpi-untouched]')).toBe('1');
        expect(text('[data-test=sla]')).toContain('2 of 6 due');
    }));

    it('lists the risks with links into the inbox and the deals; the channel settings for admins only', fakeAsync(() => {
        create();
        expect(text('[data-test=breached-count]')).toBe('2');
        const breached = all('[data-test=breached-row]');
        expect(one('[data-test=breached-link]', breached[0])!.getAttribute('href')).toBe('/crm/conversations?id=c2');
        expect(breached[0].textContent).toContain('Rami One');
        expect(breached[0].textContent).toContain('answered 15 min late');
        expect(breached[1].textContent).toContain('Unassigned');
        expect(breached[1].textContent).toContain('1 h 35 min overdue');

        const highValue = all('[data-test=highvalue-row]');
        expect(highValue.map(h => h.getAttribute('data-kind'))).toEqual(['AwaitingReply', 'StalledOpportunity']);
        expect(one('[data-test=highvalue-opportunity]', highValue[0])!.getAttribute('href')).toBe('/crm/leads/opportunity-detail/o9');
        expect(one('[data-test=highvalue-conversation]', highValue[0])!.getAttribute('href')).toBe('/crm/conversations?id=c5');
        expect(highValue[0].textContent).toContain('Customer waiting');
        expect(highValue[1].textContent).toContain('No activity for 30 days');
        expect(one('[data-test=highvalue-conversation]', highValue[1])).toBeNull();

        const alerts = all('[data-test=channel-alert]');
        expect(alerts.map(a => a.getAttribute('data-status'))).toEqual(['Error', 'Disconnected']);
        expect(alerts[0].textContent).toContain('Token expired');
        expect(one('[data-test=channel-alert-link]')).toBeNull(); // a manager: no settings link
        expect(text('[data-test=channel-alert-hint]')).toContain('administrator');

        answer = () => of(summary({ scope: { allRecords: true, teamSize: 9 } }));
        component.load();
        settle();
        expect(one('[data-test=channel-alert-link]')!.getAttribute('href')).toBe('/crm/settings/channels');
        expect(one('[data-test=channel-alert-hint]')).toBeNull();
        expect(text('[data-test=scope]')).toContain('Whole workspace');
    }));

    it('shows the channel volume and each rep, with the unassigned ones', fakeAsync(() => {
        create();
        expect(all('[data-test=volume-row]').map(r => r.getAttribute('data-channel'))).toEqual(['Web', 'WhatsApp']);
        const reps = all('[data-test=rep-row]');
        expect(reps.map(r => r.getAttribute('data-user'))).toEqual(['r1', 'r2']);
        expect(all('td', reps[0]).map(td => td.textContent!.trim())).toEqual(['Rami One', '3', '1', '17 min']);
        expect(reps[1].textContent).toContain('—');
        expect(text('[data-test=unassigned-row]')).toContain('1');
    }));

    it('applies the filters (keeping them in the URL) and resets them', fakeAsync(() => {
        create();
        expect(Array.from((one('[data-test=filter-owner]') as HTMLSelectElement).options).map(o => o.value)).toEqual(['', 'r1', 'r2']);
        set('[data-test=filter-from]', '2026-11-01');
        set('[data-test=filter-to]', '2026-11-30');
        set('[data-test=filter-owner]', 'r2');
        set('[data-test=filter-channel]', 'WhatsApp');
        set('[data-test=filter-threshold]', '25000');
        answer = () => of(summary({
            filters: { from: '2026-11-01', to: '2026-11-30', ownerId: 'r2', channel: 'WhatsApp', highValueThreshold: 25000, thresholdSource: 'query' },
            snapshot: { byChannel: [], reps: [summary().snapshot.reps[1]], unassignedOpenConversations: 0 },
        }));
        one('[data-test=apply]')!.click();
        settle();
        expect(lastQuery()).toEqual({ from: '2026-11-01', to: '2026-11-30', ownerId: 'r2', channel: 'WhatsApp', highValueThreshold: 25000 });
        const url = TestBed.inject(Router).url;
        expect(url).toContain('from=2026-11-01');
        expect(url).toContain('ownerId=r2');
        expect(url).toContain('channel=WhatsApp');
        expect(url).toContain('threshold=25000');
        expect(text('[data-test=threshold]')).toBe('High value means 25,000 or more (set here).');
        // The owner list keeps the whole team after a filtered answer.
        expect(Array.from((one('[data-test=filter-owner]') as HTMLSelectElement).options).map(o => o.value)).toEqual(['', 'r1', 'r2']);

        answer = () => of(summary());
        one('[data-test=reset]')!.click();
        settle();
        expect(lastQuery()).toEqual({ from: null, to: null, ownerId: null, channel: null, highValueThreshold: null });
        expect(TestBed.inject(Router).url).toBe('/');
        expect((one('[data-test=filter-from]') as HTMLInputElement).value).toBe('');
    }));

    it('checks the filters before asking', fakeAsync(() => {
        create();
        const calls = service.get.calls.count();
        set('[data-test=filter-from]', '2026-12-01');
        set('[data-test=filter-to]', '2026-11-01');
        one('[data-test=apply]')!.click();
        settle();
        expect(text('[data-test=form-error]')).toBe('To must not be before From.');
        expect(service.get.calls.count()).toBe(calls);
        set('[data-test=filter-to]', '');
        set('[data-test=filter-threshold]', '-5');
        one('[data-test=apply]')!.click();
        settle();
        expect(text('[data-test=form-error]')).toContain('positive amount');
        expect(service.get.calls.count()).toBe(calls);
    }));

    it('opens with the filters of its URL', fakeAsync(() => {
        TestBed.inject(Router).navigateByUrl('/?from=2026-03-01&to=2026-03-31&channel=whatsapp&ownerId=r1&threshold=5000');
        tick();
        create();
        expect(lastQuery()).toEqual({ from: '2026-03-01', to: '2026-03-31', ownerId: 'r1', channel: 'WhatsApp', highValueThreshold: 5000 });
        expect((one('[data-test=filter-channel]') as HTMLSelectElement).value).toBe('WhatsApp');
    }));

    it('says so when the user is not a manager, and shows nothing else', fakeAsync(() => {
        answer = () => throwError(() => problem(403, { title: 'NotAManager' }));
        create();
        expect(text('[data-test=blocked]')).toContain('Managers and administrators only');
        expect(one('[data-test=blocked] a')!.getAttribute('href')).toBe('/crm/dashboard');
        expect(one('[data-test=filters]')).toBeNull();
        expect(one('[data-test=pipeline]')).toBeNull();
    }));

    it('keeps the page for a refused owner, a bad filter or a network failure, and blocks it when signed out or missing', fakeAsync(() => {
        create();
        answer = () => throwError(() => problem(403, { title: 'NotYourTeam' }));
        component.load();
        settle();
        expect(text('[data-test=error]')).toContain('member of your team');
        expect(one('[data-test=filters]')).not.toBeNull();
        expect(one('[data-test=pipeline]')).not.toBeNull(); // the last good figures stay

        answer = () => throwError(() => problem(400, { errors: { channel: ['Channel must be one of: Web.'] } }));
        component.load();
        settle();
        expect(text('[data-test=error]')).toBe('Channel must be one of: Web.');

        answer = () => throwError(() => problem(0));
        component.load();
        settle();
        expect(text('[data-test=error]')).toContain('cannot be reached');

        answer = () => of(summary());
        component.load();
        settle();
        expect(one('[data-test=error]')).toBeNull();

        for (const [status, words] of [[401, 'session has ended'], [404, 'not available']] as const) {
            answer = () => throwError(() => problem(status));
            component.load();
            settle();
            expect(text('[data-test=blocked]')).toContain(words);
            expect(one('[data-test=filters]')).toBeNull();
        }
    }));

    // ---- B4: live refresh ----

    const hint = (type: 'conversationUpdated' | 'messageCreated' | 'messageStatusChanged'): RealtimeEvent =>
        ({ type, data: { conversationId: 'c1', messageId: 'm1', reason: 'message', direction: 'Inbound', deliveryStatus: 'Sent', at: '' } } as RealtimeEvent);

    it('goes live while open: status and last update shown, stopped on leaving', fakeAsync(() => {
        create();
        expect(realtime.start).toHaveBeenCalledTimes(1);
        expect(text('[data-test=live]')).toBe('Live');
        expect(text('[data-test=last-updated]')).toMatch(/^Last updated \d{1,2}:\d{2}:\d{2}/);
        realtime.statusSubject.next('polling');
        fixture.detectChanges();
        expect(text('[data-test=live]')).toBe('Offline');
        fixture.destroy();
        expect(realtime.stop).toHaveBeenCalled();
    }));

    it('refreshes once per burst of hints, in the background, for the applied filters', fakeAsync(() => {
        TestBed.inject(Router).navigateByUrl('/?channel=WhatsApp');
        tick();
        create();
        const calls = service.get.calls.count();
        set('[data-test=filter-channel]', 'Email'); // edited, not applied

        const pending = new Subject<ExecutiveSummary>();
        answer = () => pending;
        realtime.events.next(hint('messageCreated'));
        tick(500);
        realtime.events.next(hint('conversationUpdated'));
        realtime.events.next(hint('messageStatusChanged'));
        realtime.events.next({ type: 'resync', data: { reason: 'reconnected' } });
        tick(LIVE_REFRESH_DEBOUNCE_MS - 1);
        expect(service.get.calls.count()).toBe(calls);
        tick(1);
        fixture.detectChanges();
        expect(service.get.calls.count()).toBe(calls + 1);
        expect(lastQuery()).toEqual({ from: null, to: null, ownerId: null, channel: 'WhatsApp', highValueThreshold: null }); // no refresh flag
        // While it runs: the figures stay, a quiet "Updating…", no loading state.
        expect(text('[data-test=refreshing]')).toBe('Updating…');
        expect(text('[data-test=kpi-open]')).toBe('15,000');
        expect(element.textContent).not.toContain('Loading…');
        expect((one('[data-test=filter-channel]') as HTMLSelectElement).value).toBe('Email'); // the edit is kept

        pending.next(summary({ generatedAt: '2026-11-29T10:05:07Z', pipeline: { ...summary().pipeline, totals: pipelineRow('All', { openAmount: 16000 }) } }));
        pending.complete();
        fixture.detectChanges();
        expect(one('[data-test=refreshing]')).toBeNull();
        expect(text('[data-test=kpi-open]')).toBe('16,000');
    }));

    it('ignores notifications, and hints after leaving', fakeAsync(() => {
        create();
        const calls = service.get.calls.count();
        realtime.events.next({ type: 'notificationCreated', data: { notificationId: 'n', targetEntityName: null, targetEntityId: null, at: '' } });
        tick(LIVE_REFRESH_DEBOUNCE_MS * 2);
        expect(service.get.calls.count()).toBe(calls);

        realtime.events.next(hint('messageCreated'));
        fixture.destroy();
        tick(LIVE_REFRESH_DEBOUNCE_MS * 2);
        expect(service.get.calls.count()).toBe(calls);
    }));

    it('runs a background refresh after a load the user started, not instead of it', fakeAsync(() => {
        create();
        const pending = new Subject<ExecutiveSummary>();
        answer = () => pending;
        one('[data-test=apply]')!.click();
        const calls = service.get.calls.count();
        realtime.events.next(hint('conversationUpdated'));
        tick(LIVE_REFRESH_DEBOUNCE_MS);
        expect(service.get.calls.count()).toBe(calls); // waits for the user's load
        answer = () => of(summary());
        pending.next(summary());
        pending.complete();
        expect(service.get.calls.count()).toBe(calls + 1); // then refreshes
    }));

    it('Refresh asks for fresh figures (skipping the cache)', fakeAsync(() => {
        create();
        one('[data-test=refresh] button, button[data-test=refresh]')!.click();
        settle();
        expect(lastQuery().refresh).toBeTrue();
    }));

    it('stops the live connection when the page is refused', fakeAsync(() => {
        answer = () => throwError(() => problem(403, { title: 'NotAManager' }));
        create();
        expect(realtime.stop).toHaveBeenCalled();
        const calls = service.get.calls.count();
        realtime.events.next(hint('messageCreated'));
        tick(LIVE_REFRESH_DEBOUNCE_MS);
        expect(service.get.calls.count()).toBe(calls);
        expect(one('[data-test=live]')).toBeNull();
    }));

    it('says when no deal matches', fakeAsync(() => {
        answer = () => of(summary({ pipeline: { byChannel: [], totals: pipelineRow('All') } }));
        create();
        expect(one('[data-test=pipeline-empty]')).not.toBeNull();
        expect(text('[data-test=kpi-winrate]')).toBe('—');
    }));

    describe('AI executive brief', () => {
        const aBrief = { headline: 'Pipeline is healthy; WhatsApp replies are late.', priorities: ['Answer the 2 overdue conversations.', 'Revive the stalled 10,000 deal.'],
            riskWatch: 'Only 33% of conversations were answered within SLA.' };

        it('is generated on demand for the applied filters, shows headline, priorities and risk watch, and regenerates', fakeAsync(() => {
            service.brief.and.returnValue(of(aBrief));
            create();
            expect(service.brief).not.toHaveBeenCalled(); // never on its own
            expect(text('[data-test=brief-empty]')).toContain('A short AI summary');
            expect(text('[data-test=brief-generate]')).toBe('Generate brief');

            set('[data-test=filter-channel]', 'WhatsApp');
            one('[data-test=apply]')!.click();
            settle();
            one('[data-test=brief-generate]')!.click();
            settle();
            expect(service.brief).toHaveBeenCalledOnceWith(jasmine.objectContaining({ channel: 'WhatsApp' }));
            expect(service.brief.calls.mostRecent().args[0]).not.toEqual(jasmine.objectContaining({ refresh: true }));
            expect(text('[data-test=brief-headline]')).toBe(aBrief.headline);
            expect(all('[data-test=brief-priority]').map(li => li.textContent!.trim())).toEqual(aBrief.priorities);
            expect(text('[data-test=brief-risk]')).toBe(`Risk watch ${aBrief.riskWatch}`);
            expect(text('[data-test=brief-generate]')).toBe('Regenerate');
            one('[data-test=brief-generate]')!.click();
            settle();
            expect(service.brief).toHaveBeenCalledTimes(2);
        }));

        it('is cleared when other filters are applied (it described the old figures), but not by a live refresh', fakeAsync(() => {
            service.brief.and.returnValue(of(aBrief));
            create();
            one('[data-test=brief-generate]')!.click();
            settle();
            realtime.events.next(hint('messageCreated'));
            tick(LIVE_REFRESH_DEBOUNCE_MS);
            settle();
            expect(one('[data-test=brief-headline]')).not.toBeNull();
            set('[data-test=filter-from]', '2026-01-01');
            one('[data-test=apply]')!.click();
            settle();
            expect(one('[data-test=brief-headline]')).toBeNull();
            expect(one('[data-test=brief-empty]')).not.toBeNull();
        }));

        it('says calmly that AI is not set up (503), switches the button off and leaves the figures alone', fakeAsync(() => {
            service.brief.and.returnValue(throwError(() => problem(503, { title: 'AiNotConfigured' })));
            create();
            one('[data-test=brief-generate]')!.click();
            settle();
            const note = one('[data-test=brief-note]')!;
            expect(note.getAttribute('data-kind')).toBe('unavailable');
            expect(note.getAttribute('role')).toBe('status');
            expect(note.textContent).toContain('The AI brief is not set up for this workspace');
            expect(one('[data-test=brief-generate]')).toBeNull();
            expect(one('[data-test=error]')).toBeNull();
            expect(one('[role=alert]')).toBeNull();
            expect(text('[data-test=kpi-open]')).toBe('15,000'); // the command center is untouched

            // Still known after other filters.
            one('[data-test=apply]')!.click();
            settle();
            expect(one('[data-test=brief-note]')!.getAttribute('data-kind')).toBe('unavailable');
            expect(component.briefAvailable).toBeFalse();
        }));

        it('explains a rate limit (429) and transient failures, and a retry that works clears the note', fakeAsync(() => {
            create();
            for (const [status, kind, says] of [[429, 'wait', 'Wait a minute'], [504, 'error', 'took too long'], [502, 'error', 'could not write the brief'],
                [500, 'error', 'Could not write the brief']] as const) {
                service.brief.and.returnValue(throwError(() => problem(status, { title: 'x' })));
                one('[data-test=brief-generate]')!.click();
                settle();
                expect(one('[data-test=brief-note]')!.getAttribute('data-kind')).withContext(String(status)).toBe(kind);
                expect(text('[data-test=brief-note]')).withContext(String(status)).toContain(says);
                expect(one('[role=alert]')).withContext(String(status)).toBeNull();
                expect(component.briefAvailable).toBeTrue();
            }
            service.brief.and.returnValue(of(aBrief));
            one('[data-test=brief-generate]')!.click();
            settle();
            expect(one('[data-test=brief-note]')).toBeNull();
            expect(text('[data-test=brief-headline]')).toBe(aBrief.headline);
        }));

        it('is not offered when the page is refused', fakeAsync(() => {
            answer = () => throwError(() => problem(403, { title: 'NotAManager' }));
            create();
            expect(one('[data-test=brief]')).toBeNull();
            component.generateBrief();
            expect(service.brief).not.toHaveBeenCalled();
        }));
    });
});

describe('command center helpers', () => {
    it('reads the filters from the URL, ignoring what is not valid', () => {
        expect(formFromParams(convertToParamMap({ from: '2026-01-01', to: 'nope', channel: 'EMAIL', ownerId: ' u1 ', threshold: '12.5' })))
            .toEqual({ from: '2026-01-01', to: '', ownerId: 'u1', channel: 'Email', threshold: '12.5' });
        expect(formFromParams(convertToParamMap({ channel: 'Fax', threshold: '-3' }))).toEqual(emptyForm());
    });

    it('turns the form into the request and the URL', () => {
        const form = { from: '2026-01-01', to: '', ownerId: '', channel: 'Web', threshold: '0' };
        expect(formError(form)).toBeNull();
        expect(formToQuery(form)).toEqual({ from: '2026-01-01', to: null, ownerId: null, channel: 'Web', highValueThreshold: 0 });
        expect(formToParams(form)).toEqual({ from: '2026-01-01', to: null, ownerId: null, channel: 'Web', threshold: '0' });
        expect(formError({ ...form, threshold: 'lots' })).toContain('positive amount');
    });

    it('formats durations and amounts', () => {
        expect([duration(null), duration(0), duration(15.5), duration(60), duration(125), duration(1440), duration(1500)])
            .toEqual(['—', '0 min', '16 min', '1 h', '2 h 5 min', '1 d', '1 d 1 h']);
        expect([amount(null), amount(0), amount(1321587.49)]).toEqual(['—', '0', '1,321,587']);
    });
});

describe('the /crm/command-center route', () => {
    it('loads the command center page', async () => {
        const { AppRoutingModule } = await import('../../../app-routing.module');
        TestBed.configureTestingModule({ imports: [AppRoutingModule] });
        const crm = TestBed.inject(Router).config.find(r => r.path === 'crm')!;
        const route = crm.children!.find(r => r.path === 'command-center')!;
        expect(route.data?.['breadcrumb']).toBe('Command Center');
        expect(await (route.loadComponent!() as Promise<unknown>)).toBe(CommandCenterComponent);
    });
});
