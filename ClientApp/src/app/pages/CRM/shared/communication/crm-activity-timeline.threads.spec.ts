import { CrmTimelineActivity, sortThreads, threadActivities } from './crm-activity-timeline.component';
import {
  ThreadableActivity, defaultFollowUpParent, findParent, followUpOptions, parentServerId, serverIdOf,
} from './activity-thread.util';

describe('Past Activity threads', () => {
  const act = (id: string, date: string, parentId?: string): CrmTimelineActivity =>
    ({ id, kind: 'task', title: id, date, parentId });

  it('puts completed follow-ups under the activity they came from, oldest first', () => {
    const threads = threadActivities([
      act('call', '2026-10-13T10:00:00Z'),
      act('meeting', '2026-10-15T11:00:00Z', 'call'),
      act('email', '2026-10-12T09:00:00Z'),
      act('brochure', '2026-10-14T16:00:00Z', 'call'),
    ]);
    expect(threads.map(t => [t.root.id, t.replies.map(r => r.id)])).toEqual([
      ['call', ['brochure', 'meeting']],
      ['email', []],
    ]);
  });

  it('keeps a whole chain in the thread of the activity that started it', () => {
    const threads = threadActivities([
      act('call', '2026-10-13T10:00:00Z'),
      act('task', '2026-10-14T10:00:00Z', 'call'),
      act('meeting', '2026-10-15T10:00:00Z', 'task'),
    ]);
    expect(threads.map(t => [t.root.id, t.replies.map(r => r.id)])).toEqual([['call', ['task', 'meeting']]]);
  });

  it('keeps a follow-up whose original is not listed on its own', () => {
    const threads = threadActivities([act('reply', '2026-10-14T00:00:00Z', 'still-upcoming')]);
    expect(threads.map(t => t.root.id)).toEqual(['reply']);
  });

  it('does not loop on a link that points back at itself', () => {
    const threads = threadActivities([act('a', '2026-10-14T00:00:00Z', 'b'), act('b', '2026-10-13T00:00:00Z', 'a')]);
    expect(threads.length).toBe(1);
    expect(threads[0].replies.length).toBe(1);
  });

  it('puts the interaction that moved last first, or the one that started first', () => {
    const threads = threadActivities([
      act('call', '2026-10-13T10:00:00Z'),
      act('email', '2026-10-13T18:00:00Z'),
      act('meeting', '2026-10-15T11:00:00Z', 'call'),
    ]);
    expect(sortThreads(threads, 'recent').map(t => t.root.id)).toEqual(['call', 'email']);
    expect(sortThreads(threads, 'oldest').map(t => t.root.id)).toEqual(['call', 'email']);
    expect(sortThreads(threadActivities([act('call', '2026-10-13T10:00:00Z'), act('email', '2026-10-13T18:00:00Z')]), 'recent')
      .map(t => t.root.id)).toEqual(['email', 'call']);
  });
});

describe('activity thread links', () => {
  const GUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const GUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const row = (over: Partial<ThreadableActivity>): ThreadableActivity =>
    ({ id: 'x', type: 'call', subject: 'Call', date: '2026-10-13T10:00:00Z', ...over });

  it('knows a row by the id the server gave it, however the page named it', () => {
    expect(serverIdOf(row({ id: 'local-1', serverId: GUID_A }))).toBe(GUID_A);
    expect(serverIdOf(row({ id: GUID_A }))).toBe(GUID_A);
    expect(serverIdOf(row({ id: `srv-email-${GUID_A}` }))).toBe(GUID_A);
    expect(serverIdOf(row({ id: 'local-1' }))).toBeNull();
  });

  it('finds the original by the page id, or by the server id the server returned', () => {
    const original = row({ id: `srv-call-${GUID_A}` });
    const byPage = row({ id: 'b', parentId: original.id });
    const byServer = row({ id: 'c', parentServerId: GUID_A });
    expect(findParent([original, byPage, byServer], byPage)).toBe(original);
    expect(findParent([original, byPage, byServer], byServer)).toBe(original);
    expect(parentServerId([original], original.id)).toBe(GUID_A);
    expect(parentServerId([row({ id: 'only-here' })], 'only-here')).toBeUndefined();
  });

  it('suggests the latest activity of the last two weeks, and nothing older', () => {
    const now = new Date('2026-10-20T12:00:00Z');
    const rows = [
      row({ id: 'old', date: '2026-09-01T10:00:00Z' }),
      row({ id: 'recent', date: '2026-10-18T10:00:00Z' }),
      row({ id: 'future', date: '2026-10-25T10:00:00Z', serverId: GUID_B }),
    ];
    expect(defaultFollowUpParent(rows, now)).toBe('recent');
    expect(defaultFollowUpParent([rows[0]], now)).toBeNull();
  });

  it('offers None first, then the activities newest first', () => {
    const options = followUpOptions([row({ id: 'a', date: '2026-10-01T10:00:00Z' }), row({ id: 'b', date: '2026-10-05T10:00:00Z' })]);
    expect(options.map(o => o.value)).toEqual([null, 'b', 'a']);
  });
});
