import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { CalendarComponent } from './calendar.component';
import { setAccessTokenForTesting } from '../../../core/auth/auth-session.store';

describe('CalendarComponent', () => {
  let component: CalendarComponent;
  let fixture: ComponentFixture<CalendarComponent>;
  let http: HttpTestingController;
  const envelope = (data: unknown) => ({ status: 200, data, errors: {} });
  const OPEN = 'dddddddd-0000-0000-0000-000000000001';
  const COMPLETED = 'dddddddd-0000-0000-0000-000000000002';
  const serveStates = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('ActivityStates/v1/all'))
    .flush(envelope({ items: [{ id: OPEN, code: 'ACT-000001', description: 'Open' }, { id: COMPLETED, code: 'ACT-000002', description: 'Completed' }] }));
  const postActivity = () => http.expectOne(r => r.method === 'POST' && /Activitys\/v1\/$/.test(r.url));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CalendarComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    })
    .compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CalendarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('meetings', () => {
    const meeting = () => {
      component.openNewEvent(new Date(2026, 8, 15));
      Object.assign(component.newEvent, { title: 'Product Demo', startTime: '09:00', endTime: '10:30', location: 'HQ' });
      component.attendeesText = 'mary@veynor.example, omar@veynor.example';
    };

    it('offers Teams and Outlook options only when Type is Meeting', () => {
      meeting();
      fixture.detectChanges();
      let text = (fixture.nativeElement as HTMLElement).textContent || '';
      expect(text).toContain('Create Teams meeting');
      expect(text).toContain('Add to Outlook (.ics)');

      component.newEvent.type = 'call';
      fixture.detectChanges();
      text = (fixture.nativeElement as HTMLElement).textContent || '';
      expect(text).not.toContain('Create Teams meeting');
    });

    it('opens Teams new meeting with the time, attendees and subject', () => {
      meeting();
      const opened: string[] = [];
      spyOn(component, 'openLink').and.callFake((url: string) => { opened.push(url); });

      component.createTeamsMeeting(component.newEvent);

      const start = new Date(2026, 8, 15, 9, 0).toISOString();
      expect(opened.length).toBe(1);
      expect(opened[0]).toContain('https://teams.microsoft.com/l/meeting/new?subject=Product%20Demo');
      expect(opened[0]).toContain(`startTime=${encodeURIComponent(start)}`);
      expect(opened[0]).toContain('attendees=mary@veynor.example,omar@veynor.example');
    });

    it('downloads an .ics file with the attendees and the Teams link for Outlook', () => {
      meeting();
      component.newEvent.teamsLink = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc';
      const save = spyOn(component, 'saveFile');

      component.exportToOutlook(component.newEvent);

      expect(save).toHaveBeenCalledTimes(1);
      const [name, folded, type] = save.calls.mostRecent().args;
      // Long iCalendar lines are folded onto continuation lines that start with a space.
      const content = folded.replace(/\r\n /g, '');
      expect(name).toBe('Product-Demo.ics');
      expect(type).toBe('text/calendar;charset=utf-8');
      expect(content).toContain(`DTSTART:${new Date(2026, 8, 15, 9, 0).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`);
      expect(content).toContain('mailto:omar@veynor.example');
      expect(content).toContain('X-MICROSOFT-SKYPETEAMSMEETINGURL:https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc');
    });

    it('saves the attendees and the Teams link on the meeting', () => {
      meeting();
      component.newEvent.teamsLink = ' https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc ';
      component.saveEvent();
      serveStates();
      postActivity().flush(envelope({ id: 'cccccccc-0000-0000-0000-000000000009' }));

      const saved = component.events[0];
      expect(saved.title).toBe('Product Demo');
      expect(saved.attendees).toEqual(['mary@veynor.example', 'omar@veynor.example']);
      expect(saved.teamsLink).toBe('https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc');
    });

    it('does not save a meeting with an attendee that is not an address or a link that is not a Teams link', () => {
      meeting();
      const count = component.events.length;
      component.attendeesText = 'mary@veynor.example, mary';
      component.saveEvent();
      expect(component.events.length).toBe(count);

      component.attendeesText = 'mary@veynor.example';
      component.newEvent.teamsLink = 'https://zoom.us/j/123';
      component.saveEvent();
      expect(component.events.length).toBe(count);
      expect(component.meetingFieldErrors).toEqual(['The Teams meeting link must be a teams.microsoft.com link.']);
    });

    it('reads an end time before the start as half an hour after it', () => {
      meeting();
      component.newEvent.endTime = '08:00';
      const details = component.meetingDetails(component.newEvent)!;
      expect(details.end.getTime() - details.start.getTime()).toBe(30 * 60000);
    });
  });

  describe('server', () => {
    const ME = '11111111-1111-1111-1111-111111111111';
    const REPORT = '22222222-2222-2222-2222-222222222222';
    const LEAD = '33333333-3333-3333-3333-333333333333';
    const isCalendar = (r: { url: string }) => r.url.endsWith('Tasks/v1/GetCalendar');
    const calendarData = {
      events: [{
        id: 'aaaaaaaa-0000-0000-0000-000000000001', subject: 'Pipeline review', itemType: 'Event',
        startDateTime: '2030-05-10T09:00:00Z', endDateTime: '2030-05-10T10:00:00Z', allDay: false, ownerId: REPORT,
        description: 'Quarterly numbers\n\nLocation: HQ\nAttendees: mary@veynor.example',
      }],
      tasks: [
        { id: 'bbbbbbbb-0000-0000-0000-000000000001', description: 'Send proposal', dueDate: '2030-05-11T08:00:00Z',
          status: 'Not Started', itemType: 'Task', ownerId: ME, leadId: LEAD },
        { id: 'bbbbbbbb-0000-0000-0000-000000000002', description: 'Intro call', dueDate: '2030-05-12T08:00:00Z',
          status: 'Completed', itemType: 'Call', callDisposition: 'Interested', ownerId: REPORT },
      ],
      teamUserIds: [ME, REPORT],
    };
    const token = (sub: string) => `x.${btoa(JSON.stringify({ sub, name: 'Salma' }))}.y`;

    beforeEach(() => {
      setAccessTokenForTesting(token(ME));
      http.match(isCalendar).forEach(r => r.flush(envelope(calendarData)));
    });
    afterEach(() => setAccessTokenForTesting(null));

    it('loads the signed-in user\'s calendar for the month on screen', () => {
      component.setScope('team');
      component.setScope('mine');
      const req = http.match(isCalendar).pop()!;
      expect(req.request.method).toBe('POST');
      expect(req.request.body.scope).toBe('mine');
      expect(new Date(req.request.body.startDate).getTime()).toBeLessThanOrEqual(new Date(component.monthDays[0].date).getTime());
    });

    it('shows tasks, calls and meetings with their owner, record and agenda details', () => {
      const [meeting, task, call] = component.events;
      expect(meeting).toEqual(jasmine.objectContaining({
        type: 'meeting', source: 'activity', title: 'Pipeline review', ownerId: REPORT,
        description: 'Quarterly numbers', location: 'HQ', attendees: ['mary@veynor.example'],
      }));
      expect(task).toEqual(jasmine.objectContaining({ type: 'task', status: 'scheduled', relatedType: 'lead', relatedId: LEAD }));
      expect(component.relatedLink(task)).toEqual(['/crm/leads/detail', LEAD]);
      expect(call).toEqual(jasmine.objectContaining({ type: 'call', status: 'completed', description: 'Result: Interested' }));
    });

    it('offers the team view to a manager and filters it by person', () => {
      expect(component.canViewTeam).toBeTrue();
      component.setScope('team');
      const req = http.expectOne(isCalendar);
      expect(req.request.body.scope).toBe('team');
      req.flush(envelope(calendarData));

      component.filterAssignee = REPORT;
      expect(component.filteredEvents.length).toBe(2);
      expect(component.filteredEvents.every(e => e.ownerId === REPORT)).toBeTrue();
    });

    it('lets only the owner change an event', () => {
      const [meeting, task] = component.events;
      expect(component.canChange(task)).toBeTrue();
      expect(component.canChange(meeting)).toBeFalse();

      component.deleteEvent(meeting);
      http.expectNone(r => r.method === 'DELETE');
      expect(component.events).toContain(meeting);
    });

    it('saves a new task as a CRMTask and a new meeting as an Activity with its details in the agenda', () => {
      component.openNewEvent(new Date(2030, 4, 15));
      Object.assign(component.newEvent, { type: 'task', title: 'Follow up' });
      component.saveEvent();
      const task = http.expectOne(r => r.method === 'POST' && /Tasks\/v1\/$/.test(r.url));
      expect(task.request.body).toEqual(jasmine.objectContaining({ description: 'Follow up', status: 'Not Started', callDisposition: '' }));
      task.flush(envelope({ id: 'cccccccc-0000-0000-0000-000000000001' }));
      expect(component.events.find(e => e.title === 'Follow up')?.serverId).toBe('cccccccc-0000-0000-0000-000000000001');

      component.openNewEvent(new Date(2030, 4, 16));
      Object.assign(component.newEvent, { type: 'meeting', title: 'Demo', location: 'HQ', description: 'Live demo' });
      component.attendeesText = 'omar@veynor.example';
      component.saveEvent();
      serveStates();
      const activity = postActivity();
      expect(activity.request.body.subject).toBe('Demo');
      expect(activity.request.body.agenda).toBe('Live demo\n\nLocation: HQ\nAttendees: omar@veynor.example');
    });

    it('completes a server task on the server', () => {
      const task = component.events.find(e => e.source === 'task' && e.status === 'scheduled')!;
      component.markComplete(task);
      const get = http.expectOne(r => r.method === 'GET' && r.url.endsWith(task.serverId!));
      get.flush(envelope({ id: task.serverId, description: 'Send proposal', leadId: LEAD, status: 'Not Started' }));
      const put = http.expectOne(r => r.method === 'PUT');
      expect(put.request.body).toEqual(jasmine.objectContaining({ id: task.serverId, status: 'Completed', leadId: LEAD }));
      expect(task.status).toBe('scheduled');
      put.flush(envelope({ id: task.serverId }));
      expect(task.status).toBe('completed');
    });

    it('leaves a task as the server has it when Mark Complete fails, and says why', () => {
      const task = component.events.find(e => e.source === 'task' && e.status === 'scheduled')!;
      component.markComplete(task);
      http.expectOne(r => r.method === 'GET' && r.url.endsWith(task.serverId!)).flush(envelope({ id: task.serverId, status: 'Not Started' }));
      http.expectOne(r => r.method === 'PUT').flush({ title: 'ValidationException', errors: { Status: ['Not allowed.'] } }, { status: 400, statusText: 'Bad Request' });
      expect(task.status).toBe('scheduled');
      expect(component.saveError).toBe('"Send proposal" was not marked complete: Not allowed.');
    });

    describe('the Status in the form', () => {
      const ACTIVITY = 'aaaaaaaa-0000-0000-0000-000000000001';
      const mine = () => {
        const meeting = component.events.find(e => e.id === ACTIVITY)!;
        meeting.ownerId = ME;
        return meeting;
      };
      const answerGet = () => http.expectOne(r => r.method === 'GET' && r.url.endsWith(ACTIVITY))
        .flush(envelope({ id: ACTIVITY, subject: 'Pipeline review', activityStateId: OPEN, code: 'CAL-1' }));
      const put = () => http.expectOne(r => r.method === 'PUT' && /Activitys\/v1\/$/.test(r.url));

      it('offers only what the server can keep', () => {
        expect(component.statusOptions.map(s => s.value)).toEqual(['scheduled', 'completed']);
      });

      it('saves a new meeting with the state matching the status picked', () => {
        component.openNewEvent(new Date(2030, 4, 16));
        Object.assign(component.newEvent, { type: 'meeting', title: 'Done already', status: 'completed' });
        component.saveEvent();
        serveStates();
        const post = postActivity();
        expect(post.request.body.activityStateId).toBe(COMPLETED);
        post.flush(envelope({ id: 'cccccccc-0000-0000-0000-000000000002' }));
        expect(component.events.find(e => e.title === 'Done already')?.status).toBe('completed');

        component.openNewEvent(new Date(2030, 4, 17));
        Object.assign(component.newEvent, { type: 'meeting', title: 'Still to come' });
        component.saveEvent();
        expect(postActivity().request.body.activityStateId).toBe(OPEN);
      });

      it('sends the state when an edit changes the status', () => {
        component.openEditEvent(mine());
        component.newEvent.status = 'completed';
        component.saveEvent();
        serveStates();
        answerGet();
        expect(put().request.body.activityStateId).toBe(COMPLETED);
      });

      it('leaves the server\'s state alone when an edit does not change the status, as GetCalendar does not say what it is', () => {
        component.openEditEvent(mine());
        component.newEvent.title = 'Renamed';
        component.saveEvent();
        http.expectNone(r => r.url.endsWith('ActivityStates/v1/all'));
        answerGet();
        const req = put();
        expect(req.request.body.subject).toBe('Renamed');
        expect(req.request.body.activityStateId).toBe(OPEN);
      });

      it('has nothing to pick on a record from the Meetings page, which keeps no status', async () => {
        component.openEditEvent({ ...mine(), source: 'meeting' });
        fixture.detectChanges();
        await fixture.whenStable();
        const select = Array.from(fixture.nativeElement.querySelectorAll('.sf-modal select') as NodeListOf<HTMLSelectElement>)
          .find(s => Array.from(s.options).some(o => o.textContent === 'Scheduled'))!;
        expect(select.disabled).toBeTrue();
      });
    });

    describe('a save the server refuses', () => {
      const refusal = { title: 'ValidationException', errors: { Subject: ['Subject is too long.'] } };
      const badRequest = { status: 400, statusText: 'Bad Request' };

      it('keeps the form open with the reason and puts nothing on the calendar', () => {
        const before = component.events.length;
        component.openNewEvent(new Date(2030, 4, 15));
        Object.assign(component.newEvent, { type: 'task', title: 'Follow up' });
        component.saveEvent();
        expect(component.savingEvent).toBeTrue();
        expect(component.events.length).toBe(before);

        http.expectOne(r => r.method === 'POST' && /Tasks\/v1\/$/.test(r.url)).flush(refusal, badRequest);
        expect(component.showEventModal).toBeTrue();
        expect(component.savingEvent).toBeFalse();
        expect(component.eventSaveError).toBe('Subject is too long.');
        expect(component.events.length).toBe(before);
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-test="event-save-error"]').textContent).toContain('Subject is too long.');
      });

      it('does not start the next event when Save & New is refused', () => {
        component.openNewEvent(new Date(2030, 4, 15));
        Object.assign(component.newEvent, { type: 'task', title: 'Follow up' });
        component.saveEventAndNew();
        http.expectOne(r => r.method === 'POST' && /Tasks\/v1\/$/.test(r.url)).flush(refusal, badRequest);
        expect(component.newEvent.title).toBe('Follow up');
      });

      it('starts the next event once Save & New has saved', () => {
        component.openNewEvent(new Date(2030, 4, 15));
        Object.assign(component.newEvent, { type: 'task', title: 'Follow up' });
        component.saveEventAndNew();
        http.expectOne(r => r.method === 'POST' && /Tasks\/v1\/$/.test(r.url)).flush(envelope({ id: 'cccccccc-0000-0000-0000-000000000003' }));
        expect(component.showEventModal).toBeTrue();
        expect(component.newEvent.title).toBeUndefined();
      });

      it('leaves an edited event as the server has it, with the form open', () => {
        const task = component.events.find(e => e.source === 'task' && e.ownerId === ME)!;
        component.openEditEvent(task);
        component.newEvent.title = 'Renamed';
        component.saveEvent();
        http.expectOne(r => r.method === 'GET' && r.url.endsWith(task.serverId!)).flush(envelope({ id: task.serverId, status: 'Not Started' }));
        http.expectOne(r => r.method === 'PUT').flush(refusal, badRequest);
        expect(component.events.find(e => e.id === task.id)?.title).toBe('Send proposal');
        expect(component.showEventModal).toBeTrue();
        expect(component.eventSaveError).toBe('Subject is too long.');
      });
    });

    it('says so when the calendar cannot be loaded, and when the gateway lacks the route', () => {
      component.ensureLoaded(true);
      http.expectOne(isCalendar).flush('down', { status: 503, statusText: 'Unavailable' });
      expect(component.loadFailed).toBeTrue();
      expect(component.gatewayLacksCalendar).toBeFalse();

      // The gateway reads "GetCalendar" as a record id it only allows GET on: the pages are read
      // instead, and only when none of them answers does the calendar say the gateway lacks it.
      component.ensureLoaded(true);
      http.expectOne(isCalendar).flush('', { status: 405, statusText: 'Method Not Allowed' });
      for (const entity of ['Tasks', 'Activitys', 'Meetings']) {
        http.expectOne(r => r.url.endsWith(`${entity}/v1/page`)).flush('', { status: 404, statusText: 'Not Found' });
      }
      expect(component.loadFailed).toBeTrue();
      expect(component.gatewayLacksCalendar).toBeTrue();
    });

    it('reads the tasks, meetings and Meetings-page records page by page when the gateway has no GetCalendar, with their times', () => {
      const from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() + 1);
      const at = (h: number, m: number) => { const d = new Date(from); d.setHours(h, m, 0, 0); return d.toISOString(); };
      component.ensureLoaded(true);
      http.expectOne(isCalendar).flush('', { status: 405, statusText: 'Method Not Allowed' });
      const page = (items: unknown[]) => envelope({ items, pageInfo: { totalItems: items.length } });
      http.expectOne(r => r.url.endsWith('Tasks/v1/page')).flush(page([
        { id: 'aaaaaaaa-0000-4000-8000-000000000001', description: 'Call back', deliveryDate: at(9, 30), status: 'Not Started', callDisposition: 'Scheduled', assignedTo: ME },
      ]));
      http.expectOne(r => r.url.endsWith('Activitys/v1/page')).flush(page([
        { id: 'aaaaaaaa-0000-4000-8000-000000000002', subject: 'Demo', startDateTime: at(16, 11), endDateTime: at(17, 11), agenda: 'Walk through', createdBy: ME, activityState: 'Completed' },
        { id: 'aaaaaaaa-0000-4000-8000-000000000003', subject: 'Someone else\'s', startDateTime: at(10, 0), endDateTime: at(11, 0), createdBy: 'bbbbbbbb-0000-4000-8000-000000000009' },
      ]));
      http.expectOne(r => r.url.endsWith('Meetings/v1/page')).flush(page([
        { id: 'aaaaaaaa-0000-4000-8000-000000000004', title: 'Site visit', from: at(12, 0), to: at(13, 0) },
      ]));

      expect(component.loadFailed).toBeFalse();
      const byTitle = new Map(component.events.map(e => [e.title, e]));
      expect(byTitle.get('Demo')?.startTime).toBe('16:11');
      expect(byTitle.get('Demo')?.status).toBe('completed');
      expect(byTitle.get('Call back')?.type).toBe('call');
      expect(byTitle.get('Site visit')?.source).toBe('meeting');
      expect(byTitle.has('Someone else\'s')).toBeFalse();
    });
  });
});
