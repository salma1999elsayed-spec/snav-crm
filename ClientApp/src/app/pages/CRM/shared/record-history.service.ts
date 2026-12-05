import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, defer, map } from 'rxjs';

import { unwrapEnvelope } from '../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../crm-payload.util';
import { toPipelineStage } from '../opportunities/opportunity-stage.util';
import { userDisplayName } from './user-display.util';
import { postGetAll } from '../api/crm-get-all';

export type HistoryEntity = 'Opportunity' | 'Account';

/** One change the server recorded: an opportunity's stage, an account's type, lifecycle status or active state. */
export interface ServerHistoryRow {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  /** The user's display name. */
  changedBy: string;
  changedAt: Date;
}

/** An opportunity's move from one stage to the next, from the server's history. */
export interface StageHistoryEntry {
  id: string;
  opportunityId: string;
  fromStage: string | null;
  toStage: string;
  changedBy: string;
  changedDate: Date;
  daysInPreviousStage: number | null;
}

/** A field change on an account, from the server's history. */
export interface AccountHistoryEntry {
  id: string;
  accountId: string;
  /** ISO timestamp. */
  date: string;
  action: string;
  detail?: string;
  field?: string;
  oldValue?: string | null;
  newValue?: string | null;
  changedBy?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The change history the server keeps for opportunities and accounts (RecordHistories/GetAll by entity name and
 * record id), read when a card or tab shows it. Nothing is recorded on this device.
 */
@Injectable({ providedIn: 'root' })
export class RecordHistoryService {

  constructor(private http: HttpClient) { }

  /** A record's history, newest first. Fails with the server's answer; a record the server does not hold is refused. */
  forRecord(entityName: HistoryEntity, recordId: string): Observable<ServerHistoryRow[]> {
    return defer(() => {
      if (!GUID_PATTERN.test(recordId || '')) { throw new Error('This record is not on the server.'); }
      return postGetAll(this.http, 'RecordHistories', { entityName, recordId });
    }).pipe(map(body => historyFromRows(unwrapEnvelope<any>(body)?.items)));
  }
}

/**
 * History rows as the server sends them, newest first: from RecordHistories, or with the record
 * itself (an account's GET carries its history too).
 */
export function historyFromRows(rows: unknown): ServerHistoryRow[] {
  return (Array.isArray(rows) ? rows : [])
    .map((r: any): ServerHistoryRow => ({
      id: r?.id ?? '',
      field: r?.field ?? '',
      oldValue: r?.oldValue ?? null,
      newValue: r?.newValue ?? null,
      changedBy: userDisplayName(r?.changedBy),
      changedAt: new Date(serverTimestamp(r?.changedAt) ?? Date.now()),
    }))
    .sort((a: ServerHistoryRow, b: ServerHistoryRow) => b.changedAt.getTime() - a.changedAt.getTime());
}

/** Two server sources of the same history, each row once. */
export function unionHistory(a: ServerHistoryRow[], b: ServerHistoryRow[]): ServerHistoryRow[] {
  const byId = new Map<string, ServerHistoryRow>();
  [...a, ...b].forEach(r => byId.set(r.id || `${r.field}|${r.changedAt.getTime()}`, r));
  return [...byId.values()].sort((x, y) => y.changedAt.getTime() - x.changedAt.getTime());
}

/**
 * An opportunity's stage history from the server's rows, with the days spent in each previous stage. Newest first.
 * The server records the tenant's stage names; shown as the stage path names them.
 */
export function stageHistoryFromServer(opportunityId: string, server: ServerHistoryRow[]): StageHistoryEntry[] {
  const stages = server.filter(r => r.field === 'Stage' && r.newValue)
    .sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
  return stages.map((r, i): StageHistoryEntry => ({
    id: `srv-${r.id}`,
    opportunityId,
    fromStage: toPipelineStage(r.oldValue) || null,
    toStage: toPipelineStage(r.newValue),
    changedBy: r.changedBy || 'Unknown user',
    changedDate: r.changedAt,
    daysInPreviousStage: i > 0 ? Math.floor((r.changedAt.getTime() - stages[i - 1].changedAt.getTime()) / DAY_MS) : null,
  })).reverse();
}

/** An account's history from the server's field changes. Newest first. */
export function accountHistoryFromServer(accountId: string, server: ServerHistoryRow[]): AccountHistoryEntry[] {
  return server.map((r): AccountHistoryEntry => ({
    id: `srv-${r.id}`,
    accountId,
    date: r.changedAt.toISOString(),
    action: `${r.field} changed`,
    detail: `${r.oldValue ?? '—'} → ${r.newValue ?? '—'}${r.changedBy ? ` · by ${r.changedBy}` : ''}`,
    field: r.field,
    oldValue: r.oldValue,
    newValue: r.newValue,
    changedBy: r.changedBy,
  })).sort((a, b) => b.date.localeCompare(a.date));
}
