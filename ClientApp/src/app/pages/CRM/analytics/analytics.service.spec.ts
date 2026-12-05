import { Observable, of, throwError } from 'rxjs';
import { AnalyticsSnapshot, RangeKey } from './analytics.models';
import { AnalyticsService } from './analytics.service';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The fake dashboard answers with of()/throwError(), so one synchronous emission settles the snapshot. */
function settle(source: Observable<AnalyticsSnapshot>): AnalyticsSnapshot {
  let value!: AnalyticsSnapshot;
  source.subscribe(v => { value = v; }).unsubscribe();
  return value;
}

describe('AnalyticsService — the server totals', () => {
  let dashboard: { getSummary: jasmine.Spy };
  let service: AnalyticsService;

  const snapshot = (key: RangeKey) => settle(service.snapshot(of<RangeKey>(key)));
  const kpi = (snap: AnalyticsSnapshot, key: string) => snap.kpis.find(k => k.key === key)!;

  /** The envelope the gateway answers GetSummary with. */
  const reply = (data: any) => of({ status: 200, data });

  beforeEach(() => {
    dashboard = { getSummary: jasmine.createSpy('getSummary').and.returnValue(reply({})) };
    service = new AnalyticsService(dashboard as any);
  });

  it('reads one summary for All Time, with no dates', () => {
    snapshot('all_time');
    expect(dashboard.getSummary).toHaveBeenCalledTimes(1);
    expect(dashboard.getSummary).toHaveBeenCalledWith({ dateFrom: null, dateTo: null });
  });

  it('reads the period and the one before it, each ending a millisecond before the next begins', () => {
    const range = service.buildRange('this_quarter');
    snapshot('this_quarter');
    expect(dashboard.getSummary).toHaveBeenCalledTimes(2);
    expect(dashboard.getSummary.calls.argsFor(0)[0]).toEqual({
      dateFrom: range.from!.toISOString(), dateTo: new Date(range.to!.getTime() - 1).toISOString(),
    });
    expect(dashboard.getSummary.calls.argsFor(1)[0]).toEqual({
      dateFrom: range.previousFrom!.toISOString(), dateTo: new Date(range.previousTo!.getTime() - 1).toISOString(),
    });
  });

  it('an empty server is an empty pipeline', () => {
    const snap = snapshot('all_time');
    expect(snap.isEmpty).toBeTrue();
    expect(kpi(snap, 'pipeline').raw).toBe(0);
    expect(kpi(snap, 'winRate').display).toBe('No closed deals');
  });

  it('still emits, empty, when the server is unreachable', () => {
    dashboard.getSummary.and.returnValue(throwError(() => new Error('offline')));
    const snap = snapshot('this_year');
    expect(snap).toBeDefined();
    expect(snap.isEmpty).toBeTrue();
  });

  it('shows the totals and their trend against the previous period', () => {
    dashboard.getSummary.and.returnValues(
      reply({ opportunityCount: 4, openAmount: 300, wonAmount: 1500, wonCount: 3, lostCount: 1, activeProductCount: 7, activePriceBookCount: 2 }),
      reply({ openAmount: 150, wonAmount: 1000, wonCount: 1, lostCount: 1 }),
    );
    const snap = snapshot('this_year');
    expect(kpi(snap, 'pipeline').raw).toBe(300);
    expect(kpi(snap, 'pipeline').trendPct).toBe(100);
    expect(kpi(snap, 'won').trendPct).toBe(50);
    expect(kpi(snap, 'winRate').display).toBe('75%');
    expect(kpi(snap, 'products').raw).toBe(7);
    expect(kpi(snap, 'priceBooks').raw).toBe(2);
  });

  it('builds lead sources from the leads by source and the pipeline of the opportunities from each', () => {
    dashboard.getSummary.and.returnValue(reply({
      leadsBySource: [{ label: 'Web', count: 2, converted: 1 }, { label: 'Unspecified', count: 1, converted: 0 }],
      opportunitiesBySource: [{ label: 'Web', count: 1, amount: 900 }, { label: 'Trade Show', count: 1, amount: 100 }],
    }));
    const rows = snapshot('all_time').leadSources;
    expect(rows[0]).toEqual(jasmine.objectContaining({ source: 'Web', leadCount: 2, convertedCount: 1, conversionRate: 50, pipelineValue: 900 }));
    expect(rows.find(r => r.source === 'Trade Show')).toEqual(jasmine.objectContaining({ leadCount: 0, pipelineValue: 100 }));
    expect(rows.reduce((n, r) => n + r.leadCount, 0)).toBe(3);
  });

  it('orders the funnel by stage and names the top accounts, products, families and price books', () => {
    dashboard.getSummary.and.returnValue(reply({
      opportunityCount: 3,
      pipelineByStage: [{ label: 'Closed Won', count: 1, amount: 500 }, { label: 'Qualification', count: 2, amount: 200 }],
      topWonAccounts: [{ key: ACCOUNT_ID, label: 'Veynor', count: 1, amount: 500 }],
      topProducts: [{ productId: 'p1', name: 'Widget', family: 'Hardware', quantity: 5, revenue: 480 }],
      revenueByFamily: [{ label: 'Hardware', amount: 480 }, { label: 'Unspecified', amount: 120 }],
      priceBooks: [{ priceBookId: 'pb1', name: 'Standard', isStandard: true, opportunityCount: 1, revenue: 500 }],
      discount: { comparedLines: 3, discountedLines: 1, premiumLines: 1, averageDeviationPct: 3.3 },
    }));
    const snap = snapshot('all_time');
    expect(snap.funnel.map(f => f.stage)).toEqual(['Qualification', 'Closed Won']);
    expect(snap.funnel[0].width).toBe(1);
    expect(snap.topAccounts).toEqual([{ accountId: ACCOUNT_ID, accountName: 'Veynor', wonRevenue: 500, dealCount: 1 }]);
    expect(snap.topProducts[0]).toEqual({ productId: 'p1', productName: 'Widget', family: 'Hardware', quantitySold: 5, revenue: 480 });
    expect(snap.familyRevenue.map(f => f.share)).toEqual([0.8, 0.2]);
    expect(snap.priceBookPerformance[0]).toEqual(jasmine.objectContaining({ priceBookName: 'Standard', isStandard: true }));
    expect(snap.discount).toEqual({ averageDeviationPct: 3.3, discountedLines: 1, premiumLines: 1, comparedLines: 3 });
    expect(snap.isEmpty).toBeFalse();
  });

  describe('Pipeline Velocity and Forecast Category Totals', () => {
    it('computes both from the server totals', () => {
      dashboard.getSummary.and.returnValue(reply({
        openAmount: 290000, wonCount: 1, lostCount: 1, lostAmount: 50, averageSalesCycleDays: 10,
        pipelineByStage: [{ label: 'Qualification', count: 2, amount: 290000 }, { label: 'Closed Won', count: 1, amount: 1000 }],
      }));
      const snap = snapshot('all_time');
      expect(snap.velocity.totalActiveAmount).toBe(290000);
      expect(snap.velocity.winRate).toBe(0.5);
      expect(snap.velocity.velocity).toBe(14500);
      expect(snap.forecastCategories.find(f => f.category === 'Pipeline')!.amount).toBe(290000);
      expect(snap.forecastCategories.find(f => f.category === 'Closed')!.amount).toBe(1000);
      expect(snap.forecastCategories.find(f => f.category === 'Omitted')).toEqual({ category: 'Omitted', amount: 50, count: 1 });
    });

    it('has no velocity with nothing closed', () => {
      dashboard.getSummary.and.returnValue(reply({ openAmount: 100 }));
      expect(snapshot('all_time').velocity.velocity).toBeNull();
    });
  });
});
