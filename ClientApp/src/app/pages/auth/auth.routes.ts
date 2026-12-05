import { Routes } from '@angular/router';
import { guestGuard } from '../../core/guard/auth.guard';
import { AcceptInviteComponent } from './accept-invite/accept-invite.component';
import { AuthLayoutComponent } from './auth-layout.component';
import { ConfirmEmailComponent } from './confirm-email/confirm-email.component';
import { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
import { LoginComponent } from './login/login.component';
import { ResetPasswordComponent } from './reset-password/reset-password.component';
import { SignupComponent } from './signup/signup.component';

/**
 * /auth/*. Sign-in, sign-up and forgot-password are for signed-out visitors (guestGuard). The e-mail link pages
 * (confirm-email, accept-invite, reset-password) open whoever is signed in: the link is for its own user.
 */
export const AUTH_ROUTES: Routes = [
    {
        path: '',
        component: AuthLayoutComponent,
        children: [
            { path: '', redirectTo: 'login', pathMatch: 'full' },
            { path: 'login', component: LoginComponent, canActivate: [guestGuard], title: 'Sign in' },
            { path: 'signup', component: SignupComponent, canActivate: [guestGuard], title: 'Create a workspace' },
            { path: 'forgot-password', component: ForgotPasswordComponent, canActivate: [guestGuard], title: 'Reset your password' },
            { path: 'confirm-email', component: ConfirmEmailComponent, title: 'Confirm your e-mail' },
            { path: 'accept-invite', component: AcceptInviteComponent, title: 'Set up portal access' },
            { path: 'reset-password', component: ResetPasswordComponent, title: 'Choose a new password' },
        ],
    },
];
