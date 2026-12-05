import { caseDetailLink } from '../../cases/case-routes';
import { CrmDescriptionComponent } from '../description/crm-description.component';
import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivityChangesService } from '../activity-changes.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { TooltipModule } from 'primeng/tooltip';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SidebarModule } from 'primeng/sidebar';
import { DropdownModule } from 'primeng/dropdown';
import { CalendarModule } from 'primeng/calendar';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { Menu, MenuModule } from 'primeng/menu';
import { MultiSelectModule } from 'primeng/multiselect';
import { MessageService } from 'primeng/api';
import { CrmDeleteConfirmDialogComponent } from '../delete-confirm-dialog/crm-delete-confirm-dialog.component';
import { ActivityDeleteService } from '../activity-delete.service';
import { extractApiErrorMessage } from '../../accounts/accounts.service';

import { shortDate } from './activity-thread.util';
import { originHeading } from './activity-origin';
import { parseServerTimestamp } from '../../crm-payload.util';

export type CrmActivityKind = 'email' | 'call' | 'task' | 'event' | 'meeting';
export type CrmWhoType = 'Lead' | 'Contact';
export type CrmWhatType = 'Account' | 'Opportunity' | 'Case';

/** Normalized shape every record detail page maps its own activity model into. */
export interface CrmTimelineActivity {
  id: string;
  /** Where it was logged: "Converted Lead - Mona Adel", "Account", "Opportunity"... (activity-origin.ts). */
  origin?: string;
  kind: CrmActivityKind;
  title: string;
  date: Date | string;
  notes?: string;
  ownerAlias?: string;
  priority?: string;
  /** Only upcoming Tasks/Meetings show the quick-complete checkbox. */
  canComplete?: boolean;
  /** A task, call or meeting on the server the user may change (its assignee, who logged it, an admin). */
  canDelete?: boolean;
  /** The open item's status as the server has it (Open, In Progress, Not Started...), for its badge. */
  statusLabel?: string;
  routerLink?: any[] | null;
  routerState?: any;
  /** Outcome captured when the activity was marked complete (Call Result / Meeting Notes / ...). */
  outcome?: string;
  /** Name / WhoId — standard: the person this activity is with (a Lead or a Contact). */
  whoId?: string;
  whoName?: string;
  whoType?: CrmWhoType;
  /** Related To / WhatId — the business record this activity is about (Account, Opportunity, Case). */
  whatId?: string;
  whatName?: string;
  whatType?: CrmWhatType;
  /**
   * The activity this one follows up on: the id of another item on the same timeline. A
   * completed follow-up shows in its original's thread in Past Activity; an open one stays in
   * Upcoming & Overdue, "Related to" its original.
   */
  parentId?: string;
  /** The original's title, for when it is not on the timeline itself. */
  parentTitle?: string;
  /** Who, as the design reads it: "Logged by", "Assigned to", "With", "Sent by" or "From". */
  byLabel?: string;
  byName?: string;
}

/** Emitted when a checkbox/complete action is confirmed, carrying the captured outcome. */
export interface CrmActivityCompletion {
  activity: CrmTimelineActivity;
  outcome: string;
  notes: string;
}

/** Emitted when the user asks to create a follow-up from an existing activity. */
export interface CrmFollowUpRequest {
  kind: 'task' | 'event';
  subject: string;
  dueDate: Date;
  whoId?: string;
  whoName?: string;
  whatId?: string;
  whatName?: string;
  sourceActivity: CrmTimelineActivity;
}

interface ActivityMeta { icon: string; color: string; bg: string; label: string; }

