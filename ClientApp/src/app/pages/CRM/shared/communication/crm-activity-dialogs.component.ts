import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { CalendarModule } from 'primeng/calendar';
import { DropdownModule } from 'primeng/dropdown';
import { EditorModule } from 'primeng/editor';
import { AutoCompleteModule } from 'primeng/autocomplete';
import { CheckboxModule } from 'primeng/checkbox';

import { CrmFollowUpOfComponent } from './crm-follow-up-of.component';
import { ThreadableActivity, defaultFollowUpParent } from './activity-thread.util';
import { RelatedToPickerComponent, RelatedTo, NO_RELATED } from '../related-to-picker/related-to-picker.component';
import { ActivityAttendeesComponent } from '../../activities/activity-attendees/activity-attendees.component';
import type { AttendeeCandidate } from '../../activities/activity-attendees/activity-attendee.service';
import { CrmUser, CrmUsersService } from '../crm-users.service';
import { currentUserId, currentUserName } from '../user-display.util';
import { joinDateAndTime } from '../date-time.util';
import { EMAIL_TEMPLATE_SOURCE, EmailTemplate, mergeTemplate } from './email-templates';
import { addBusinessDays } from './crm-activity-timeline.component';
import {
  ActivityDialogContext, ActivityDraft, ActivityKind, ActivityPrefill, CALL_RESULTS, DraftErrors, DURATION_MAX, FOLLOW_UP_STATUSES,
  FollowUpDraft, LOCATION_MAX, MEETING_DURATIONS, REMINDER_OPTIONS, ReminderMinutes, SUBJECT_MAX, TASK_PRIORITIES, TASK_STATUSES,
  TaskStatus, callErrors, durationLabel, emailErrors, meetingErrors, reminderTime, subjectSuggestions, taskDueAt, taskErrors,
} from './activity-drafts';
import { activityServerTakes } from '../record-timeline.service';
import { CrmDatePipe } from '../crm-date.pipe';

const TITLES: Record<ActivityKind, string> = {
  email: 'Send Email', call: 'Log a Call', task: 'New Task', meeting: 'New Event',
};

const RECORD_ICONS: Record<ActivityDialogContext['recordType'], string> = {
  lead: 'pi pi-star-fill', contact: 'pi pi-user', account: 'pi pi-building', opportunity: 'pi pi-briefcase',
  case: 'pi pi-inbox',
};

/**
 * Send Email, Log a Call, New Task and New Event, the same on the Lead, Contact, Account and
 * Opportunity pages. Each page had its own copy of the four dialogs (sixteen in all), so a change
 * reached some and not others: Subject was marked required, but only some checked it and none said
 * so beside the field. Here every form checks its fields when Save is pressed, marks the ones that
 * need attention in red with the reason under them, and only then hands the page a draft
 * (activity-drafts.ts). The page saves it its own way and closes the dialog, or reports a failure.
 */
@Component({
  selector: 'crm-activity-dialogs',
  standalone: true,
  imports: [CrmDatePipe, 
    CommonModule, FormsModule, DialogModule, ButtonModule, InputTextModule, InputTextareaModule,
    CalendarModule, DropdownModule, EditorModule, AutoCompleteModule, CheckboxModule,
    CrmFollowUpOfComponent, RelatedToPickerComponent, ActivityAttendeesComponent,
  ],
  templateUrl: './crm-activity-dialogs.component.html',
  styleUrl: './crm-activity-dialogs.component.scss',
})
export class CrmActivityDialogsComponent implements OnInit {
  @Input() context: ActivityDialogContext = { recordType: 'lead' };
  /** The record's activities, for Follow-up of. */
  @Input() activities: readonly ThreadableActivity[] = [];
  /** True while the page is saving the draft it was handed: Save waits. */
  @Input() saving = false;
  @Output() save = new EventEmitter<ActivityDraft>();

  private readonly crmUsers = inject(CrmUsersService);
  private readonly templateSource = inject(EMAIL_TEMPLATE_SOURCE);

  kind: ActivityKind | null = null;
  submitted = false;
  /** Why the page could not save, shown above the buttons. */
  failure = '';

