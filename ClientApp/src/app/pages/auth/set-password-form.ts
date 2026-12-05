import { Directive, OnInit, inject } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthError, AuthService } from '../../core/service/auth.service';
import { applyServerErrors, commonAuthError, fieldError, linkParams, passwordPolicyValidator, passwordsMatchValidator } from './auth-forms';

/** The new password and its confirmation. */
export function setPasswordForm(fb: FormBuilder) {
    return fb.nonNullable.group({
        password: ['', [Validators.required, passwordPolicyValidator]],
        confirmPassword: ['', Validators.required],
    }, { validators: passwordsMatchValidator });
}

/**
 * A page opened from an e-mail link (?userId=&token=) that sets a password: accept-invite (the first password) and
 * reset-password. The token is checked when the form is sent; an invalid or used link replaces the form with a
 * message. Field errors of the API (the password policy) go on the field.
 */
@Directive()
export abstract class SetPasswordPage implements OnInit {
    protected readonly auth = inject(AuthService);
    protected readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    abstract readonly kind: 'invite' | 'reset';
    abstract readonly title: string;
    abstract readonly intro: string;
    abstract readonly submitLabel: string;
    /** The message for a refused token (400 with this problem title). */
    protected abstract readonly invalidTitle: string;
    protected abstract readonly invalidMessage: string;

    readonly form = setPasswordForm(inject(FormBuilder));
    readonly fieldError = fieldError;
    busy = false;
    error: string | null = null;
    invalidLink: string | null = null;
    protected link: { userId: string; token: string } | null = null;

    ngOnInit(): void {
        this.link = linkParams(this.route.snapshot.queryParamMap);
        if (!this.link) {
            this.invalidLink = 'This link is incomplete. Open the link from the e-mail again.';
        }
    }

    /** Sends the password; resolves once the page has moved on. */
    protected abstract send(link: { userId: string; token: string }, password: string): Promise<void>;

    async submit(): Promise<void> {
        if (this.busy || !this.link) { return; }
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        this.busy = true;
        this.error = null;
        try {
            await this.send(this.link, this.form.controls.password.value);
        } catch (error) {
            if (error instanceof AuthError && error.status === 400 && error.title === this.invalidTitle) {
                this.invalidLink = this.invalidMessage;
            } else if (error instanceof AuthError && error.status === 400 && Object.keys(error.errors).length) {
                const general = applyServerErrors(this.form, error);
                this.error = general.length ? general.join(' ') : null;
            } else {
                this.error = commonAuthError(error) ?? 'The password could not be set. Try again.';
            }
        } finally {
            this.busy = false;
        }
    }
}
