import { ForecastCategoryTotal, PipelineVelocityResult } from './pipeline-kpis';
import { brandChartPalette } from '../shared/brand-colors';

/**
 * Analytics view models.
 *
 * Everything here is derived at read time from the existing services — nothing is
 * stored. A metric that cannot be computed from the data resolves to null rather than
 * to a placeholder number, so the UI can say "no data" instead of showing an invented
 * one. The page this replaces displayed hard-coded figures ($242,500, +18%) that were
 * never connected to anything.
 */

export type RangeKey = 'this_quarter' | 'this_year' | 'all_time';

export interface DateRange {
  key: RangeKey;
  label: string;
  /** null/null means all time. */
  from: Date | null;
  to: Date | null;
  /** The equivalent span immediately before, used for trend badges. Null for all time. */
  previousFrom: Date | null;
  previousTo: Date | null;
}

export interface Kpi {
  key: string;
  label: string;
  /** Formatted for display; the raw number is kept for tests and sorting. */
  display: string;
  raw: number;
  icon: string;
  color: string;
  /**
   * Percentage change against the previous equivalent period, or null when there is
   * nothing to compare against (all-time, or a previous period with no activity).
   * Never fabricated.
   */
  trendPct: number | null;
  /** Set when a fall is the good outcome, so the badge colours correctly. */
  lowerIsBetter?: boolean;
  /** Why a trend is missing, shown as a tooltip rather than a bare dash. */
  trendNote?: string;
}

export interface FamilyRevenueSlice {
  family: string;
  revenue: number;
  share: number;
  color: string;
}

export interface TopProductRow {
  productId: string;
  productName: string;
  family: string;
  quantitySold: number;
  revenue: number;
}

export interface PriceBookPerformanceRow {
  priceBookId: string;
  priceBookName: string;
  isStandard: boolean;
  opportunityCount: number;
  revenue: number;
}

export interface FunnelStage {
  stage: string;
  count: number;
  value: number;
  /** 0-1, relative to the widest stage, for the funnel geometry. */
  width: number;
  color: string;
}

export interface LeadSourceRow {
  source: string;
  leadCount: number;
  convertedCount: number;
  conversionRate: number;
  pipelineValue: number;
}

export interface TopAccountRow {
  accountId: string | null;
  accountName: string;
  wonRevenue: number;
  dealCount: number;
}

export interface DiscountStats {
  /** Mean signed deviation of sale price against list price, as a percentage. */
  averageDeviationPct: number | null;
  discountedLines: number;
  premiumLines: number;
  comparedLines: number;
}

export interface AnalyticsSnapshot {
  range: DateRange;
  kpis: Kpi[];
  familyRevenue: FamilyRevenueSlice[];
  topProducts: TopProductRow[];
  priceBookPerformance: PriceBookPerformanceRow[];
  funnel: FunnelStage[];
  leadSources: LeadSourceRow[];
  topAccounts: TopAccountRow[];
  discount: DiscountStats;
  /** Total Active Amount × Overall Win Rate ÷ Average Sales Cycle Days — see pipeline-kpis.ts. */
  velocity: PipelineVelocityResult;
  /** SUM(amount) grouped into Pipeline / Best Case / Commit / Closed / Omitted. */
  forecastCategories: ForecastCategoryTotal[];
  /** True when nothing in the range produced a single figure worth charting. */
  isEmpty: boolean;
}

/** Shared palette, matching the standard tokens used across the CRM. */
/** the standard classic dashboard chart palette — the same one the Dashboard page uses. */
export const CHART_COLORS = brandChartPalette();