  readonly senderName = currentUserName() || 'Me';
  readonly priorityOptions = TASK_PRIORITIES;
  readonly statusOptions = TASK_STATUSES;
  readonly followUpStatusOptions = FOLLOW_UP_STATUSES;
  readonly reminderOptions = REMINDER_OPTIONS;
  readonly durationOptions = MEETING_DURATIONS;
  /** Send Email's Template list. */
  templates: EmailTemplate[] = [];
  templateId: string | null = null;
  readonly subjectMax = SUBJECT_MAX;
  /** The Subject combobox's list, narrowed to what is typed. */
  subjectOptions: string[] = subjectSuggestions('');
  readonly callResultOptions = CALL_RESULTS;
  readonly durationMax = DURATION_MAX;
  readonly locationMax = LOCATION_MAX;
  users: CrmUser[] = [];
  loadingUsers = true;
  today = new Date();

  // One form per dialog, reset each time it opens.
  subject = '';
  parentId: string | null = null;
  email = { to: '', cc: '', bcc: '', body: '' };
  showCc = false;
  showBcc = false;
  comments = '';
  callDate: Date | null = null;
  callTime: Date | null = null;
  callResult: string | null = null;
  durationMinutes: number | null = null;
  dueDate: Date | null = null;
  priority: 'High' | 'Normal' | 'Low' = 'Normal';
  status: TaskStatus = 'Not Started';
  /** Log a Call: create a follow-up task next, in the same flow. */
  createFollowUp = false;
  followUpSubject = '';
  followUpDue: Date | null = null;
  followUpAssignedTo: string | null = null;
  followUpPriority: 'High' | 'Normal' | 'Low' = 'Normal';
  followUpStatus: TaskStatus = 'Not Started';
  followUpReminder: ReminderMinutes = null;
  /** Set Reminder on a new task or event. */
  reminderMinutes: ReminderMinutes = null;
  /** The follow-up task saved once the page has saved the call (see close()), with the call's Name and Related To. */
  private pendingFollowUp: (FollowUpDraft & { whoId: string | null; related: RelatedTo }) | null = null;
  assignedTo: string | null = null;
  startDate: Date | null = null;
  startTime: Date | null = null;
  endDate: Date | null = null;
  endTime: Date | null = null;
  location = '';
  whoId: string | null = null;
  related: RelatedTo = { ...NO_RELATED };
  attendees: AttendeeCandidate[] = [];

  ngOnInit(): void {
    this.crmUsers.users().subscribe(list => { this.users = list; this.loadingUsers = false; });
    this.templateSource().subscribe({ next: list => this.templates = list, error: () => this.templates = [] });
  }

  get title(): string { return this.kind ? TITLES[this.kind] : ''; }
  get recordIcon(): string { return RECORD_ICONS[this.context.recordType] ?? 'pi pi-circle'; }
  get visible(): boolean { return !!this.kind; }

  /** Opens a dialog, empty or with what the page suggests (a follow-up's subject and date). */
  open(kind: ActivityKind, prefill: ActivityPrefill = {}): void {
    const now = new Date();
    this.today = now;
    this.kind = kind;
    this.submitted = false;
    this.failure = '';
    this.subject = prefill.subject ?? (kind === 'call' ? 'Call' : '');
    this.parentId = prefill.parentId !== undefined ? prefill.parentId : defaultFollowUpParent(this.activities);
    this.email = { to: prefill.to ?? this.context.emailTo ?? '', cc: '', bcc: '', body: prefill.body ?? '' };
    this.showCc = false;
    this.showBcc = false;
    this.comments = '';
    this.callDate = now;
    this.callTime = now;
    this.callResult = null;
    this.durationMinutes = null;
    this.dueDate = prefill.date ?? null;
    this.priority = 'Normal';
    this.status = 'Not Started';
    this.templateId = null;
    this.createFollowUp = false;
    this.followUpSubject = '';
    this.followUpDue = addBusinessDays(now, 3);
    this.followUpAssignedTo = currentUserId() || null;
    this.followUpPriority = 'Normal';
    this.followUpStatus = 'Not Started';
    this.followUpReminder = null;
    this.reminderMinutes = null;
    this.pendingFollowUp = null;
    // Assigned to whoever is signed in unless they pick someone else.
    this.assignedTo = currentUserId() || null;
    const start = prefill.date ? new Date(prefill.date) : nextHalfHour(now);
    this.startDate = start;
    this.startTime = start;
    const end = new Date(start.getTime() + 3600000);
    this.endDate = end;
    this.endTime = end;
    this.location = '';
    this.whoId = null;
    this.related = { ...NO_RELATED };
    this.attendees = [];
  }

