import type { AttendeeCandidate } from '../../activities/activity-attendees/activity-attendee.service';
import type { RelatedTo } from '../related-to-picker/related-to-picker.component';
import type { MergeValues } from './email-templates';

/** The four activities a record page logs: Send Email, Log a Call, New Task, New Event. */
export type ActivityKind = 'email' | 'call' | 'task' | 'meeting';

/** A person or record shown in a dialog's Name / Related To field. */
export interface ActivityParty {
  id?: string | null;
  name: string;
}

/**
 * What a record page tells the activity dialogs about itself. Every page shows the same dialogs;
 * only these differ: who the activity is with (Name) and what it is about (Related To).
 */
export interface ActivityDialogContext {
  /** The record's kind, for the badge icon: lead, contact, account, opportunity or case. */
  recordType: 'lead' | 'contact' | 'account' | 'opportunity' | 'case';
  /** The record's name: an email's Related To. */
  recordName?: string;
  /** Name: fixed to this person (a lead's or contact's page). */
  who?: ActivityParty | null;
  /** Name: picked from these people (an account's or opportunity's contacts) for a call or task; optional. */
  whoOptions?: ActivityParty[];
  /** Related To: fixed to this record (the contact's account, the account, the opportunity). */
  what?: ActivityParty | null;
  /** Related To: picked (an account or an opportunity), on a lead's page. */
  whatPicker?: boolean;
  /** Attendees can be invited to a new event (a lead's page). */
  attendees?: boolean;
  /** The email's To when the composer opens. */
  emailTo?: string;
  /** What an email template's {{placeholders}} are filled with (Recipient, Record, Account). */
  mergeFields?: MergeValues;
}

interface DraftBase {
  subject: string;
  /** The activity this one follows up on (Follow-up of), a page-side activity id. */
  parentId: string | null;
}

export interface EmailDraft extends DraftBase {
  kind: 'email';
  to: string;
  cc: string;
  bcc: string;
  body: string;
}

/** Set Reminder: how long before a task is due or a meeting starts; null for none. */
export type ReminderMinutes = number | null;

/** The follow-up task Log a Call creates once the call is saved. */
export interface FollowUpDraft {
  subject: string;
  dueDate: Date;
  /** The assignee's user id: the signed-in user unless another is picked. */
  assignedTo: string;
  priority: 'High' | 'Normal' | 'Low';
  status: TaskStatus;
  reminderMinutes: ReminderMinutes;
}

export interface CallDraft extends DraftBase {
  kind: 'call';
  comments: string;
  /** When the call took place: the Call Date and Call Time together. */
  when: Date;
  /** Call Result (Connected, Left Voicemail...); optional. */
  callResult: string | null;
  /** How long the call lasted, in minutes; optional. */
  durationMinutes: number | null;
  /** A follow-up task to create once the call is logged (the dialog saves it next); null for none. */
  followUp: FollowUpDraft | null;
  /** The assignee's user id (the signed-in user unless another is picked), as on a task. */
  assignedTo: string;
  whoId: string | null;
  related: RelatedTo | null;
}

/** A task's status on the server (Task.Status), Not Started for a new one. */
export type TaskStatus = 'Not Started' | 'In Progress' | 'Completed' | 'Waiting on someone else' | 'Deferred';
export const TASK_STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Completed', 'Waiting on someone else', 'Deferred'];
/** A follow-up task's first status: it is still to be done. */
export const FOLLOW_UP_STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Waiting on someone else'];
export const TASK_PRIORITIES: ('High' | 'Normal' | 'Low')[] = ['High', 'Normal', 'Low'];

/** Set Reminder's choices. */
export const REMINDER_OPTIONS: { label: string; value: ReminderMinutes }[] = [
  { label: 'None', value: null },
  { label: 'At the time', value: 0 },
  { label: '5 minutes before', value: 5 },
  { label: '15 minutes before', value: 15 },
  { label: '30 minutes before', value: 30 },
  { label: '1 hour before', value: 60 },
  { label: '2 hours before', value: 120 },
  { label: '1 day before', value: 1440 },
  { label: '2 days before', value: 2880 },
  { label: '1 week before', value: 10080 },
];

