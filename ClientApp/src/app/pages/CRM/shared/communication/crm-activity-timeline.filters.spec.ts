import { ALL_ACTIVITIES, CrmTimelineActivity, filterTimeline, relativeActivityDate } from './crm-activity-timeline.component';
import { shortDate } from './activity-thread.util';

describe('activity timeline filters', () => {
  const now = new Date('2030-06-15T12:00:00');
  const item = (id: string, kind: CrmTimelineActivity['kind'], date: string, title = id, notes = ''): CrmTimelineActivity =>
    ({ id, kind, date: new Date(date), title, notes });
  const items = [
    item('e1', 'email', '2030-06-14T09:00:00', 'Quote sent'),
    item('c1', 'call', '2030-06-01T09:00:00', 'Intro call', 'Asked for a proposal'),
    item('t1', 'task', '2030-06-20T09:00:00', 'Send proposal'),
    item('m1', 'meeting', '2030-07-30T09:00:00', 'Demo'),
  ];
  const ids = (list: CrmTimelineActivity[]) => list.map(a => a.id);

  it('shows everything with no filter', () => {
    expect(ids(filterTimeline(items, ALL_ACTIVITIES, now))).toEqual(['e1', 'c1', 't1', 'm1']);
  });

  it('keeps the chosen types; Events include meetings', () => {
    expect(ids(filterTimeline(items, { ...ALL_ACTIVITIES, types: ['call', 'event'] }, now))).toEqual(['c1', 'm1']);
  });

  it('keeps the chosen date range, whole days', () => {
    expect(ids(filterTimeline(items, { ...ALL_ACTIVITIES, range: 'last7' }, now))).toEqual(['e1']);
    expect(ids(filterTimeline(items, { ...ALL_ACTIVITIES, range: 'last30' }, now))).toEqual(['e1', 'c1']);
    expect(ids(filterTimeline(items, { ...ALL_ACTIVITIES, range: 'next7' }, now))).toEqual(['t1']);
    expect(ids(filterTimeline(items, {
      ...ALL_ACTIVITIES, range: 'custom', from: new Date('2030-06-01T00:00:00'), to: new Date('2030-06-01T00:00:00'),
    }, now))).toEqual(['c1']);
  });

  it('finds text in the subject and the notes, any case', () => {
    expect(ids(filterTimeline(items, { ...ALL_ACTIVITIES, search: 'PROPOSAL' }, now))).toEqual(['c1', 't1']);
  });
});

describe('activity timeline dates', () => {
  it('shows a meeting at its hour and minute in the timeline and the details panel, not at 12:00 AM', () => {
    // The server sends the start in UTC; the page shows it in the user's time.
    const start = new Date(2026, 9, 19, 16, 11).toISOString();
    expect(relativeActivityDate(start)).toContain('4:11 PM');
    expect(shortDate(start)).toContain('4:11 PM');
    expect(relativeActivityDate(start)).not.toContain('12:00 AM');
  });
});
