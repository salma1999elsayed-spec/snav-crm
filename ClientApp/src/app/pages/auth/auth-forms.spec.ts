import { FormControl, FormGroup } from '@angular/forms';
import { applyServerErrors, commonAuthError, fieldError, linkParams, passwordPolicyValidator, PASSWORD_RULES, safeReturnUrl } from './auth-forms';
import { authError, session } from './auth-pages.testing';
import { isAuthPage } from '../../layout/default-layout/default-layout.component';

describe('auth form helpers', () => {
    it('safeReturnUrl keeps internal paths inside the user\'s own area only', () => {
        const staff = session();
        const portal = session({ userType: 'PortalCustomer' });
        expect(safeReturnUrl('/crm/leads?x=1', staff)).toBe('/crm/leads?x=1');
        expect(safeReturnUrl('/crm', staff)).toBe('/crm');
        expect(safeReturnUrl(null, staff)).toBe('/crm');
        expect(safeReturnUrl('/portal/cases', portal)).toBe('/portal/cases');
        expect(safeReturnUrl('/crm/leads', portal)).toBe('/portal');   // not their area
        expect(safeReturnUrl('/portal', staff)).toBe('/crm');
        for (const unsafe of ['https://evil.example/crm', '//evil.example/crm', '/\\evil.example', '/crm\\..\\x',
            'javascript:alert(1)', '/javascript:alert(1)', '/auth/login', '/crmx', 'crm/leads']) {
            expect(safeReturnUrl(unsafe, staff)).withContext(unsafe).toBe('/crm');
        }
    });

    it('checks the API password policy rule by rule', () => {
        const check = (value: string) => passwordPolicyValidator(new FormControl(value));
        expect(check('')).toBeNull();
        expect(check('Valid-Passw0rd!')).toBeNull();
        expect(check('short')?.['passwordPolicy']).toEqual(['length', 'upper', 'digit', 'symbol']);
        expect(check('alllowercase-no-digits')?.['passwordPolicy']).toEqual(['upper', 'digit']);
        expect(PASSWORD_RULES.map(r => r.id)).toEqual(['length', 'lower', 'upper', 'digit', 'symbol']);
    });

    it('puts API field errors on the fields and returns the rest', () => {
        const form = new FormGroup({ email: new FormControl('a@b.c'), password: new FormControl('x') });
        const rest = applyServerErrors(form, authError(400, null, { email: ['Taken.'], account: ['Rejected.'] }));
        expect(form.controls.email.errors?.['server']).toBe('Taken.');
        expect(fieldError(form.controls.email)).toBe('Taken.');
        expect(rest).toEqual(['Rejected.']);
        form.controls.email.setValue('other@b.c'); // the next edit clears it
        expect(form.controls.email.errors).toBeNull();
    });

    it('explains connection, rate-limit and server failures the same way everywhere', () => {
        expect(commonAuthError(authError(0))).toContain('cannot be reached');
        expect(commonAuthError(authError(429, 'TooManyRequests', {}, 42))).toContain('42 seconds');
        expect(commonAuthError(authError(503))).toContain('server had a problem');
        expect(commonAuthError(authError(400, 'InvalidResetToken'))).toBeNull();
        expect(commonAuthError(new Error('x'))).toContain('Something went wrong');
    });

    it('reads userId and token from an e-mail link', () => {
        const params = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
        expect(linkParams(params({ userId: ' u1 ', token: 'CfDJ8+a/b==' }))).toEqual({ userId: 'u1', token: 'CfDJ8+a/b==' });
        expect(linkParams(params({ userId: 'u1' }))).toBeNull();
        expect(linkParams(params({ token: 't' }))).toBeNull();
    });

    it('tells the signed-out pages apart for the shell', () => {
        expect(isAuthPage('/auth/login')).toBeTrue();
        expect(isAuthPage('/auth/reset-password?userId=1&token=2')).toBeTrue();
        expect(isAuthPage('/auth')).toBeTrue();
        expect(isAuthPage('/crm/leads')).toBeFalse();
        expect(isAuthPage('/authors')).toBeFalse();
    });
});
