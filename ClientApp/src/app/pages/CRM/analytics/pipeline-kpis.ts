import { roundMoney } from '../shared/line-item-pricing';
import { FORECAST_CATEGORIES, forecastCategoryFor } from '../opportunities/opportunity-stage.util';

/**
 * Executive pipeline KPIs — Win/Loss Ratio, Pipeline Velocity and Forecast Category Totals —
 * as pure functions over whatever list of opportunities the caller hands in.
 *
 * Deliberately source-agnostic: AnalyticsService is the one place that decides which
 * opportunities go in (seeded records, real ones loaded from the server, or both merged —
 * see its "hybrid data source" comment), and every formula here is a single pass over that
 * list, so aggregating a dashboard's worth of records never blocks the main thread for long
 * regardless of where they came from.
 */

export interface PipelineOpportunity {
  stage?: string | null;
  amount?: number | null;
  /** When the deal was created. */
  createdDate?: Date | string | null;
  /** When it closed (or is expected to) — expectedCloseDate on a still-open deal. */
  closeDate?: Date | string | null;
}

const CLOSED_WON = 'closed won';
const CLOSED_LOST = 'closed lost';

export function isClosedWon(o: PipelineOpportunity): boolean {
  return String(o.stage || '').trim().toLowerCase() === CLOSED_WON;
}

export function isClosedLost(o: PipelineOpportunity): boolean {
  return String(o.stage || '').trim().toLowerCase() === CLOSED_LOST;
}

export function isClosedOpportunity(o: PipelineOpportunity): boolean {
  return isClosedWon(o) || isClosedLost(o);
}

export function isOpenOpportunity(o: PipelineOpportunity): boolean {
  return !isClosedOpportunity(o);
}

function sumAmount(list: PipelineOpportunity[]): number {
  return roundMoney(list.reduce((sum, o) => sum + (Number(o.amount) || 0), 0));
}

/**
 * Win/Loss Ratio: Closed Won ÷ Total Closed Opportunities, as a fraction from 0 to 1.
 * Null with nothing closed yet — a ratio with no denominator is undefined, not zero, so a
 * caller can tell "no deals decided" apart from "decided, and none were won".
 */
export function winLossRatio(opportunities: PipelineOpportunity[]): number | null {
  const closed = opportunities.filter(isClosedOpportunity);
  return closed.length ? closed.filter(isClosedWon).length / closed.length : null;
}

/** Total Active Amount: SUM(amount) over every opportunity still open. */
export function totalActiveAmount(opportunities: PipelineOpportunity[]): number {
  return sumAmount(opportunities.filter(isOpenOpportunity));
}

/**
 * Average Sales Cycle Days: mean days from created to closed, over Closed Won opportunities
 * that carry both dates. Null when none do — averaging zero cycles is not a zero-day cycle.
 */
export function averageSalesCycleDays(opportunities: PipelineOpportunity[]): number | null {
  const cycles: number[] = [];
  opportunities.filter(isClosedWon).forEach(o => {
    const created = o.createdDate ? new Date(o.createdDate) : null;
    const closed = o.closeDate ? new Date(o.closeDate) : null;
    if (!created || !closed || isNaN(created.getTime()) || isNaN(closed.getTime())) { return; }
    const days = (closed.getTime() - created.getTime()) / 86400000;
    // A close date before the create date is bad data, not a negative-length cycle.
    if (days >= 0) { cycles.push(days); }
  });
  return cycles.length ? cycles.reduce((sum, d) => sum + d, 0) / cycles.length : null;
}

export interface PipelineVelocityResult {
  /** Dollars of pipeline the team is converting to revenue per day, or null — see below. */
  velocity: number | null;
  totalActiveAmount: number;
  winRate: number | null;
  averageSalesCycleDays: number | null;
}

/**
 * Pipeline Velocity = Total Active Amount × Overall Win Rate ÷ Average Sales Cycle Days.
 * Null whenever a factor is (there is nothing closed to derive a win rate or a cycle length
 * from), rather than treating a missing factor as zero and reporting a velocity of zero,
 * which would read as "the pipeline produces nothing" instead of "not enough history yet".
 */
export function pipelineVelocity(opportunities: PipelineOpportunity[]): PipelineVelocityResult {
  const activeAmount = totalActiveAmount(opportunities);
  const winRate = winLossRatio(opportunities);
  const cycleDays = averageSalesCycleDays(opportunities);
  const velocity = winRate !== null && cycleDays ? roundMoney((activeAmount * winRate) / cycleDays) : null;
  return { velocity, totalActiveAmount: activeAmount, winRate, averageSalesCycleDays: cycleDays };
}

export interface ForecastCategoryTotal {
  category: string;
  amount: number;
  count: number;
}

/**
 * Forecast Category Totals: SUM(amount) and a count, grouped into Pipeline / Best Case /
 * Commit / Closed (and Omitted, for a lost deal, kept for completeness) — every category in
 * FORECAST_CATEGORIES, in that order, even one with nothing in it, so a dashboard tile never
 * has to guess whether a missing row means zero or means the data was not computed.
 */
export function forecastCategoryTotals(opportunities: PipelineOpportunity[]): ForecastCategoryTotal[] {
  const totals = new Map(FORECAST_CATEGORIES.map(category => [category, { amount: 0, count: 0 }]));
  opportunities.forEach(o => {
    const bucket = totals.get(forecastCategoryFor(o.stage ?? ''));
    if (!bucket) { return; }
    bucket.amount += Number(o.amount) || 0;
    bucket.count += 1;
  });
  return FORECAST_CATEGORIES.map(category => {
    const bucket = totals.get(category)!;
    return { category, amount: roundMoney(bucket.amount), count: bucket.count };
  });
}
