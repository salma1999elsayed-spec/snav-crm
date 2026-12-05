import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, CanActivateFn, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { environment } from 'src/environments/environment';
import { adminGuard, authGuard, guestGuard, PORTAL_HOME, portalGuard, STAFF_HOME, staffGuard } from './auth.guard';
import { AuthSessionStore } from '../auth/auth-session.store';
import { PermissionService } from '../../pages/CRM/permission/permission.service';
import { staffToken } from '../auth/auth.testing';

describe('route guards', () => {
    let store: AuthSessionStore;
    const originalMode = environment.devAuthMode;
    const state = { url: '/crm/leads' } as RouterStateSnapshot;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        store = TestBed.inject(AuthSessionStore);
    });
    afterEach(() => {
        environment.devAuthMode = originalMode;
        store.clear();
    });

    const run = (guard: CanActivateFn): string | true => {
        const result = TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, state));
        if (result === true) { return true; }
        expect(result).toEqual(jasmine.any(UrlTree));
        return TestBed.inject(Router).serializeUrl(result as UrlTree);
    };
    const as = (claims: Record<string, unknown>) => store.set(staffToken(claims));
    const login = '/auth/login?returnUrl=%2Fcrm%2Fleads';

    it('signed out, real mode: every protected page goes to sign-in with a return URL', () => {
        environment.devAuthMode = 'real';
        for (const guard of [authGuard, staffGuard, adminGuard, portalGuard]) {
            expect(run(guard)).toBe(login);
        }
        expect(run(guestGuard)).toBeTrue();
    });

    it('signed out, backend-auto-sign-in mode: staff pages let through (the API signs the request in)', () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        expect(run(authGuard)).toBeTrue();
        expect(run(staffGuard)).toBeTrue();
        expect(run(adminGuard)).toBeTrue();
        expect(run(portalGuard)).toBe(login); // the auto sign-in user is staff
        expect(run(guestGuard)).toBeTrue();
    });

    it('staff: staff pages yes, the portal no, admin pages only with CRM.Admin', () => {
        as({ utype: 'InternalStaff', role: 'Sales' });
        expect(run(authGuard)).toBeTrue();
        expect(run(staffGuard)).toBeTrue();
        expect(run(adminGuard)).toBe(STAFF_HOME);
        expect(run(portalGuard)).toBe(STAFF_HOME);
        expect(run(guestGuard)).toBe(STAFF_HOME);

        as({ utype: 'InternalStaff', role: ['CRM.Admin'] });
        expect(run(adminGuard)).toBeTrue();
    });

    it('portal customers: the portal only', () => {
        as({ utype: 'PortalCustomer' });
        expect(run(authGuard)).toBeTrue();
        expect(run(portalGuard)).toBeTrue();
        expect(run(staffGuard)).toBe(PORTAL_HOME);
        expect(run(adminGuard)).toBe(PORTAL_HOME);
        expect(run(guestGuard)).toBe(PORTAL_HOME);
    });
});

describe('PermissionService (MyCRM session)', () => {
    let store: AuthSessionStore;
    let permissions: PermissionService;
    const originalMode = environment.devAuthMode;

    beforeEach(() => {
        store = TestBed.inject(AuthSessionStore);
        permissions = TestBed.inject(PermissionService);
    });
    afterEach(() => {
        environment.devAuthMode = originalMode;
        store.clear();
    });

    it('grants every CRM permission to staff and none to portal customers', async () => {
        store.set(staffToken({ utype: 'InternalStaff' }));
        expect(await permissions.hasPermission('CRM.Accounts.Update')).toBeTrue();
        store.set(staffToken({ utype: 'PortalCustomer' }));
        expect(await permissions.hasPermission('CRM.Accounts.Update')).toBeFalse();
    });

    it('signed out: granted only in backend-auto-sign-in mode', async () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        expect(await permissions.hasPermission('CRM.Leads.Delete')).toBeTrue();
        environment.devAuthMode = 'real';
        expect(await permissions.hasPermission('CRM.Leads.Delete')).toBeFalse();
    });
});
