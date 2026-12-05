import { Injectable } from '@angular/core';
import { Observable, catchError, distinctUntilChanged, forkJoin, map, of, switchMap } from 'rxjs';
import { DashboardService } from '../dashboard/dashboard.service';
import { unwrapEnvelope } from '../api/crm-api.contract';
import { FORECAST_CATEGORIES, forecastCategoryFor } from '../opportunities/opportunity-stage.util';
import { roundMoney } from '../shared/line-item-pricing';
import { ForecastCategoryTotal, PipelineVelocityResult } from './pipeline-kpis';
import {
  AnalyticsSnapshot, CHART_COLORS, DateRange, DiscountStats, FamilyRevenueSlice,
  FunnelStage, Kpi, LeadSourceRow, PriceBookPerformanceRow, RangeKey, TopAccountRow,
  TopProductRow,
} from './analytics.models';

/**
 * Every figure here is counted on the server (Dashboard/GetSummary) for the period picked and
 * the one before it: two calls per period, instead of a thousand opportunities, a thousand leads
 * and every account read into the browser and filtered here. "Won"/"Lost"/"Open" are the
 * server's, by the same stage names pipeline-kpis.ts uses (Closed Won / Closed Lost).
 */

/**
 * Funnel order. The specification lists the standard defaults (Qualification, Value
 * Proposition, Proposal, Negotiation); the seeded data uses a mix of those and this
 * app's own labels (Qualify, Meet & Present, Propose, Negotiate). Both are listed so
 * neither set of records falls out of the funnel, and any stage not named here is
 * appended rather than dropped.
 */
const STAGE_ORDER = [
  'Qualify', 'Qualification',
  'Meet & Present', 'Value Proposition',
  'Propose', 'Proposal',
  'Negotiate', 'Negotiation',
  'Closed Won',
];

/** A group of Dashboard/GetSummary: a stage, a source, a family, an account. */
interface SummaryGroup {
  key?: string | null;
  label?: string | null;
  count?: number;
  amount?: number;
  converted?: number;
}

const num = (v: unknown) => Number(v) || 0;
const groups = (v: unknown): SummaryGroup[] => (Array.isArray(v) ? v : []);

@Injectable({ providedIn: 'root' })
export class AnalyticsService {

  constructor(private dashboard: DashboardService) { }

  /** The server's totals for a period; a failed read stands in as an empty one. */
  private summary(from: Date | null, to: Date | null): Observable<any> {
    // A period ends where the next begins; the server's end is inclusive, so it stops a millisecond before.
    return this.dashboard.getSummary({
      dateFrom: from ? from.toISOString() : null,
      dateTo: to ? new Date(to.getTime() - 1).toISOString() : null,
    }).pipe(
      map(body => unwrapEnvelope<any>(body) ?? {}),
      catchError(() => of({})),
    );
  }

  // ── range helpers ──────────────────────────────────────────────────────────

  buildRange(key: RangeKey, now = new Date()): DateRange {
    if (key === 'all_time') {
      return { key, label: 'All Time', from: null, to: null, previousFrom: null, previousTo: null };
    }
    if (key === 'this_year') {
      const from = new Date(now.getFullYear(), 0, 1);
      const to = new Date(now.getFullYear() + 1, 0, 1);
      return {
        key, label: 'This Year', from, to,
        previousFrom: new Date(now.getFullYear() - 1, 0, 1),
        previousTo: from,
      };
    }
    const q = Math.floor(now.getMonth() / 3);
    const from = new Date(now.getFullYear(), q * 3, 1);
    const to = new Date(now.getFullYear(), q * 3 + 3, 1);
    return {
      key, label: 'This Quarter', from, to,
      previousFrom: new Date(now.getFullYear(), q * 3 - 3, 1),
      previousTo: from,
    };
  }

  private pct(current: number, previous: number): number | null {
    // No baseline means no honest percentage — growth from zero is not "100% up".
    if (!previous) { return null; }
    return ((current - previous) / previous) * 100;
  }

  private money(n: number): string {
    return n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  }

  // ── the snapshot ───────────────────────────────────────────────────────────

  /** The period's figures, read again whenever the period changes. */
  snapshot(rangeKey$: Observable<RangeKey>): Observable<AnalyticsSnapshot> {
    return rangeKey$.pipe(
      distinctUntilChanged(),
      switchMap(rangeKey => {
        const range = this.buildRange(rangeKey);
        return forkJoin({
          current: this.summary(range.from, range.to),
          previous: range.previousFrom ? this.summary(range.previousFrom, range.previousTo) : of(null),
        }).pipe(map(({ current, previous }) => this.compute(range, current, previous)));
      }),
    );
  }

