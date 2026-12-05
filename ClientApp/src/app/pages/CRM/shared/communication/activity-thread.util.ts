/**
 * Threads of a customer interaction, shared by every record page (lead, contact, account,
 * opportunity).
 *
 * A call, task, meeting or email can follow up on another one. The link is the page's own id for the
 * original (`parentId`) while the page shows it, and the original's server id on the server
 * (ParentTaskId), so every user sees the same thread. A row read back
 * from the server carries the server id of its original (`parentServerId`), which is matched
 * against the page's rows here.
 */

/** What the thread helpers need from a page's activity. */
export interface ThreadableActivity {
  id: string;
  type: string;
  subject: string;
  date: Date | string;
  status?: string;
  /** The id the server gave it, when it is not the row's own id. */
  serverId?: string | null;
  /** The page's id of the activity it follows up on. */
  parentId?: string | null;
  /** The server's id of the activity it follows up on, as the server returned it. */
  parentServerId?: string | null;
}

/** A follow-up joins the interaction on its own only when the last activity is this recent. */
export const THREAD_WINDOW_DAYS = 14;

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A row the page made from a server one: `srv-<kind>-<server id>`. */
const SERVER_ROW = /^srv-(?:[a-z]+-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const KIND_LABEL: Record<string, string> = { call: 'Call', task: 'Task', meeting: 'Meeting', event: 'Meeting', email: 'Email' };

/** The id this activity has on the server, or null for one the server has not given an id. */
export function serverIdOf(a: ThreadableActivity | null | undefined): string | null {
  if (!a) { return null; }
  if (a.serverId && GUID.test(a.serverId)) { return a.serverId; }
  if (GUID.test(a.id)) { return a.id; }
  return SERVER_ROW.exec(a.id)?.[1] ?? null;
}

/** The activity `a` follows up on, among `all`: by the page's id, or by the server's. */
export function findParent<T extends ThreadableActivity>(all: readonly T[], a: T): T | undefined {
  const byId = a.parentId ? all.find(p => p.id === a.parentId && p !== a) : undefined;
  if (byId) { return byId; }
  const server = a.parentServerId;
  return server ? all.find(p => p !== a && serverIdOf(p) === server) : undefined;
}

/** The server id to send for the original with page id `parentId`, when it has one. */
export function parentServerId(all: readonly ThreadableActivity[], parentId: string | null | undefined): string | undefined {
  if (!parentId) { return undefined; }
  return serverIdOf(all.find(a => a.id === parentId)) ?? undefined;
}

function time(a: ThreadableActivity): number {
  const t = new Date(a.date).getTime();
  return isNaN(t) ? 0 : t;
}

/**
 * The activity a new one most likely continues: the latest one that has taken place (or is due)
 * by now, if it is within THREAD_WINDOW_DAYS. Older than that, a new activity starts a new
 * interaction, so nothing is chosen; the person can still pick one.
 */
export function defaultFollowUpParent(all: readonly ThreadableActivity[], now: Date = new Date()): string | null {
  const limit = now.getTime() - THREAD_WINDOW_DAYS * 86400000;
  const latest = [...all]
    .filter(a => { const t = time(a); return t <= now.getTime() && t >= limit; })
    .sort((a, b) => time(b) - time(a))[0];
  return latest?.id ?? null;
}

export interface FollowUpOption {
  label: string;
  value: string | null;
  icon: string;
  detail: string;
}

const KIND_ICON: Record<string, string> = {
  call: 'pi pi-phone', task: 'pi pi-check-square', meeting: 'pi pi-calendar', event: 'pi pi-calendar', email: 'pi pi-envelope',
};

/** The "Follow-up of" choices: none, then the record's activities, newest first. */
export function followUpOptions(all: readonly ThreadableActivity[]): FollowUpOption[] {
  return [
    { label: 'None (new interaction)', value: null, icon: 'pi pi-plus-circle', detail: '' },
    ...[...all]
      .sort((a, b) => time(b) - time(a))
      .map(a => ({
        label: a.subject || KIND_LABEL[a.type] || 'Activity',
        value: a.id,
        icon: KIND_ICON[a.type] || 'pi pi-circle',
        detail: `${KIND_LABEL[a.type] || 'Activity'} · ${shortDate(a.date)}`,
      })),
  ];
}

/** "Mon, Oct 13, 2:39 PM": how the timeline writes a date. */
export function shortDate(value: Date | string | null | undefined): string {
  if (!value) { return ''; }
  const d = new Date(value);
  if (isNaN(d.getTime())) { return ''; }
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
  return `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/** What the server says about one of a record's activities, for threads. */
export interface ServerThreadInfo {
  /** The server id of the activity. */
  id: string;
  /** The server id of the one it follows up on. */
  parentId?: string | null;
  /** Who logged it and who it is assigned to, as names. */
  createdBy?: string;
  assignedTo?: string;
}

/**
 * Adds what the server knows to rows the page already shows: the original each one follows up
 * on, who logged it and who it is assigned to. A row the page linked itself keeps its own link.
 * Returns the same array when nothing changed.
 */
export function applyServerThreadInfo<T extends ThreadableActivity & { loggedBy?: string; assignedName?: string }>(
  activities: T[], items: readonly ServerThreadInfo[],
): T[] {
  if (!items.length) { return activities; }
  const byServerId = new Map(items.map(i => [i.id, i]));
  let changed = false;
  const next = activities.map(a => {
    const info = byServerId.get(serverIdOf(a) ?? '');
    if (!info) { return a; }
    const patch: Partial<T> = {};
    if (info.parentId && !a.parentId && a.parentServerId !== info.parentId) { (patch as any).parentServerId = info.parentId; }
    if (info.createdBy && !a.loggedBy) { (patch as any).loggedBy = info.createdBy; }
    if (info.assignedTo && !a.assignedName) { (patch as any).assignedName = info.assignedTo; }
    if (!Object.keys(patch).length) { return a; }
    changed = true;
    return { ...a, ...patch };
  });
  return changed ? next : activities;
}
