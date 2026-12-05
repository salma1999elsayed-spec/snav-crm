import { parseServerTimestamp, serverTimestamp } from '../crm-payload.util';
import { CrmDatePipe, formatCrmDate, timeAgo } from './crm-date.pipe';
import { parseLocalDate } from './local-date.util';

describe('CRM dates', () => {
  it('reads a server time with no zone as UTC, as the server keeps it', () => {
    expect(parseServerTimestamp('2026-10-21T15:08:00')!.toISOString()).toBe('2026-10-21T15:08:00.000Z');
    expect(parseServerTimestamp('2026-10-21T15:08:00.1234567')!.toISOString()).toBe('2026-10-21T15:08:00.123Z');
    expect(serverTimestamp('2026-10-21T15:08:00Z')).toBe('2026-10-21T15:08:00.000Z');
    expect(serverTimestamp('2026-10-21T18:08:00+03:00')).toBe('2026-10-21T15:08:00.000Z');
  });

  it('reads the server\'s culture text as UTC too, a time with no zone being the same instant wherever it is read', () => {
    expect(serverTimestamp('11/19/2026 21:00:00')).toBe('2026-11-19T21:00:00.000Z');
    expect(serverTimestamp('10/24/2026 10:00:00 PM')).toBe('2026-10-24T22:00:00.000Z');
    expect(serverTimestamp('10/24/2026 12:30:00 AM')).toBe('2026-10-24T00:30:00.000Z');
    expect(serverTimestamp('10/24/2026 13:05')).toBe('2026-10-24T13:05:00.000Z');
    expect(parseServerTimestamp('1/1/0001 00:00:00')).toBeNull();
    const day = parseServerTimestamp('10/4/2026')!;
    expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 9, 4, 0]);
  });

  it('reads a protobuf Timestamp, its int64 seconds as a number or a string', () => {
    expect(serverTimestamp({ seconds: 1792595280, nanos: 0 })).toBe('2026-10-21T15:08:00.000Z');
    expect(serverTimestamp({ seconds: '1792595280', nanos: 500000000 })).toBe('2026-10-21T15:08:00.500Z');
  });

  it('keeps a date only as that calendar day', () => {
    expect(serverTimestamp('2026-01-15')).toBe('2026-01-15T00:00:00.000Z');
    const day = parseServerTimestamp('2026-01-15')!;
    expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 0, 15, 0]);
  });

  it('takes a missing, unreadable or placeholder date as no date, never Jan 1, 1901', () => {
    for (const none of [null, undefined, '', 'not a date', '0001-01-01', '0001-01-01T00:00:00', '0001-01-01T00:00:00Z',
      '1900-01-01T00:00:00', { seconds: -62135596800, nanos: 0 }, { seconds: '-62135596800' }]) {
      expect(parseServerTimestamp(none)).withContext(JSON.stringify(none)).toBeNull();
      expect(formatCrmDate(none, 'mediumDate')).withContext(JSON.stringify(none)).toBe('—');
    }
    expect(parseLocalDate('0001-01-01')).toBeNull();
    expect(parseLocalDate('2026-01-15')!.getFullYear()).toBe(2026);
  });

  it('shows a time in the viewer\'s own time zone', () => {
    const pipe = new CrmDatePipe('en-US');
    const utc = '2026-10-21T15:08:00';
    const local = new Date(Date.UTC(2026, 9, 21, 15, 8));
    const hour = local.getHours() % 12 || 12;
    const minute = String(local.getMinutes()).padStart(2, '0');
    expect(pipe.transform(utc, 'h:mm a')).toBe(`${hour}:${minute} ${local.getHours() < 12 ? 'AM' : 'PM'}`);
    expect(pipe.transform(null, 'medium')).toBe('—');
    expect(pipe.transform(undefined, 'medium', 'Never')).toBe('Never');
  });

  it('says how long ago, as a feed does', () => {
    const now = new Date(2026, 9, 21, 18, 0);
    const at = (h: number, m = 0, d = 21, y = 2026) => new Date(y, 9, d, h, m).toISOString();
    expect(timeAgo(new Date(now.getTime() - 30000), now)).toBe('Just now');
    expect(timeAgo(at(17, 59), now)).toBe('1m ago');
    expect(timeAgo(at(18, 1), now)).toBe('Just now');
    expect(timeAgo(at(17, 45), now)).toBe('15m ago');
    expect(timeAgo(at(9, 0), now)).toBe('9h ago');
    expect(timeAgo(at(16, 10, 20), now)).toBe('Yesterday at 4:10 PM');
    expect(timeAgo(at(9, 5, 12), now)).toBe('Oct 12 at 9:05 AM');
    expect(timeAgo(at(9, 5, 12, 2025), now)).toBe('Oct 12, 2025 at 9:05 AM');
    expect(timeAgo(null, now)).toBe('—');
  });
});