  private compute(range: DateRange, s: any, previous: any | null): AnalyticsSnapshot {
    const topProducts = this.buildTopProducts(s);
    return {
      range,
      kpis: this.buildKpis(s, previous, range),
      familyRevenue: this.buildFamilyRevenue(s),
      topProducts,
      priceBookPerformance: this.buildPriceBookPerformance(s),
      funnel: this.buildFunnel(s),
      leadSources: this.buildLeadSources(s),
      topAccounts: this.buildTopAccounts(s),
      discount: this.buildDiscountStats(s),
      velocity: this.buildVelocity(s),
      forecastCategories: this.buildForecastCategories(s),
      isEmpty: num(s.opportunityCount) === 0 && topProducts.length === 0,
    };
  }

  // ── KPIs ───────────────────────────────────────────────────────────────────

  /** Won ÷ (won + lost) as a percentage, and how many were closed. */
  private winRate(s: any): { rate: number; closed: number } {
    const won = num(s?.wonCount);
    const closed = won + num(s?.lostCount);
    return { rate: closed ? (won / closed) * 100 : 0, closed };
  }

  private buildKpis(s: any, prev: any | null, range: DateRange): Kpi[] {
    const pipeline = num(s.openAmount);
    const prevPipeline = num(prev?.openAmount);
    const wonRevenue = num(s.wonAmount);
    const prevWonRevenue = num(prev?.wonAmount);
    const { rate: winRate, closed: closedCount } = this.winRate(s);
    const prevWinRate = this.winRate(prev).rate;
    const activeProducts = num(s.activeProductCount);
    const activeBooks = num(s.activePriceBookCount);

    const noBaseline = range.key === 'all_time'
      ? 'All Time has no earlier period to compare against.'
      : 'No activity in the previous period to compare against.';

    return [
      {
        key: 'pipeline', label: 'Total Pipeline Value', raw: pipeline, display: this.money(pipeline),
        icon: 'pi pi-briefcase', color: 'var(--brand-primary)',
        trendPct: this.pct(pipeline, prevPipeline),
        trendNote: this.pct(pipeline, prevPipeline) === null ? noBaseline : undefined,
      },
      {
        key: 'won', label: 'Closed Won Revenue', raw: wonRevenue, display: this.money(wonRevenue),
        icon: 'pi pi-check-circle', color: 'var(--brand-gold)',
        trendPct: this.pct(wonRevenue, prevWonRevenue),
        trendNote: this.pct(wonRevenue, prevWonRevenue) === null ? noBaseline : undefined,
      },
      {
        key: 'winRate', label: 'Win Rate',
        raw: winRate,
        // Distinguish "no closed deals" from a genuine 0% win rate.
        display: closedCount ? `${winRate.toFixed(0)}%` : 'No closed deals',
        icon: 'pi pi-trophy', color: 'var(--brand-secondary)',
        trendPct: this.pct(winRate, prevWinRate),
        trendNote: this.pct(winRate, prevWinRate) === null ? noBaseline : undefined,
      },
      {
        key: 'products', label: 'Active Products', raw: activeProducts, display: String(activeProducts),
        icon: 'pi pi-box', color: 'var(--brand-primary)',
        // The catalogue is a current count, not a per-period figure, so a period-over-
        // period trend would be meaningless here.
        trendPct: null,
        trendNote: 'Current catalogue count — not affected by the date range.',
      },
      {
        key: 'priceBooks', label: 'Active Price Books', raw: activeBooks, display: String(activeBooks),
        icon: 'pi pi-book', color: 'var(--brand-primary)',
        trendPct: null,
        trendNote: 'Current count — not affected by the date range.',
      },
    ];
  }

  // ── product / price book analytics ─────────────────────────────────────────

  private buildFamilyRevenue(s: any): FamilyRevenueSlice[] {
    const rows = groups(s.revenueByFamily).map(g => ({ family: g.label || 'Unspecified', revenue: num(g.amount) }));
    const total = rows.reduce((sum, r) => sum + r.revenue, 0);
    return rows
      .sort((a, b) => b.revenue - a.revenue)
      .map((r, i) => ({ ...r, share: total ? r.revenue / total : 0, color: CHART_COLORS[i % CHART_COLORS.length] }));
  }

  private buildTopProducts(s: any): TopProductRow[] {
    return (Array.isArray(s.topProducts) ? s.topProducts : []).map((p: any) => ({
      productId: p.productId,
      productName: p.name || 'Unknown product',
      family: p.family || 'Unspecified',
      quantitySold: num(p.quantity),
      revenue: num(p.revenue),
    })).sort((a: TopProductRow, b: TopProductRow) => b.quantitySold - a.quantitySold);
  }

