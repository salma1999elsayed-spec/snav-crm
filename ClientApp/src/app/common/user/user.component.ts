import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { catchError, concat, map, Observable, of, switchMap } from 'rxjs';
import { AuthSession } from '../../core/auth/auth-session.store';
import { authMode } from '../../core/interceptor/auth.utils';
import { AuthService, CurrentUser } from '../../core/service/auth.service';
import { DevUserSwitchService } from '../../core/service/dev-user-switch.service';

interface Shown { session: AuthSession | null; profile: CurrentUser | null; }

/**
 * The header's user button: the signed-in user's name, with their e-mail, workspace and role in the menu and
 * "Log out". It shows the session's claims at once and the API's own view (GET /api/auth/me: current name, roles,
 * workspace name) as soon as that arrives. Signed out (only possible in backend-auto-sign-in mode, where the API
 * serves requests as its dev user) it shows that dev user and offers "Sign in". In development it also offers
 * "Switch to admin (dev)" (POST /api/dev/token, no password) and, once switched, "Back to auto sign-in user".
 */
@Component({
  selector: 'app-user',
  templateUrl: './user.component.html',
  styleUrls: ['./user.component.scss']
})
export class UserComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly devUsers = inject(DevUserSwitchService);

  items: MenuItem[] = [];
  label = '';
  workspace: string | null = null;
  signedIn = false;
  loggingOut = false;
  /** Development only: a dev user switch is on its way, and why the last one failed. */
  switchingUser = false;
  switchError: string | null = null;

  ngOnInit(): void {
    this.auth.session$.pipe(
      switchMap(session => this.withProfile(session)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ session, profile }) => this.show(session, profile));
  }

  async logOut(): Promise<void> {
    if (this.loggingOut) { return; }
    this.loggingOut = true;
    try {
      await this.auth.logout();
      await this.router.navigate(['/auth/login']);
    } finally {
      this.loggingOut = false;
    }
  }

  /** Development only: this tab becomes the dev admin (POST /api/dev/token { user: "admin" }). */
  async switchToAdmin(): Promise<void> {
    if (this.switchingUser) { return; }
    this.switchingUser = true;
    this.switchError = null;
    try {
      await this.devUsers.switchTo('admin');
    } catch (error) {
      this.switchError = error instanceof Error && error.message ? error.message : 'The API did not issue a dev token.';
      this.show(this.auth.session, null);
    } finally {
      this.switchingUser = false;
    }
  }

  /** Development only: back to the API's auto sign-in user. */
  backToAutoSignIn(): void {
    this.switchError = null;
    this.devUsers.backToAutoSignIn();
  }

  /** Development only: the dev user switch items (none in a production build or with a real sign-in). */
  private devItems(session: AuthSession | null): MenuItem[] {
    if (!this.devUsers.available) { return []; }
    const error: MenuItem[] = this.switchError
      ? [{ label: this.switchError, icon: 'pi pi-exclamation-triangle', disabled: true, automationId: 'dev-switch-error' }]
      : [];
    if (this.devUsers.current) {
      return [{ label: 'Back to auto sign-in user', icon: 'pi pi-replay', automationId: 'dev-switch-back', command: () => this.backToAutoSignIn() }, ...error];
    }
    // A real sign-in (not a switch) keeps its own user.
    if (session) { return error; }
    return [{ label: 'Switch to admin (dev)', icon: 'pi pi-shield', automationId: 'dev-switch-admin', command: () => void this.switchToAdmin() }, ...error];
  }

  /** The session at once, then with its profile; without one (an error) the session alone stays. */
  private withProfile(session: AuthSession | null): Observable<Shown> {
    if (!session && authMode() !== 'backend-auto-sign-in') {
      return of({ session, profile: null });
    }
    return concat(
      of({ session, profile: null }),
      this.auth.profile().pipe(
        map((profile): Shown => ({ session, profile })),
        catchError(() => of({ session, profile: null })),
      ),
    );
  }

  private show(session: AuthSession | null, profile: CurrentUser | null): void {
    this.signedIn = !!session;
    this.workspace = profile?.tenant?.name || null;
    const workspaceItem: MenuItem[] = this.workspace
      ? [{ label: this.workspace, icon: 'pi pi-building', disabled: true, title: 'Workspace', automationId: 'user-workspace' }]
      : [];

    if (session) {
      const name = profile?.displayName || session.name;
      const email = profile?.email || session.email;
      const roles = profile?.roles ?? session.roles;
      const userType = profile?.userType || session.userType;
      this.label = name || email || 'Signed in';
      const role = roles.length ? roles.join(', ') : userType === 'InternalStaff' ? 'Staff' : userType;
      this.items = [
        {
          label: email || this.label, icon: 'pi pi-envelope', disabled: true,
          title: 'Signed in as', automationId: 'user-email',
        },
        ...workspaceItem,
        { label: role, icon: 'pi pi-id-card', disabled: true, automationId: 'user-role' },
        ...this.devItems(session),
        { separator: true },
        { label: 'Log out', icon: 'pi pi-sign-out', automationId: 'logout', command: () => void this.logOut() },
      ];
      return;
    }

    const signIn: MenuItem = {
      label: 'Sign in', icon: 'pi pi-sign-in', automationId: 'sign-in', command: () => void this.router.navigate(['/auth/login']),
    };
    if (authMode() !== 'backend-auto-sign-in') {
      this.label = 'Not signed in';
      this.items = [signIn];
    } else if (profile) {
      // The API's dev user, as the API itself reports it.
      this.label = profile.displayName || profile.email || 'Dev user';
      this.items = [
        { label: profile.email || this.label, icon: 'pi pi-envelope', disabled: true, title: 'Auto sign-in as', automationId: 'user-email' },
        ...workspaceItem,
        { label: 'Dev auto sign-in', icon: 'pi pi-bolt', disabled: true, automationId: 'auto-sign-in' },
        ...this.devItems(null),
        { separator: true },
        signIn,
      ];
    } else {
      this.label = 'Dev user (auto sign-in)';
      this.items = [...this.devItems(null), signIn];
    }
  }
}
