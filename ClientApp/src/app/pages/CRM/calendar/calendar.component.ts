import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonModule } from 'primeng/button';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  MeetingDetails, buildIcsEvent, cleanEmails, downloadTextFile, googleCalendarEventUrl, icsFileName,
  invalidEmails, isTeamsLink, openExternalLink, outlookWebEventUrl, teamsMeetingUrl,
} from '../shared/communication/communication-links';
import { Observable, Subscription, finalize, map, of, tap } from 'rxjs';
import { extractApiErrorMessage } from '../accounts/accounts.service';
import { currentUserName, isCurrentUser, userDisplayName } from '../shared/user-display.util';
import { CalendarScope, CalendarService } from './calendar.service';
import { CrmDescriptionComponent } from '../shared/description/crm-description.component';
import { CrmDatePipe } from '../shared/crm-date.pipe';

export interface CalendarEvent {
  id: string;
  title: string;
  type: 'call' | 'meeting' | 'task' | 'event';
  date: Date;
  endDate?: Date;
  startTime: string;
  endTime: string;
  relatedTo?: string;
  relatedType?: 'opportunity' | 'contact' | 'account' | 'lead';
  /** The linked record's id, when the server holds the event. */
  relatedId?: string;
  assignedTo: string;
  description?: string;
  status: 'scheduled' | 'completed';
  location?: string;
  allDay?: boolean;
  /** Meeting attendees' email addresses. */
  attendees?: string[];
  /** The meeting's Microsoft Teams join link, once it has one. */
  teamsLink?: string;
  /** The server's id, once it holds the event. */
  serverId?: string;
  /** Where the server keeps it: a CRMTask, an Activity, or a record from the Meetings page. */
  source?: 'task' | 'activity' | 'meeting';
  /** The user it belongs to. */
  ownerId?: string;
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [CrmDatePipe, CrmDescriptionComponent, CommonModule, FormsModule, ButtonModule, RouterModule],
  templateUrl: './calendar.component.html',
  styleUrl: './calendar.component.scss'
})
export class CalendarComponent implements OnInit, OnDestroy {

  currentView: 'month' | 'week' | 'day' | 'list' = 'month';
  today       = new Date();
  currentDate = new Date();

  /** What the server holds for the visible month. */
  events: CalendarEvent[] = [];
  loading = false;
  /** Set when the server could not be reached. */
  loadFailed = false;
  /** The gateway in front of the CRM does not have the calendar route yet. */
  gatewayLacksCalendar = false;
  /** Whose calendar: the signed-in user's, or their team's (them and everyone reporting to them). */
  scope: CalendarScope = 'mine';
  /** The signed-in user first, then their reports. A team view is offered when there is anyone else. */
  teamUserIds: string[] = [];
  /** The first and last day the loaded events cover, as the month grid shows them. */
  private loadedRange: { from: number; to: number; scope: CalendarScope } | null = null;
  private loadSub?: Subscription;

  showEventModal   = false;
  showDetailModal  = false;
  isEditingEvent   = false;
  showDayPopup     = false;
  eventSubmitted   = false;
  showNameTypeMenu    = false;
  showRelatedTypeMenu = false;

  typeOptions = [
    { label: 'Call',    value: 'call'    },
    { label: 'Meeting', value: 'meeting' },
    { label: 'Task',    value: 'task'    },
  ];

  statusOptions = [
    { label: 'Scheduled', value: 'scheduled' },
    { label: 'Completed', value: 'completed' },
  ];

  selectedEvent: CalendarEvent | null = null;
  selectedDayEvents: CalendarEvent[]  = [];
  popupDay: Date | null = null;
  newEvent: Partial<CalendarEvent>    = {};
  /** The Attendees field as typed, so an address can be half-written without being dropped. */
  attendeesText = '';

  filterType     = 'all';
  filterAssignee = 'all';
  /** Why the last delete or completion did not reach the server. */
  saveError = '';
  /** Why the event in the form was not saved: the form stays open with it. */
  eventSaveError = '';
  /** The form's event is on its way to the server. */
  savingEvent = false;

  constructor(private calendar: CalendarService) {}

  ngOnInit(): void {
    this.ensureLoaded();
  }