  /**
   * The page saved the draft: the dialog closes, or, after a call logged with "Create follow-up
   * task", saves that task, following up on the call, with what was entered for it: New Task shows
   * while the page saves it, and stays open with the reason if the server does not take it.
   */
  close(): void {
    const followUp = this.pendingFollowUp;
    this.kind = null;
    this.failure = '';
    this.pendingFollowUp = null;
    if (followUp) {
      // Once the page's list holds the call, which is then the latest activity (Follow-up of).
      setTimeout(() => {
        this.open('task', { subject: followUp.subject, date: followUp.dueDate });
        this.assignedTo = followUp.assignedTo;
        this.priority = followUp.priority;
        this.status = followUp.status;
        this.reminderMinutes = followUp.reminderMinutes;
        this.whoId = followUp.whoId;
        this.related = { ...followUp.related };
        this.submit();
      });
    }
  }

  /** Whether the server keeps Set Reminder for this kind yet (the gateway's contract declares it). */
  get reminderAvailable(): boolean {
    return activityServerTakes(this.kind === 'meeting' ? 'meeting' : 'task', 'reminderAt');
  }

  /** When the reminder of the open form goes out, for showing under the field. */
  get reminderAt(): Date | null {
    if (this.kind === 'meeting') { return reminderTime(this.meetingTimes().start, this.reminderMinutes); }
    return reminderTime(taskDueAt(this.dueDate), this.reminderMinutes);
  }

  get followUpReminderAt(): Date | null {
    return reminderTime(taskDueAt(this.followUpDue), this.followUpReminder);
  }

  /** The event's length in minutes, from Start and End. */
  get meetingDuration(): number | null {
    const { start, end } = this.meetingTimes();
    return start && end && end > start ? Math.round((end.getTime() - start.getTime()) / 60_000) : null;
  }

  /** Picking a length moves End to the start plus that length. */
  set meetingDuration(minutes: number | null) {
    const { start } = this.meetingTimes();
    if (!start || !minutes || minutes <= 0) { return; }
    const end = new Date(start.getTime() + minutes * 60_000);
    this.endDate = end;
    this.endTime = end;
  }

  /** The length's choices, with the current one when it is not among them (a custom End). */
  get meetingDurationOptions(): { label: string; value: number }[] {
    const current = this.meetingDuration;
    return current && !this.durationOptions.some(o => o.value === current)
      ? [...this.durationOptions, { label: durationLabel(current), value: current }].sort((a, b) => a.value - b.value)
      : this.durationOptions;
  }

  /** Cancel, or the dialog's close button: nothing is saved, and no follow-up opens. */
  cancel(): void {
    this.pendingFollowUp = null;
    this.close();
  }

  /** Fills Subject and Body from the template, with this record's and the signed-in user's names. */
  applyTemplate(id: string | null): void {
    const template = this.templates.find(t => t.id === id);
    if (!template) { return; }
    const values = { ...this.context.mergeFields, 'User.Name': this.senderName };
    this.subject = mergeTemplate(template.subject, values).slice(0, SUBJECT_MAX);
    this.email.body = mergeTemplate(template.body, values, true);
  }

  /** Ticking the follow-up suggests its subject from the call's. */
  onFollowUpToggle(): void {
    if (this.createFollowUp && !this.followUpSubject.trim()) {
      this.followUpSubject = `Follow-up: ${this.subject.trim() || 'Call'}`.slice(0, SUBJECT_MAX);
    }
  }

  onSubjectSearch(query: string): void {
    this.subjectOptions = subjectSuggestions(query);
  }

  /** The page could not save: the dialog stays open with the reason. */
  fail(message: string): void {
    this.failure = message || 'The activity was not saved. Try again.';
  }

  onVisibleChange(visible: boolean): void {
    if (!visible && !this.saving) { this.cancel(); }
  }

  /**
   * Whether an event can be assigned to someone other than its creator: once the gateway takes
   * assignedTo on an activity. Until then the field shows the signed-in user and cannot change,
   * since the server records who created the event and nothing else.
   */
  get meetingTakesAssignee(): boolean { return activityServerTakes('meeting', 'assignedTo'); }

