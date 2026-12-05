import { TestBed, fakeAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { CrmUsersService } from '../crm-users.service';
import { EMAIL_TEMPLATE_SOURCE } from './email-templates';
import {
  REMINDER_OPTIONS, durationLabel, meetingErrors, meetingServerFields, reminderError, reminderTime, taskDueAt, taskErrors, taskServerFields,
} from './activity-drafts';
import { CrmActivityDialogsComponent } from './crm-activity-dialogs.component';
import { CrmActivityTimelineComponent } from './crm-activity-timeline.component';
import { RelatedToPickerComponent } from '../related-to-picker/related-to-picker.component';

describe('Activity reminders and meeting fields', () => {
  const now = new Date('2030-01-01T08:00:00');

  it('offers the standard reminder offsets, None first', () => {
    expect(REMINDER_OPTIONS.map(o => o.label)).toContain('15 minutes before');
    expect(REMINDER_OPTIONS.map(o => o.label)).toContain('1 hour before');
    expect(REMINDER_OPTIONS[0]).toEqual({ label: 'None', value: null });
  });

  it('counts a meeting reminder back from its start, and a task reminder from 9:00 AM on its due date', () => {
    expect(reminderTime(new Date('2030-01-01T10:00:00'), 15)).toEqual(new Date('2030-01-01T09:45:00'));
    expect(taskDueAt(new Date('2030-01-03T00:00:00'))).toEqual(new Date('2030-01-03T09:00:00'));
    expect(taskServerFields({ priority: 'High', dueDate: new Date('2030-01-03T00:00:00'), reminderMinutes: 60 }))
      .toEqual({ priority: 'High', reminderAt: new Date('2030-01-03T08:00:00'), reminderMinutesBefore: 60 });
    expect(taskServerFields({ priority: 'Low', dueDate: null })).toEqual({ priority: 'Low', reminderAt: null, reminderMinutesBefore: null });
  });

  it('refuses a reminder already past, and one on a task without a due date', () => {
    expect(reminderError(new Date('2030-01-01T08:10:00'), 15, now)).toContain('already passed');
    expect(reminderError(null, 15, now)).toContain('due date');
    expect(reminderError(null, null, now)).toBeUndefined();
    expect(taskErrors({ subject: 'x', assignedTo: 'u1', dueDate: null, reminderMinutes: 15 }, now).reminder).toContain('due date');
    expect(meetingErrors({ subject: 'x', start: new Date('2030-01-01T08:05:00'), end: null, reminderMinutes: 30 }, now).reminder).toContain('already passed');
  });

  it('sends a meeting\'s description, location and reminder apart', () => {
    const start = new Date('2030-01-01T10:00:00');
    expect(meetingServerFields({ description: ' Plan ', location: ' https://meet.example/x ', start, reminderMinutes: 5, related: null }))
      .toEqual({ agenda: 'Plan', location: 'https://meet.example/x', reminderAt: new Date('2030-01-01T09:55:00'), reminderMinutesBefore: 5, related: null, assignedTo: null });
  });

  it('names a meeting\'s length', () => {
    expect(durationLabel(90)).toBe('1 hour 30 minutes');
    expect(durationLabel(15)).toBe('15 minutes');
  });
});

describe('CrmActivityDialogsComponent — events, reminders', () => {
  let component: CrmActivityDialogsComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmActivityDialogsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(),
        { provide: EMAIL_TEMPLATE_SOURCE, useValue: () => of([]) }],
    }).compileComponents();
    spyOn(TestBed.inject(CrmUsersService), 'users').and.returnValue(of([{ id: 'u1', name: 'Mona' }]));
    const fixture = TestBed.createComponent(CrmActivityDialogsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('keeps Duration and End in step: picking a length moves End, moving End changes the length', () => {
    component.open('meeting', { date: new Date('2030-01-01T10:00:00') });
    expect(component.meetingDuration).toBe(60);
    component.meetingDuration = 90;
    expect(component.endTime).toEqual(new Date('2030-01-01T11:30:00'));
    component.endTime = new Date('2030-01-01T10:50:00');
    component.endDate = new Date('2030-01-01T10:50:00');
    expect(component.meetingDuration).toBe(50);
    expect(component.meetingDurationOptions.some(o => o.value === 50 && o.label === '50 minutes')).toBeTrue();
  });

  it('hands the page an event with its location and reminder', () => {
    const saved: any[] = [];
    component.save.subscribe(d => saved.push(d));
    component.open('meeting', { date: new Date('2030-01-01T10:00:00') });
    component.subject = 'Kick-off';
    component.location = 'https://meet.example/abc';
    component.reminderMinutes = 15;
    expect(component.reminderAt).toEqual(new Date('2030-01-01T09:45:00'));
    component.submit();
    expect(saved[0]).toEqual(jasmine.objectContaining({ kind: 'meeting', location: 'https://meet.example/abc', reminderMinutes: 15 }));
  });

  it('offers reminders, now that the gateway takes them', () => {
    component.open('task');
    expect(component.reminderAvailable).toBeTrue();
  });
});

describe('Related To', () => {
  it('offers Contract and Case beside Account and Opportunity', () => {
    TestBed.configureTestingModule({ imports: [RelatedToPickerComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const picker = TestBed.createComponent(RelatedToPickerComponent).componentInstance;
    expect(picker.types.map(t => t.label)).toEqual(['None', 'Account', 'Opportunity', 'Contract', 'Case']);
  });
});

describe('CrmActivityTimelineComponent — notes', () => {
  it('turns a web address in the notes into a link, the text around it kept', fakeAsync(() => {
    TestBed.configureTestingModule({ imports: [CrmActivityTimelineComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()] });
    const timeline = TestBed.createComponent(CrmActivityTimelineComponent).componentInstance;
    expect(timeline.noteParts('Plan\nLocation: https://meet.example/abc.')).toEqual([
      { text: 'Plan\nLocation: ' }, { text: 'https://meet.example/abc', href: 'https://meet.example/abc' }, { text: '.' },
    ]);
  }));
});
