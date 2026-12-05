/**
 * Links that hand a message, a chat or a meeting to Outlook or Microsoft Teams. Everything here
 * is a URL or a file the user's own Outlook/Teams opens: the CRM has no Microsoft Graph access,
 * so it cannot send mail or create an online meeting itself.
 */

const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

/** Email addresses from one value, a "a@x; b@y" string or a list: trimmed, valid ones only, no repeats. */
export function cleanEmails(value: string | readonly (string | null | undefined)[] | null | undefined): string[] {
  const values = Array.isArray(value) ? value : [value];
  const seen = new Set<string>();
  const emails: string[] = [];
  values.forEach(raw => String(raw ?? '').split(/[;,]/).forEach(part => {
    const email = part.trim();
    if (EMAIL_PATTERN.test(email) && !seen.has(email.toLowerCase())) {
      seen.add(email.toLowerCase());
      emails.push(email);
    }
  }));
  return emails;
}

/** The parts of a "a@x, not-an-email" string that are not email addresses. */
export function invalidEmails(value: string | null | undefined): string[] {
  return String(value ?? '').split(/[;,]/).map(p => p.trim()).filter(p => p && !EMAIL_PATTERN.test(p));
}

// ── mail ───────────────────────────────────────────────────────────────────────

/** Said when a list hands its ticked addresses to the mail app: the CRM has sent nothing and recorded nothing. */
export const MAIL_APP_NOTE = 'Nothing has been sent yet, and the CRM keeps no record of this email. '
  + 'To keep an email on a record, send it from that record\'s page.';

export interface MailDraft {
  to: readonly string[];
  cc?: readonly string[];
  subject?: string;
  body?: string;
}

/** A mailto: link, which opens a new message in the default mail app — Outlook on a desktop with Outlook. */
export function outlookMailtoUrl(draft: MailDraft): string {
  const params = [
    draft.cc?.length ? `cc=${draft.cc.join(',')}` : '',
    draft.subject ? `subject=${encodeURIComponent(draft.subject)}` : '',
    draft.body ? `body=${encodeURIComponent(draft.body)}` : '',
  ].filter(Boolean);
  return `mailto:${draft.to.join(',')}${params.length ? `?${params.join('&')}` : ''}`;
}

/** Gmail's compose-in-browser link, which opens a new draft in Gmail on the web. */
export function gmailComposeUrl(draft: MailDraft): string {
  const params = [
    `view=cm`,
    `to=${draft.to.join(',')}`,
    draft.cc?.length ? `cc=${draft.cc.join(',')}` : '',
    draft.subject ? `su=${encodeURIComponent(draft.subject)}` : '',
    draft.body ? `body=${encodeURIComponent(draft.body)}` : '',
  ].filter(Boolean);
  return `https://mail.google.com/mail/?${params.join('&')}`;
}

// ── Teams chat ─────────────────────────────────────────────────────────────────

export interface TeamsChatOptions {
  /** Pre-filled message the user can edit before sending. */
  message?: string;
  /** Name for a group chat; Teams ignores it for a one-to-one chat. */
  topic?: string;
  /** The teams.microsoft.com link, for when the Teams app is not installed. Otherwise msteams:. */
  web?: boolean;
}

/** A Teams chat deep link: msteams:/l/chat/0/0?users=a@x,b@y (or its https form). */
export function teamsChatUrl(emails: readonly string[], options: TeamsChatOptions = {}): string {
  const params = [`users=${emails.join(',')}`];
  if (options.topic && emails.length > 1) { params.push(`topicName=${encodeURIComponent(options.topic)}`); }
  if (options.message) { params.push(`message=${encodeURIComponent(options.message)}`); }
  return `${options.web ? 'https://teams.microsoft.com' : 'msteams:'}/l/chat/0/0?${params.join('&')}`;
}

// ── meetings ───────────────────────────────────────────────────────────────────

export interface MeetingDetails {
  subject: string;
  start: Date;
  end: Date;
  allDay?: boolean;
  attendees?: readonly string[];
  description?: string;
  location?: string;
  /** A Teams join link the meeting already has. */
  joinUrl?: string;
  /** Stable id, so re-importing the same .ics updates the event instead of adding a copy. */
  uid?: string;
}

/**
 * Teams' "new meeting" deep link, opened with the subject, time, attendees and details filled in.
 * Saving it in Teams creates the online meeting and its join link; the link cannot be created here.
 */
export function teamsMeetingUrl(meeting: MeetingDetails): string {
  const params = [
    `subject=${encodeURIComponent(meeting.subject)}`,
    `startTime=${encodeURIComponent(meeting.start.toISOString())}`,
    `endTime=${encodeURIComponent(meeting.end.toISOString())}`,
  ];
  if (meeting.attendees?.length) { params.push(`attendees=${meeting.attendees.join(',')}`); }
  if (meeting.description) { params.push(`content=${encodeURIComponent(meeting.description)}`); }
  return `https://teams.microsoft.com/l/meeting/new?${params.join('&')}`;
}

