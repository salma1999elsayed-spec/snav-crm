import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { CrmActivityDialogsComponent } from './crm-activity-dialogs.component';
import {
  ActivityDraft, SUBJECT_SUGGESTIONS, callDisposition, callErrors, emailErrors, meetingAgenda, meetingErrors, subjectError,
  subjectSuggestions, taskErrors,
} from './activity-drafts';

describe('activity form rules', () => {
  it('Subject is required on every activity, and says so', () => {
    expect(subjectError('')).toBe('Complete this field.');
    expect(subjectError('   ')).toBe('Complete this field.');
    expect(subjectError('Call')).toBeUndefined();
    expect(subjectError('x'.repeat(256))).toContain('255');
  });

  it('Subject offers the common subjects, narrowed to what is typed', () => {
    expect(subjectSuggestions('')).toEqual(SUBJECT_SUGGESTIONS);
    expect(subjectSuggestions('send')).toEqual(['Send Email', 'Send Quote', 'Send Letter']);
    expect(subjectSuggestions('Call')).toEqual(SUBJECT_SUGGESTIONS);
    expect(subjectSuggestions('quarterly review')).toEqual([]);
  });

  it('an email needs a valid To and a Subject; Cc and Bcc are checked when given', () => {
    expect(emailErrors({ subject: '', to: '', cc: '', bcc: '' })).toEqual({ to: 'Complete this field.', subject: 'Complete this field.' });
    expect(emailErrors({ subject: 'Hi', to: 'a@b.co; c@d.co', cc: 'nope', bcc: '' }).cc).toContain('"nope"');
    expect(emailErrors({ subject: 'Hi', to: 'a@b.co', cc: '', bcc: '' })).toEqual({});
  });

  it('a call needs its date and time, not in the future', () => {
    const now = new Date('2030-01-01T10:00:00');
    expect(callErrors({ subject: 'Call', when: null }, now).when).toBeTruthy();
    expect(callErrors({ subject: 'Call', when: new Date('2030-01-02T10:00:00') }, now).when).toContain('future');
    expect(callErrors({ subject: 'Call', when: new Date('2030-01-01T09:00:00') }, now)).toEqual({});
  });

  it('Call Result and Duration are optional; a duration given is whole minutes up to a day', () => {
    const when = new Date('2030-01-01T09:00:00');
    const now = new Date('2030-01-01T10:00:00');
    expect(callErrors({ subject: 'Call', when, durationMinutes: null }, now)).toEqual({});
    expect(callErrors({ subject: 'Call', when, durationMinutes: 15 }, now)).toEqual({});
    expect(callErrors({ subject: 'Call', when, durationMinutes: 0 }, now).duration).toBeTruthy();
    expect(callErrors({ subject: 'Call', when, durationMinutes: 2.5 }, now).duration).toBeTruthy();
    expect(callErrors({ subject: 'Call', when, durationMinutes: 1441 }, now).duration).toBeTruthy();
  });

  it('the server keeps the call result, duration and comments, and the meeting location, in the fields it has', () => {
    expect(callDisposition({ callResult: 'Connected', durationMinutes: 15, comments: 'Asked for a quote' }))
      .toBe('Connected · 15 min · Asked for a quote');
    expect(callDisposition({ callResult: null, durationMinutes: null, comments: '' })).toBe('');
    expect(callDisposition({ callResult: null, durationMinutes: null, comments: 'x'.repeat(150) }).length).toBe(100);
    expect(meetingAgenda({ description: 'Demo', location: 'Room 2' })).toBe('Demo\nLocation: Room 2');
    expect(meetingAgenda({ description: '', location: '' })).toBe('');
  });

  it('a task needs an assignee; an event needs a start, and an end after it', () => {
    expect(taskErrors({ subject: 'Follow up', assignedTo: null }).assignedTo).toBeTruthy();
    const start = new Date('2030-01-01T10:00:00');
    expect(meetingErrors({ subject: 'Demo', start: null, end: null }).start).toBeTruthy();
    expect(meetingErrors({ subject: 'Demo', start, end: new Date('2030-01-01T09:00:00') }).end).toContain('after');
    expect(meetingErrors({ subject: 'Demo', start, end: null })).toEqual({});
  });
});

