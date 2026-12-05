import {
  buildIcsEvent, cleanEmails, icsFileName, invalidEmails, isTeamsLink, outlookMailtoUrl, outlookWebEventUrl,
  teamsChatUrl, teamsMeetingUrl,
} from './communication-links';

describe('communication links', () => {
  it('keeps only valid, distinct email addresses from a value, a list or a separated string', () => {
    expect(cleanEmails(' mary@veynor.example ')).toEqual(['mary@veynor.example']);
    expect(cleanEmails(['mary@veynor.example', null, 'MARY@veynor.example', 'not an email', 'omar@veynor.example']))
      .toEqual(['mary@veynor.example', 'omar@veynor.example']);
    expect(cleanEmails('a@x.example; b@y.example, c')).toEqual(['a@x.example', 'b@y.example']);
    expect(cleanEmails(undefined)).toEqual([]);
    expect(invalidEmails('a@x.example, nope, b@')).toEqual(['nope', 'b@']);
  });

  describe('Outlook mail', () => {
    it('builds a mailto: link with every recipient, the subject and the body encoded', () => {
      expect(outlookMailtoUrl({ to: ['mary@veynor.example', 'omar@veynor.example'], subject: 'Q3 & renewal', body: 'Hi,\nThanks' }))
        .toBe('mailto:mary@veynor.example,omar@veynor.example?subject=Q3%20%26%20renewal&body=Hi%2C%0AThanks');
      expect(outlookMailtoUrl({ to: ['mary@veynor.example'] })).toBe('mailto:mary@veynor.example');
    });
  });

  describe('Teams chat', () => {
    it('opens the Teams app with msteams:/l/chat/0/0?users=', () => {
      expect(teamsChatUrl(['mary@veynor.example'])).toBe('msteams:/l/chat/0/0?users=mary@veynor.example');
    });

    it('names a group chat, pre-fills a message, and has a web form', () => {
      expect(teamsChatUrl(['a@x.example', 'b@x.example'], { topic: 'Veynor deal', message: 'Hello there', web: true }))
        .toBe('https://teams.microsoft.com/l/chat/0/0?users=a@x.example,b@x.example&topicName=Veynor%20deal&message=Hello%20there');
      expect(teamsChatUrl(['a@x.example'], { topic: 'Ignored for one person' })).toBe('msteams:/l/chat/0/0?users=a@x.example');
    });
  });

  describe('meetings', () => {
    const meeting = {
      subject: 'Product Demo, Veynor',
      start: new Date('2026-09-15T09:00:00Z'),
      end: new Date('2026-09-15T10:30:00Z'),
      attendees: ['mary@veynor.example', 'omar@veynor.example'],
      description: 'Walk through; then Q&A\nBring pricing',
      location: 'HQ',
      uid: 'ev-1',
    };

    it('opens Teams new meeting filled in', () => {
      expect(teamsMeetingUrl(meeting)).toBe('https://teams.microsoft.com/l/meeting/new'
        + '?subject=Product%20Demo%2C%20Veynor'
        + '&startTime=2026-09-15T09%3A00%3A00.000Z&endTime=2026-09-15T10%3A30%3A00.000Z'
        + '&attendees=mary@veynor.example,omar@veynor.example'
        + '&content=Walk%20through%3B%20then%20Q%26A%0ABring%20pricing');
    });

    it('opens Outlook on the web new event filled in', () => {
      const url = outlookWebEventUrl(meeting);
      expect(url.startsWith('https://outlook.office.com/calendar/0/deeplink/compose?')).toBeTrue();
      expect(url).toContain('subject=Product%20Demo%2C%20Veynor');
      expect(url).toContain('startdt=2026-09-15T09%3A00%3A00.000Z');
      expect(url).toContain('to=mary@veynor.example,omar@veynor.example');
      expect(url).toContain('location=HQ');
    });

    it('writes an .ics event Outlook can import: UTC times, escaped text, attendees, CRLF lines', () => {
      const ics = buildIcsEvent({ ...meeting, joinUrl: 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc' }, new Date('2026-09-14T08:00:00Z'));
      // Long lines are folded onto continuation lines starting with a space; unfolded, each property is one line.
      expect(ics.split('\r\n').every(l => l.length <= 75)).toBeTrue();
      const lines = ics.replace(/\r\n /g, '').split('\r\n');

      expect(ics.endsWith('\r\n')).toBeTrue();
      expect(lines[0]).toBe('BEGIN:VCALENDAR');
      expect(lines).toContain('UID:ev-1@crm');
      expect(lines).toContain('DTSTAMP:20260914T080000Z');
      expect(lines).toContain('DTSTART:20260915T090000Z');
      expect(lines).toContain('DTEND:20260915T103000Z');
      expect(lines).toContain('SUMMARY:Product Demo\\, Veynor');
      expect(lines).toContain('LOCATION:HQ\\; Microsoft Teams Meeting');
      expect(lines).toContain('X-MICROSOFT-SKYPETEAMSMEETINGURL:https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc');
      expect(lines).toContain('ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:mary@veynor.example');
      // The description carries the escaped text and the join link.
      expect(lines.join('\r\n')).toContain('DESCRIPTION:Walk through\\; then Q&A\\nBring pricing\\n\\nJoin the Microsoft Teams meeting: https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc');
    });

    it('writes an all-day event as dates, ending the next day', () => {
      const ics = buildIcsEvent({ subject: 'Training', start: new Date(2026, 8, 20), end: new Date(2026, 8, 20), allDay: true });
      expect(ics).toContain('DTSTART;VALUE=DATE:20260920');
      expect(ics).toContain('DTEND;VALUE=DATE:20260921');
    });

    it('recognizes Teams links and names the file after the subject', () => {
      expect(isTeamsLink('https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc')).toBeTrue();
      expect(isTeamsLink('https://zoom.us/j/123')).toBeFalse();
      expect(icsFileName('Q2: Pipeline / Review')).toBe('Q2-Pipeline-Review.ics');
      expect(icsFileName('***')).toBe('meeting.ics');
    });
  });
});
