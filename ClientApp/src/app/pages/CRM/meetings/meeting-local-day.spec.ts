import { meetingLocalDay } from './meetings.service';

/** The viewer's own day for a moment, worked out the same way whatever zone the tests run in. */
function localDay(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

describe('meetingLocalDay', () => {
  it('shows an ISO server time on the viewer\'s day, not the UTC one', () => {
    expect(meetingLocalDay('2026-10-24T22:00:00Z')).toBe(localDay(new Date(Date.UTC(2026, 9, 24, 22))));
  });

  it('reads a zone-less ISO time as UTC', () => {
    expect(meetingLocalDay('2026-10-24T22:00:00')).toBe(localDay(new Date(Date.UTC(2026, 9, 24, 22))));
  });

  it('reads the server\'s culture text as UTC too', () => {
    expect(meetingLocalDay('10/24/2026 10:00:00 PM')).toBe(localDay(new Date(Date.UTC(2026, 9, 24, 22))));
    expect(meetingLocalDay('10/24/2026 12:30:00 AM')).toBe(localDay(new Date(Date.UTC(2026, 9, 24, 0, 30))));
    expect(meetingLocalDay('10/24/2026 13:05')).toBe(localDay(new Date(Date.UTC(2026, 9, 24, 13, 5))));
  });

  it('keeps a date with no time as that day', () => {
    expect(meetingLocalDay('10/4/2026')).toBe('2026-10-04');
    expect(meetingLocalDay('')).toBe('');
  });
});
