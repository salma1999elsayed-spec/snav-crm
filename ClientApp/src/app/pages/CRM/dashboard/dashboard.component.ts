import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ApexChart, ApexLegend } from 'ng-apexcharts';
import { LeadsService } from '../leads/leads.service';
import { OpportnitiesService } from '../opportunities/opportnities.service';
import { InboxService } from '../inbox/inbox.service';
import { AccountLookupsService, LookupSelectOption } from '../accounts/account-lookups.service';
import { CrmLookupItem, toSelectOptions } from '../crm-lookup.util';
import { DashboardService, DashboardSummaryFilters } from './dashboard.service';
import { ReportDefinition, buildReportPdf, reportFileName, shareReportPdf } from '../shared/report-pdf';
import { currentUserName } from '../shared/user-display.util';
import { parseServerTimestamp, serverTimestamp } from '../crm-payload.util';
import { CrmPageApi } from '../shared/server-paging';
import { brandChartPalette, brandColor } from '../shared/brand-colors';
import { unwrapEnvelope } from '../api/crm-api.contract';

/** One of the four large figures at the top. */
interface HeroKpi {
  name: string;
  value: string;
  sub: string;
  icon: string;
  /** The standard colour of the object the figure is about. */
  color: string;
  link: string;
}

/** A small figure in the Key Metrics card. `value` is null when there is nothing to compute it from. */
interface Stat {
  name: string;
  value: string | null;
  icon: string;
  color: string;
}

interface DistributionChart {
  name: string;
  total: string;
  kind: 'donut' | 'bar';
  labels: string[];
  values: number[];
  /** What apexcharts takes as `series`: the values for a donut, one named series for a bar. */
  series?: any;
  xaxis?: any;
}

/** An open opportunity in the Top Open Opportunities table. */
interface DashOpportunity {
  id: string;
  name: string;
  accountId: string | null;
  accountName: string;
  stage: string;
  amount: number;
  closeDate: string | null;
}

interface UpcomingActivity {
  id: string;
  subject: string;
  type: string;
  when: Date;
  accountName: string;
}

interface DashboardFilters {
  dateFrom: Date | null;
  dateTo: Date | null;
  ownerId: string | null;
  ownerLabel: string | null;
  sectorId: string | null;
  /** A LeadStates id. */
  leadStatus: string | null;
  /** An OpportunityStages id. */
  oppStage: string | null;
  country: string | null;
}

