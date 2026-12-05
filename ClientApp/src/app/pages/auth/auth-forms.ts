import { AbstractControl, FormGroup, ValidationErrors, ValidatorFn } from '@angular/forms';
import { AuthSession } from '../../core/auth/auth-session.store';
import { homeFor } from '../../core/guard/auth.guard';
import { AuthError } from '../../core/service/auth.service';

/** The API's password policy (ASP.NET Core Identity, RequiredLength 12), checked as the user types. */
export const PASSWORD_RULES: readonly { id: string; label: string; test: (value: string) => boolean }[] = [
    { id: 'length', label: 'At least 12 characters', test: v => v.length >= 12 },
    { id: 'lower', label: 'A lower-case letter', test: v => /[a-z]/.test(v) },
    { id: 'upper', label: 'An upper-case letter', test: v => /[A-Z]/.test(v) },
    { id: 'digit', label: 'A digit', test: v => /[0-9]/.test(v) },
    { id: 'symbol', label: 'A symbol (not a letter or digit)', test: v => /[^a-zA-Z0-9]/.test(v) },
];

/** Fails with { passwordPolicy: [rule ids] } until every rule holds. The API checks again. */
export const passwordPolicyValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    const value = String(control.value ?? '');
    if (!value) { return null; } // "required" says it
    const failed = PASSWORD_RULES.filter(r => !r.test(value)).map(r => r.id);
    return failed.length ? { passwordPolicy: failed } : null;
};

/** On a group: { passwordMismatch: true } when `password` and `confirmPassword` differ. */
export const passwordsMatchValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
    const password = group.get('password')?.value;
    const confirm = group.get('confirmPassword')?.value;
    return confirm && password !== confirm ? { passwordMismatch: true } : null;
};

/**
 * Where to go after sign-in: the requested page when it is a path of this app inside the user's own area (staff
 * /crm, portal /portal); anything else (another site, //host, a backslash trick, an /auth page) gives the home.
 */
export function safeReturnUrl(returnUrl: string | null | undefined, session: AuthSession): string {
    const home = homeFor(session);
    const url = (returnUrl ?? '').trim();
    const internal = url.startsWith('/') && !url.startsWith('//') && !url.includes('\\') && !/^\/[a-z][a-z0-9+.-]*:/i.test(url);
    const inArea = url === home || url.startsWith(`${home}/`) || url.startsWith(`${home}?`);
    return internal && inArea ? url : home;
}

/** The message for a field's first error, or '' (shown once the field was touched). */
export function fieldError(control: AbstractControl | null, label = 'This field'): string {
    const errors = control?.errors;
    if (!errors) { return ''; }
    if (errors['server']) { return String(errors['server']); }
    if (errors['required']) { return `${label} is required.`; }
    if (errors['email']) { return 'Enter a valid e-mail address.'; }
    if (errors['maxlength']) { return `At most ${errors['maxlength'].requiredLength} characters.`; }
    if (errors['pattern']) { return `${label} is not in the expected format.`; }
    if (errors['passwordPolicy']) { return 'The password does not meet the rules below.'; }
    return `${label} is not valid.`;
}

/**
 * Puts the API's field errors (400 `errors`) on the matching controls, as a `server` error that the next edit
 * clears. Returns the messages of fields the form does not have (e.g. "account"), for a general message.
 */
export function applyServerErrors(form: FormGroup, error: AuthError): string[] {
    const unplaced: string[] = [];
    for (const [key, messages] of Object.entries(error.errors ?? {})) {
        const text = (Array.isArray(messages) ? messages : [String(messages)]).join(' ');
        const control = form.get(key);
        if (control) {
            control.setErrors({ ...(control.errors ?? {}), server: text });
            control.markAsTouched();
        } else {
            unplaced.push(text);
        }
    }
    return unplaced;
}

/** A message for failures every auth page treats the same; null for the ones the page explains itself. */
export function commonAuthError(error: unknown): string | null {
    if (!(error instanceof AuthError)) { return 'Something went wrong. Try again.'; }
    if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    if (error.status === 429) {
        return `Too many attempts. Try again in ${error.retryAfterSeconds ?? 60} seconds.`;
    }
    if (error.status >= 500) { return 'The server had a problem. Try again in a moment.'; }
    return null;
}

/** The userId and token of an e-mail link, or null when either is missing. */
export function linkParams(params: { get(name: string): string | null }): { userId: string; token: string } | null {
    const userId = params.get('userId')?.trim();
    const token = params.get('token')?.trim();
    return userId && token ? { userId, token } : null;
}