/** A task has a due date, not a time: its reminder counts back from 9:00 AM on that day. */
export const TASK_DUE_HOUR = 9;

/** When a reminder goes out: minutes before the base time (a meeting's start, a task's due date at 9:00). */
export function reminderTime(base: Date | null, minutes: ReminderMinutes): Date | null {
  if (!base || minutes === null || minutes === undefined || isNaN(base.getTime())) { return null; }
  return new Date(base.getTime() - minutes * 60_000);
}

/** The time a task's reminder counts back from: its due date at 9:00 AM, local time. */
export function taskDueAt(dueDate: Date | null): Date | null {
  if (!dueDate || isNaN(dueDate.getTime())) { return null; }
  const at = new Date(dueDate);
  at.setHours(TASK_DUE_HOUR, 0, 0, 0);
  return at;
}

/** A reminder must still be ahead; a task needs a due date to have one. */
export function reminderError(base: Date | null, minutes: ReminderMinutes, now: Date = new Date(), what = 'due date'): string | undefined {
  if (minutes === null || minutes === undefined) { return undefined; }
  const at = reminderTime(base, minutes);
  if (!at) { return `Enter a ${what} to set a reminder.`; }
  return at.getTime() < now.getTime() - 60_000 ? 'That reminder time has already passed. Pick a shorter reminder or a later time.' : undefined;
}

/** The meeting lengths offered beside Start and End; End follows the one picked. */
export const MEETING_DURATIONS: { label: string; value: number }[] = [
  { label: '15 minutes', value: 15 }, { label: '30 minutes', value: 30 }, { label: '45 minutes', value: 45 },
  { label: '1 hour', value: 60 }, { label: '1 hour 30 minutes', value: 90 }, { label: '2 hours', value: 120 },
  { label: '3 hours', value: 180 }, { label: '4 hours', value: 240 }, { label: 'All day (8 hours)', value: 480 },
];

/** Said when an event was saved but some of the people invited to it were not attached. */
export function attendeesNotAttached(names: string[]): string {
  return names.length
    ? `Event created, but attendees could not be attached: ${names.join(', ')}`
    : 'Event created, but attendees could not be attached';
}

