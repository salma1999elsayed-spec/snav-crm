import { TestBed } from '@angular/core/testing';
import { rememberSignedInUser } from '../../pages/CRM/shared/user-display.util';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MenuModule } from 'primeng/menu';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { environment } from 'src/environments/environment';
import { UserComponent } from './user.component';
import { AuthError, AuthService, CurrentUser } from '../../core/service/auth.service';
import { AuthSession } from '../../core/auth/auth-session.store';
import { session } from '../../pages/auth/auth-pages.testing';
import { DevUserSwitchService } from '../../core/service/dev-user-switch.service';

const PROFILE: CurrentUser = {
    userId: 'u1', email: 'mona@acme.test', displayName: 'Mona Adel (renamed)', userType: 'InternalStaff', roles: ['CRM.Admin'],
    tenant: { id: 't1', name: 'Acme Trading', slug: 'acme', status: 'Active' }, contactId: null,
};

describe('UserComponent (header user menu)', () => {
    // The user /api/auth/me named is remembered for the pages (dev auto sign-in): not carried into other specs.
    afterEach(() => rememberSignedInUser(null));
    let session$: BehaviorSubject<AuthSession | null>;
    let auth: { session$: BehaviorSubject<AuthSession | null>; logout: jasmine.Spy; profile: jasmine.Spy<() => Observable<CurrentUser>> };
    const originalMode = environment.devAuthMode;
    let devUsers: { available: boolean; current: string | null; switchTo: jasmine.Spy; backToAutoSignIn: jasmine.Spy };

    const create = () => {
        TestBed.configureTestingModule({
            declarations: [UserComponent],
            imports: [MenuModule],
            providers: [provideRouter([]), provideNoopAnimations(), { provide: AuthService, useValue: auth },
                { provide: DevUserSwitchService, useValue: devUsers }],
        });
        const fixture = TestBed.createComponent(UserComponent);
        fixture.detectChanges();
        const router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        return { fixture, component: fixture.componentInstance, router, element: fixture.nativeElement as HTMLElement };
    };
    const labelOf = (element: HTMLElement) => element.querySelector('[data-test=user-label]')!.textContent!.trim();
    const unavailable = () => throwError(() => new AuthError(0, null, 'offline', {}, null));

    beforeEach(() => {
        environment.devAuthMode = 'real';
        session$ = new BehaviorSubject<AuthSession | null>(null);
        auth = {
            session$,
            logout: jasmine.createSpy('logout').and.resolveTo(),
            profile: jasmine.createSpy<() => Observable<CurrentUser>>('profile').and.callFake(unavailable),
        };
        devUsers = { available: false, current: null, switchTo: jasmine.createSpy('switchTo'), backToAutoSignIn: jasmine.createSpy('backToAutoSignIn') };
    });
    afterEach(() => environment.devAuthMode = originalMode);

    it('shows the signed-in user\'s name, with e-mail and role in the menu', () => {
        session$.next(session({ name: 'Mona Adel', email: 'mona@acme.test', roles: ['CRM.Admin'] }));
        const { component, element } = create();
        expect(labelOf(element)).toBe('Mona Adel');
        expect(element.textContent).not.toContain('Wadee Saeed');
        expect(component.items.map(i => i.label)).toEqual(['mona@acme.test', 'CRM.Admin', undefined, 'Log out']);
    });

    it('adds the workspace name and the API\'s current name and roles once /api/auth/me answers', () => {
        const answer = new Subject<CurrentUser>();
        auth.profile.and.returnValue(answer);
        session$.next(session({ name: 'Mona Adel', email: 'mona@acme.test', roles: [] }));
        const { component, element, fixture } = create();
        expect(labelOf(element)).toBe('Mona Adel'); // the session at once
        expect(component.workspace).toBeNull();

        answer.next(PROFILE);
        fixture.detectChanges();
        expect(labelOf(element)).toBe('Mona Adel (renamed)');
        expect(component.items.map(i => i.label)).toEqual(['mona@acme.test', 'Acme Trading', 'CRM.Admin', undefined, 'Log out']);
        expect(component.items.find(i => i.automationId === 'user-workspace')!.title).toBe('Workspace');
        expect(element.querySelector('[data-test=user-button]')!.getAttribute('title')).toBe('Mona Adel (renamed) · Acme Trading');
    });

    it('keeps the session\'s view when the profile cannot be read', () => {
        session$.next(session({ name: 'Mona Adel', roles: [] }));
        const { component } = create();
        expect(auth.profile).toHaveBeenCalled();
        expect(component.label).toBe('Mona Adel');
        expect(component.workspace).toBeNull();
        expect(component.items.some(i => i.automationId === 'user-workspace')).toBeFalse();
    });

    it('falls back to the e-mail without a name, and to "Staff" without roles', () => {
        session$.next(session({ name: null, email: 'mona@acme.test', roles: [] }));
        const { component } = create();
        expect(component.label).toBe('mona@acme.test');
        expect(component.items[1].label).toBe('Staff');
    });

    it('logs out through AuthService and goes to sign in', async () => {
        session$.next(session());
        const { component, router } = create();
        await component.logOut();
        expect(auth.logout).toHaveBeenCalledTimes(1);
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('the "Log out" item runs the logout', async () => {
        session$.next(session());
        const { component } = create();
        const logOut = spyOn(component, 'logOut').and.resolveTo();
        component.items.find(i => i.automationId === 'logout')!.command!({});
        expect(logOut).toHaveBeenCalled();
    });

    it('signed out in auto-sign-in mode: shows the API\'s dev user and its workspace, and offers "Sign in"', () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        auth.profile.and.returnValue(of({ ...PROFILE, displayName: 'Dev Sales Manager', email: 'manager@example.com', roles: [] }));
        const { component, router, element } = create();
        expect(labelOf(element)).toBe('Dev Sales Manager');
        expect(component.signedIn).toBeFalse();
        expect(component.items.map(i => i.label)).toEqual(['manager@example.com', 'Acme Trading', 'Dev auto sign-in', undefined, 'Sign in']);
        component.items.find(i => i.automationId === 'sign-in')!.command!({});
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('signed out in auto-sign-in mode without an answer from the API: says "Dev user (auto sign-in)"', () => {
        environment.devAuthMode = 'backend-auto-sign-in';
        const { component } = create();
        expect(component.label).toBe('Dev user (auto sign-in)');
        expect(component.items.map(i => i.label)).toEqual(['Sign in']);
    });

    it('signed out in real mode: does not ask the API', () => {
        const { component } = create();
        expect(auth.profile).not.toHaveBeenCalled();
        expect(component.label).toBe('Not signed in');
    });

    it('follows the session as it changes, and asks again for the new user', () => {
        const { component, fixture } = create();
        session$.next(session({ name: 'Later User' }));
        fixture.detectChanges();
        expect(component.label).toBe('Later User');
        expect(auth.profile).toHaveBeenCalledTimes(1);
        session$.next(null);
        expect(component.signedIn).toBeFalse();
        expect(component.workspace).toBeNull();
    });

    describe('development: switch to the dev admin', () => {
        const DEV_MANAGER: CurrentUser = { ...PROFILE, userId: 'm1', email: 'manager@example.com', displayName: 'Dev Sales Manager', roles: [] };
        const ids = (items: { automationId?: unknown }[]) => items.map(i => i.automationId);

        beforeEach(() => {
            environment.devAuthMode = 'backend-auto-sign-in';
            devUsers.available = true;
            auth.profile.and.returnValue(of(DEV_MANAGER));
        });

        it('offers Switch to admin next to the auto sign-in user, before Sign in, and keeps the other items', () => {
            const { component } = create();
            expect(ids(component.items)).toEqual(['user-email', 'user-workspace', 'auto-sign-in', 'dev-switch-admin', undefined, 'sign-in']);
        });

        it('switches through the service (POST /api/dev/token for admin)', async () => {
            devUsers.switchTo.and.resolveTo(session({ name: 'Dev Workspace Admin', roles: ['CRM.Admin'] }));
            const { component } = create();
            component.items.find(i => i.automationId === 'dev-switch-admin')!.command!({} as any);
            await Promise.resolve();
            expect(devUsers.switchTo).toHaveBeenCalledOnceWith('admin');
        });

        it('once switched, shows the admin with Back to auto sign-in user and Log out', () => {
            devUsers.current = 'admin';
            session$.next(session({ name: 'Dev Workspace Admin', email: 'admin@example.com', roles: ['CRM.Admin'] }));
            auth.profile.and.callFake(unavailable);
            const { component, element } = create();
            expect(labelOf(element)).toBe('Dev Workspace Admin');
            expect(ids(component.items)).toEqual(['user-email', 'user-role', 'dev-switch-back', undefined, 'logout']);
            component.items.find(i => i.automationId === 'dev-switch-back')!.command!({} as any);
            expect(devUsers.backToAutoSignIn).toHaveBeenCalled();
        });

        it('says why a switch failed', async () => {
            devUsers.switchTo.and.rejectWith(new Error('No dev user.'));
            const { component } = create();
            await component.switchToAdmin();
            expect(component.items.some(i => i.automationId === 'dev-switch-error' && i.label === 'No dev user.')).toBeTrue();
        });

        it('offers nothing when switching is not available (a production build) or with a real sign-in', () => {
            devUsers.available = false;
            let { component } = create();
            expect(ids(component.items)).not.toContain('dev-switch-admin');

            TestBed.resetTestingModule();
            devUsers.available = true;
            session$.next(session({ name: 'Mona Adel', roles: [] }));
            ({ component } = create());
            expect(ids(component.items)).not.toContain('dev-switch-admin');
        });
    });
});
