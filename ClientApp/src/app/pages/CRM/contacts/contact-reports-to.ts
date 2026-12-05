/** A contact a contact can report to, as the Reports To list shows it. */
export interface ReportsToOption {
  id: string;
  name: string;
  title: string;
}

/** The fields of a contact Reports To reads. */
export interface ReportsToCandidate {
  id?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  title?: string | null;
  accountId?: string | null;
  reportsToId?: string | null;
}

/**
 * The contacts `contactId` can report to (Reports To): those of its account (any, for a
 * contact without one), never itself nor anyone who reports to it, directly or further down, so
 * the hierarchy cannot loop. The server checks the same.
 */
export function reportsToChoices(contacts: ReportsToCandidate[], contactId: string, accountId: string | null): ReportsToOption[] {
  const below = reportsOf(contacts, contactId);
  return contacts
    .filter(c => !!c.id && c.id !== contactId && !below.has(c.id) && (!accountId || c.accountId === accountId))
    .map(c => ({
      id: c.id as string,
      name: (c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ')).trim() || 'Contact',
      title: c.title || '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Everyone who reports to `contactId`, at any depth. */
function reportsOf(contacts: ReportsToCandidate[], contactId: string): Set<string> {
  const below = new Set<string>();
  let frontier = [contactId];
  while (frontier.length) {
    const next = contacts.filter(c => c.id && c.reportsToId && frontier.includes(c.reportsToId) && !below.has(c.id)).map(c => c.id as string);
    next.forEach(id => below.add(id));
    frontier = next;
  }
  return below;
}