const ACTIVITY_META: Record<CrmActivityKind, ActivityMeta> = {
  email:   { icon: 'pi pi-envelope',      color: 'var(--brand-secondary)', bg: 'var(--brand-secondary-tint)', label: 'Email' },
  call:    { icon: 'pi pi-phone',         color: '#0EA5E9', bg: 'var(--brand-primary-tint)', label: 'Call' },
  task:    { icon: 'pi pi-check-square',  color: 'var(--brand-warning)', bg: 'var(--brand-warning-tint)', label: 'Task' },
  event:   { icon: 'pi pi-calendar',      color: 'var(--brand-success)', bg: 'var(--brand-success-tint)', label: 'Event' },
  meeting: { icon: 'pi pi-calendar',      color: 'var(--brand-success)', bg: 'var(--brand-success-tint)', label: 'Meeting' },
};

const CALL_RESULT_OPTIONS = ['Interested', 'Left Voicemail', 'No Answer', 'Not Interested', 'Other'];

/** The "by" a kind of activity reads with when the page does not say. */
const DEFAULT_BY_LABEL: Record<CrmActivityKind, string> = {
  call: 'Logged by', task: 'Assigned to', meeting: 'With', event: 'With', email: 'Sent by',
};

export type UpcomingSort = 'due-asc' | 'due-desc';

/** The kinds the timeline filters by: an event and a meeting are the same kind here. */
export type TimelineTypeFilter = 'email' | 'call' | 'task' | 'event';
export type TimelineDateRange = 'all' | 'last7' | 'next7' | 'last30' | 'next30' | 'custom';

/** What the timeline shows: activity types (none = all), a date range, and text to find. */
export interface TimelineFilter {
  types: TimelineTypeFilter[];
  range: TimelineDateRange;
  from?: Date | null;
  to?: Date | null;
  search: string;
}

export const ALL_ACTIVITIES: TimelineFilter = { types: [], range: 'all', search: '' };

const DAY = 86400000;

/** The activities a filter keeps: of a chosen type, dated within the range, and mentioning the search text. */
export function filterTimeline(items: CrmTimelineActivity[], filter: TimelineFilter, now: Date = new Date()): CrmTimelineActivity[] {
  const types = new Set(filter.types);
  const [from, to] = rangeBounds(filter, now);
  const text = filter.search.trim().toLowerCase();
  return items.filter(a => {
    const kind: TimelineTypeFilter = a.kind === 'meeting' ? 'event' : a.kind;
    if (types.size && !types.has(kind)) { return false; }
    const time = new Date(a.date).getTime();
    if ((from !== null || to !== null) && isNaN(time)) { return false; }
    if (from !== null && time < from) { return false; }
    if (to !== null && time > to) { return false; }
    if (text) {
      const haystack = [a.title, a.notes, a.whoName, a.whatName, a.byName, a.ownerAlias].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(text)) { return false; }
    }
    return true;
  });
}

/** The range as [from, to] times; null for an open end. Whole days, so "last 7 days" includes all of today. */
function rangeBounds(filter: TimelineFilter, now: Date): [number | null, number | null] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + DAY - 1;
  switch (filter.range) {
    case 'last7': return [startOfToday - 6 * DAY, endOfToday];
    case 'last30': return [startOfToday - 29 * DAY, endOfToday];
    case 'next7': return [startOfToday, endOfToday + 7 * DAY];
    case 'next30': return [startOfToday, endOfToday + 30 * DAY];
    case 'custom': {
      const day = (v: Date | null | undefined) => v ? new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime() : null;
      const from = day(filter.from);
      const to = day(filter.to);
      return [from, to === null ? null : to + DAY - 1];
    }
    default: return [null, null];
  }
}
export type PastSort = 'recent' | 'oldest';