/** One group of Dashboard/GetSummary (a stage, a lead status, a lead source). */
interface SummaryGroup {
  key?: string | null;
  label?: string | null;
  count?: number;
  amount?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UPCOMING_COUNT = 6;
// the standard classic dashboard chart palette.
// The brand's chart colours (assets/scss/_brand.scss), read once the stylesheet is in.
const PALETTE = brandChartPalette();

/** Fills in the chart's series once, so the template never builds a new array per check. */
function withSeries(chart: DistributionChart): DistributionChart {
  return chart.kind === 'bar'
    ? { ...chart, series: [{ name: chart.name, data: chart.values }], xaxis: { categories: chart.labels } }
    : { ...chart, series: chart.values };
}

/**
 * The CRM's business dashboard.
 *
 * Every figure is counted on the server (Dashboard/GetSummary) over the records the user's lists
 * show, with the filters applied there: the page no longer reads a thousand rows of each list to
 * count them in the browser. Won/Lost/Open follow the stage names Analytics uses, lead statuses
 * and sources are named by the server. The upcoming activities are the first page of
 * Tasks/GetActivityPage (not done, due from yesterday on, soonest first). "My Numbers" are the
 * server's own per-user figures (Dashboard/GetDashboard).
 *
 * A source that fails to load is named in a banner rather than shown as zeros: a dashboard of
 * zeros reads as "the business did nothing", which is a different statement from "the data did
 * not arrive".
 */
@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardComponent implements OnInit, OnDestroy {
  loading = true;
  /** When the figures on screen were loaded, shown as an "As of" line. */
  asOf = new Date();
  showFilters = false;
  /** Sources that could not be loaded, by name. */
  failedSources: string[] = [];

  // ── Filter bar ────────────────────────────────────────────────
  salesReps: LookupSelectOption[] = [];
  sectors: LookupSelectOption[] = [];
  oppStages: LookupSelectOption[] = [];
  leadStatusOptions: LookupSelectOption[] = [];
  countryOptions: LookupSelectOption[] = [];

  filters: DashboardFilters = this.emptyFilters();

  // ── Server figures (Dashboard/GetDashboard), per signed-in user ─
  metrics: { name: string; value: any }[] = [];
  serverCharts: DistributionChart[] = [];

  // ── Server totals (Dashboard/GetSummary) ──────────────────────
  hero: HeroKpi[] = [];
  stats: Stat[] = [];
  winRate: number | null = null;
  wonCount = 0;
  lostCount = 0;
  openCount = 0;
  revenueTrend: { series: any[]; categories: string[]; total: string } = { series: [], categories: [], total: '' };
  stageChart: DistributionChart | null = null;
  leadCharts: DistributionChart[] = [];
  topDeals: DashOpportunity[] = [];
  upcoming: UpcomingActivity[] = [];

  private readonly pageApi = inject(CrmPageApi);
  /** The figures being read: a newer filter cancels them. */
  private figuresSub?: Subscription;
  private lookupsLoaded = false;

  readonly donutOptions = {
    chart: { type: 'donut', height: 250, fontFamily: 'inherit' } as ApexChart,
    legend: { position: 'bottom', fontSize: '12px' } as ApexLegend,
    dataLabels: { enabled: false },
    plotOptions: { pie: { donut: { size: '64%', labels: { show: true, total: { show: true, label: 'Total', fontSize: '12px' } } } } },
    colors: PALETTE,
  };
  readonly barOptions = {
    chart: { type: 'bar', height: 260, toolbar: { show: false }, fontFamily: 'inherit' } as ApexChart,
    plotOptions: { bar: { borderRadius: 6, columnWidth: '45%', distributed: true } },
    legend: { show: false } as ApexLegend,
    dataLabels: { enabled: false },
    colors: PALETTE,
    yaxis: { labels: { formatter: (v: number) => this.compactMoney(v) } },
    tooltip: { y: { formatter: (v: number) => this.money(v) } },
  };
  readonly trendOptions = {
    chart: { type: 'area', height: 280, toolbar: { show: false }, fontFamily: 'inherit', zoom: { enabled: false } } as ApexChart,
    stroke: { curve: 'smooth', width: 3 },
    fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.45, opacityTo: 0.05, stops: [0, 95] } },
    dataLabels: { enabled: false },
    colors: [brandColor('chart-1'), brandColor('chart-2')],
    legend: { position: 'top', horizontalAlign: 'right' } as ApexLegend,
    yaxis: { labels: { formatter: (v: number) => this.compactMoney(v) } },
    tooltip: { y: { formatter: (v: number) => this.money(v) } },
    grid: { borderColor: brandColor('border'), strokeDashArray: 4 },
  };
  readonly gaugeOptions = {
    chart: { type: 'radialBar', height: 230, fontFamily: 'inherit' } as ApexChart,
    plotOptions: {
      radialBar: {
        startAngle: -120, endAngle: 120,
        hollow: { size: '62%' },
        track: { background: brandColor('surface-subtle'), strokeWidth: '100%' },
        dataLabels: {
          name: { show: true, offsetY: 22, fontSize: '12px', color: brandColor('text-muted') },
          value: { show: true, offsetY: -12, fontSize: '28px', fontWeight: 700, formatter: (v: number) => `${v}%` },
        },
      },
    },
    fill: { type: 'gradient', gradient: { shade: 'light', type: 'horizontal', gradientToColors: [brandColor('chart-3')], stops: [0, 100] } },
    colors: [brandColor('chart-1')],
    stroke: { lineCap: 'round' },
    labels: ['Win Rate'],
  };

  constructor(
    private dashboardService: DashboardService,
    private leadsService: LeadsService,
    private opportunitiesService: OpportnitiesService,
    private inboxService: InboxService,
    private accountLookupsService: AccountLookupsService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.figuresSub?.unsubscribe();
  }

  refresh(): void {
    this.loading = true;
    this.cdr.markForCheck();
    this.load();
  }

  /** The filter bar's lists once, then the figures. */
  private load(): void {
    if (this.lookupsLoaded) { this.loadFigures(); return; }
    forkJoin({
      stages: this.opportunitiesService.getOpportunityStagesLookup().pipe(catchError(() => of([] as CrmLookupItem[]))),
      leadStates: this.leadsService.getLeadStatesLookup().pipe(catchError(() => of([] as CrmLookupItem[]))),
      salesReps: this.inboxService.getAssignableUsers().pipe(catchError(() => of([]))),
      sectors: this.accountLookupsService.getSectors().pipe(catchError(() => of([]))),
    }).subscribe(({ stages, leadStates, salesReps, sectors }) => {
      this.oppStages = toSelectOptions(stages as CrmLookupItem[]).filter(o => o.value && o.label);
      this.leadStatusOptions = toSelectOptions(leadStates as CrmLookupItem[]).filter(o => o.value && o.label);
      this.salesReps = salesReps;
      this.sectors = sectors;
      this.lookupsLoaded = true;
      this.loadFigures();
    });
  }

  /** The filters as GetSummary takes them; the end date runs to the end of its day. */
  private summaryFilters(): DashboardSummaryFilters {
    const f = this.filters;
    const end = f.dateTo ? new Date(f.dateTo) : null;
    end?.setHours(23, 59, 59, 999);
    return {
      dateFrom: f.dateFrom ? f.dateFrom.toISOString() : null,
      dateTo: end ? end.toISOString() : null,
      sectorId: f.sectorId || null,
      ownerId: f.ownerId || null,
      opportunityStageId: f.oppStage || null,
      leadStateId: f.leadStatus || null,
      country: f.country || null,
    };
  }

  /** The totals, the upcoming activities and "My Numbers" for the filters set: three calls. */
  private loadFigures(): void {
    this.figuresSub?.unsubscribe();
    const failed: string[] = [];
    this.figuresSub = forkJoin({
      dashboardData: this.dashboardService.getDashboardData(this.buildDateParams()).pipe(catchError(() => of(null))),
      summary: this.dashboardService.getSummary(this.summaryFilters()).pipe(
        map(body => unwrapEnvelope<any>(body) ?? null),
        catchError(() => of(null)),
      ),
      upcoming: this.pageApi.action('Tasks', 'GetActivityPage', 1, UPCOMING_COUNT, {
        filters: {
          Completed: 'false',
          DueFrom: new Date(Date.now() - DAY_MS).toISOString(),
          AssignedTo: this.filters.ownerId ? { value: this.filters.ownerId, op: 'in' } : null,
        },
        sort: { field: 'duedate', dir: 'asc' },
      }).pipe(catchError(() => { failed.push('Activities'); return of({ items: [] as any[], total: 0 }); })),
    }).subscribe(({ dashboardData, summary, upcoming }) => {
      if (!summary || typeof summary !== 'object') { failed.unshift('Dashboard totals'); }
      this.failedSources = failed;
      this.applyServerData(dashboardData);
      this.applySummary(summary || {});
      this.upcoming = this.toUpcoming(upcoming.items);
      this.asOf = new Date();
      this.loading = false;
      this.cdr.markForCheck();
    });
  }

  // ── Server figures ──────────────────────────────────────────────
  private buildDateParams(): { startDate?: string; endDate?: string } {
    const params: { startDate?: string; endDate?: string } = {};
    if (this.filters.dateFrom) { params.startDate = this.filters.dateFrom.toISOString(); }
    if (this.filters.dateTo) { params.endDate = this.filters.dateTo.toISOString(); }
    return params;
  }

  private applyServerData(response: any): void {
    const data = response?.data;
    this.metrics = data?.metrics || [];
    this.serverCharts = (data?.charts || [])
      .filter((chart: any) => Array.isArray(chart?.data) && chart.data.length > 0)
      .map((chart: any) => withSeries({
        name: chart.name,
        total: String(chart.totalCount ?? chart.data.reduce((s: number, d: any) => s + (Number(d.value) || 0), 0)),
        kind: 'donut',
        labels: chart.data.map((d: any) => d.label ?? 'Unspecified'),
        values: chart.data.map((d: any) => Number(d.value) || 0),
      }));
  }

  // ── Filter bar ──────────────────────────────────────────────────
  onOwnerChange(ownerId: string | null): void {
    this.filters.ownerId = ownerId;
    this.filters.ownerLabel = this.salesReps.find(r => r.value === ownerId)?.label ?? null;
    this.loadFigures();
  }

  /** Every filter is the server's: the figures are read again. */
  onFilterChange(): void {
    this.loadFigures();
  }

  onDateFilterChange(): void {
    this.loadFigures();
  }

  resetFilters(): void {
    this.filters = this.emptyFilters();
    this.loadFigures();
  }

  get hasActiveFilters(): boolean {
    const f = this.filters;
    return !!(f.dateFrom || f.dateTo || f.ownerId || f.sectorId || f.leadStatus || f.oppStage || f.country);
  }

  /** How many of the filters behind the "Filters" button are set. */
  get extraFilterCount(): number {
    const f = this.filters;
    return [f.ownerId, f.sectorId, f.leadStatus, f.oppStage, f.country].filter(Boolean).length;
  }

  private emptyFilters(): DashboardFilters {
    return {
      dateFrom: null, dateTo: null, ownerId: null, ownerLabel: null,
      sectorId: null, leadStatus: null, oppStage: null, country: null,
    };
  }

  // ── The server's totals on screen ───────────────────────────────
  private applySummary(s: any): void {
    const num = (v: any) => Number(v) || 0;
    const groups = (v: any): SummaryGroup[] => Array.isArray(v) ? v : [];
    const leadCount = num(s.leadCount);
    const converted = num(s.convertedLeadCount);
    const open = num(s.openCount);
    const openAmount = num(s.openAmount);
    const won = num(s.wonCount);
    const wonAmount = num(s.wonAmount);
    const lost = num(s.lostCount);
    const accounts = num(s.accountCount);
    const accountsWithDeals = num(s.accountsWithDeals);
    const activities = num(s.activityCount);
    const cycle = s.averageSalesCycleDays;

    this.openCount = open;
    this.wonCount = won;
    this.lostCount = lost;
    this.winRate = won + lost ? Math.round((won / (won + lost)) * 100) : null;

    // the standard object colours: Opportunity, Forecast, Product, Lead.
    this.hero = [
      { name: 'Open Pipeline', value: this.money(openAmount), icon: 'pi pi-briefcase', color: 'var(--brand-primary)',
        sub: `${open} open opportunit${open === 1 ? 'y' : 'ies'}`, link: '/crm/opportunities' },
      { name: 'Closed Won', value: this.money(wonAmount), icon: 'pi pi-check-circle', color: 'var(--brand-gold)',
        sub: `${won} deal${won === 1 ? '' : 's'} won`, link: '/crm/opportunities' },
      { name: 'Avg. Deal Size', value: won ? this.money(wonAmount / won) : '—', icon: 'pi pi-wallet', color: 'var(--brand-primary)',
        sub: 'Across closed won deals', link: '/crm/opportunities' },
      { name: 'Leads', value: String(leadCount), icon: 'pi pi-users', color: 'var(--brand-primary)',
        sub: `${converted} converted${leadCount ? ` · ${this.round1((converted / leadCount) * 100)}% conversion` : ''}`,
        link: '/crm/leads' },
    ];

    const bySource = groups(s.leadsBySource);
    const topSource = bySource.filter(g => g.label && g.label !== 'Unspecified').sort((a, b) => num(b.count) - num(a.count))[0];
    const active = num(s.activeAccounts90d ?? s.activeAccounts90D);
    this.stats = [
      { name: 'Opportunities', value: String(num(s.opportunityCount)), icon: 'pi pi-star', color: 'var(--brand-primary)' },
      { name: 'Avg. Sales Cycle', value: cycle != null ? `${Math.round(Number(cycle))} days` : null, icon: 'pi pi-clock', color: 'var(--brand-secondary)' },
      { name: 'Past Close Date', value: String(num(s.pastCloseDateCount)), icon: 'pi pi-exclamation-triangle', color: 'var(--brand-danger)' },
      { name: 'New Leads', value: String(num(s.newLeadCount)), icon: 'pi pi-user-plus', color: 'var(--brand-primary)' },
      { name: 'Top Lead Source', value: topSource?.label || null, icon: 'pi pi-bullseye', color: 'var(--brand-primary)' },
      { name: 'Accounts', value: String(accounts), icon: 'pi pi-building', color: 'var(--brand-primary)' },
      { name: 'Contacts', value: String(num(s.contactCount)), icon: 'pi pi-id-card', color: 'var(--brand-primary)' },
      { name: 'Repeat Business', value: accountsWithDeals ? `${this.round1((num(s.repeatAccounts) / accountsWithDeals) * 100)}%` : null, icon: 'pi pi-replay', color: 'var(--brand-secondary)' },
      { name: 'Active Accounts (90d)', value: accounts ? `${active} / ${accounts}` : null, icon: 'pi pi-bolt', color: 'var(--brand-primary)' },
      { name: 'Activities', value: String(activities), icon: 'pi pi-calendar', color: 'var(--brand-primary)' },
      { name: 'Activities Completed', value: activities ? `${this.round1((num(s.completedActivityCount) / activities) * 100)}%` : null, icon: 'pi pi-check-square', color: 'var(--brand-secondary)' },
    ];

    // Won revenue and newly opened pipeline, month by month, for the last six months.
    const months: any[] = Array.isArray(s.revenueTrend) ? s.revenueTrend : [];
    this.revenueTrend = {
      categories: months.map(m => new Date(num(m.year), num(m.month) - 1, 1).toLocaleString('en-US', { month: 'short', year: '2-digit' })),
      series: [
        { name: 'Closed Won', data: months.map(m => Math.round(num(m.wonAmount))) },
        { name: 'New Pipeline', data: months.map(m => Math.round(num(m.openedAmount))) },
      ],
      total: this.money(months.reduce((sum, m) => sum + num(m.wonAmount), 0)),
    };

    const stages = groups(s.pipelineByStage);
    this.stageChart = withSeries({
      name: 'Pipeline by Stage', total: this.money(stages.reduce((sum, g) => sum + num(g.amount), 0)), kind: 'bar',
      labels: stages.map(g => g.label || 'No stage'), values: stages.map(g => Math.round(num(g.amount))),
    });
    const byStatus = groups(s.leadsByStatus);
    this.leadCharts = [
      { name: 'Leads by Status', total: String(leadCount), kind: 'donut', labels: byStatus.map(g => g.label || 'No status'), values: byStatus.map(g => num(g.count)) },
      { name: 'Leads by Source', total: String(leadCount), kind: 'donut', labels: bySource.map(g => g.label || 'Unspecified'), values: bySource.map(g => num(g.count)) },
    ].map(c => withSeries(c as DistributionChart));

    this.topDeals = (Array.isArray(s.topDeals) ? s.topDeals : []).map((d: any) => ({
      id: d.id,
      name: d.name || 'Untitled opportunity',
      accountId: d.accountId || null,
      accountName: d.accountName || '',
      stage: d.stage || '',
      amount: num(d.amount),
      closeDate: serverTimestamp(d.closeDate) ?? null,
    }));

    // The countries the user's leads are in (the server lists them before the country filter).
    const countries: string[] = Array.isArray(s.countries) ? s.countries : [];
    if (countries.length || !this.countryOptions.length) {
      this.countryOptions = countries.map(c => ({ label: c, value: c }));
    }
  }

  /** GetActivityPage's rows as the Upcoming Activities card shows them. */
  private toUpcoming(rows: any[]): UpcomingActivity[] {
    return rows
      .map(r => ({ r, when: parseServerTimestamp(r.dueDate) }))
      .filter(({ when }) => !!when)
      .map(({ r, when }) => ({
        id: r.id,
        subject: r.subject || r.description || (r.kind === 'task' ? 'Task' : 'Activity'),
        type: r.activityType || (r.kind === 'task' ? 'Task' : 'Activity'),
        when: when!,
        accountName: r.accountName || '',
      }));
  }

  // ── Helpers ─────────────────────────────────────────────────────
  private round1(n: number): number {
    return Math.round(n * 10) / 10;
  }

  money(value: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
  }

  private compactMoney(value: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);
  }

  /** An open deal whose close date is before today. */
  isOverdue(d: DashOpportunity): boolean {
    if (!d.closeDate) { return false; }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return new Date(d.closeDate).getTime() < today.getTime();
  }

  stageColor(stage: string): string {
    const s = (stage || '').toLowerCase();
    if (s.includes('won')) { return 'var(--brand-success)'; }
    if (s.includes('lost')) { return 'var(--brand-danger)'; }
    if (s.includes('negot')) { return 'var(--brand-gold)'; }
    if (s.includes('propos')) { return 'var(--brand-secondary)'; }
    if (s.includes('present') || s.includes('value')) { return 'var(--brand-primary)'; }
    return 'var(--brand-primary)';
  }

  // ── Report ─────────────────────────────────────────────────────────────────

  /** The dashboard as a standard report: the figures and tables on screen, with the filters applied. */
  reportDefinition(): ReportDefinition {
    const f = this.filters;
    const day = (d: Date | null) => d ? d.toLocaleDateString('en-US', { dateStyle: 'medium' }) : '';
    const period = f.dateFrom || f.dateTo ? `${day(f.dateFrom) || 'Start'} – ${day(f.dateTo) || 'Today'}` : 'All time';
    const applied = [
      f.ownerLabel && `Owner: ${f.ownerLabel}`, f.oppStage && `Stage: ${this.optionLabel(this.oppStages, f.oppStage)}`,
      f.leadStatus && `Lead status: ${this.optionLabel(this.leadStatusOptions, f.leadStatus)}`, f.country && `Country: ${f.country}`,
    ].filter(Boolean).join(' · ');
    const distribution = (c: DistributionChart) => ({
      heading: `${c.name} (${c.total})`, head: ['Item', 'Value'],
      body: c.labels.map((label, i) => [label, c.values[i] ?? 0]),
    });
    return {
      title: 'CRM Sales Dashboard',
      subtitle: `Period: ${period}${applied ? ' · ' + applied : ''}`,
      preparedBy: currentUserName() || undefined,
      generatedAt: this.asOf,
      figures: [
        ...this.hero.map(k => ({ label: k.name, value: k.value })),
        { label: 'Win Rate', value: this.winRate == null ? '—' : `${Math.round(this.winRate)}%` },
      ],
      sections: [
        { heading: 'Key Metrics', head: ['Metric', 'Value'], body: this.stats.map(s => [s.name, s.value ?? '—']) },
        ...(this.stageChart ? [distribution(this.stageChart)] : []),
        ...this.leadCharts.map(distribution),
        { heading: 'Top Open Opportunities', head: ['Opportunity', 'Account', 'Stage', 'Amount', 'Close date'],
          body: this.topDeals.map(d => [d.name, d.accountName || '—', d.stage, this.money(d.amount),
            d.closeDate ? new Date(d.closeDate).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—']) },
        { heading: 'Upcoming Activities', head: ['Activity', 'Type', 'When', 'Account'],
          body: this.upcoming.map(a => [a.subject, a.type, a.when.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }), a.accountName || '—']) },
      ],
    };
  }

  private optionLabel(options: LookupSelectOption[], value: string): string {
    return options.find(o => o.value === value)?.label || value;
  }

  exportPdf(): void {
    const report = this.reportDefinition();
    buildReportPdf(report).save(reportFileName(report.title, this.asOf));
  }

  emailPdf(): void {
    const report = this.reportDefinition();
    void shareReportPdf(buildReportPdf(report), reportFileName(report.title, this.asOf), report.title);
  }

  trackByName(_index: number, item: { name?: string; id?: string }): string { return item.id || item.name || ''; }
}
