import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthError, AuthService } from '../../../core/service/auth.service';
import { commonAuthError, fieldError, safeReturnUrl } from '../auth-forms';

/** Messages for ?notice= (set by the pages that send the user here). */
export const LOGIN_NOTICES: Record<string, string> = {
    'email-confirmed': 'Your e-mail address is confirmed and your workspace is active. Sign in to continue.',
    'password-set': 'Your password is set. Sign in to open the portal.',
    'password-reset': 'Your password was changed and every earlier sign-in was ended. Sign in with the new password.',
};

/** /auth/login: e-mail and password; then the requested page (?returnUrl=, inside the user's own area) or their home. */
@Component({
    selector: 'app-login',
    standalone: true,
    imports: [NgIf, ReactiveFormsModule, RouterLink, CardModule, InputTextModule, PasswordModule, ButtonModule, MessageModule],
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.scss'],
})
export class LoginComponent implements OnInit, OnDestroy {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    readonly form = inject(FormBuilder).nonNullable.group({
        email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
        password: ['', Validators.required],
    });

    busy = false;
    error: string | null = null;
    notice: string | null = null;
    /** Seconds until the API accepts sign-ins again after a 429; the button waits. */
    retryIn = 0;
    readonly fieldError = fieldError;
    private countdown: ReturnType<typeof setInterval> | null = null;

    ngOnInit(): void {
        const params = this.route.snapshot.queryParamMap;
        const email = params.get('email');
        if (email) { this.form.controls.email.setValue(email); }
        this.notice = LOGIN_NOTICES[params.get('notice') ?? ''] ?? null;
    }

    ngOnDestroy(): void {
        this.stopCountdown();
    }

    async submit(): Promise<void> {
        if (this.busy || this.retryIn > 0) { return; }
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        this.busy = true;
        this.error = null;
        const { email, password } = this.form.getRawValue();
        let target: string;
        try {
            const session = await this.auth.login(email.trim(), password);
            target = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), session);
        } catch (error) {
            this.form.controls.password.reset('');
            this.error = this.describe(error);
            this.busy = false;
            return;
        }
        // Signed in; a page that cannot be opened is not a failed sign-in (e.g. /portal before it exists).
        const opened = await this.router.navigateByUrl(target).catch(() => false);
        this.busy = false;
        if (!opened) {
            this.error = null;
            this.notice = `You are signed in, but ${target} could not be opened.`;
        }
    }

    private describe(error: unknown): string {
        if (error instanceof AuthError) {
            if (error.status === 429) {
                this.startCountdown(error.retryAfterSeconds ?? 60);
                return 'Too many sign-in attempts from this network.';
            }
            if (error.status === 401) {
                return 'The e-mail or password is incorrect, or the account is locked after too many attempts.';
            }
            if (error.status === 403 && error.title === 'TenantInactive') {
                return 'This workspace is not active. If you just signed up, confirm your e-mail address first; otherwise ask your administrator.';
            }
        }
        return commonAuthError(error) ?? 'Sign-in failed. Try again.';
    }

    private startCountdown(seconds: number): void {
        this.stopCountdown();
        this.retryIn = Math.max(1, Math.ceil(seconds));
        this.countdown = setInterval(() => {
            this.retryIn = Math.max(0, this.retryIn - 1);
            if (this.retryIn === 0) {
                this.stopCountdown();
                this.error = null;
            }
        }, 1000);
    }

    private stopCountdown(): void {
        if (this.countdown !== null) {
            clearInterval(this.countdown);
            this.countdown = null;
        }
    }
}
