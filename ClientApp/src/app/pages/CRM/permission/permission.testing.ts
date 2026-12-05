import { Provider } from '@angular/core';
import { of } from 'rxjs';
import { PermissionService } from './permission.service';

/**
 * Tests: a PermissionService that grants every permission. Admin is a role of its own, not a permission: isAdmin()
 * is false unless `admin` is set.
 */
export function provideAllPermissions(admin = false): Provider {
  return {
    provide: PermissionService,
    useValue: { hasPermission: () => Promise.resolve(true), isGranted: () => true, isAdmin: () => admin, admin$: () => of(admin) },
  };
}
