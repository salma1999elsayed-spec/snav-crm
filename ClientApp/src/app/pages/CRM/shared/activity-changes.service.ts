import { Injectable } from '@angular/core';
import { Observable, Subject, debounceTime } from 'rxjs';

/** What changed on a server activity (a task, call or meeting), by its server id. */
export interface ActivityChange {
  id: string;
  subject?: string;
  status?: string;
  /** ISO: a call's date and time, a task's due date. */
  date?: string;
}

/**
 * Tells the pages that show an activity that it was changed elsewhere, so a record's timeline
 * shows the new subject at once. A page opened afterwards reads the server, which already has it.
 */
@Injectable({ providedIn: 'root' })
export class ActivityChangesService {
  private readonly subject = new Subject<ActivityChange>();
  readonly changes$: Observable<ActivityChange> = this.subject.asObservable();
  /** The latest change of each activity this session, for a page that is opened after it. */
  private readonly latest = new Map<string, ActivityChange>();

  changed(change: ActivityChange): void {
    if (!change.id) { return; }
    this.latest.set(change.id, { ...this.latest.get(change.id), ...change });
    this.subject.next(change);
    this.saved.next();
  }

  private readonly saved = new Subject<void>();
  /**
   * A task, call, meeting or email reached the server, or one there was completed or edited, from
   * any page. An open record page reads its timeline again: the activity can belong to it too (a
   * contact's call is its account's, a lead's is what the lead became's). Bursts come as one.
   */
  readonly refresh$: Observable<void> = this.saved.pipe(debounceTime(400));

  /** Says that a server activity was added, completed or edited. */
  serverChanged(): void { this.saved.next(); }

  /** The latest change this session of an activity, if any. */
  latestOf(id: string | null | undefined): ActivityChange | undefined {
    return id ? this.latest.get(id) : undefined;
  }
}
