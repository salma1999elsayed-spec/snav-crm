import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { fakeAsync, tick } from '@angular/core/testing';
import { ActivityChangesService } from './activity-changes.service';
import { RecordTimelineService, TimelineItem, activityServerTakes, meetingCarriesWho, mergeServerActivities, taskSubject } from './record-timeline.service';

describe('RecordTimelineService', () => {
  let service: RecordTimelineService;
  let http: HttpTestingController;
  const OPP = '00000000-0000-4000-8000-0000000000f1';
  const TASK = '00000000-0000-4000-8000-0000000000a7';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(RecordTimelineService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('tells the open record pages to read their timelines again once an activity reaches the server', fakeAsync(() => {
    let refreshed = 0;
    TestBed.inject(ActivityChangesService).refresh$.subscribe(() => refreshed++);
    service.logCall({ opportunityId: OPP }, { subject: 'Intro call' }).subscribe();
    service.logCall({ opportunityId: OPP }, { subject: 'Second call' }).subscribe();
    http.match(r => r.url.endsWith('Tasks/v1/')).forEach(req => req.flush({ status: 200, data: { id: TASK } }));
    tick(500);
    expect(refreshed).toBe(1);

    service.logCall({ opportunityId: OPP }, { subject: 'Refused call' }).subscribe();
    http.expectOne(r => r.url.endsWith('Tasks/v1/')).flush({ status: 400, title: 'No', data: null });
    tick(500);
    expect(refreshed).toBe(1);
  }));

  it('creates a task linked to the record and resolves to its server id', () => {
    let id = null as string | null;
    service.logTask({ opportunityId: OPP }, { subject: 'Send the proposal', dueDate: new Date('2026-10-20T09:00:00Z') })
      .subscribe(v => id = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Tasks/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      description: 'Send the proposal', opportunityId: OPP, leadId: '', contactId: '', accountId: '',
      deliveryDate: '2026-10-20T09:00:00.000Z', status: 'Not Started', callDisposition: '',
    }));
    req.flush({ status: 200, data: { id: TASK } });
    expect(id).toBe(TASK);
  });

  it('saves what was written in New Task as the task\'s description, and reads it back for the drawer', () => {
    service.logTask({ opportunityId: OPP }, {
      subject: 'Send the proposal', dueDate: new Date('2026-10-20T09:00:00Z'), notes: '  Include the Q4 pricing.\nCC finance.  ',
    }).subscribe();
    expect(http.expectOne(r => r.url.endsWith('Tasks/v1/')).request.body.arabicDescription).toBe('Include the Q4 pricing.\nCC finance.');

    let items: TimelineItem[] = [];
    service.timeline({ accountId: OPP }).subscribe(v => items = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/GetActivityTimeline')).flush({ status: 200, data: {
      upcomingTasks: [{ id: 't1', description: 'Send the proposal', arabicDescription: 'Edited on the task page', status: 'Not Started', itemType: 'Task' }],
      historyTasksAndCalls: [], upcomingEvents: [], historyEvents: [],
    } });
    expect(items[0].description).toBe('Edited on the task page');
  });

  it('saves the task without its description, and says so, when the server refuses the description', () => {
    let id = null as string | null;
    service.logTask({ opportunityId: OPP }, { subject: 'Send the proposal', dueDate: new Date('2026-10-20T09:00:00Z'), notes: 'x'.repeat(150) })
      .subscribe(v => id = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/'))
      .flush({ status: 400, data: null, errors: { ArabicDescription: ['The length must be 80 characters or fewer.'] } });
    const retry = http.expectOne(r => r.url.endsWith('Tasks/v1/'));
    expect(retry.request.body.arabicDescription).toBe('');
    retry.flush({ status: 200, data: { id: TASK } });
    expect(id).toBe(TASK);
    expect(service.lastWarning).toContain('did not take its description');
  });

  it('sends who a task is assigned to and the account or opportunity it is related to', () => {
    const LEAD = '00000000-0000-4000-8000-0000000000b1';
    const USER = '00000000-0000-4000-8000-0000000000c1';
    service.logTask({ leadId: LEAD }, {
      subject: 'Follow up', dueDate: new Date('2026-10-20T09:00:00Z'),
      assignedTo: USER, related: { type: 'opportunity', id: OPP },
    }).subscribe();
    expect(http.expectOne(r => r.url.endsWith('Tasks/v1/')).request.body).toEqual(jasmine.objectContaining({
      leadId: LEAD, opportunityId: OPP, accountId: '', assignedTo: USER,
    }));

    service.logCall({ leadId: LEAD }, { subject: 'Intro call', date: new Date('2026-10-12T10:30:00Z'), related: { type: 'none', id: null } }).subscribe();
    expect(http.expectOne(r => r.url.endsWith('Tasks/v1/')).request.body).toEqual(jasmine.objectContaining({
      leadId: LEAD, accountId: '', opportunityId: '', assignedTo: '', deliveryDate: '2026-10-12T10:30:00.000Z',
    }));
  });

  it('links a call to a case, and reads the case\'s timeline', () => {
    service.logCall({ caseId: OPP }, { subject: 'Called back', result: 'Fixed by restart' }).subscribe();
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Tasks/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({ caseId: OPP, opportunityId: '', callDisposition: 'Fixed by restart' }));
    req.flush({ status: 200, data: { id: TASK } });

    service.timeline({ caseId: OPP }).subscribe();
    expect(http.expectOne(r => r.url.endsWith('Tasks/v1/GetActivityTimeline')).request.body).toEqual({ caseId: OPP });
  });

  it('schedules a meeting on an opportunity as an Activity linked by its column', () => {
    let id = null as string | null;
    const start = new Date('2030-03-01T10:00:00Z');
    service.logMeeting({ opportunityId: OPP }, { subject: 'Demo', start, agenda: 'Walk through the quote' }).subscribe(v => id = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Activitys/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      subject: 'Demo', opportunityId: OPP, accountId: '', agenda: 'Walk through the quote',
      startDateTime: '2030-03-01T10:00:00.000Z', endDateTime: '2030-03-01T11:00:00.000Z',
    }));
    req.flush({ status: 200, data: { id: TASK } });
    expect(id).toBe(TASK);
  });

  it('saves the contact on the meeting itself, with no call to the attendee route the gateway lacks', () => {
    let id = '';
    service.logMeeting({ contactId: OPP }, { subject: 'Intro', start: new Date() }).subscribe(v => id = v ?? '');
    const meeting = http.expectOne(r => r.url.endsWith('Activitys/v1/'));
    // The gateway now declares contactId on CreateActivityRequest.
    expect(meetingCarriesWho('contactId')).toBeTrue();
    expect(meetingCarriesWho('leadId')).toBeTrue();
    expect(meeting.request.body.contactId).toBe(OPP);
    meeting.flush({ status: 200, data: { id: TASK } });
    http.expectNone(r => r.url.includes('ActivityContactAttendees'));
    expect(id).toBe(TASK);

    // A lead's meeting carries the lead; a case has no meetings on the server.
    service.logMeeting({ leadId: OPP }, { subject: 'x', start: new Date() }).subscribe();
    expect(http.expectOne(r => r.url.endsWith('Activitys/v1/')).request.body.leadId).toBe(OPP);
    service.logMeeting({ caseId: OPP }, { subject: 'x', start: new Date() }).subscribe();
  });

  it('sends the priority picked as the tenant\'s TaskPrioritys id, and a case as the task\'s case', () => {
    service.logTask({ contactId: OPP }, {
      subject: 'Send proposal', dueDate: new Date('2030-01-02T00:00:00Z'), priority: 'Normal',
      related: { type: 'case', id: TASK },
    }).subscribe();
    http.expectOne(r => r.url.endsWith('TaskPrioritys/v1/all')).flush({ status: 200, data: { items: [
      { id: '00000000-0000-4000-8000-00000000000a', description: 'High' },
      { id: '00000000-0000-4000-8000-00000000000b', description: 'Medium' },
    ] } });
    const req = http.expectOne(r => r.url.endsWith('Tasks/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({ taskPriorityId: '00000000-0000-4000-8000-00000000000b', caseId: TASK }));
  });

  it('sends a meeting\'s location and reminder in their own fields, now that the gateway takes them', () => {
    expect(activityServerTakes('meeting', 'location')).toBeTrue();
    expect(activityServerTakes('meeting', 'reminderAt')).toBeTrue();
    service.logMeeting({ accountId: OPP }, {
      subject: 'Kick-off', start: new Date('2030-01-01T09:00:00Z'), agenda: 'Plan', location: 'https://meet.example/abc',
      reminderAt: new Date('2030-01-01T08:45:00Z'), reminderMinutesBefore: 15,
    }).subscribe();
    const body = http.expectOne(r => r.url.endsWith('Activitys/v1/')).request.body;
    expect(body.agenda).toBe('Plan');
    expect(body.location).toBe('https://meet.example/abc');
    expect(body.reminderMinutesBefore).toBe(15);
    expect(Date.parse(body.reminderAt)).toBe(Date.parse('2030-01-01T08:45:00Z'));
  });

  it('records a call as a completed task with its result', () => {
    service.logCall({ contactId: OPP }, { subject: 'Intro call', result: 'Left voicemail' }).subscribe();
    const req = http.expectOne(r => r.url.endsWith('Tasks/v1/'));
    expect(req.request.body).toEqual(jasmine.objectContaining({
      description: 'Intro call', contactId: OPP, status: 'Completed', callDisposition: 'Left voicemail',
    }));
    req.flush({ status: 200, data: { id: TASK } });
  });

  it('sends nothing for a record without a server id, and resolves to null when the server refuses', () => {
    let id: string | null | undefined;
    service.logTask({ leadId: 'lead-local-1' }, { subject: 'Call back', dueDate: new Date() }).subscribe(v => id = v);
    http.expectNone(() => true);
    expect(id).toBeNull();

    service.logTask({ leadId: OPP }, { subject: 'Call back', dueDate: new Date() }).subscribe(v => id = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/')).flush({ status: 400, errors: { Description: 'bad' } });
    expect(id).toBeNull();
  });

  it('completes a task by saving it back with the Completed status', () => {
    let ok: boolean | undefined;
    service.completeActivity('task', TASK).subscribe(v => ok = v);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Tasks/v1/${TASK}`))
      .flush({ status: 200, data: { id: TASK, description: 'Send the proposal', status: 'Not Started', opportunityId: OPP } });
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Tasks/v1/'));
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: TASK, description: 'Send the proposal', opportunityId: OPP, status: 'Completed' }));
    put.flush({ status: 200, data: { id: TASK } });
    expect(ok).toBeTrue();
  });

  it('completes a meeting with the tenant\'s Completed state, and says why when it cannot', () => {
    const MEETING = '00000000-0000-4000-8000-0000000000e5';
    let ok: boolean | undefined;
    service.completeActivity('meeting', MEETING).subscribe(v => ok = v);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Activitys/v1/${MEETING}`))
      .flush({ status: 200, data: { id: MEETING, subject: 'Demo', activityStateId: 'open-id', startDateTime: '2030-01-01T10:00:00Z' } });
    http.expectOne(r => r.url.endsWith('ActivityStates/v1/all'))
      .flush({ status: 200, data: { items: [{ id: 'open-id', description: 'Open' }, { id: 'done-id', description: 'Completed' }] } });
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Activitys/v1/'));
    expect(put.request.body).toEqual(jasmine.objectContaining({ id: MEETING, subject: 'Demo', activityStateId: 'done-id' }));
    put.flush({ status: 200, data: { id: MEETING } });
    expect(ok).toBeTrue();

    service.completeActivity('task', 'act-1').subscribe(v => ok = v);
    expect(ok).toBeFalse();
    expect(service.lastFailure).toContain('not on the server');
  });

  it('reads the record\'s tasks, calls and meetings from the timeline', () => {
    let items: TimelineItem[] = [];
    service.timeline({ accountId: OPP }).subscribe(v => items = v);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Tasks/v1/GetActivityTimeline'));
    expect(req.request.body).toEqual({ accountId: OPP });
    req.flush({ status: 200, data: {
      upcomingTasks: [{ id: 't1', description: 'Send the proposal', status: 'Not Started', dueDate: '2026-10-20T09:00:00Z', itemType: 'Task' }],
      historyTasksAndCalls: [{ id: 'c1', description: 'Intro call', status: 'Completed', completedDateTime: '2026-10-10T09:00:00Z', callDisposition: 'Connected', itemType: 'Call' }],
      upcomingEvents: [], historyEvents: [{ id: 'e1', subject: 'Kick-off', startDateTime: '2026-10-01T09:00:00Z', itemType: 'Event' }],
      historyEmails: [{ id: 'm1', subject: 'Hi' }],
    } });
    expect(items.map(i => [i.id, i.kind, i.subject, i.date, i.done, i.callResult])).toEqual([
      ['t1', 'task', 'Send the proposal', '2026-10-20T09:00:00.000Z', false, ''],
      ['c1', 'call', 'Intro call', '2026-10-10T09:00:00.000Z', true, 'Connected'],
      ['e1', 'meeting', 'Kick-off', '2026-10-01T09:00:00.000Z', true, ''],
    ]);
  });

  it('reads the record\'s tasks and calls from Tasks/page when the gateway refuses GetActivityTimeline (405)', () => {
    const LEAD = '00000000-0000-4000-8000-0000000000b2';
    const OTHER = '00000000-0000-4000-8000-0000000000b3';
    let items: TimelineItem[] = [];
    service.timeline({ leadId: LEAD }).subscribe(v => items = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/GetActivityTimeline')).flush(null, { status: 405, statusText: 'Method Not Allowed' });

    const page = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Tasks/v1/page'));
    expect(page.request.body.filters).toEqual({ leadId: { value: LEAD, conOp: 0, logOp: 0 } });
    page.flush({ status: 200, data: { pageInfo: { totalItems: 3 }, items: [
      { id: 't1', description: 'Send the proposal', status: 'Not Started', deliveryDate: '2026-10-20T09:00:00Z', leadId: LEAD },
      { id: 'c1', description: 'Intro call', status: 'Completed', completedDateTime: '2026-10-10T09:00:00Z', callDisposition: 'Connected', leadId: LEAD },
      // A server that ignores the filter sends another lead's task too; it is not this lead's.
      { id: 'x1', description: 'Someone else', status: 'Not Started', leadId: OTHER },
    ] } });

    // The lead's meetings too, by the lead on them (Activity LeadId). One still to come: a fixed date
    // went past one day and the meeting read as held.
    const start = new Date(Date.now() + 86_400_000); start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 3_600_000);
    const meetings = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Activitys/v1/page'));
    expect(meetings.request.body.filters).toEqual({ leadId: { value: LEAD, conOp: 0, logOp: 0 } });
    meetings.flush({ status: 200, data: { items: [
      { id: 'm1', subject: 'Demo', startDateTime: start.toISOString(), endDateTime: end.toISOString(), leadId: LEAD },
    ] } });

    expect(items.map(i => [i.id, i.kind, i.done, i.date])).toEqual(jasmine.arrayWithExactContents([
      ['m1', 'meeting', false, start.toISOString()],
      ['t1', 'task', false, '2026-10-20T09:00:00.000Z'],
      ['c1', 'call', true, '2026-10-10T09:00:00.000Z'],
    ]));
  });

  it('adds an account\'s meetings from Activitys/page as well', () => {
    let items: TimelineItem[] = [];
    service.timeline({ accountId: OPP }).subscribe(v => items = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/GetActivityTimeline')).flush(null, { status: 405, statusText: 'Method Not Allowed' });
    http.expectOne(r => r.url.endsWith('Tasks/v1/page')).flush({ status: 200, data: { items: [] } });
    http.expectOne(r => r.url.endsWith('Activitys/v1/page'))
      .flush({ status: 200, data: { items: [{ id: 'e1', subject: 'Kick-off', startDateTime: '2026-10-01T09:00:00Z', accountId: OPP }] } });
    expect(items.map(i => [i.id, i.kind, i.done])).toEqual([['e1', 'meeting', true]]);
  });

  it('shows an account its contacts\' and opportunities\' activities (the server fills their AccountId), and completes them', () => {
    const ACCOUNT = '00000000-0000-4000-8000-0000000000ac';
    const CONTACT = '00000000-0000-4000-8000-0000000000c1';
    const DEAL = '00000000-0000-4000-8000-0000000000f1';
    const TASK = '00000000-0000-4000-8000-0000000000d1';
    const MEETING = '00000000-0000-4000-8000-0000000000d2';
    let items: TimelineItem[] = [];
    service.timeline({ accountId: ACCOUNT }).subscribe(v => items = v);
    http.expectOne(r => r.url.endsWith('Tasks/v1/GetActivityTimeline')).flush(null, { status: 405, statusText: 'Method Not Allowed' });
    const tasks = http.expectOne(r => r.url.endsWith('Tasks/v1/page'));
    expect(tasks.request.body.filters).toEqual({ accountId: { value: ACCOUNT, conOp: 0, logOp: 0 } });
    tasks.flush({ status: 200, data: { items: [
      // Logged on the contact: ActivityLinks put the contact's account on it.
      { id: TASK, description: 'Send quote', status: 'Not Started', deliveryDate: '2030-01-01T09:00:00Z', contactId: CONTACT, accountId: ACCOUNT, assignedTo: CONTACT },
    ] } });
    const meetings = http.expectOne(r => r.url.endsWith('Activitys/v1/page'));
    expect(meetings.request.body.filters).toEqual({ accountId: { value: ACCOUNT, conOp: 0, logOp: 0 } });
    meetings.flush({ status: 200, data: { items: [
      // Scheduled on the opportunity: its account is a column on the meeting.
      { id: MEETING, subject: 'Demo', startDateTime: '2030-01-02T09:00:00Z', opportunityId: DEAL, accountId: ACCOUNT, activityState: { text: 'Open' }, createdBy: CONTACT },
    ] } });
    expect(items.map(i => [i.id, i.kind, i.done])).toEqual([[TASK, 'task', false], [MEETING, 'meeting', false]]);
    expect(items.map(i => i.assignedToId || i.createdById)).toEqual([CONTACT, CONTACT]);

    let ok: boolean[] = [];
    service.completeActivity('task', TASK).subscribe(v => ok.push(v));
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Tasks/v1/${TASK}`)).flush({ status: 200, data: { id: TASK, description: 'Send quote', accountId: ACCOUNT, contactId: CONTACT } });
    const putTask = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Tasks/v1/'));
    expect(putTask.request.body).toEqual(jasmine.objectContaining({ id: TASK, status: 'Completed', accountId: ACCOUNT, contactId: CONTACT }));
    putTask.flush({ status: 200, data: { id: TASK } });

    service.completeActivity('meeting', MEETING).subscribe(v => ok.push(v));
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Activitys/v1/${MEETING}`))
      .flush({ status: 200, data: { id: MEETING, subject: 'Demo', opportunityId: DEAL, accountId: ACCOUNT, startDateTime: '2030-01-02T09:00:00Z' } });
    http.expectOne(r => r.url.endsWith('ActivityStates/v1/all')).flush({ status: 200, data: { items: [{ id: 'done-id', description: 'Completed' }] } });
    const putMeeting = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Activitys/v1/'));
    // Completing keeps the meeting on its opportunity and account.
    expect(putMeeting.request.body).toEqual(jasmine.objectContaining({ id: MEETING, activityStateId: 'done-id', opportunityId: DEAL, accountId: ACCOUNT }));
    putMeeting.flush({ status: 200, data: { id: MEETING } });
    expect(ok).toEqual([true, true]);
  });

  it('says why when the server refuses to complete, inside the envelope', () => {
    const TASK = '00000000-0000-4000-8000-0000000000d1';
    let ok: boolean | undefined;
    service.completeActivity('task', TASK).subscribe(v => ok = v);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Tasks/v1/${TASK}`)).flush({ status: 200, data: { id: TASK, description: 'Send quote' } });
    http.expectOne(r => r.method === 'PUT').flush({ status: 403, data: null, title: 'Forbidden', errors: { Task: ['Only the assignee can complete this task.'] } });
    expect(ok).toBeFalse();
    expect(service.lastFailure).toBe('Only the assignee can complete this task.');
  });

  it('adds only the server rows the page does not show already', () => {
    const page = [
      { id: 'a1', type: 'task', subject: 'A subject longer than fifty characters, which the server shortens', date: new Date('2026-10-20T09:00:00Z') },
      { id: 'a2', type: 'call', subject: 'Renamed here', date: new Date('2026-01-01T00:00:00Z'), serverId: 'c1' },
    ];
    const server = [
      { id: 't1', kind: 'task', subject: taskSubject(page[0].subject), date: '2026-10-20T09:00:00.000Z' },
      { id: 'c1', kind: 'call', subject: 'Intro call', date: '2026-10-10T09:00:00.000Z' },
      { id: 't2', kind: 'task', subject: 'Follow up', date: '2026-10-21T09:00:00.000Z' },
    ];
    const merged = mergeServerActivities(page, server, s => ({ id: `srv-${s.id}`, type: s.kind, subject: s.subject, date: new Date(s.date) }));
    expect(merged.map(a => a.id)).toEqual(['a1', 'a2', 'srv-t2']);
  });

  it('shows the server\'s subject and date for an activity it keeps, unless the server only shortened it', () => {
    const long = 'A subject longer than fifty characters, which the server shortens';
    const page = [
      { id: 'a1', type: 'call', subject: 'Old subject', date: new Date('2026-10-10T09:00:00Z'), serverId: 'c1' },
      { id: 'a2', type: 'task', subject: long, date: new Date('2026-10-20T09:00:00Z'), serverId: 't1' },
    ];
    const server = [
      { id: 'c1', kind: 'call', subject: 'Renamed on its own page', date: '2026-10-10T11:30:00.000Z' },
      { id: 't1', kind: 'task', subject: taskSubject(long), date: '2026-10-20T09:00:00.000Z' },
    ];
    const merged = mergeServerActivities(page, server, s => ({ id: `srv-${s.id}`, type: s.kind, subject: s.subject, date: new Date(s.date) }));
    expect(merged.map(a => a.id)).toEqual(['a1', 'a2']);
    expect(merged[0].subject).toBe('Renamed on its own page');
    expect(new Date(merged[0].date).toISOString()).toBe('2026-10-10T11:30:00.000Z');
    expect(merged[1].subject).toBe(long);
    expect(merged[1]).toBe(page[1]);
  });

  it('gives a row logged before its server id was kept the id of the server\'s copy', () => {
    const page = [{ id: 'a1', type: 'call', subject: 'Intro call', date: new Date('2026-10-10T09:00:00Z') } as
      { id: string; type: string; subject: string; date: Date; serverId?: string }];
    const server = [{ id: 'c1', kind: 'call', subject: 'Intro call', date: '2026-10-10T09:01:00.000Z' }];
    const merged = mergeServerActivities(page, server, s => ({ id: `srv-${s.id}`, type: s.kind, subject: s.subject, date: new Date(s.date) } as typeof page[number]));
    expect(merged.map(a => [a.id, a.serverId])).toEqual([['a1', 'c1']]);
  });
});
