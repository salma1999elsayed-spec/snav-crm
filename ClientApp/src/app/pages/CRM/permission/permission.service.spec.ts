import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { environment } from 'src/environments/environment';
import { PermissionService } from './permission.service';
import { AuthSessionStore } from '../../../core/auth/auth-session.store';
import { staffToken } from '../../../core/auth/auth.testing';
import { AuthError, AuthService, CurrentUser } from '../../../core/service/auth.service';

describe('PermissionService.isAdmin', () => {
    let permissions: PermissionService;
    let store: AuthSessionStore;
    let profile: jasmine.Spy;
    const originalMode = environment.devAuthMode;

    const me = (roles: string[], userType = 'InternalStaff') => ({ userId: 'dev', email: null, displayName: null, userType, roles,
        tenant: { id: 't', name: 'dev', slug: 'dev', status: 'Active' }, contactId: null } as CurrentUser);
    const admin = () => { let value: boolean | undefined; permissions.admin$().subscribe(v => value = v); return value; };

    beforeEach(() => {
        profile = jasmine.createSpy('profile');
        TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { profile } }] });
        permissions = TestBed.inject(PermissionService);
        store = TestBed.inject(AuthSessionStore);
    });
    afterEach(() => {
        environment.devAuthMode = originalMode;
        store.clear();
    });

    it('is true for signed-in staff with CRM.Admin', () => {
        store.set(staffToken({ role: 'CRM.Admin' }));
        expect(permissions.isAdmin()).toBeTrue();
        store.set(staffToken({ role: ['Sales', 'CRM.Admin'] }));
        expect(permissions.isAdmin()).toBeTrue();
        expect(admin()).toBeTrue();
        expect(profile).not.toHaveBeenCalled();
    });

    it('is false for staff without the role, portal users, and when signed out (auto sign-in too)', () => {
        store.set(staffToken());
        expect(permissions.isAdmin()).toBeFalse();
        store.set(staffToken({ role: 'CRM.Admin', utype: 'PortalCustomer' }));
        expect(permissions.isAdmin()).toBeFalse();
        store.clear();
        expect(permissions.isAdmin()).toBeFalse(); // the token-less sync check cannot know the dev user's roles
    });

    it('admin$: signed out with auto sign-in, follows the API\'s dev user (DevAuth__AutoSignInUser=admin)', () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        profile.and.returnValue(of(me(['CRM.Admin'])));
        expect(admin()).toBeTrue();
        profile.and.returnValue(of(me([])));
        expect(admin()).toBeFalse(); // manager / rep
        profile.and.returnValue(throwError(() => new AuthError(401, null, null, {}, null)));
        expect(admin()).toBeFalse();
    });

    it('admin$: signed out in real mode is false without asking the API', () => {
        environment.devAuthMode = 'real';
        expect(admin()).toBeFalse();
        expect(profile).not.toHaveBeenCalled();
    });
});
