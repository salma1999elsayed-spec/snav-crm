import { userDisplayName } from '../user-display.util';

/** What a timeline card needs to say who an activity is assigned to. */
export interface ActivityPeople {
  type: string;
  assignedToId?: string | null;
  assignedName?: string | null;
  createdById?: string | null;
  loggedBy?: string | null;
}

/**
 * "Assigned to" a task, a call or an event, "Sent by" an email. Named from the user id at render
 * time, so a card read before the users list came in shows the name once it has (a name read once
 * stayed "User 1a2b3c4d" after a refresh). A call or an event with no assignee of its own is its
 * creator's, as the server records it.
 */
export function activityByLine(a: ActivityPeople): { byLabel: string; byName: string } {
  const name = (id: string | null | undefined) => (id ? userDisplayName(id) : '');
  if (a.type === 'email') { return { byLabel: 'Sent by', byName: a.loggedBy || name(a.createdById) }; }
  if (a.type === 'task' || a.type === 'call' || a.type === 'meeting') {
    const byName = name(a.assignedToId) || a.assignedName || name(a.createdById) || a.loggedBy || '';
    return { byLabel: 'Assigned to', byName };
  }
  return { byLabel: 'Logged by', byName: a.loggedBy || name(a.createdById) };
}