  ngOnDestroy(): void { this.loadSub?.unsubscribe(); }

  prevPeriod(): void {
    const d = new Date(this.currentDate);
    if (this.currentView === 'month')     d.setMonth(d.getMonth() - 1);
    else if (this.currentView === 'week') d.setDate(d.getDate() - 7);
    else                                  d.setDate(d.getDate() - 1);
    this.currentDate = d;
    this.ensureLoaded();
  }

  nextPeriod(): void {
    const d = new Date(this.currentDate);
    if (this.currentView === 'month')     d.setMonth(d.getMonth() + 1);
    else if (this.currentView === 'week') d.setDate(d.getDate() + 7);
    else                                  d.setDate(d.getDate() + 1);
    this.currentDate = d;
    this.ensureLoaded();
  }

  goToToday(): void { this.currentDate = new Date(); this.ensureLoaded(); }


  // ── Server ──────────────────────────────────────────────────────────────────

  /** A team view is offered to anyone with someone reporting to them. */
  get canViewTeam(): boolean { return this.teamUserIds.length > 1; }

  /** The people the Assigned To filter offers in the team view. */
  get assigneeOptions(): { id: string; name: string }[] {
    return this.teamUserIds.map(id => ({ id, name: isCurrentUser(id) ? `${userDisplayName(id)} (me)` : userDisplayName(id) }));
  }

  setScope(scope: CalendarScope): void {
    if (scope === this.scope) { return; }
    this.scope = scope;
    this.filterAssignee = 'all';
    this.ensureLoaded(true);
  }

  /**
   * Loads the month grid around the current date, unless it is already loaded. The grid holds
   * every day the week and day views can show for a date in that month.
   */
  ensureLoaded(force = false): void {
    const days = this.monthDays;
    const from = new Date(days[0].date); from.setHours(0, 0, 0, 0);
    const to = new Date(days[days.length - 1].date); to.setHours(23, 59, 59, 999);
    const r = this.loadedRange;
    if (!force && r && r.scope === this.scope && r.from <= from.getTime() && r.to >= to.getTime()) { return; }

    this.loadedRange = { from: from.getTime(), to: to.getTime(), scope: this.scope };
    this.loading = true;
    this.loadSub?.unsubscribe();
    this.loadSub = this.calendar.load(from, to, this.scope).subscribe(page => {
      this.loading = false;
      this.loadFailed = !page;
      this.gatewayLacksCalendar = !page && this.calendar.gatewayLacksCalendar;
      if (!page) { this.loadedRange = null; return; }
      this.events = page.events;
      if (page.teamUserIds.length) { this.teamUserIds = page.teamUserIds; }
    });
  }

  /** Only the owner changes or deletes an event; a manager looking at the team's calendar reads it. */
  canChange(ev: CalendarEvent | null): boolean {
    return !!ev && (!ev.ownerId || isCurrentUser(ev.ownerId));
  }

  /** The record page an event is linked to. */
  relatedLink(ev: CalendarEvent | null): string[] | null {
    if (!ev?.relatedId) { return null; }
    switch (ev.relatedType) {
      case 'lead': return ['/crm/leads/detail', ev.relatedId];
      case 'opportunity': return ['/crm/leads/opportunity-detail', ev.relatedId];
      case 'account': return ['/crm/leads/account-detail', ev.relatedId];
      case 'contact': return ['/crm/leads/contact-detail', ev.relatedId];
      default: return null;
    }
  }

