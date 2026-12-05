import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { DatePipe, NgClass, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { Subscription, debounceTime, filter } from 'rxjs';
import { CrmRealtimeService, RealtimeEventType, RealtimeStatus } from '../../../core/realtime/crm-realtime.service';
import { NgApexchartsModule, ApexAxisChartSeries, ApexChart, ApexXAxis } from 'ng-apexcharts';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { userDisplayName } from '../shared/user-display.util';
import { brandColor } from '../shared/brand-colors';
import {
    BriefProblem, ExecutiveBrief, ExecutiveError, ExecutiveQuery, ExecutiveSummary, ExecutiveSummaryService, SOURCE_CHANNELS,
    SOURCE_CHANNEL_LABELS, SourceChannel, briefProblem, executiveError,
} from './executive-summary.service';

/** What the filter bar holds (strings, as the inputs do). */
export interface CommandCenterForm {
    from: string;
    to: string;
    ownerId: string;
    channel: string;
    threshold: string;
}

export const emptyForm = (): CommandCenterForm => ({ from: '', to: '', ownerId: '', channel: '', threshold: '' });

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The real-time hints that can change the figures (and resync: back online, or the fallback poll). */
export const LIVE_EVENTS: readonly RealtimeEventType[] = ['conversationUpdated', 'messageCreated', 'messageStatusChanged', 'resync'];
/** Hints that come in close together refresh once, this long after the last. */
export const LIVE_REFRESH_DEBOUNCE_MS = 1_500;

/** The page's query params (the filters, so a link or Back shows the same view) as a form. */
export function formFromParams(params: ParamMap): CommandCenterForm {
    const text = (key: string) => (params.get(key) ?? '').trim();
    const date = (key: string) => DATE.test(text(key)) ? text(key) : '';
    const channel = SOURCE_CHANNELS.find(c => c.toLowerCase() === text('channel').toLowerCase()) ?? '';
    const threshold = /^\d+(\.\d+)?$/.test(text('threshold')) ? text('threshold') : '';
    return { from: date('from'), to: date('to'), ownerId: text('ownerId'), channel, threshold };
}

/** Why the form cannot be applied; null when it can. */
export function formError(form: CommandCenterForm): string | null {
    if (form.from && !DATE.test(form.from)) { return 'From is not a date.'; }
    if (form.to && !DATE.test(form.to)) { return 'To is not a date.'; }
    if (form.from && form.to && form.from > form.to) { return 'To must not be before From.'; }
    if (form.threshold.trim() && !/^\d+(\.\d+)?$/.test(form.threshold.trim())) { return 'The high-value threshold is a positive amount.'; }
    return null;
}

/** The API query and the page's query params for a (valid) form. */
export function formToQuery(form: CommandCenterForm): ExecutiveQuery {
    return {
        from: form.from || null, to: form.to || null, ownerId: form.ownerId || null, channel: form.channel || null,
        highValueThreshold: form.threshold.trim() ? Number(form.threshold) : null,
    };
}

export function formToParams(form: CommandCenterForm): Record<string, string | null> {
    return {
        from: form.from || null, to: form.to || null, ownerId: form.ownerId || null, channel: form.channel || null,
        threshold: form.threshold.trim() || null,
    };
}

/** Minutes as people read them: "45 min", "2 h 5 min", "3 d 4 h"; "—" for none. */
export function duration(minutes: number | null | undefined): string {
    if (minutes === null || minutes === undefined || Number.isNaN(minutes)) { return '—'; }
    const m = Math.round(minutes);
    if (m < 60) { return `${m} min`; }
    if (m < 24 * 60) { return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; }
    const hours = Math.floor((m % (24 * 60)) / 60);
    return `${Math.floor(m / (24 * 60))} d${hours ? ` ${hours} h` : ''}`;
}

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export function amount(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : NUMBER.format(value);
}

/**
 * /crm/command-center: the Executive Command Center, one page over GET ExecutiveSummary/v1 (step B2). A filter bar
 * (period, owner from the caller's team, channel, high-value threshold) kept in the URL, so a drill-down and Back
 * return to the same view; then pipeline and revenue by channel (with a chart), SLA and speed to lead, the risk radar
 * (breached conversations, high-value deals at risk, failing channel accounts) and the channel and team snapshot.
 * Managers and admins only: the API decides (403 NotAManager), and the page says so.
 */
@Component({
    selector: 'crm-command-center',
    standalone: true,
    imports: [NgIf, NgFor, NgClass, DatePipe, FormsModule, RouterLink, NgApexchartsModule, ButtonModule, InputTextModule],
    templateUrl: './command-center.component.html',
    styleUrls: ['./command-center.component.scss'],
})
export class CommandCenterComponent implements OnInit, OnDestroy {
    private readonly service = inject(ExecutiveSummaryService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly realtime = inject(CrmRealtimeService);

    readonly channels = SOURCE_CHANNELS;
    readonly channelLabels = SOURCE_CHANNEL_LABELS;
    readonly duration = duration;
    readonly amount = amount;

    form: CommandCenterForm = emptyForm();
    formMessage: string | null = null;
    summary: ExecutiveSummary | null = null;
    loading = false;
    error: ExecutiveError | null = null;
    /** The people the owner filter offers: the caller's team as the API reports it (unfiltered answers). */
    team: { id: string; name: string }[] = [];

    chartSeries: ApexAxisChartSeries = [];
    chartXaxis: ApexXAxis = { categories: [] };
    readonly chart: ApexChart = { type: 'bar', height: 280, toolbar: { show: false }, fontFamily: 'inherit' };
    readonly chartOptions = {
        plotOptions: { bar: { borderRadius: 4, columnWidth: '55%' } },
        dataLabels: { enabled: false },
        // Brand chart colours (emerald, indigo, gold), read from the stylesheet's tokens.
        colors: [brandColor('chart-1'), brandColor('chart-2'), brandColor('chart-3')],
        yaxis: { labels: { formatter: (v: number) => amount(v) } },
        tooltip: { y: { formatter: (v: number) => amount(v) } },
        legend: { position: 'top' as const },
    };

    // The AI executive brief: on demand, for the applied filters; cleared when other filters are applied.
    brief: ExecutiveBrief | null = null;
    briefLoading = false;
    briefProblem: BriefProblem | null = null;
    /** False once the API said AI is not configured (503): the button is switched off for this visit. */
    briefAvailable = true;
    private briefRequest: Subscription | null = null;

    /** A background refresh after real-time hints: the figures stay on screen meanwhile. */
    refreshing = false;
    realtimeStatus: RealtimeStatus = 'idle';

    /** The filters the figures are for (the form may hold edits not applied yet). */
    private applied: CommandCenterForm = emptyForm();
    private request: Subscription | null = null;
    private readonly subscriptions = new Subscription();
    /** A user's load is on its way: a background refresh waits for it, then runs. */
    private userLoadInFlight = false;
    private silentPending = false;

    get isAdmin(): boolean { return this.summary?.scope.allRecords ?? false; }
    get blocked(): boolean { return this.error?.kind === 'not-a-manager' || this.error?.kind === 'signed-out' || this.error?.kind === 'not-found'; }
    get hasFilters(): boolean { return Object.values(formToParams(this.form)).some(v => v !== null); }

    ngOnInit(): void {
        this.form = formFromParams(this.route.snapshot.queryParamMap);
        this.applied = { ...this.form };
        // Live: what changes conversations reloads the figures (once per burst), in the background.
        this.realtime.start();
        this.subscriptions.add(this.realtime.status$.subscribe(status => this.realtimeStatus = status));
        this.subscriptions.add(this.realtime.events$.pipe(
            filter(event => LIVE_EVENTS.includes(event.type)),
            debounceTime(LIVE_REFRESH_DEBOUNCE_MS),
        ).subscribe(() => this.refreshSilently()));
        this.load();
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
        this.briefRequest?.unsubscribe();
        this.subscriptions.unsubscribe();
        this.realtime.stop();
    }

    apply(): void {
        this.formMessage = formError(this.form);
        if (this.formMessage) { return; }
        this.applied = { ...this.form };
        void this.router.navigate([], { relativeTo: this.route, queryParams: formToParams(this.form), replaceUrl: true });
        this.clearBrief();
        this.load();
    }

    reset(): void {
        this.form = emptyForm();
        this.applied = emptyForm();
        this.formMessage = null;
        void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
        this.clearBrief();
        this.load();
    }

    /** Generate brief / Regenerate: an AI brief of the figures for the applied filters. */
    generateBrief(): void {
        if (!this.briefAvailable || this.briefLoading || this.blocked) { return; }
        this.briefRequest?.unsubscribe();
        this.briefLoading = true;
        this.briefProblem = null;
        this.briefRequest = this.service.brief(formToQuery(this.applied)).subscribe({
            next: brief => {
                this.briefLoading = false;
                this.brief = brief;
            },
            error: error => {
                this.briefLoading = false;
                const problem = briefProblem(error);
                if (problem.kind === 'unavailable') { this.briefAvailable = false; this.brief = null; }
                this.briefProblem = problem;
            },
        });
    }

    /** Other filters: the brief no longer matches the figures. "Not configured" stays known. */
    private clearBrief(): void {
        this.briefRequest?.unsubscribe();
        this.briefRequest = null;
        this.briefLoading = false;
        this.brief = null;
        if (this.briefProblem?.kind !== 'unavailable') { this.briefProblem = null; }
    }

    /** The Refresh button: fresh figures from the database (the API's short-lived cache is skipped). */
    refreshNow(): void {
        this.load({ refresh: true });
    }

    /**
     * Loads the figures for the applied filters. silent: a background refresh (no loading state; the figures stay
     * until the new ones arrive). refresh: skip the API's cache.
     */
    load(options: { silent?: boolean; refresh?: boolean } = {}): void {
        const silent = options.silent === true;
        this.request?.unsubscribe();
        this.userLoadInFlight = !silent;
        if (silent) { this.refreshing = true; } else { this.loading = true; }
        const query: ExecutiveQuery = { ...formToQuery(this.applied), ...(options.refresh ? { refresh: true } : {}) };
        this.request = this.service.get(query).subscribe({
            next: summary => {
                this.done();
                this.error = null;
                this.summary = summary;
                this.learnTeam(summary);
                this.buildChart(summary);
                this.runPendingRefresh();
            },
            error: error => {
                this.done();
                this.error = executiveError(error);
                if (this.blocked) {
                    this.summary = null;
                    this.realtime.stop(); // nothing to keep live
                    return;
                }
                this.runPendingRefresh();
            },
        });
    }

    private refreshSilently(): void {
        if (this.blocked) { return; }
        if (this.userLoadInFlight) { this.silentPending = true; return; }
        this.load({ silent: true });
    }

    private done(): void {
        this.loading = false;
        this.refreshing = false;
        this.userLoadInFlight = false;
    }

    private runPendingRefresh(): void {
        if (!this.silentPending) { return; }
        this.silentPending = false;
        this.load({ silent: true });
    }

    // ---- view helpers ----

    channelLabel(channel: string | null | undefined): string {
        return (channel && SOURCE_CHANNEL_LABELS[channel as SourceChannel]) || channel || '—';
    }
    ownerName(id: string | null | undefined): string {
        if (!id) { return 'Unassigned'; }
        return this.team.find(t => t.id.toLowerCase() === id.toLowerCase())?.name ?? userDisplayName(id);
    }
    percent(value: number | null | undefined): string {
        return value === null || value === undefined ? '—' : `${value}%`;
    }
    opportunityRoute(id: string): string { return `/crm/leads/opportunity-detail/${id}`; }
    thresholdSourceLabel(): string {
        switch (this.summary?.filters.thresholdSource) {
            case 'query': return 'set here';
            case 'workspace': return 'workspace setting';
            default: return 'default';
        }
    }
    trackByChannel(_: number, row: { channel: string }): string { return row.channel; }
    trackById(_: number, row: { conversationId?: string | null; opportunityId?: string; id?: string; userId?: string }): string {
        return row.conversationId ?? row.opportunityId ?? row.id ?? row.userId ?? '';
    }

    // ---- internals ----

    private learnTeam(summary: ExecutiveSummary): void {
        const known = new Map(this.team.map(t => [t.id.toLowerCase(), t]));
        for (const rep of summary.snapshot.reps) {
            known.set(rep.userId.toLowerCase(), { id: rep.userId, name: rep.name || userDisplayName(rep.userId) });
        }
        this.team = [...known.values()].sort((a, b) => a.name.localeCompare(b.name));
    }

    private buildChart(summary: ExecutiveSummary): void {
        const rows = summary.pipeline.byChannel;
        this.chartXaxis = { categories: rows.map(r => this.channelLabel(r.channel)) };
        this.chartSeries = [
            { name: 'Open pipeline', data: rows.map(r => r.openAmount) },
            { name: 'Weighted', data: rows.map(r => r.weightedAmount) },
            { name: 'Won', data: rows.map(r => r.wonAmount) },
        ];
    }
}
