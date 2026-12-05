import { CrmCase } from '../../cases/case-api.service';

/** The signed-in user, to tell "my" cases. */
export interface CaseViewer {
  id: string;
  name: string;
}

/**
 * A Cases list view: its name, what its records are, and how the header describes the filter. The server applies
 * each view's filter to the page it sends (ServiceComponent.serverQuery); `includes` says the same of one case.
 */
export interface CaseListView {
  name: string;
  filterLabel: string;
  includes: (c: CrmCase, me: CaseViewer) => boolean;
}

const isOpen = (c: CrmCase) => c.status !== 'Closed';
const hasStatus = (status: string) => (c: CrmCase) => c.status === status;

/** Owned by the signed-in user: the case's owner is their user id. */
export function isMyCase(c: CrmCase, me: CaseViewer): boolean {
  return !!c.ownerId && !!me.id && c.ownerId.toLowerCase() === me.id.toLowerCase();
}

export const CASE_LIST_VIEWS: CaseListView[] = [
  { name: 'All Open Cases', filterLabel: 'Status is not Closed', includes: isOpen },
  { name: 'All Cases', filterLabel: 'All cases', includes: () => true },
  { name: 'My Cases', filterLabel: 'Owned by me', includes: isMyCase },
  { name: 'My Open Cases', filterLabel: 'Owned by me, Status is not Closed', includes: (c, me) => isMyCase(c, me) && isOpen(c) },
  { name: 'New Cases', filterLabel: 'Status is New', includes: hasStatus('New') },
  { name: 'Working Cases', filterLabel: 'Status is Working', includes: hasStatus('Working') },
  { name: 'Escalated Cases', filterLabel: 'Status is Escalated', includes: hasStatus('Escalated') },
  { name: 'Closed Cases', filterLabel: 'Status is Closed', includes: hasStatus('Closed') },
  { name: 'Unassigned Cases', filterLabel: 'Owned by no one', includes: c => !c.ownerId },
  // The server filters by when it last changed the case (LastModified); a case it sends does not say.
  { name: 'Recently Updated Cases', filterLabel: 'Updated in the last 7 days', includes: () => true },
];

export function caseListView(name: string): CaseListView {
  return CASE_LIST_VIEWS.find(v => v.name === name) ?? CASE_LIST_VIEWS[0];
}