  get calendarTitle(): string {
    const opts: Intl.DateTimeFormatOptions =
      this.currentView === 'month' ? { month: 'long', year: 'numeric' } :
      this.currentView === 'week'  ? { month: 'long', year: 'numeric' } :
                                     { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
    return this.currentDate.toLocaleDateString('en-US', opts);
  }

  get monthDays(): { date: Date; isCurrentMonth: boolean; isToday: boolean }[] {
    const year  = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    const first = new Date(year, month, 1);
    const last  = new Date(year, month + 1, 0);
    const days: { date: Date; isCurrentMonth: boolean; isToday: boolean }[] = [];

    const startDay = first.getDay();
    for (let i = startDay - 1; i >= 0; i--) {
      days.push({ date: new Date(year, month, -i), isCurrentMonth: false, isToday: false });
    }
    for (let d = 1; d <= last.getDate(); d++) {
      const date = new Date(year, month, d);
      days.push({ date, isCurrentMonth: true, isToday: this.isSameDay(date, this.today) });
    }
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false, isToday: false });
    }
    return days;
  }

  get weekDays(): Date[] {
    const start = new Date(this.currentDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i); return d;
    });
  }

  get dayHours(): string[] {
    return Array.from({ length: 24 }, (_, i) => {
      const h = i % 12 || 12;
      return `${h}:00 ${i < 12 ? 'AM' : 'PM'}`;
    });
  }

  getEventsForDay(date: Date): CalendarEvent[] {
    return this.filteredEvents.filter(e => this.isSameDay(new Date(e.date), date));
  }

  get filteredEvents(): CalendarEvent[] {
    return this.events.filter(e => {
      if (this.filterType !== 'all' && e.type !== this.filterType) return false;
      if (this.scope === 'team' && this.filterAssignee !== 'all' && e.ownerId !== this.filterAssignee) return false;
      return true;
    });
  }

  get listEvents(): { date: Date; events: CalendarEvent[] }[] {
    const grouped: Record<string, CalendarEvent[]> = {};
    const sorted = [...this.filteredEvents].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    sorted.forEach(e => {
      const key = new Date(e.date).toDateString();
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(e);
    });
    return Object.entries(grouped).map(([k, v]) => ({ date: new Date(k), events: v }));
  }

  isSameDay(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear() &&
           a.getMonth()    === b.getMonth()    &&
           a.getDate()     === b.getDate();
  }

  daysFromToday(n: number): Date {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d;
  }

  isToday(date: Date): boolean { return this.isSameDay(date, this.today); }
  isPast(date: Date): boolean  { return date < this.today && !this.isSameDay(date, this.today); }

  getEventColor(type: string): string {
    return ({ call: 'var(--brand-primary)', meeting: 'var(--brand-secondary)', task: 'var(--brand-success)', event: 'var(--brand-warning)' } as any)[type] ?? 'var(--brand-text-secondary)';
  }

  getEventBg(type: string): string {
    return ({ call: 'var(--brand-primary-tint)', meeting: 'var(--brand-secondary-tint)', task: 'var(--brand-success-tint)', event: '#ffedd5' } as any)[type] ?? 'var(--brand-surface-subtle)';
  }

  getEventIcon(type: string): string {
    return ({ call: 'pi pi-phone', meeting: 'pi pi-users', task: 'pi pi-check-square', event: 'pi pi-calendar' } as any)[type] ?? 'pi pi-circle';
  }

  getStatusColor(status: string): { bg: string; text: string } {
    return ({
      scheduled: { bg: 'var(--brand-primary-tint-strong)', text: 'var(--brand-primary-hover)' },
      completed:  { bg: 'var(--brand-success-tint)', text: 'var(--brand-success)' },
    } as any)[status] ?? { bg: 'var(--brand-surface-subtle)', text: 'var(--brand-text)' };
  }

  openNewEvent(date?: Date): void {
  this.isEditingEvent = false;
  this.eventSubmitted = false;
  this.eventSaveError = '';
  this.newEvent = {
    type:       'meeting',
    status:     'scheduled',
    date:       date ?? new Date(),
    startTime:  '09:00',
    endTime:    '10:00',
    assignedTo: currentUserName(),
  };
  this.attendeesText = '';
  this.showEventModal = true;
}
  openEditEvent(ev: CalendarEvent): void {
    this.isEditingEvent  = true;
    this.eventSubmitted  = false;
    this.eventSaveError  = '';
    this.newEvent        = { ...ev };
    this.attendeesText   = (ev.attendees || []).join(', ');
    this.showDetailModal = false;
    this.showEventModal  = true;
  }

  openEventDetail(ev: CalendarEvent): void {
    this.selectedEvent   = ev;
    this.showDetailModal = true;
  }
