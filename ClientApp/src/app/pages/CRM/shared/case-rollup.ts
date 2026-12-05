/**
 * The summaries built from an account's or a contact's cases: the "Related Cases" rollup shown on
 * Account and Contact Detail. The cases themselves are the server's, read by the account or
 * contact they were opened for (CaseApiService.forRecord).
 */

/** A case is open while it has not been resolved; Closed is the only terminal status. */
export function isOpenCaseStatus(status: string): boolean {
  return status !== 'Closed';
}

export interface CaseStatusRollup {
  total: number;
  open: number;
  closed: number;
  /** Count per status string, so a caller can show "2 New, 1 Working" without its own loop. */
  byStatus: Record<string, number>;
  /** Open cases at High priority — what the sales-side alert watches. */
  openHighPriority: number;
}

/** The account- (or contact-) level rollup a Related Cases card summarizes. */
export function rollupCaseStatuses(cases: { status: string; priority?: string }[]): CaseStatusRollup {
  const byStatus: Record<string, number> = {};
  let open = 0;
  let openHighPriority = 0;
  cases.forEach(c => {
    byStatus[c.status] = (byStatus[c.status] || 0) + 1;
    if (isOpenCaseStatus(c.status)) {
      open++;
      if (c.priority === 'High') { openHighPriority++; }
    }
  });
  return { total: cases.length, open, closed: cases.length - open, byStatus, openHighPriority };
}
