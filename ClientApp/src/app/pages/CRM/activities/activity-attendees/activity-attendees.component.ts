import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { GUID_PATTERN } from '../../crm-payload.util';
import { ActivityAttendee, ActivityAttendeeService, AttendeeCandidate } from './activity-attendee.service';

/**
 * Who is invited to a meeting: leads and contacts, picked by name.
 *
 * With a server `activityId` the list is the server's (CRMActivityLeadAttendees /
 * CRMActivityContactAttendees) and every add or remove is saved straight away. Without one — a
 * meeting still being written — it edits `value` and leaves saving to the page.
 */
@Component({
  selector: 'crm-activity-attendees',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './activity-attendees.component.html',
  styleUrls: ['./activity-attendees.component.scss'],
})
export class ActivityAttendeesComponent implements OnInit, OnChanges {

  @Input() activityId: string | null = null;
  /** The people picked, when there is no server activity to save them on. */
  @Input() value: AttendeeCandidate[] = [];
  @Output() valueChange = new EventEmitter<AttendeeCandidate[]>();
  @Input() readonly = false;

  candidates: AttendeeCandidate[] = [];
  attendees: ActivityAttendee[] = [];
  /** False once the gateway has answered that it has no attendee routes: the panel says so. */
  serverAvailable = true;
  search = '';
  busy = false;
  error = '';

  constructor(private service: ActivityAttendeeService) { }

  get isServer(): boolean { return !!this.activityId && GUID_PATTERN.test(this.activityId); }

  ngOnInit(): void {
    this.service.candidates().subscribe(list => {
      this.candidates = list;
      this.nameAttendees();
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['activityId'] && this.isServer) { this.load(); }
  }

  /** People matching the search who are not invited yet. */
  get matches(): AttendeeCandidate[] {
    const term = this.search.trim().toLowerCase();
    if (!term) { return []; }
    const taken = new Set(this.isServer
      ? this.attendees.map(a => `${a.kind}:${a.personId}`)
      : this.value.map(v => `${v.kind}:${v.id}`));
    return this.candidates
      .filter(c => !taken.has(`${c.kind}:${c.id}`) && `${c.name} ${c.detail}`.toLowerCase().includes(term))
      .slice(0, 8);
  }

  /** The list shown: the server's attendees, or the people picked so far. */
  get rows(): { key: string; kind: string; name: string; detail: string }[] {
    return this.isServer
      ? this.attendees.map(a => ({ key: a.id, kind: a.kind, name: a.name, detail: a.detail }))
      : this.value.map(v => ({ key: `${v.kind}:${v.id}`, kind: v.kind, name: v.name, detail: v.detail }));
  }

  invite(candidate: AttendeeCandidate): void {
    this.search = '';
    this.error = '';
    if (!this.isServer) {
      this.value = [...this.value, candidate];
      this.valueChange.emit(this.value);
      return;
    }
    this.busy = true;
    this.service.add(this.activityId!, candidate).subscribe({
      next: attendee => { this.busy = false; this.attendees = [...this.attendees, attendee]; },
      error: (err: Error) => { this.busy = false; this.error = err.message; },
    });
  }

  remove(key: string): void {
    this.error = '';
    if (!this.isServer) {
      this.value = this.value.filter(v => `${v.kind}:${v.id}` !== key);
      this.valueChange.emit(this.value);
      return;
    }
    const attendee = this.attendees.find(a => a.id === key);
    if (!attendee) { return; }
    this.busy = true;
    this.service.remove(attendee).subscribe({
      next: () => { this.busy = false; this.attendees = this.attendees.filter(a => a.id !== key); },
      error: (err: Error) => { this.busy = false; this.error = err.message; },
    });
  }

  trackByKey(_: number, row: { key: string }): string { return row.key; }

  private load(): void {
    this.service.forActivity(this.activityId!).subscribe({
      next: list => {
        this.serverAvailable = list !== null;
        this.attendees = list ?? [];
        this.nameAttendees();
      },
      error: (err: Error) => { this.error = err.message; },
    });
  }

  /** The server names a lead attendee but not a contact one; the picker's list fills the gap. */
  private nameAttendees(): void {
    const byKey = new Map(this.candidates.map(c => [`${c.kind}:${c.id}`, c]));
    this.attendees = this.attendees.map(a => {
      const known = byKey.get(`${a.kind}:${a.personId}`);
      return known && (a.name === 'Contact' || a.name === 'Lead' || !a.detail)
        ? { ...a, name: known.name, detail: a.detail || known.detail }
        : a;
    });
  }
}