onDayClick(date: Date): void {
  this.popupDay = date;
  this.selectedDayEvents = this.getEventsForDay(date);
  this.showDayPopup = true;
}
  /**
   * Saves on the server first: the calendar shows the event once the server has it, and the form stays open with the
   * server's reason when it does not. `afterSave` runs only on success.
   */
  saveEvent(afterSave?: () => void): void {
    this.eventSubmitted = true;
    if (this.savingEvent || !this.newEvent.title?.trim() || !this.newEvent.date) return;
    if (this.meetingFieldErrors.length) return;
    if (this.newEvent.type === 'meeting') {
      this.newEvent.attendees = cleanEmails(this.attendeesText);
      this.newEvent.teamsLink = (this.newEvent.teamsLink || '').trim() || undefined;
    }

    this.eventSaveError = '';
    this.savingEvent = true;
    (this.isEditingEvent ? this.saveEdited() : this.saveNew()).pipe(finalize(() => { this.savingEvent = false; })).subscribe({
      next: () => {
        this.showEventModal = false;
        this.eventSubmitted = false;
        afterSave?.();
      },
      error: err => {
        this.eventSaveError = extractApiErrorMessage(err, 'The server did not save the event.');
        // The form was closed while the save was on its way: the reason still has to be seen.
        if (!this.showEventModal) { this.saveError = this.eventSaveError; }
      },
    });
  }

  private saveEdited(): Observable<void> {
    const before = this.events.find(e => e.id === this.newEvent.id);
    if (!before) { return of(void 0); }
    const edited = { ...before, ...this.newEvent } as CalendarEvent;
    return this.calendar.update(edited, edited.status !== before.status)
      .pipe(tap(() => { this.events = this.events.map(e => e.id === edited.id ? edited : e); }));
  }

  private saveNew(): Observable<void> {
    return this.calendar.create({
      id:          'ev-' + Date.now(),
      title:       this.newEvent.title!,
      type:        (this.newEvent.type as CalendarEvent['type']) ?? 'meeting',
      date:        new Date(this.newEvent.date!),
      startTime:   this.newEvent.startTime  ?? '09:00',
      endTime:     this.newEvent.endTime    ?? '10:00',
      assignedTo:  currentUserName(),
      description: this.newEvent.description,
      status:      this.newEvent.status ?? 'scheduled',
      location:    this.newEvent.location,
      allDay:      this.newEvent.allDay,
      attendees:   this.newEvent.attendees,
      teamsLink:   this.newEvent.teamsLink,
    }).pipe(map(saved => { this.events = [saved, ...this.events]; }));
  }

  saveEventAndNew(): void {
    this.saveEvent(() => this.openNewEvent());
  }

  saveEventFromDialog(): void {
    this.saveEvent();
  }

  deleteEvent(ev: CalendarEvent): void {
    if (!this.canChange(ev)) return;
    this.showDetailModal = false;
    this.calendar.remove(ev).subscribe(ok => {
      if (ok) { this.events = this.events.filter(e => e.id !== ev.id); }
      else { this.saveError = `"${ev.title}" could not be deleted on the server.`; }
    });
  }

  markComplete(ev: CalendarEvent): void {
    if (!this.canChange(ev)) return;
    this.showDetailModal = false;
    this.calendar.complete(ev).subscribe({
      next: () => {
        ev.status   = 'completed';
        this.events = [...this.events];
      },
      error: err => {
        this.saveError = `"${ev.title}" was not marked complete: ${extractApiErrorMessage(err, 'the server did not save it.')}`;
      },
    });
  }

  get upcomingEvents(): CalendarEvent[] {
    return this.filteredEvents
      .filter(e => new Date(e.date) >= this.today && e.status === 'scheduled')
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 5);
  }

  getEventTopPct(startTime: string): number {
    const [h, m] = startTime.split(':').map(Number);
    return ((h * 60 + m) / 1440) * 100;
  }

  getEventHeightPct(startTime: string, endTime: string): number {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    const duration = (eh * 60 + em) - (sh * 60 + sm);
    return Math.max((duration / 1440) * 100, 2);
  }

 get dateString(): string {
  if (!this.newEvent.date) return '';
  const d = new Date(this.newEvent.date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
  set dateString(val: string) {
    this.newEvent.date = val ? new Date(val) : undefined as any;
  }

  get todayEventCount(): number { return this.getEventsForDay(this.today).length; }
  get weekEventCount(): number {
  const start = new Date(this.today); start.setDate(start.getDate() - start.getDay());
  const end   = new Date(start); end.setDate(end.getDate() + 7);
  return this.filteredEvents.filter(e => new Date(e.date) >= start && new Date(e.date) < end).length;
}
trackByEventId(_index: number, ev: CalendarEvent): string { return ev.id; }

  // ── Teams and Outlook, for meetings ─────────────────────────────────────────

  /** Attendees typed that are not email addresses. */
  get invalidAttendees(): string[] { return invalidEmails(this.attendeesText); }

  /** What stops a meeting being saved: an attendee that is not an address, or a link that is not a Teams link. */
  get meetingFieldErrors(): string[] {
    if (this.newEvent.type !== 'meeting') { return []; }
    const errors: string[] = [];
    if (this.invalidAttendees.length) { errors.push(`Not an email address: ${this.invalidAttendees.join(', ')}`); }
    const link = (this.newEvent.teamsLink || '').trim();
    if (link && !isTeamsLink(link)) { errors.push('The Teams meeting link must be a teams.microsoft.com link.'); }
    return errors;
  }

  isTeamsLink(link: string | undefined): boolean { return isTeamsLink(link); }

  /**
   * The event as a meeting for Teams and Outlook: its date with its start and end times in local
   * time. An end at or before the start is read as half an hour after it. The form's attendees are
   * used while it is open, the saved ones otherwise.
   */
  meetingDetails(ev: Partial<CalendarEvent> | null): MeetingDetails | null {
    if (!ev?.title?.trim() || !ev.date) { return null; }
    const at = (time: string | undefined, fallback: string) => {
      const [h, m] = (time || fallback).split(':').map(Number);
      const d = new Date(ev.date!);
      d.setHours(h || 0, m || 0, 0, 0);
      return d;
    };
    const start = ev.allDay ? at('00:00', '00:00') : at(ev.startTime, '09:00');
    let end = ev.allDay ? start : at(ev.endTime, '10:00');
    if (!ev.allDay && end <= start) { end = new Date(start.getTime() + 30 * 60000); }
    const attendees = ev === this.newEvent ? cleanEmails(this.attendeesText) : (ev.attendees || []);
    return {
      subject: ev.title.trim(),
      start,
      end,
      allDay: !!ev.allDay,
      attendees,
      description: ev.description,
      location: ev.location,
      joinUrl: isTeamsLink(ev.teamsLink) ? ev.teamsLink!.trim() : undefined,
      uid: ev.id,
    };
  }

  /** Opens Teams' new meeting form filled in. Saving it there creates the join link. */
  createTeamsMeeting(ev: Partial<CalendarEvent> | null): void {
    const meeting = this.meetingDetails(ev);
    if (meeting) { this.openLink(teamsMeetingUrl(meeting)); }
  }

  joinTeamsMeeting(ev: Partial<CalendarEvent> | null): void {
    if (ev && isTeamsLink(ev.teamsLink)) { this.openLink(ev.teamsLink!.trim()); }
  }

  /** Downloads the meeting as an .ics file, which Outlook opens as a new calendar event. */
  exportToOutlook(ev: Partial<CalendarEvent> | null): void {
    const meeting = this.meetingDetails(ev);
    if (meeting) { this.saveFile(icsFileName(meeting.subject), buildIcsEvent(meeting), 'text/calendar;charset=utf-8'); }
  }

  /** Opens Outlook on the web's new event form filled in. */
  openInOutlookWeb(ev: Partial<CalendarEvent> | null): void {
    const meeting = this.meetingDetails(ev);
    if (meeting) { this.openLink(outlookWebEventUrl(meeting)); }
  }

  /** Opens Google Calendar's new event form filled in. */
  openInGoogleCalendar(ev: Partial<CalendarEvent> | null): void {
    const meeting = this.meetingDetails(ev);
    if (meeting) { this.openLink(googleCalendarEventUrl(meeting)); }
  }

  /** Separate so tests can see where a link or file goes. */
  openLink(url: string): void { openExternalLink(url); }
  saveFile(name: string, content: string, mimeType: string): void { downloadTextFile(name, content, mimeType); }
trackByCellDate(_index: number, cell: { date: Date }): number { return cell.date.getTime(); }
}