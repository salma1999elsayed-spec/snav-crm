import { Injectable } from '@angular/core';

import { GUID_PATTERN } from '../crm-payload.util';
import { currentUserId, currentUserRoles } from './user-display.util';

/** Who an activity belongs to: the user it is assigned to, and the user who logged it (server user ids). */
export interface ActivityOwnership {
  assignedToId?: string | null;
  createdById?: string | null;
}

/** The roles that may change anyone's activities, as the server reads them (ActivityOwnership.cs). */
const ADMIN_ROLES = ['admin', 'systemadmin'];

/** Whether these roles include Admin or SystemAdmin ("System Admin" counts). */
export function isAdminRole(roles: readonly string[]): boolean {
  return roles.some(role => ADMIN_ROLES.includes(role.replace(/[\s_-]/g, '').toLowerCase()));
}

/**
 * Who may edit, complete or delete an activity (a task, call or meeting): the
 * user it is assigned to, the user who logged it, or an administrator (the Admin or SystemAdmin
 * role in the token). Everyone else sees the activity read-only.
 *
 * The server applies the same rule to every update and delete (ActivityOwnership.cs); this only
 * decides what the pages offer, so nobody is offered a change the server would refuse.
 */
@Injectable({ providedIn: 'root' })
export class ActivityAccessService {
  /** True when the signed-in user has the Admin or SystemAdmin role. */
  isAdmin = isAdminRole(currentUserRoles());

  /**
   * Whether the signed-in user may change this activity. One with no known owner (CreatedBy "0",
   * which the server writes when no user was signed in, or none at all) is left open, as the server
   * leaves it.
   */
  canManage(activity: ActivityOwnership | null | undefined, me: string = currentUserId()): boolean {
    if (this.isAdmin) { return true; }
    const owners = [activity?.assignedToId, activity?.createdById]
      .map(id => (id || '').trim().toLowerCase()).filter(id => GUID_PATTERN.test(id));
    if (!owners.length) { return true; }
    return !!me && owners.includes(me.trim().toLowerCase());
  }
}
