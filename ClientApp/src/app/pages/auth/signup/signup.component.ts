import { Component, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { AuthError, AuthService } from '../../../core/service/auth.service';
import { applyServerErrors, commonAuthError, fieldError, passwordPolicyValidator } from '../auth-forms';
import { PasswordRulesComponent } from '../password-rules.component';

/** The API's slug rule: 3-63 lower-case letters, digits and single dashes, not starting or ending with a dash. */
export const SLUG_PATTERN = /^(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/**
 * /auth/signup: a new workspace and its owner. 202 means "check your e-mail" (also for an address that already has
 * an account: the API does not say which), so the page always shows the same confirmation. An API running in
 * Development also returns the confirmation itself (there is no mail there): the page then links to it, so a local
 * workspace is confirmed in one click.
 */
@Component({
    selector: 'app-signup',
    standalone: true,
    imports: [NgIf, ReactiveFormsModule, RouterLink, CardModule, InputTextModule, PasswordModule, ButtonModule, MessageModule, PasswordRulesComponent],
    templateUrl: './signup.component.html',
})
export class SignupComponent {
    private readonly auth = inject(AuthService);

    readonly form = inject(FormBuilder).nonNullable.group({
        companyName: ['', [Validators.required, Validators.maxLength(200)]],
        slug: ['', [Validators.pattern(SLUG_PATTERN)]],
        email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
        password: ['', [Validators.required, passwordPolicyValidator]],
        displayName: ['', [Validators.maxLength(200)]],
    });

    busy = false;
    error: string | null = null;
    /** Set once the API accepted the sign-up: the address to check. */
    sentTo: string | null = null;
    /** Development API only: the confirmation link's query (userId, token) for /auth/confirm-email. */
    devConfirmation: { userId: string; token: string } | null = null;
    readonly fieldError = fieldError;

    async submit(): Promise<void> {
        if (this.busy) { return; }
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        this.busy = true;
        this.error = null;
        const value = this.form.getRawValue();
        try {
            const result = await this.auth.signup({
                companyName: value.companyName.trim(),
                slug: value.slug.trim() || null,
                email: value.email.trim(),
                password: value.password,
                displayName: value.displayName.trim() || null,
            });
            const dev = result?.devConfirmation;
            this.devConfirmation = dev?.userId && dev?.token ? { userId: dev.userId, token: dev.token } : null;
            this.sentTo = value.email.trim();
        } catch (error) {
            this.error = this.describe(error);
        } finally {
            this.busy = false;
        }
    }

    private describe(error: unknown): string | null {
        if (error instanceof AuthError) {
            if (error.status === 409 && error.title === 'SlugTaken') {
                const slug = this.form.controls.slug;
                slug.setErrors({ server: 'This workspace address is taken. Choose another one, or leave it empty.' });
                slug.markAsTouched();
                return null;
            }
            if (error.status === 400 && Object.keys(error.errors).length) {
                const general = applyServerErrors(this.form, error);
                return general.length ? general.join(' ') : null;
            }
            if (error.status === 404) {
                return 'Sign-up is not open on this server.';
            }
        }
        return commonAuthError(error) ?? 'Sign-up failed. Try again.';
    }
}
