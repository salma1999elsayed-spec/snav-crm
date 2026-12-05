import { createdTimeOf, newestFirst, prependRecord } from './newest-first.util';

describe('newest first', () => {
  it('reads the creation time from a Date, an ISO string or a protobuf Timestamp', () => {
    expect(createdTimeOf({ createdDate: new Date('2026-09-13T00:00:00Z') })).toBe(Date.parse('2026-09-13T00:00:00Z'));
    expect(createdTimeOf({ createdDate: '2026-09-13T00:00:00Z' })).toBe(Date.parse('2026-09-13T00:00:00Z'));
    expect(createdTimeOf({ createdDate: { seconds: 1789257600, nanos: 0 } })).toBe(1789257600000);
    expect(createdTimeOf({ createdDate: 'not a date' })).toBe(0);
    expect(createdTimeOf({})).toBe(0);
  });

  it('orders records by creation time, newest first', () => {
    const list = [
      { id: 'jan', createdDate: '2026-01-01' },
      { id: 'sep', createdDate: '2026-09-01' },
      { id: 'may', createdDate: '2026-05-01' },
    ];
    expect(newestFirst(list).map(r => r.id)).toEqual(['sep', 'may', 'jan']);
  });

  it('keeps the arriving order for records with no creation time, after the dated ones', () => {
    const list = [{ id: 'a' }, { id: 'dated', createdDate: '2026-01-01' }, { id: 'b' }, { id: 'c' }];
    expect(newestFirst(list).map(r => r.id)).toEqual(['dated', 'a', 'b', 'c']);
  });

  it('does not change the list it is given', () => {
    const list = [{ id: 'a', createdDate: '2026-01-01' }, { id: 'b', createdDate: '2026-02-01' }];
    newestFirst(list);
    expect(list.map(r => r.id)).toEqual(['a', 'b']);
  });

  it('prepends a record, replacing an older copy of it', () => {
    const list = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    expect(prependRecord(list, { id: 'c', name: 'C' }).map(r => r.id)).toEqual(['c', 'a', 'b']);
    expect(prependRecord(list, { id: 'b', name: 'B2' })).toEqual([{ id: 'b', name: 'B2' }, { id: 'a', name: 'A' }]);
  });
});
