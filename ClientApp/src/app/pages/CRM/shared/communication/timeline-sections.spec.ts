import { CrmTimelineActivity, orderUpcoming, staysUpcoming } from './crm-activity-timeline.component';
import { meetingDone } from '../record-timeline.service';

describe('Upcoming & Overdue workflow', () => {
  const now = Date.parse('2026-10-18T12:00:00Z');
  const item = (kind: CrmTimelineActivity['kind'], date: string, id = kind + date): CrmTimelineActivity => ({ id, kind, title: id, date });

  it('keeps open tasks and meetings, overdue or not', () => {
    expect(staysUpcoming(item('task', '2026-10-10T09:00:00Z'), now)).toBeTrue();
    expect(staysUpcoming(item('task', '2026-10-25T09:00:00Z'), now)).toBeTrue();
    expect(staysUpcoming(item('meeting', '2026-10-17T09:00:00Z'), now)).toBeTrue();
  });

  it('sends a call whose time has come to Past Activity: a logged call is never overdue', () => {
    expect(staysUpcoming(item('call', '2026-10-13T20:57:00Z'), now)).toBeFalse();
    expect(staysUpcoming(item('call', '2026-10-20T09:00:00Z'), now)).toBeTrue();
    expect(staysUpcoming(item('email', '2026-10-20T09:00:00Z'), now)).toBeFalse();
  });

  it('lists the overdue first, the most overdue on top, then the upcoming, earliest first', () => {
    const rows = [
      item('task', '2026-10-25T09:00:00Z', 'next-week'),
      item('task', '2026-10-17T09:00:00Z', 'yesterday'),
      item('task', '2026-10-19T09:00:00Z', 'tomorrow'),
      item('task', '2026-10-10T09:00:00Z', 'last-week'),
    ];
    expect(orderUpcoming(rows, 'due-asc', now).map(r => r.id)).toEqual(['last-week', 'yesterday', 'tomorrow', 'next-week']);
    // The overdue stay on top whichever way the dates are sorted.
    expect(orderUpcoming(rows, 'due-desc', now).map(r => r.id)).toEqual(['yesterday', 'last-week', 'next-week', 'tomorrow']);
  });

  it('counts a meeting as past once completed; one with no state once it has ended', () => {
    expect(meetingDone({ activityState: 'Completed', startDateTime: '2026-10-25T09:00:00Z' }, now)).toBeTrue();
    expect(meetingDone({ activityState: 'Open', startDateTime: '2026-10-10T09:00:00Z' }, now)).toBeFalse();
    expect(meetingDone({ startDateTime: '2026-10-10T09:00:00Z', endDateTime: '2026-10-10T10:00:00Z' }, now)).toBeTrue();
    expect(meetingDone({ startDateTime: '2026-10-25T09:00:00Z' }, now)).toBeFalse();
  });
});