describe('CrmActivityDialogsComponent', () => {
  let fixture: ComponentFixture<CrmActivityDialogsComponent>;
  let component: CrmActivityDialogsComponent;
  let saved: ActivityDraft[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmActivityDialogsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(CrmActivityDialogsComponent);
    component = fixture.componentInstance;
    component.context = { recordType: 'contact', recordName: 'Hiba Ali', who: { id: 'c1', name: 'Hiba Ali' }, what: { id: 'a1', name: 'TMG' } };
    saved = [];
    component.save.subscribe(d => saved.push(d));
    fixture.detectChanges();
  });

  it('does not save a task without a Subject, and marks the field with the reason', () => {
    component.open('task');
    component.subject = '';
    component.submit();
    fixture.detectChanges();

    expect(saved).toEqual([]);
    expect(component.error('subject')).toBe('Complete this field.');
    const input = document.querySelector('#act-subject') as HTMLInputElement;
    expect(input.classList).toContain('act-invalid');
    expect(document.body.textContent).toContain('Complete this field.');
  });

  it('saves a Subject typed by hand, not only one from the list', () => {
    component.open('task');
    component.onSubjectSearch('quarterly');
    expect(component.subjectOptions).toEqual([]);
    component.subject = 'Quarterly review';
    component.assignedTo = 'u1';
    component.submit();
    expect(saved.length).toBe(1);
    expect(saved[0].subject).toBe('Quarterly review');
  });

  it('assigns a call to someone, as a task, and hands the page the assignee', () => {
    component.open('call');
    component.subject = 'Intro call';
    component.assignedTo = null;
    component.submit();
    expect(saved.length).toBe(0);
    expect(component.error('assignedTo')).toBeTruthy();

    component.assignedTo = 'u2';
    component.submit();
    expect((saved[0] as any).assignedTo).toBe('u2');
  });

  it('shows an event\'s assignee, fixed to its creator until the server takes another one', () => {
    component.open('meeting');
    expect(component.meetingTakesAssignee).toBeFalse();
    component.subject = 'Demo';
    component.assignedTo = 'u2';
    component.submit();
    expect((saved[0] as any).assignedTo).toBeNull();
  });

  it('shows no error before Save is pressed', () => {
    component.open('meeting');
    expect(component.error('subject')).toBeUndefined();
  });

  it('hands the page a call draft with the date and time together', () => {
    component.open('call');
    component.assignedTo = 'u1';
    component.subject = 'Intro call';
    component.callDate = new Date('2020-05-04T00:00:00');
    component.callTime = new Date('2000-01-01T16:11:00');
    component.submit();

    expect(saved.length).toBe(1);
    const call = saved[0] as any;
    expect(call.kind).toBe('call');
    expect(call.subject).toBe('Intro call');
    expect(call.whoId).toBe('c1');
    expect(new Date(call.when).getHours()).toBe(16);
    expect(new Date(call.when).getMinutes()).toBe(11);
  });

  it('hands the page an event that starts at the time picked, not at 12:00 AM on the date picked', () => {
    component.open('meeting');
    component.subject = 'Demo';
    // The Start Date picker gives midnight of the day; the Time picker gives today at the time.
    component.startDate = new Date(2026, 9, 19);
    component.startTime = new Date(2000, 0, 1, 16, 11);
    component.endDate = new Date(2026, 9, 19);
    component.endTime = new Date(2000, 0, 1, 17, 11);
    component.submit();

    expect(saved.length).toBe(1);
    const meeting = saved[0] as any;
    expect(meeting.kind).toBe('meeting');
    const at = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
    expect(at(meeting.start)).toEqual([2026, 9, 19, 16, 11]);
    expect(at(meeting.end)).toEqual([2026, 9, 19, 17, 11]);
  });

  it('hands the page the optional Call Result and Duration, and the event Location', () => {
    component.open('call');
    component.assignedTo = 'u1';
    component.callDate = new Date('2020-05-04T00:00:00');
    component.callTime = new Date('2000-01-01T16:11:00');
    component.callResult = 'Left Voicemail';
    component.durationMinutes = 4;
    component.submit();
    component.open('meeting');
    component.subject = 'Demo';
    component.location = '  Head office ';
    component.submit();

    expect(saved.length).toBe(2);
    expect((saved[0] as any).callResult).toBe('Left Voicemail');
    expect((saved[0] as any).durationMinutes).toBe(4);
    expect((saved[1] as any).location).toBe('Head office');
  });

  it('opens a call with no result or duration, and an event with no location', () => {
    component.open('call');
    expect(component.callResult).toBeNull();
    expect(component.durationMinutes).toBeNull();
    component.open('meeting');
    expect(component.location).toBe('');
    component.subject = 'Demo';
    component.submit();
    expect((saved[0] as any).location).toBe('');
  });

  it('saves a new task with the status picked, Not Started by default', () => {
    component.open('task');
    expect(component.status).toBe('Not Started');
    component.subject = 'Prepare quote';
    component.assignedTo = 'u1';
    component.status = 'In Progress';
    component.submit();
    expect((saved[0] as any).status).toBe('In Progress');
  });

  it('saves the follow-up task, with its assignee, priority, status and reminder, once the page has saved the call', fakeAsync(() => {
    component.open('call');
    component.assignedTo = 'u1';
    component.subject = 'Intro call';
    component.createFollowUp = true;
    component.onFollowUpToggle();
    expect(component.followUpSubject).toBe('Follow-up: Intro call');
    expect(component.followUpPriority).toBe('Normal');
    expect(component.followUpStatus).toBe('Not Started');
    expect(component.followUpStatusOptions).toEqual(['Not Started', 'In Progress', 'Waiting on someone else']);
    const due = new Date('2030-03-01T00:00:00');
    component.followUpDue = due;
    component.followUpAssignedTo = 'u2';
    component.followUpPriority = 'High';
    component.followUpStatus = 'In Progress';
    component.followUpReminder = 60;
    component.submit();
    expect((saved[0] as any).followUp).toEqual({
      subject: 'Follow-up: Intro call', dueDate: due, assignedTo: 'u2', priority: 'High', status: 'In Progress', reminderMinutes: 60,
    });

    component.close(); // the page saved the call
    tick();
    // New Task shows while the page saves it, with what was entered for it.
    expect(component.kind).toBe('task');
    expect(saved[1]).toEqual(jasmine.objectContaining({
      kind: 'task', subject: 'Follow-up: Intro call', dueDate: due, assignedTo: 'u2', priority: 'High', status: 'In Progress', reminderMinutes: 60,
    }));

    component.cancel();
    component.open('call');
    component.assignedTo = 'u1';
    component.createFollowUp = true;
    component.followUpSubject = 'Next step';
    component.submit();
    component.fail('No route.'); // the page could not save it
    component.cancel();
    tick();
    expect(component.visible).toBeFalse();
  }));

  it('needs a subject and a due date for the follow-up task it will create', () => {
    component.open('call');
    component.createFollowUp = true;
    component.followUpSubject = '';
    component.followUpDue = null;
    component.submit();
    expect(saved).toEqual([]);
    expect(component.error('followUpSubject')).toBe('Complete this field.');
    expect(component.error('followUpDue')).toBeTruthy();
  });

  it('fills an email from a template with this record\'s names', () => {
    component.context = { ...component.context, mergeFields: { 'Recipient.FirstName': 'Hiba', 'Record.Name': 'Hiba Ali', 'Account.Name': 'TMG' } };
    component.open('email');
    component.applyTemplate('follow-up');
    expect(component.subject).toBe('Following up: Hiba Ali');
    expect(component.email.body).toContain('Dear Hiba,');
  });

  it('opens with what the page suggests (a follow-up task)', () => {
    const due = new Date('2030-03-01T00:00:00');
    component.open('task', { subject: 'Send the proposal', date: due, parentId: 'act-1' });
    expect(component.subject).toBe('Send the proposal');
    expect(component.dueDate).toEqual(due);
    expect(component.parentId).toBe('act-1');
  });

  it('stays open with the reason when the page cannot save', () => {
    component.open('task');
    component.fail('The server is down.');
    expect(component.visible).toBeTrue();
    expect(component.failure).toBe('The server is down.');
    component.close();
    expect(component.visible).toBeFalse();
  });
});