/** How long a meeting lasts, in words. */
export function durationLabel(minutes: number): string {
  if (!(minutes > 0)) { return ''; }
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m ? `${m} minute${m === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
}

export interface TaskDraft extends DraftBase {
  kind: 'task';
  dueDate: Date | null;
  priority: 'High' | 'Normal' | 'Low';
  status: TaskStatus;
  /** The assignee's user id. */
  assignedTo: string;
  comments: string;
  whoId: string | null;
  related: RelatedTo | null;
  reminderMinutes?: ReminderMinutes;
}

export interface MeetingDraft extends DraftBase {
  kind: 'meeting';
  description: string;
  start: Date;
  /** After start; an hour after it when the user gave no end. */
  end: Date;
  /** Where it takes place, or its meeting link; optional. */
  location: string;
  whoId: string | null;
  related: RelatedTo | null;
  attendees: AttendeeCandidate[];
  reminderMinutes?: ReminderMinutes;
  /**
   * The assignee's user id. Sent once the gateway takes it on an activity (activityServerTakes
   * 'assignedTo'); until then an event is its creator's, which is who the dialog shows.
   */
  assignedTo?: string | null;
}

export type ActivityDraft = EmailDraft | CallDraft | TaskDraft | MeetingDraft;

/** What a dialog opens with, e.g. a follow-up's suggested subject and date. */
export interface ActivityPrefill {
  subject?: string;
  date?: Date | null;
  parentId?: string | null;
  to?: string;
  /** The email's body (HTML), e.g. a greeting. */
  body?: string;
}

export const SUBJECT_MAX = 255;
/**
 * The Subjects offered in every activity dialog as the standard Subject combobox offers them;
 * any other text can still be typed.
 */
export const SUBJECT_SUGGESTIONS = ['Call', 'Send Email', 'Send Quote', 'Send Letter', 'Follow-up', 'Meeting', 'Other'];

/** The suggestions that contain what was typed (all of them for nothing, or when it matches one exactly). */
export function subjectSuggestions(query: string | null | undefined): string[] {
  const text = (query || '').trim().toLowerCase();
  if (!text || SUBJECT_SUGGESTIONS.some(s => s.toLowerCase() === text)) { return [...SUBJECT_SUGGESTIONS]; }
  return SUBJECT_SUGGESTIONS.filter(s => s.toLowerCase().includes(text));
}
/** Log a Call's Call Result. */
export const CALL_RESULTS = ['Connected', 'Left Voicemail', 'No Answer', 'Busy', 'Wrong Number'];
/** A logged call lasts at most a day. */
export const DURATION_MAX = 1440;
export const LOCATION_MAX = 255;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The field errors of an activity form, by field name: Subject is required on every one. */
export type DraftErrors = Partial<Record<'subject' | 'to' | 'cc' | 'bcc' | 'when' | 'duration' | 'start' | 'end' | 'location' | 'assignedTo'
  | 'reminder' | 'followUpSubject' | 'followUpDue' | 'followUpAssignedTo' | 'followUpReminder', string>>;

export function subjectError(subject: string | null | undefined): string | undefined {
  const text = (subject || '').trim();
  if (!text) { return 'Complete this field.'; }
  return text.length > SUBJECT_MAX ? `Subject can be up to ${SUBJECT_MAX} characters.` : undefined;
}

/** Addresses separated by commas or semicolons; every one must look like an email. */
export function emailListError(value: string | null | undefined, required: boolean): string | undefined {
  const parts = (value || '').split(/[;,]/).map(p => p.trim()).filter(Boolean);
  if (!parts.length) { return required ? 'Complete this field.' : undefined; }
  const bad = parts.find(p => !EMAIL_PATTERN.test(p));
  return bad ? `"${bad}" is not a valid email address.` : undefined;
}

export function emailErrors(d: Pick<EmailDraft, 'subject' | 'to' | 'cc' | 'bcc'>): DraftErrors {
  return clean({
    to: emailListError(d.to, true),
    cc: emailListError(d.cc, false),
    bcc: emailListError(d.bcc, false),
    subject: subjectError(d.subject),
  });
}

/** A call is logged once it took place: it needs a date and time, and not one in the future. */
export function callErrors(
  d: {
    subject: string; when: Date | null; durationMinutes?: number | null; assignedTo?: string | null;
    followUp?: { subject: string; dueDate: Date | null; assignedTo?: string | null; reminderMinutes?: ReminderMinutes } | null;
  },
  now: Date = new Date(),
): DraftErrors {
  const valid = d.when && !isNaN(d.when.getTime());
  return clean({
    subject: subjectError(d.subject),
    when: !valid ? 'Enter the date and time of the call.'
      : d.when!.getTime() > now.getTime() + 60_000 ? 'A logged call cannot be in the future.' : undefined,
    duration: durationError(d.durationMinutes),
    assignedTo: 'assignedTo' in d && !d.assignedTo ? 'Complete this field.' : undefined,
    followUpSubject: d.followUp ? subjectError(d.followUp.subject) : undefined,
    followUpDue: d.followUp && !d.followUp.dueDate ? 'Enter when the follow-up is due.' : undefined,
    followUpAssignedTo: d.followUp && 'assignedTo' in d.followUp && !d.followUp.assignedTo ? 'Complete this field.' : undefined,
    followUpReminder: d.followUp?.dueDate ? reminderError(taskDueAt(d.followUp.dueDate), d.followUp.reminderMinutes ?? null, now) : undefined,
  });
}

/** Duration is optional: when given, whole minutes from 1 to a day. */
export function durationError(minutes: number | null | undefined): string | undefined {
  if (minutes === null || minutes === undefined || (minutes as unknown) === '') { return undefined; }
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= DURATION_MAX
    ? undefined : `Enter whole minutes from 1 to ${DURATION_MAX}.`;
}

export function taskErrors(d: { subject: string; assignedTo: string | null; dueDate?: Date | null; reminderMinutes?: ReminderMinutes },
  now: Date = new Date()): DraftErrors {
  return clean({
    subject: subjectError(d.subject),
    assignedTo: d.assignedTo ? undefined : 'Complete this field.',
    reminder: reminderError(taskDueAt(d.dueDate ?? null), d.reminderMinutes ?? null, now),
  });
}

export function meetingErrors(d: { subject: string; start: Date | null; end: Date | null; location?: string; reminderMinutes?: ReminderMinutes },
  now: Date = new Date()): DraftErrors {
  const startOk = d.start && !isNaN(d.start.getTime());
  return clean({
    reminder: startOk ? reminderError(d.start, d.reminderMinutes ?? null, now, 'start') : undefined,
    subject: subjectError(d.subject),
    start: startOk ? undefined : 'Enter the start date.',
    end: startOk && d.end && d.end.getTime() <= d.start!.getTime() ? 'The end must be after the start.' : undefined,
    location: (d.location || '').trim().length > LOCATION_MAX ? `Location can be up to ${LOCATION_MAX} characters.` : undefined,
  });
}

/**
 * A call's disposition on the server (Task.CallDisposition, up to 100 characters): its result, how
 * long it lasted and the comments. The server has no column for the duration or the comments.
 */
export function callDisposition(d: Pick<CallDraft, 'callResult' | 'durationMinutes' | 'comments'>): string {
  return [d.callResult, d.durationMinutes ? `${d.durationMinutes} min` : '', d.comments]
    .map(p => (p || '').trim()).filter(Boolean).join(' · ').slice(0, 100);
}

/**
 * What the server is sent for a task beyond the page's own fields: its priority and Set Reminder
 * (when, worked out here, and how long before the due date that was).
 */
export function taskServerFields(d: Pick<TaskDraft, 'priority' | 'dueDate' | 'reminderMinutes'> & Partial<Pick<TaskDraft, 'comments'>>): {
  priority: TaskDraft['priority']; reminderAt: Date | null; reminderMinutesBefore: ReminderMinutes; notes?: string;
} {
  return {
    priority: d.priority, reminderAt: reminderTime(taskDueAt(d.dueDate), d.reminderMinutes ?? null), reminderMinutesBefore: d.reminderMinutes ?? null,
    // The task's description, saved on it (the drawer and the task's own page show it).
    ...(d.comments?.trim() ? { notes: d.comments.trim() } : {}),
  };
}

/** What the server is sent for a meeting: its description, where it is, Set Reminder and what it is related to. */
export function meetingServerFields(d: Pick<MeetingDraft, 'description' | 'location' | 'start' | 'reminderMinutes' | 'related' | 'assignedTo'>): {
  agenda: string; location: string; reminderAt: Date | null; reminderMinutesBefore: ReminderMinutes; related: RelatedTo | null;
  assignedTo: string | null;
} {
  return {
    agenda: (d.description || '').trim(), location: (d.location || '').trim(),
    reminderAt: reminderTime(d.start, d.reminderMinutes ?? null), reminderMinutesBefore: d.reminderMinutes ?? null, related: d.related,
    assignedTo: d.assignedTo ?? null,
  };
}

/** A meeting's agenda as one text: its description, and where it takes place. */
export function meetingAgenda(d: Pick<MeetingDraft, 'description' | 'location'>): string {
  return [d.description, d.location ? `Location: ${d.location}` : '']
    .map(p => (p || '').trim()).filter(Boolean).join('\n');
}

function clean(errors: DraftErrors): DraftErrors {
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => !!v)) as DraftErrors;
}
