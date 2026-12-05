import { eventInstants, fromCalendar, readAgenda, writeAgenda } from './calendar.service';

describe('an event\'s status', () => {
  const event = (over: Record<string, unknown>) => fromCalendar({ events: [{ id: 'e1', subject: 'Demo', ...over }] }).events[0];
  const past = { startDateTime: '2020-05-10T09:00:00Z', endDateTime: '2020-05-10T10:00:00Z' };
  const future = { startDateTime: '2090-05-10T09:00:00Z', endDateTime: '2090-05-10T10:00:00Z' };

  it('is the stored state, whatever the clock says', () => {
    expect(event({ ...past, activityState: 'Open' }).status).toBe('scheduled');
    expect(event({ ...future, activityState: 'Completed' }).status).toBe('completed');
  });

  it('comes from the clock only when the event has no state, as a Tasks GetCalendar row has none', () => {
    expect(event(past).status).toBe('completed');
    expect(event(future).status).toBe('scheduled');
    expect(event({ ...future, activityState: '' }).status).toBe('scheduled');
  });
});

describe('calendar agenda lines', () => {
  it('reads back what it writes', () => {
    const ev = {
      description: 'Walk through the quote', location: 'HQ', attendees: ['a@x.example', 'b@x.example'],
      teamsLink: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc',
    };
    expect(readAgenda(writeAgenda(ev))).toEqual(ev);
  });

  it('keeps a plain agenda as the description', () => {
    expect(readAgenda('Just notes')).toEqual({ description: 'Just notes' });
    expect(writeAgenda({ description: 'Just notes' })).toBe('Just notes');
  });

  it('drops a meeting link that is not a Teams link', () => {
    expect(writeAgenda({ description: 'x', teamsLink: 'https://zoom.us/j/1' })).toBe('x');
  });

  it('reads an end at or before the start as half an hour after it', () => {
    const { start, end } = eventInstants({ date: new Date(2030, 0, 1), startTime: '10:00', endTime: '09:00' });
    expect(end.getTime() - start.getTime()).toBe(30 * 60000);
  });
});
