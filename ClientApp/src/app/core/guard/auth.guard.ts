import { inject } from '@angular/core';
import { CanActivateFn, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { ADMIN_ROLE, AuthSession, AuthSessionStore } from '../auth/auth-session.store';
import { authMode } from '../interceptor/auth.utils';
import { LOGIN_URL } from '../interceptor/auth.interceptor';

/** Where staff land. */
export const STAFF_HOME = '/crm';

/** Where portal customers land (pages/portal). */
export const PORTAL_HOME = '/portal';

/** The page a signed-in user of this type belongs on. */
export function homeFor(session: AuthSession): string {
    return session.userType === 'PortalCustomer' ? PORTAL_HOME : STAFF_HOME;
}

// The guards read the session AuthService restored before the first navigation (APP_INITIALIZER), so they decide
// at once. In backend-auto-sign-in mode a signed-out visitor counts as the API's dev user (staff): let through.

function toLogin(router: Router, state: RouterStateSnapshot): UrlTree {
    return router.createUrlTree([LOGIN_URL], { queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : {} });
}

function autoSignIn(): boolean {
    return authMode() === 'backend-auto-sign-in';
}

/** Signed in (any user type). */
export const authGuard: CanActivateFn = (_route, state) => {
    const session = inject(AuthSessionStore).session;
    return session || autoSignIn() ? true : toLogin(inject(Router), state);
};

/** Signed-in staff (InternalStaff); a portal customer is sent to the portal. */
export const staffGuard: CanActivateFn = (_route, state) => {
    const router = inject(Router);
    const session = inject(AuthSessionStore).session;
    if (!session) {
        return autoSignIn() ? true : toLogin(router, state);
    }
    return session.userType === 'InternalStaff' ? true : router.parseUrl(homeFor(session));
};

/** Signed-in staff with the CRM.Admin role; other staff go to the staff home. */
export const adminGuard: CanActivateFn = (_route, state) => {
    const router = inject(Router);
    const session = inject(AuthSessionStore).session;
    if (!session) {
        return autoSignIn() ? true : toLogin(router, state); // the API decides for its dev user
    }
    if (session.userType !== 'InternalStaff') {
        return router.parseUrl(homeFor(session));
    }
    return session.roles.includes(ADMIN_ROLE) ? true : router.parseUrl(STAFF_HOME);
};

/** A signed-in portal customer; staff are sent to the staff home. Auto sign-in is staff, so it does not count. */
export const portalGuard: CanActivateFn = (_route, state) => {
    const router = inject(Router);
    const session = inject(AuthSessionStore).session;
    if (!session) {
        return toLogin(router, state);
    }
    return session.userType === 'PortalCustomer' ? true : router.parseUrl(homeFor(session));
};

/** Pages for signed-out visitors (sign-in, sign-up, ...): a signed-in user is sent to their home. */
export const guestGuard: CanActivateFn = () => {
    const session = inject(AuthSessionStore).session;
    return session ? inject(Router).parseUrl(homeFor(session)) : true;
};