  /** The current form's errors; shown once Save has been pressed, and updated as the user types. */
  get errors(): DraftErrors {
    switch (this.kind) {
      case 'email': return emailErrors({ subject: this.subject, ...this.email });
      case 'call': return callErrors({
        subject: this.subject, when: joinDateAndTime(this.callDate, this.callTime), durationMinutes: this.durationMinutes,
        assignedTo: this.assignedTo,
        followUp: this.createFollowUp ? {
          subject: this.followUpSubject, dueDate: this.followUpDue, assignedTo: this.followUpAssignedTo, reminderMinutes: this.followUpReminder,
        } : null,
      });
      case 'task': return taskErrors({ subject: this.subject, assignedTo: this.assignedTo, dueDate: this.dueDate, reminderMinutes: this.reminderMinutes });
      case 'meeting': return meetingErrors({ subject: this.subject, ...this.meetingTimes(), location: this.location, reminderMinutes: this.reminderMinutes });
      default: return {};
    }
  }

  /** The error to show for a field, once Save has been pressed. */
  error(field: keyof DraftErrors): string | undefined {
    return this.submitted ? this.errors[field] : undefined;
  }

  submit(): void {
    if (!this.kind || this.saving) { return; }
    this.submitted = true;
    this.failure = '';
    if (Object.keys(this.errors).length) { return; }
    const base = { subject: this.subject.trim(), parentId: this.parentId };
    const who = this.context.who?.id ?? this.whoId ?? null;
    const related = this.context.whatPicker && this.related.type !== 'none' ? { ...this.related } : null;
    switch (this.kind) {
      case 'email':
        this.save.emit({ kind: 'email', ...base, to: this.email.to.trim(), cc: this.email.cc.trim(), bcc: this.email.bcc.trim(), body: this.email.body || '' });
        break;
      case 'call': {
        const followUp: FollowUpDraft | null = this.createFollowUp ? {
          subject: this.followUpSubject.trim(), dueDate: this.followUpDue!, assignedTo: this.followUpAssignedTo!,
          priority: this.followUpPriority, status: this.followUpStatus, reminderMinutes: this.followUpReminder,
        } : null;
        this.save.emit({
          kind: 'call', ...base, comments: this.comments.trim(), when: joinDateAndTime(this.callDate, this.callTime)!,
          callResult: this.callResult || null, durationMinutes: this.durationMinutes || null, whoId: who, related, followUp,
          assignedTo: this.assignedTo!,
        });
        this.pendingFollowUp = followUp ? { ...followUp, whoId: this.whoId, related: { ...this.related } } : null;
        break;
      }
      case 'task':
        this.save.emit({
          kind: 'task', ...base, dueDate: this.dueDate, priority: this.priority, status: this.status,
          assignedTo: this.assignedTo!, comments: this.comments.trim(), whoId: who, related, reminderMinutes: this.reminderMinutes,
        });
        break;
      case 'meeting': {
        const { start, end } = this.meetingTimes();
        this.save.emit({
          kind: 'meeting', ...base, description: this.comments.trim(), start: start!,
          end: end && end > start! ? end : new Date(start!.getTime() + 3600000),
          location: this.location.trim(), whoId: who, related, attendees: [...this.attendees], reminderMinutes: this.reminderMinutes,
          assignedTo: this.meetingTakesAssignee ? this.assignedTo : null,
        });
        break;
      }
    }
  }

  /** The event's start and end, each its date and time together. */
  private meetingTimes(): { start: Date | null; end: Date | null } {
    const start = joinDateAndTime(this.startDate, this.startTime);
    const end = joinDateAndTime(this.endDate || this.startDate, this.endTime);
    return { start, end };
  }

  /** Moving the start keeps the event's length: the end follows. */
  onStartChange(): void {
    const start = joinDateAndTime(this.startDate, this.startTime);
    if (!start) { return; }
    const end = new Date(start.getTime() + 3600000);
    const current = joinDateAndTime(this.endDate, this.endTime);
    if (!current || current <= start) {
      this.endDate = end;
      this.endTime = end;
    }
  }
}

/** The next half hour from now, where a new event starts by default. */
function nextHalfHour(now: Date): Date {
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60);
  return d;
}