  private buildPriceBookPerformance(s: any): PriceBookPerformanceRow[] {
    return (Array.isArray(s.priceBooks) ? s.priceBooks : []).map((b: any) => ({
      priceBookId: b.priceBookId,
      priceBookName: b.name || 'Unknown price book',
      isStandard: !!b.isStandard,
      opportunityCount: num(b.opportunityCount),
      revenue: num(b.revenue),
    })).sort((a: PriceBookPerformanceRow, b: PriceBookPerformanceRow) => b.revenue - a.revenue);
  }

  /**
   * What each line sold for against the list price in the price book entry it came from.
   * A negative average is a discount, positive means deals are closing above list.
   */
  private buildDiscountStats(s: any): DiscountStats {
    const d = s.discount || {};
    const compared = num(d.comparedLines);
    return {
      averageDeviationPct: compared && d.averageDeviationPct != null ? Number(d.averageDeviationPct) : null,
      discountedLines: num(d.discountedLines),
      premiumLines: num(d.premiumLines),
      comparedLines: compared,
    };
  }

  // ── pipeline / conversion ──────────────────────────────────────────────────

  private buildFunnel(s: any): FunnelStage[] {
    // The server leaves Closed Lost out of the stages already.
    const ordered = groups(s.pipelineByStage)
      .map(g => ({ stage: g.label || 'Unspecified', count: num(g.count), value: num(g.amount) }))
      .sort((a, b) => {
        const ai = STAGE_ORDER.indexOf(a.stage);
        const bi = STAGE_ORDER.indexOf(b.stage);
        // Unknown stages keep their place at the end rather than being discarded.
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      });
    const maxCount = Math.max(1, ...ordered.map(v => v.count));
    return ordered.map((v, i) => ({
      ...v,
      width: v.count / maxCount,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));
  }

  /** Leads and their conversions by source, beside the pipeline of the opportunities from each source. */
  private buildLeadSources(s: any): LeadSourceRow[] {
    const bySource = new Map<string, LeadSourceRow>();
    const row = (source: string) => bySource.get(source)
      || { source, leadCount: 0, convertedCount: 0, conversionRate: 0, pipelineValue: 0 };
    groups(s.leadsBySource).forEach(g => {
      const source = g.label || 'Unspecified';
      const r = row(source);
      r.leadCount += num(g.count);
      r.convertedCount += num(g.converted);
      bySource.set(source, r);
    });
    // Opportunities carry the source they came from, so pipeline attribution does not
    // depend on the lead record still existing.
    groups(s.opportunitiesBySource).forEach(g => {
      const source = g.label || 'Unspecified';
      const r = row(source);
      r.pipelineValue += num(g.amount);
      bySource.set(source, r);
    });
    return [...bySource.values()]
      .map(r => ({ ...r, conversionRate: r.leadCount ? (r.convertedCount / r.leadCount) * 100 : 0 }))
      .sort((a, b) => b.pipelineValue - a.pipelineValue);
  }

  private buildTopAccounts(s: any): TopAccountRow[] {
    return groups(s.topWonAccounts).map(g => ({
      accountId: g.key || null,
      accountName: g.label || 'Unknown account',
      wonRevenue: num(g.amount),
      dealCount: num(g.count),
    })).sort((a, b) => b.wonRevenue - a.wonRevenue).slice(0, 5);
  }

  /**
   * Pipeline Velocity = Total Active Amount × Overall Win Rate ÷ Average Sales Cycle Days, from
   * the server's totals. Null whenever a factor is (nothing closed yet), as in pipeline-kpis.ts.
   */
  private buildVelocity(s: any): PipelineVelocityResult {
    const activeAmount = roundMoney(num(s.openAmount));
    const won = num(s.wonCount);
    const closed = won + num(s.lostCount);
    const winRate = closed ? won / closed : null;
    const cycleDays = s.averageSalesCycleDays != null ? Number(s.averageSalesCycleDays) : null;
    const velocity = winRate !== null && cycleDays ? roundMoney((activeAmount * winRate) / cycleDays) : null;
    return { velocity, totalActiveAmount: activeAmount, winRate, averageSalesCycleDays: cycleDays };
  }

  /** SUM(amount) and a count per forecast category, every category listed, from the stage totals. */
  private buildForecastCategories(s: any): ForecastCategoryTotal[] {
    const totals = new Map(FORECAST_CATEGORIES.map(category => [category, { amount: 0, count: 0 }]));
    const stages = [...groups(s.pipelineByStage), { label: 'Closed Lost', count: num(s.lostCount), amount: num(s.lostAmount) }];
    stages.forEach(g => {
      const bucket = totals.get(forecastCategoryFor(g.label ?? ''));
      if (!bucket) { return; }
      bucket.amount += num(g.amount);
      bucket.count += num(g.count);
    });
    return FORECAST_CATEGORIES.map(category => {
      const bucket = totals.get(category)!;
      return { category, amount: roundMoney(bucket.amount), count: bucket.count };
    });
  }
}
