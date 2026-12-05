import {
  averageSalesCycleDays, forecastCategoryTotals, isClosedLost, isClosedOpportunity, isClosedWon,
  isOpenOpportunity, pipelineVelocity, totalActiveAmount, winLossRatio,
} from './pipeline-kpis';

describe('pipeline-kpis', () => {
  describe('stage classification', () => {
    it('recognizes Closed Won and Closed Lost case-insensitively, everything else as open', () => {
      expect(isClosedWon({ stage: 'Closed Won' })).toBeTrue();
      expect(isClosedWon({ stage: 'closed won' })).toBeTrue();
      expect(isClosedLost({ stage: 'Closed Lost' })).toBeTrue();
      expect(isClosedOpportunity({ stage: 'Closed Won' })).toBeTrue();
      expect(isClosedOpportunity({ stage: 'Negotiate' })).toBeFalse();
      expect(isOpenOpportunity({ stage: 'Negotiate' })).toBeTrue();
      expect(isOpenOpportunity({ stage: 'Closed Won' })).toBeFalse();
      expect(isOpenOpportunity({})).toBeTrue();
    });
  });

  describe('winLossRatio', () => {
    it('is Closed Won ÷ Total Closed Opportunities', () => {
      const opportunities = [
        { stage: 'Closed Won' }, { stage: 'Closed Won' }, { stage: 'Closed Won' },
        { stage: 'Closed Lost' },
        { stage: 'Negotiate' }, // open — excluded from both sides of the ratio
      ];
      expect(winLossRatio(opportunities)).toBe(0.75);
    });

    it('is null with nothing closed yet, and 0 when every closed deal was lost', () => {
      expect(winLossRatio([{ stage: 'Qualify' }, { stage: 'Propose' }])).toBeNull();
      expect(winLossRatio([])).toBeNull();
      expect(winLossRatio([{ stage: 'Closed Lost' }, { stage: 'Closed Lost' }])).toBe(0);
    });

    it('is 1 when every closed deal was won', () => {
      expect(winLossRatio([{ stage: 'Closed Won' }, { stage: 'Closed Won' }])).toBe(1);
    });
  });

  describe('totalActiveAmount', () => {
    it('sums amount over open opportunities only', () => {
      const opportunities = [
        { stage: 'Qualify', amount: 10000 },
        { stage: 'Negotiate', amount: 25000 },
        { stage: 'Closed Won', amount: 999999 },
        { stage: 'Closed Lost', amount: 999999 },
      ];
      expect(totalActiveAmount(opportunities)).toBe(35000);
    });

    it('treats a missing amount as zero and rounds to the cent', () => {
      expect(totalActiveAmount([{ stage: 'Qualify', amount: undefined }, { stage: 'Qualify', amount: 10.1 }, { stage: 'Qualify', amount: 10.2 }]))
        .toBe(20.3);
      expect(totalActiveAmount([])).toBe(0);
    });
  });

  describe('averageSalesCycleDays', () => {
    it('averages days from created to closed over Closed Won deals with both dates', () => {
      const opportunities = [
        { stage: 'Closed Won', createdDate: '2026-01-01', closeDate: '2026-01-11' }, // 10 days
        { stage: 'Closed Won', createdDate: '2026-01-01', closeDate: '2026-01-31' }, // 30 days
        { stage: 'Closed Lost', createdDate: '2026-01-01', closeDate: '2026-01-02' }, // lost — excluded
        { stage: 'Negotiate', createdDate: '2026-01-01', closeDate: '2026-02-01' }, // open — excluded
      ];
      expect(averageSalesCycleDays(opportunities)).toBe(20);
    });

    it('is null with no Closed Won deal carrying both dates, and skips one with only one', () => {
      expect(averageSalesCycleDays([{ stage: 'Closed Won', createdDate: '2026-01-01' }])).toBeNull();
      expect(averageSalesCycleDays([{ stage: 'Qualify' }])).toBeNull();
      expect(averageSalesCycleDays([])).toBeNull();
    });

    it('ignores a close date before the create date as bad data rather than a negative cycle', () => {
      const opportunities = [
        { stage: 'Closed Won', createdDate: '2026-01-10', closeDate: '2026-01-01' },
        { stage: 'Closed Won', createdDate: '2026-01-01', closeDate: '2026-01-06' }, // 5 days
      ];
      expect(averageSalesCycleDays(opportunities)).toBe(5);
    });
  });

  describe('pipelineVelocity', () => {
    it('is Total Active Amount × Overall Win Rate ÷ Average Sales Cycle Days', () => {
      const opportunities = [
        { stage: 'Negotiate', amount: 100000 }, // active amount
        { stage: 'Propose', amount: 100000 }, // active amount
        { stage: 'Closed Won', amount: 50000, createdDate: '2026-01-01', closeDate: '2026-01-11' }, // 10-day cycle
        { stage: 'Closed Lost', amount: 20000 },
      ];
      // active = 200000, winRate = 1/2 = 0.5, cycle = 10 days -> 200000 * 0.5 / 10 = 10000
      expect(pipelineVelocity(opportunities)).toEqual({
        velocity: 10000, totalActiveAmount: 200000, winRate: 0.5, averageSalesCycleDays: 10,
      });
    });

    it('is null when there is no win rate to derive (nothing closed yet)', () => {
      const result = pipelineVelocity([{ stage: 'Qualify', amount: 50000 }]);
      expect(result.velocity).toBeNull();
      expect(result.totalActiveAmount).toBe(50000);
      expect(result.winRate).toBeNull();
    });

    it('is null when there is no sales cycle to derive (no dated Closed Won deal)', () => {
      const result = pipelineVelocity([
        { stage: 'Qualify', amount: 50000 },
        { stage: 'Closed Won', amount: 10000 }, // no dates
        { stage: 'Closed Lost', amount: 5000 },
      ]);
      expect(result.velocity).toBeNull();
      expect(result.winRate).toBe(0.5);
      expect(result.averageSalesCycleDays).toBeNull();
    });

    it('is null for an empty pipeline, never a division by zero', () => {
      expect(pipelineVelocity([])).toEqual({
        velocity: null, totalActiveAmount: 0, winRate: null, averageSalesCycleDays: null,
      });
    });
  });

  describe('forecastCategoryTotals', () => {
    it('sums amount and counts every opportunity into its forecast category, every category present', () => {
      const opportunities = [
        { stage: 'Qualify', amount: 10000 },
        { stage: 'Meet & Present', amount: 20000 },
        { stage: 'Propose', amount: 30000 },
        { stage: 'Negotiate', amount: 40000 },
        { stage: 'Closed Won', amount: 50000 },
        { stage: 'Closed Lost', amount: 60000 },
      ];
      expect(forecastCategoryTotals(opportunities)).toEqual([
        { category: 'Pipeline', amount: 30000, count: 2 }, // Qualify + Meet & Present
        { category: 'Best Case', amount: 30000, count: 1 },
        { category: 'Commit', amount: 40000, count: 1 },
        { category: 'Closed', amount: 50000, count: 1 },
        { category: 'Omitted', amount: 60000, count: 1 },
      ]);
    });

    it('returns every category at zero for an empty pipeline, not an empty list', () => {
      expect(forecastCategoryTotals([])).toEqual([
        { category: 'Pipeline', amount: 0, count: 0 },
        { category: 'Best Case', amount: 0, count: 0 },
        { category: 'Commit', amount: 0, count: 0 },
        { category: 'Closed', amount: 0, count: 0 },
        { category: 'Omitted', amount: 0, count: 0 },
      ]);
    });

    it('puts an unrecognized tenant stage name into Pipeline, via forecastCategoryFor’s own fallback', () => {
      expect(forecastCategoryTotals([{ stage: 'Something Custom', amount: 5000 }])[0])
        .toEqual({ category: 'Pipeline', amount: 5000, count: 1 });
    });
  });
});
