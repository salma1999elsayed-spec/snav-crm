import { TestBed } from '@angular/core/testing';

import { ActivityAccessService, isAdminRole } from './activity-access.service';
import { currentUserRoles } from './user-display.util';

describe('ActivityAccessService', () => {
  const ME = '00000000-0000-4000-8000-0000000000a1';
  const OTHER = '00000000-0000-4000-8000-0000000000b2';

  const serviceFor = (admin: boolean) => {
    const access = TestBed.inject(ActivityAccessService);
    access.isAdmin = admin;
    return access;
  };

  it('lets the assignee or whoever logged it change an activity, and no one else', () => {
    const access = serviceFor(false);
    expect(access.canManage({ assignedToId: ME, createdById: OTHER }, ME)).toBeTrue();
    expect(access.canManage({ assignedToId: OTHER, createdById: ME.toUpperCase() }, ME)).toBeTrue();
    expect(access.canManage({ assignedToId: OTHER, createdById: OTHER }, ME)).toBeFalse();
    expect(access.canManage({ assignedToId: OTHER }, '')).toBeFalse();
  });

  it('lets an administrator change anyone\'s activity', () => {
    expect(serviceFor(true).canManage({ assignedToId: OTHER, createdById: OTHER }, ME)).toBeTrue();
  });

  it('leaves an activity whose owners are unknown to the server', () => {
    expect(serviceFor(false).canManage({}, ME)).toBeTrue();
  });

  it('goes by the assignee when the server recorded no user as its creator ("0")', () => {
    const access = serviceFor(false);
    expect(access.canManage({ assignedToId: ME, createdById: '0' }, ME)).toBeTrue();
    expect(access.canManage({ assignedToId: OTHER, createdById: '0' }, ME)).toBeFalse();
  });

  it('treats the Admin and SystemAdmin roles as administrators, as the server does', () => {
    expect(isAdminRole(['Admin'])).toBeTrue();
    expect(isAdminRole(['Sales', 'SystemAdmin'])).toBeTrue();
    expect(isAdminRole(['System Admin'])).toBeTrue();
    expect(isAdminRole(['Sales', 'SalesAdminAssistant'])).toBeFalse();
    expect(isAdminRole([])).toBeFalse();
  });

  it('reads the roles from the token, as one role, a list, or comma separated text', () => {
    const token = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.y`;
    expect(currentUserRoles(token({ role: 'Admin' }))).toEqual(['Admin']);
    expect(currentUserRoles(token({ roles: ['Sales', 'SystemAdmin'] }))).toEqual(['Sales', 'SystemAdmin']);
    expect(currentUserRoles(token({ 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': 'Sales, Admin' }))).toEqual(['Sales', 'Admin']);
    expect(currentUserRoles(null)).toEqual([]);
  });
});
