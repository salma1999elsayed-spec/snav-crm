import { isOpenCaseStatus, rollupCaseStatuses } from './case-rollup';

describe('case-rollup', () => {
  it('treats every status but Closed as open', () => {
    expect(isOpenCaseStatus('New')).toBeTrue();
    expect(isOpenCaseStatus('Working')).toBeTrue();
    expect(isOpenCaseStatus('Escalated')).toBeTrue();
    expect(isOpenCaseStatus('Closed')).toBeFalse();
  });

  describe('rollupCaseStatuses', () => {
    it('counts open, closed, per-status and open-High-priority', () => {
      const rollup = rollupCaseStatuses([
        { status: 'New', priority: 'High' },
        { status: 'Working', priority: 'Low' },
        { status: 'Closed', priority: 'High' },
        { status: 'New', priority: 'Medium' },
      ]);
      expect(rollup).toEqual({
        total: 4, open: 3, closed: 1,
        byStatus: { New: 2, Working: 1, Closed: 1 },
        openHighPriority: 1,
      });
    });

    it('rolls up an account with no cases to all zeros', () => {
      expect(rollupCaseStatuses([])).toEqual({ total: 0, open: 0, closed: 0, byStatus: {}, openHighPriority: 0 });
    });
  });
});
