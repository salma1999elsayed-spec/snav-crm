import { joinDateAndTime } from './date-time.util';

describe('joinDateAndTime', () => {
  it('puts the time picked on the date picked: a 4:11 PM meeting is not saved at 12:00 AM', () => {
    const at = joinDateAndTime(new Date(2026, 9, 19), new Date(2000, 0, 1, 16, 11))!;
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()]).toEqual([2026, 9, 19, 16, 11]);
  });

  it('keeps the date as it is without a time, and gives nothing without a date', () => {
    expect(joinDateAndTime(new Date(2026, 9, 19, 9, 30), null)!.getHours()).toBe(9);
    expect(joinDateAndTime(null, new Date())).toBeNull();
  });
});
