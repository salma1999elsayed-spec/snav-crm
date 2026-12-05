import { activityUpdateBody } from './activities.service';

describe('activityUpdateBody', () => {
  it('sends a meeting with no opportunity as blank, never null, and only the declared fields', () => {
    const body = activityUpdateBody({
      id: 'm1', subject: 'meeting to anyone', opportunityId: null, parentTaskId: undefined,
      accountId: { id: 'acc1', text: 'Nissan' }, createdBy: 'u1', activityType: { id: 't1' },
      startDateTime: '2026-10-18T19:14:00Z', endDateTime: null, allDay: null,
    });
    expect(body['opportunityId']).toBe('');
    expect(body['parentTaskId']).toBe('');
    expect(body['accountId']).toBe('acc1');
    expect(body['startDateTime']).toBe('2026-10-18T19:14:00.000Z');
    expect('endDateTime' in body).toBeFalse();
    expect(body['allDay']).toBeFalse();
    expect('createdBy' in body).toBeFalse();
    expect('activityType' in body).toBeFalse();
    expect(Object.values(body).includes(null)).toBeFalse();
  });
});
