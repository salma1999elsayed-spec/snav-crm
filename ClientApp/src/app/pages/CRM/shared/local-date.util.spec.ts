import { DEFAULT_CLOSE_DAYS, defaultCloseDate, parseLocalDate, toDateInputValue, toLocalDateString } from './local-date.util';

describe('local dates', () => {
  it('writes the date the viewer picked, not the UTC date', () => {
    // Local midnight: toISOString() would give the day before anywhere east of UTC.
    expect(toLocalDateString(new Date(2026, 7, 25))).toBe('2026-08-25');
    expect(toLocalDateString(new Date(2026, 0, 1, 0, 30))).toBe('2026-01-01');
    expect(toLocalDateString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('reads YYYY-MM-DD as that calendar day', () => {
    const date = parseLocalDate('2026-08-25')!;
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2026, 7, 25, 0]);
    expect(parseLocalDate('not a date')).toBeNull();
    expect(parseLocalDate(null)).toBeNull();
  });

  it('gives a date input the stored date as YYYY-MM-DD, whatever form the server answered it in', () => {
    expect(toDateInputValue('2026-10-14')).toBe('2026-10-14');
    expect(toDateInputValue('2026-10-14T00:00:00')).toBe('2026-10-14');
    expect(toDateInputValue('2026-10-14T00:00:00Z')).toBe('2026-10-14');
    expect(toDateInputValue('2026-10-14T21:00:00.000+00:00')).toBe('2026-10-14');
    expect(toDateInputValue(new Date(2026, 9, 14))).toBe('2026-10-14');
  });

  it('gives a date input nothing for no date', () => {
    expect(toDateInputValue('')).toBe('');
    expect(toDateInputValue(null)).toBe('');
    expect(toDateInputValue('0001-01-01T00:00:00')).toBe('');
    expect(toDateInputValue('garbage')).toBe('');
  });

  describe('a new opportunity close date', () => {
    const today = new Date(2026, 8, 14, 13, 19);

    it('keeps a date that is today or later', () => {
      expect(defaultCloseDate('2026-10-01', today)).toBe('2026-10-01');
      expect(defaultCloseDate('2026-09-14', today)).toBe('2026-09-14');
      expect(defaultCloseDate(new Date(2026, 9, 5), today)).toBe('2026-10-05');
    });

    it(`starts ${DEFAULT_CLOSE_DAYS} days out instead of overdue when the date has passed or is missing`, () => {
      expect(defaultCloseDate('2026-08-24', today)).toBe('2026-10-14');
      expect(defaultCloseDate(undefined, today)).toBe('2026-10-14');
      expect(defaultCloseDate('garbage', today)).toBe('2026-10-14');
    });
  });
});
