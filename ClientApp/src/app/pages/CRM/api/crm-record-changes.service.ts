import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { Observable, Subject, buffer, debounceTime, filter } from 'rxjs';

import { getTenant } from 'src/environments/environment';
import { CrmRecordEntity } from './crm-api.contract';

/** A lead, account, contact or opportunity the server changed. */
export interface CrmRecordChange {
  entity: CrmRecordEntity;
  /** The record's server id; '' when the change cannot name one (a create the server answered without it). */
  id: string;
  kind: 'create' | 'update' | 'delete';
  /** Made in another tab of this browser. */
  fromOtherTab?: boolean;
}

/**
 * Tells every page showing a lead, account, contact or opportunity that the server changed it, so
 * the same record reads the same everywhere: a phone edited on the Contacts list shows at once on
 * an open contact page, on its account's Contacts and on the deals it plays a role in, and in the
 * other tabs of this browser (BroadcastChannel). Each page reads the record again from the server
 * when told; nothing is copied between pages.
 *
 * CrmApiClient reports every create, update and delete the server accepted. Other users' changes
 * show when a page is opened again: the server pushes no record changes.
 */
@Injectable({ providedIn: 'root' })
export class CrmRecordChangesService implements OnDestroy {
  private readonly subject = new Subject<CrmRecordChange>();
  private readonly channel: BroadcastChannel | null;

  readonly changes$: Observable<CrmRecordChange> = this.subject.asObservable();

  constructor(private zone: NgZone) {
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`crm-record-changes.${getTenant()}`);
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent) => {
        const change = event.data as CrmRecordChange | null;
        if (!change?.entity) { return; }
        this.zone.run(() => this.subject.next({ ...change, fromOtherTab: true }));
      };
    }
  }

  /** The server accepted a change to this record. */
  notify(entity: CrmRecordEntity, id: string | null | undefined, kind: CrmRecordChange['kind']): void {
    const change: CrmRecordChange = { entity, id: id || '', kind };
    this.subject.next(change);
    try { this.channel?.postMessage(change); } catch { /* a closed channel: this tab still knows */ }
  }

  /**
   * The changes to the given entities, gathered while they come in quick succession (an account
   * moving its contacts, a bulk Change Owner), so a page reads once for a burst. Each emission is
   * the burst's changes.
   */
  watch(entities: readonly CrmRecordEntity[], quietMs = 300): Observable<CrmRecordChange[]> {
    const mine = this.changes$.pipe(filter(c => entities.includes(c.entity)));
    return mine.pipe(buffer(mine.pipe(debounceTime(quietMs))), filter(list => list.length > 0));
  }

  ngOnDestroy(): void { this.channel?.close(); }
}

/** Whether a burst of changes touches this record (a create or a change without an id may be any). */
export function touches(changes: CrmRecordChange[], entity: CrmRecordEntity, id: string | null | undefined): boolean {
  if (!id) { return false; }
  const wanted = id.toLowerCase();
  return changes.some(c => c.entity === entity && (c.id ? c.id.toLowerCase() === wanted : c.kind !== 'create'));
}
