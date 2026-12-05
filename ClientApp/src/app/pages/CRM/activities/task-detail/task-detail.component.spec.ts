import { combineDateTime, dateOf, kindOf, timeOf } from './task-detail.component';

describe('Task full record helpers', () => {
  it('reads a call from the server\'s subtype, or from its call result', () => {
    expect(kindOf({ taskSubtype: 'Call' })).toBe('Call');
    expect(kindOf({ taskSubtype: 'Task', callDisposition: 'x' })).toBe('Task');
    expect(kindOf({ callDisposition: 'Left a voicemail' })).toBe('Call');
    expect(kindOf({ callDisposition: '' })).toBe('Task');
    expect(kindOf({})).toBe('Task');
  });

  it('keeps a call\'s date and time in local time, and puts them back together', () => {
    const when = new Date(2026, 9, 18, 0, 30);
    expect(dateOf(when.toISOString())).toBe('2026-10-18');
    expect(timeOf(when.toISOString())).toBe('00:30');
    expect(combineDateTime('2026-10-18', '00:30')!.getTime()).toBe(when.getTime());
    expect(combineDateTime('2026-10-18', '')!.getHours()).toBe(0);
    expect(combineDateTime('', '10:00')).toBeNull();
    expect(dateOf(null)).toBe('');
  });
});