/** "Today, 6:22 PM" / "Yesterday, ..." / "Mon, ..." / "Mar 4, 2026, ..." — SLDS-style relative timestamp. */
export function relativeActivityDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (diffDays === 0) return `Today, ${time}`;
  if (diffDays === -1) return `Yesterday, ${time}`;
  if (diffDays === 1) return `Tomorrow, ${time}`;
  if (diffDays < 0 && diffDays > -7) return `${date.toLocaleDateString('en-US', { weekday: 'short' })}, ${time}`;
  if (diffDays > 0 && diffDays < 7) return `${date.toLocaleDateString('en-US', { weekday: 'short' })}, ${time}`;
  const year = date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined;
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year })}, ${time}`;
}

/** Adds `n` business days (skipping Sat/Sun) to `from` — used to default a follow-up's due date. */
export function addBusinessDays(from: Date, n: number): Date {
  const result = new Date(from);
  let added = 0;
  while (added < n) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) { added++; }
  }
  return result;
}

const timeOf = (a: CrmTimelineActivity) => { const t = new Date(a.date).getTime(); return isNaN(t) ? 0 : t; };

/**
 * Whether an item the page holds as open (Status != Completed) belongs in Upcoming & Overdue
 * : an open task or meeting does, overdue once its due date / start has passed. A call
 * whose time has come is a Logged Call, a completed historical event, so it is Past Activity and
 * never overdue; an email always is.
 */
export function staysUpcoming(activity: CrmTimelineActivity, now: number = Date.now()): boolean {
  if (activity.kind === 'email') { return false; }
  if (activity.kind === 'call') { return timeOf(activity) > now; }
  return true;
}

/**
 * Upcoming & Overdue in the standard order: the overdue ones first, then the upcoming ones; each by
 * due date, the earliest first (the most overdue on top), or the latest first when that sort is chosen.
 */
export function orderUpcoming(items: CrmTimelineActivity[], sort: UpcomingSort = 'due-asc', now: number = Date.now()): CrmTimelineActivity[] {
  const dir = sort === 'due-asc' ? 1 : -1;
  const byDue = (a: CrmTimelineActivity, b: CrmTimelineActivity) => (timeOf(a) - timeOf(b)) * dir;
  const overdue = items.filter(a => timeOf(a) < now).sort(byDue);
  const upcoming = items.filter(a => timeOf(a) >= now).sort(byDue);
  return [...overdue, ...upcoming];
}

/**
 * Shared Activity Timeline used by every record detail page (Leads, Contacts, Accounts,
 * Opportunities). Upcoming & Overdue lists what is still open, each "Related to" what it follows
 * up on; Past Activity groups each customer interaction into one thread: the activity that
 * started it, with every completed follow-up under it. Pairs with <crm-activity-toolbar>.
 */
@Component({
  selector: 'crm-activity-timeline',
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterModule, TooltipModule, ButtonModule, MenuModule,
    DialogModule, SidebarModule, DropdownModule, CalendarModule, InputTextareaModule, MultiSelectModule,
    CrmDeleteConfirmDialogComponent, CrmDescriptionComponent,
  ],
  templateUrl: './crm-activity-timeline.component.html',
  styleUrls: ['./crm-activity-timeline.component.scss'],
})
export class CrmActivityTimelineComponent implements OnChanges {
  /** "Origin" over a converted lead's history, "Source" over one rolled up from a contact or opportunity. */
  readonly originHeading = originHeading;
  @Input() upcoming: CrmTimelineActivity[] = [];
  @Input() past: CrmTimelineActivity[] = [];
  @Input() showFilterBar = true;
  /** A record no activity may be added to or changed on (a converted lead): view only. */
  @Input() readOnly = false;
  @Input() emptyUpcomingHint = 'Get started by sending an email, scheduling a task, and more.';
  @Input() emptyPastHint = 'Past meetings, calls, emails, and completed tasks show up here.';
  /** The activities are being read from the server. */
  @Input() loading = false;
  /** Why the activities could not be read from the server; Try again asks for them again (retry). */
  @Input() error = '';

  /** An activity's outcome was captured and it should move from Upcoming to Past. */
  @Output() completeTask = new EventEmitter<CrmActivityCompletion>();
  /** A follow-up Task/Event was requested, from a row's menu, the drawer, or right after completing one. */
  @Output() createFollowUp = new EventEmitter<CrmFollowUpRequest>();
  @Output() refresh = new EventEmitter<void>();
  /** Try again, after the activities could not be read. */
  @Output() retry = new EventEmitter<void>();

  @ViewChild('rowMenu') rowMenu?: Menu;

  readonly callResultOptions = CALL_RESULT_OPTIONS;
  readonly upcomingSortOptions = [
    { label: 'Due Date (Earliest)', value: 'due-asc' as UpcomingSort },
    { label: 'Due Date (Latest)', value: 'due-desc' as UpcomingSort },
  ];
  readonly pastSortOptions = [
    { label: 'Most Recent', value: 'recent' as PastSort },
    { label: 'Oldest', value: 'oldest' as PastSort },
  ];
  upcomingSort: UpcomingSort = 'due-asc';
  pastSort: PastSort = 'recent';

  // ── Filters: the same on every record page ─────────────────────────
  readonly typeOptions = [
    { label: 'Emails', value: 'email' as TimelineTypeFilter },
    { label: 'Calls', value: 'call' as TimelineTypeFilter },
    { label: 'Tasks', value: 'task' as TimelineTypeFilter },
    { label: 'Events', value: 'event' as TimelineTypeFilter },
  ];
  readonly rangeOptions = [
    { label: 'All time', value: 'all' as TimelineDateRange },
    { label: 'Last 7 days', value: 'last7' as TimelineDateRange },
    { label: 'Next 7 days', value: 'next7' as TimelineDateRange },
    { label: 'Last 30 days', value: 'last30' as TimelineDateRange },
    { label: 'Next 30 days', value: 'next30' as TimelineDateRange },
    { label: 'Custom range', value: 'custom' as TimelineDateRange },
  ];
  filter: TimelineFilter = { ...ALL_ACTIVITIES };
  /** How many activities the filters hide, for "Showing x of y". */
  hiddenCount = 0;

  get filtered(): boolean {
    return !!this.filter.types.length || this.filter.range !== 'all' || !!this.filter.search.trim();
  }

  /** "Filters: Last 7 days • Calls, Tasks • "proposal"" up. */
  get filterSummary(): string {
    const range = this.rangeOptions.find(o => o.value === this.filter.range)?.label ?? 'All time';
    const types = this.filter.types.length
      ? this.typeOptions.filter(o => this.filter.types.includes(o.value)).map(o => o.label).join(', ')
      : 'All types';
    const search = this.filter.search.trim() ? ` • "${this.filter.search.trim()}"` : '';
    return `Filters: ${range} • ${types}${search}`;
  }

  clearFilters(): void {
    this.filter = { ...ALL_ACTIVITIES };
    this.rebuild();
  }

  expandUpcoming = true;
  expandPast = true;

  /** What the template draws, rebuilt when the lists or the sort change. */
  upcomingRows: CrmTimelineActivity[] = [];
  /** Items in Past Activity, those moved from the page's open list included. */
  pastCount = 0;
  pastThreads: ActivityThread[] = [];
  /** Every item on the timeline by id, for "Related to". */
  private byId = new Map<string, CrmTimelineActivity>();

  // ── Row menu ───────────────────────────────────────────────────────
  rowMenuItems: MenuItem[] = [];

  // ── Detail drawer ──────────────────────────────────────────────────
  detailOpen = false;
  selectedActivity: CrmTimelineActivity | null = null;

  // ── Completion / outcome capture ─────────────────────────────────────
  outcomeOpen = false;
  outcomeTarget: CrmTimelineActivity | null = null;
  outcomeForm = { result: '', notes: '', addFollowUp: false, followUpDueDate: new Date() };

  private readonly activityChanges = inject(ActivityChangesService);

  constructor(private router: Router) {
    // An activity edited on its own page shows its new subject here at once.
    this.activityChanges.changes$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.rebuild());
  }

  ngOnChanges(): void { this.rebuild(); }

  /** Rebuilds the rows; also called when a sort changes. */
  rebuild(): void {
    const now = Date.now();
    // A page's open items that already took place (a logged call, a meeting that was held) are
    // past activity: only open tasks can be overdue.
    const kept = (a: CrmTimelineActivity) => !this.deletedIds.has(a.id);
    const allUpcoming = this.upcoming.filter(a => kept(a) && staysUpcoming(a, now)).map(a => this.withLatestChange(a));
    const allPast = [...this.past, ...this.upcoming.filter(a => !staysUpcoming(a, now))].filter(kept).map(a => this.withLatestChange(a));
    const upcoming = filterTimeline(allUpcoming, this.filter, new Date(now));
    const past = filterTimeline(allPast, this.filter, new Date(now));
    this.hiddenCount = allUpcoming.length + allPast.length - upcoming.length - past.length;
    this.pastCount = past.length;
    this.byId = new Map([...upcoming, ...past].map(a => [a.id, a]));
    this.upcomingRows = orderUpcoming(upcoming, this.upcomingSort, now);
    this.pastThreads = sortThreads(threadActivities(past), this.pastSort);
  }

  /** The activity with the subject it was last given on its own page this session, if any. */
  private withLatestChange(activity: CrmTimelineActivity): CrmTimelineActivity {
    const change = this.activityChanges.latestOf(serverIdOf(activity));
    return change?.subject && change.subject !== activity.title ? { ...activity, title: change.subject } : activity;
  }

  trackById(_index: number, item: CrmTimelineActivity): string { return item.id; }
  trackThread(_index: number, thread: ActivityThread): string { return thread.root.id; }

  // ── Threads ────────────────────────────────────────────────────────
  /** Threads the user folded; open by default. */
  private folded = new Set<string>();
  isFolded(id: string): boolean { return this.folded.has(id); }
  toggleThread(id: string, event?: Event): void {
    event?.stopPropagation();
    if (this.folded.has(id)) { this.folded.delete(id); } else { this.folded.add(id); }
  }

  /** The activity this one follows up on, when it is on the timeline. */
  parentOf(activity: CrmTimelineActivity): CrmTimelineActivity | undefined {
    return activity.parentId ? this.byId.get(activity.parentId) : undefined;
  }
  /** "Related to" for an open follow-up: its original's title. */
  relatedTitle(activity: CrmTimelineActivity): string {
    return this.parentOf(activity)?.title || activity.parentTitle || '';
  }
  relatedKind(activity: CrmTimelineActivity): CrmActivityKind {
    return this.parentOf(activity)?.kind ?? 'task';
  }
  openRelated(activity: CrmTimelineActivity, event: Event): void {
    event.stopPropagation();
    const parent = this.parentOf(activity);
    if (parent) { this.openDetail(parent); }
  }

  byLabelFor(activity: CrmTimelineActivity): string {
    return activity.byLabel || DEFAULT_BY_LABEL[activity.kind] || 'By';
  }
  byNameFor(activity: CrmTimelineActivity): string {
    return activity.byName || activity.ownerAlias || '';
  }

  // ── Row menu ───────────────────────────────────────────────────────
  openRowMenu(event: Event, activity: CrmTimelineActivity, past: boolean): void {
    event.stopPropagation();
    this.rowMenuItems = [
      { label: 'View Details', icon: 'pi pi-eye', command: () => this.openDetail(activity) },
      ...(!past && activity.canComplete && !this.readOnly
        ? [{ label: 'Mark Complete', icon: 'pi pi-check', command: () => this.startComplete(activity) }] : []),
      ...(this.readOnly ? [] : [
        { separator: true },
        { label: 'Create Follow-up Task', icon: 'pi pi-check-square', command: () => this.requestFollowUp('task', activity) },
        { label: 'Create Follow-up Meeting', icon: 'pi pi-calendar-plus', command: () => this.requestFollowUp('event', activity) },
      ]),
      ...(this.hasFullRecord(activity)
        ? [{ separator: true }, { label: 'Open Full Record', icon: 'pi pi-external-link', command: () => this.navigateToActivityDetail(activity) }]
        : []),
      ...(this.canDelete(activity)
        ? [{ separator: true }, { label: 'Delete', icon: 'pi pi-trash', styleClass: 'cat-menu-danger', command: () => this.askDelete(activity) }]
        : []),
    ];
    this.rowMenu?.toggle(event);
  }

  // ── Detail drawer ──────────────────────────────────────────────────
  openDetail(activity: CrmTimelineActivity): void {
    this.selectedActivity = activity;
    this.detailOpen = true;
  }

  closeDetail(): void {
    this.detailOpen = false;
    this.selectedActivity = null;
  }

  // ── Delete ─────────────────────────────────────────────────────────
  private readonly activityDelete = inject(ActivityDeleteService);
  private readonly messages = inject(MessageService, { optional: true });
  /** Deleted here: hidden at once, before the page has read its timeline again. */
  private readonly deletedIds = new Set<string>();
  deleteTarget: CrmTimelineActivity | null = null;
  deleteOpen = false;
  deleting = false;

  /** A task, call or meeting the server has, which the user may change, on a record not read-only. */
  canDelete(activity: CrmTimelineActivity | null | undefined): boolean {
    return !!activity?.canDelete && !this.readOnly && !!serverIdOf(activity) && activity.kind !== 'email';
  }

  askDelete(activity: CrmTimelineActivity): void {
    this.deleteTarget = activity;
    this.deleteOpen = true;
  }

  /** "Activity" in the question. */
  deleteQuestion(): string {
    const title = this.deleteTarget?.title?.trim();
    return title ? `this Activity (${title})` : 'this Activity';
  }

  confirmDelete(): void {
    const target = this.deleteTarget;
    const id = target ? serverIdOf(target) : null;
    if (!target || !id || this.deleting) { return; }
    this.deleting = true;
    this.activityDelete.delete(target.kind, id).subscribe({
      next: () => {
        this.deleting = false;
        this.deleteOpen = false;
        this.deleteTarget = null;
        this.deletedIds.add(target.id);
        if (this.selectedActivity?.id === target.id) { this.closeDetail(); }
        this.rebuild();
        this.refresh.emit();
        this.messages?.add({ severity: 'success', summary: 'Deleted', detail: `"${target.title}" was deleted.`, life: 3000 });
      },
      error: (error: unknown) => {
        this.deleting = false;
        this.messages?.add({ severity: 'error', summary: 'Could not delete', detail: extractApiErrorMessage(error, 'The activity was not deleted.') });
      },
    });
  }

  /**
   * Optional escape hatch to the full Activity/Task record page instead of the drawer — Tasks go
   * to the dedicated Task detail page, everything else to the Activity Detail
   * page, both existing routes under /crm/activities. An explicit `routerLink` on the item wins
   * when set.
   */
  navigateToActivityDetail(activity: CrmTimelineActivity): void {
    if (!activity?.id) { return; }
    if (activity.routerLink) {
      this.router.navigate(activity.routerLink, activity.routerState ? { state: activity.routerState } : undefined);
      return;
    }
    if (!this.hasFullRecord(activity)) { return; }
    // Calls are tasks on the server too, so they open on the task page.
    const segment = activity.kind === 'task' || activity.kind === 'call' ? 'tasks' : 'detail';
    this.router.navigate(['/crm/activities', segment, activity.id]);
  }

  /** Whether there is a server record to open: an explicit link, or an id the server gave. */
  hasFullRecord(activity: CrmTimelineActivity | null | undefined): boolean {
    if (!activity) { return false; }
    if (activity.routerLink !== undefined) { return !!activity.routerLink; }
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activity.id || '');
  }

  // ── Overdue flagging: Open/Upcoming items whose due date has passed ──────────────────────
  /** An open item's badge: its status, "Open" when none is known. */
  statusBadge(activity: CrmTimelineActivity): string {
    const status = (activity.statusLabel || '').trim();
    return status && !/^(not started|upcoming)$/i.test(status) ? status : 'Open';
  }

  isOverdue(activity: CrmTimelineActivity, past: boolean): boolean {
    if (past) { return false; }
    const d = parseServerTimestamp(activity.date);
    return !!d && d.getTime() < Date.now();
  }

  // ── Completion workflow: checkbox opens an outcome dialog before the item moves to Past ──
  startComplete(activity: CrmTimelineActivity): void {
    this.outcomeTarget = activity;
    this.outcomeForm = {
      result: '',
      notes: '',
      addFollowUp: false,
      followUpDueDate: addBusinessDays(new Date(), 3),
    };
    this.outcomeOpen = true;
  }

  cancelOutcome(): void {
    this.outcomeOpen = false;
    this.outcomeTarget = null;
  }

  confirmOutcome(): void {
    const activity = this.outcomeTarget;
    if (!activity) { return; }
    const outcome = this.showCallResult(activity.kind) ? this.outcomeForm.result : '';
    const notes = this.outcomeForm.notes.trim();

    this.completeTask.emit({ activity, outcome, notes });

    if (this.outcomeForm.addFollowUp) {
      this.emitFollowUp('task', activity, this.outcomeForm.followUpDueDate);
    }

    this.outcomeOpen = false;
    this.outcomeTarget = null;
    if (this.selectedActivity?.id === activity.id) { this.closeDetail(); }
  }

  // ── Follow-up creation — from a row's menu, the detail drawer, or right after completion ──
  requestFollowUp(kind: 'task' | 'event', activity: CrmTimelineActivity): void {
    this.emitFollowUp(kind, activity, addBusinessDays(new Date(), 3));
  }

  private emitFollowUp(kind: 'task' | 'event', activity: CrmTimelineActivity, dueDate: Date): void {
    this.createFollowUp.emit({
      kind,
      subject: `Follow-up: ${activity.title}`,
      dueDate,
      whoId: activity.whoId,
      whoName: activity.whoName,
      whatId: activity.whatId,
      whatName: activity.whatName,
      sourceActivity: activity,
    });
  }

  // ── WhoId / WhatId links ──────────────────────────────────────────
  whoLink(activity: CrmTimelineActivity): any[] | null {
    if (!activity.whoId || !activity.whoType) { return null; }
    return activity.whoType === 'Lead'
      ? ['/crm/leads/detail', activity.whoId]
      : ['/crm/leads/contact-detail', activity.whoId];
  }

  whatLink(activity: CrmTimelineActivity): any[] | null {
    if (!activity.whatId || !activity.whatType) { return null; }
    switch (activity.whatType) {
      case 'Account': return ['/crm/leads/account-detail', activity.whatId];
      case 'Opportunity': return ['/crm/leads/opportunity-detail', activity.whatId];
      case 'Case': return caseDetailLink(activity.whatId);
      default: return null;
    }
  }

  showCallResult(kind: CrmActivityKind): boolean { return kind === 'call'; }
  outcomeFieldLabel(kind: CrmActivityKind): string {
    if (kind === 'call') return 'Call Result';
    if (kind === 'meeting' || kind === 'event') return 'Meeting Notes';
    return 'Completion Notes';
  }

  /** Collapse All folds both sections; Expand All opens them and every thread. */
  get allCollapsed(): boolean { return !this.expandUpcoming && !this.expandPast; }
  toggleAll(): void {
    const expand = this.allCollapsed;
    this.expandUpcoming = expand;
    this.expandPast = expand;
    if (expand) { this.folded.clear(); }
  }

  /** The notes in pieces, each web address a link (a meeting's link opens from the timeline). */
  noteParts(text: string | null | undefined): { text: string; href?: string }[] {
    const parts: { text: string; href?: string }[] = [];
    const value = text || '';
    let last = 0;
    for (const m of value.matchAll(/https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g)) {
      if (m.index! > last) { parts.push({ text: value.slice(last, m.index) }); }
      parts.push({ text: m[0], href: m[0] });
      last = m.index! + m[0].length;
    }
    if (last < value.length) { parts.push({ text: value.slice(last) }); }
    return parts;
  }

  iconFor(kind: CrmActivityKind): string { return ACTIVITY_META[kind]?.icon || 'pi pi-circle'; }
  colorFor(kind: CrmActivityKind): string { return ACTIVITY_META[kind]?.color || 'var(--brand-text-secondary)'; }
  bgFor(kind: CrmActivityKind): string { return ACTIVITY_META[kind]?.bg || 'var(--brand-surface-subtle)'; }
  labelFor(kind: CrmActivityKind): string { return ACTIVITY_META[kind]?.label || kind; }

  relativeDate(value: Date | string): string { return relativeActivityDate(value); }
  /** "Mon, Oct 13, 2:39 PM", as the design writes dates. */
  fullDate(value: Date | string): string { return shortDate(value); }
}

/** An interaction: the activity that started it and its completed follow-ups, oldest first. */
export interface ActivityThread {
  root: CrmTimelineActivity;
  replies: CrmTimelineActivity[];
  /** When the interaction last moved: its latest activity. */
  latest: number;
}

/**
 * Groups activities into interactions. Each follow-up goes under the first activity of its
 * chain (a meeting that follows up on a task that followed up on a call is in the call's
 * thread), not only under its direct original. A follow-up whose original is not in the list
 * starts a thread of its own. A link that loops is cut where it closes.
 */
export function threadActivities(items: CrmTimelineActivity[]): ActivityThread[] {
  const byId = new Map(items.map(a => [a.id, a]));
  const rootOf = (a: CrmTimelineActivity): CrmTimelineActivity => {
    const chain = [a];
    let current = a;
    while (current.parentId && byId.has(current.parentId)) {
      const next = byId.get(current.parentId)!;
      const at = chain.indexOf(next);
      if (at >= 0) {
        // A loop: its earliest activity starts the thread, the same one whichever member it is
        // reached from, so nothing shows twice.
        return chain.slice(at).reduce((x, y) =>
          timeOf(y) < timeOf(x) || (timeOf(y) === timeOf(x) && y.id < x.id) ? y : x);
      }
      chain.push(next);
      current = next;
    }
    return current;
  };
  const threads = new Map<string, ActivityThread>();
  items.forEach(a => {
    const root = rootOf(a);
    const thread = threads.get(root.id) ?? { root, replies: [], latest: timeOf(root) };
    if (root !== a) { thread.replies.push(a); }
    thread.latest = Math.max(thread.latest, timeOf(a));
    threads.set(root.id, thread);
  });
  // In the order the roots came in; the replies oldest first, the way the interaction went.
  return items
    .filter(a => threads.get(a.id)?.root === a)
    .map(a => {
      const thread = threads.get(a.id)!;
      return { ...thread, replies: [...thread.replies].sort((x, y) => timeOf(x) - timeOf(y)) };
    });
}

/** Most Recent puts the interaction that moved last first; Oldest, the one that started first. */
export function sortThreads(threads: ActivityThread[], sort: PastSort): ActivityThread[] {
  return [...threads].sort((a, b) => sort === 'recent' ? b.latest - a.latest : timeOf(a.root) - timeOf(b.root));
}

/** The server id of a timeline row: the record its full page opens, or its own id when that is one. */
function serverIdOf(activity: CrmTimelineActivity): string | null {
  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const last = activity.routerLink?.[activity.routerLink.length - 1];
  if (typeof last === 'string' && GUID.test(last)) { return last; }
  return GUID.test(activity.id || '') ? activity.id : null;
}

/**
 * The full record of an activity the server holds, the same on every record page: a task or a
 * call opens on the task page, a meeting on the activity page. An email has no page of its own,
 * and one without a server id has nothing to open.
 */
export function fullRecordLink(kind: string, serverId: string | null | undefined): any[] | null {
  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!serverId || !GUID.test(serverId)) { return null; }
  if (kind === 'task' || kind === 'call') { return ['/crm/activities', 'tasks', serverId]; }
  if (kind === 'meeting' || kind === 'event') { return ['/crm/activities', 'detail', serverId]; }
  return null;
}