/** Outlook on the web's new-event form, filled in. */
export function outlookWebEventUrl(meeting: MeetingDetails): string {
  const params = [
    'path=%2Fcalendar%2Faction%2Fcompose',
    'rru=addevent',
    `subject=${encodeURIComponent(meeting.subject)}`,
    `startdt=${encodeURIComponent(meeting.start.toISOString())}`,
    `enddt=${encodeURIComponent(meeting.end.toISOString())}`,
  ];
  if (meeting.allDay) { params.push('allday=true'); }
  if (meeting.attendees?.length) { params.push(`to=${meeting.attendees.join(',')}`); }
  const location = meetingLocation(meeting);
  if (location) { params.push(`location=${encodeURIComponent(location)}`); }
  const body = meetingDescription(meeting);
  if (body) { params.push(`body=${encodeURIComponent(body)}`); }
  return `https://outlook.office.com/calendar/0/deeplink/compose?${params.join('&')}`;
}

/** Google Calendar's new-event link, which opens a pre-filled event form in the browser. */
export function googleCalendarEventUrl(meeting: MeetingDetails): string {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const params = [
    `action=TEMPLATE`,
    `text=${encodeURIComponent(meeting.subject)}`,
    meeting.allDay
      ? `dates=${fmt(meeting.start).split('T')[0]}/${fmt(meeting.end).split('T')[0]}`
      : `dates=${fmt(meeting.start)}/${fmt(meeting.end)}`,
  ];
  if (meeting.attendees?.length) { params.push(`add=${meeting.attendees.join(',')}`); }
  const location = meetingLocation(meeting);
  if (location) { params.push(`location=${encodeURIComponent(location)}`); }
  const body = meetingDescription(meeting);
  if (body) { params.push(`details=${encodeURIComponent(body)}`); }
  return `https://calendar.google.com/calendar/render?${params.join('&')}`;
}

/** Whether a link is a Microsoft Teams meeting or chat link. */
export function isTeamsLink(value: string | null | undefined): boolean {
  return /^https:\/\/teams\.(microsoft|live)\.com\/\S+$/i.test(String(value ?? '').trim());
}

function meetingLocation(meeting: MeetingDetails): string {
  if (!meeting.joinUrl) { return meeting.location || ''; }
  return meeting.location ? `${meeting.location}; Microsoft Teams Meeting` : 'Microsoft Teams Meeting';
}

function meetingDescription(meeting: MeetingDetails): string {
  return [meeting.description, meeting.joinUrl ? `Join the Microsoft Teams meeting: ${meeting.joinUrl}` : '']
    .filter(Boolean).join('\n\n');
}

// ── iCalendar (.ics) ───────────────────────────────────────────────────────────

/**
 * An iCalendar file with one event, which Outlook (desktop or web), Google and Apple calendars
 * import. Times are written in UTC so every calendar shows them in its own time zone; an all-day
 * event uses dates only. Attendees are listed; the user sends the invitations from Outlook.
 */
export function buildIcsEvent(meeting: MeetingDetails, now: Date = new Date()): string {
  const end = meeting.allDay
    ? new Date(meeting.start.getFullYear(), meeting.start.getMonth(), meeting.start.getDate() + 1)
    : meeting.end;
  const location = meetingLocation(meeting);
  const description = meetingDescription(meeting);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CRM//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${meeting.uid || `${meeting.start.getTime()}-${now.getTime()}`}@crm`,
    `DTSTAMP:${icsUtc(now)}`,
    ...(meeting.allDay
      ? [`DTSTART;VALUE=DATE:${icsDate(meeting.start)}`, `DTEND;VALUE=DATE:${icsDate(end)}`]
      : [`DTSTART:${icsUtc(meeting.start)}`, `DTEND:${icsUtc(end)}`]),
    `SUMMARY:${icsText(meeting.subject)}`,
    ...(location ? [`LOCATION:${icsText(location)}`] : []),
    ...(description ? [`DESCRIPTION:${icsText(description)}`] : []),
    ...(meeting.joinUrl ? [`URL:${meeting.joinUrl}`, `X-MICROSOFT-SKYPETEAMSMEETINGURL:${meeting.joinUrl}`] : []),
    ...(meeting.attendees || []).map(email => `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${email}`),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/** A file name for an event's .ics: its subject, safe for any file system. */
export function icsFileName(subject: string): string {
  const name = subject.replace(/[^\p{L}\p{N}\s_-]+/gu, '').trim().replace(/\s+/g, '-');
  return `${name || 'meeting'}.ics`;
}

const pad = (n: number) => String(n).padStart(2, '0');

function icsUtc(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function icsDate(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

/** Escapes text for an iCalendar value: backslash, semicolon, comma and line breaks. */
function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** iCalendar lines are at most 75 characters; longer ones continue on lines that start with a space. */
function foldIcsLine(line: string): string {
  if (line.length <= 75) { return line; }
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) { parts.push(' ' + line.slice(i, i + 74)); }
  return parts.join('\r\n');
}

// ── opening ────────────────────────────────────────────────────────────────────

/** Saves text as a file through the browser. */
export function downloadTextFile(fileName: string, content: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Opens a link. mailto: and msteams: go through the current window, which hands them to the
 * installed app without leaving the page; https links open in a new tab.
 */
export function openExternalLink(url: string): void {
  if (/^https?:/i.test(url)) {
    window.open(url, '_blank', 'noopener');
  } else {
    window.location.href = url;
  }
}
