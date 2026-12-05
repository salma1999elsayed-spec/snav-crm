import { AcceptInviteComponent } from './accept-invite/accept-invite.component';
import { ResetPasswordComponent } from './reset-password/reset-password.component';
import { ForgotPasswordComponent } from './forgot-password/forgot-password.component';
import { AuthStub, authError, authStub, openPage, text, type } from './auth-pages.testing';

const PASSWORD = 'New-Passw0rd-123!';

describe('AcceptInviteComponent (/auth/accept-invite)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = (query = '?userId=u1&token=tok%2B1') => openPage(AcceptInviteComponent, 'auth/accept-invite', `/auth/accept-invite${query}`, auth);
    const fill = (element: HTMLElement, confirm = PASSWORD) => {
        type(element, 'password', PASSWORD);
        type(element, 'confirmPassword', confirm);
    };

    it('sets the password with the link\'s userId and token, then goes to sign in', async () => {
        auth.acceptInvite.and.resolveTo({ status: 'Active', userId: 'u1', email: 'contact@customer.test', tenantId: 't1' });
        const { page, element, router } = await open();
        fill(element);
        await page.submit();
        expect(auth.acceptInvite).toHaveBeenCalledOnceWith('u1', 'tok+1', PASSWORD);
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], { queryParams: { notice: 'password-set', email: 'contact@customer.test' } });
    });

    it('needs the same password twice and the password rules', async () => {
        const { page, fixture, element } = await open();
        fill(element, 'Different-Passw0rd!');
        await page.submit();
        fixture.detectChanges();
        expect(auth.acceptInvite).not.toHaveBeenCalled();
        expect(text(element, '[data-test=confirm-error]')).toContain('do not match');

        type(element, 'password', 'weak');
        type(element, 'confirmPassword', 'weak');
        await page.submit();
        fixture.detectChanges();
        expect(auth.acceptInvite).not.toHaveBeenCalled();
        expect(text(element, '[data-test=password-error]')).toContain('does not meet the rules');
    });

    it('replaces the form when the invitation is invalid or used', async () => {
        auth.acceptInvite.and.rejectWith(authError(400, 'InvalidInvitation'));
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=invalid-link]')).toContain('invalid, already used or expired');
        expect(element.querySelector('form')).toBeNull();
    });

    it('shows the API\'s password errors on the field', async () => {
        auth.acceptInvite.and.rejectWith(authError(400, 'One or more validation errors occurred.', { password: ['Passwords must have at least one digit.'] }));
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=password-error]')).toBe('Passwords must have at least one digit.');
    });

    it('without the link parameters shows no form', async () => {
        const { page, element } = await open('');
        expect(text(element, '[data-test=invalid-link]')).toContain('incomplete');
        await page.submit();
        expect(auth.acceptInvite).not.toHaveBeenCalled();
    });
});

describe('ResetPasswordComponent (/auth/reset-password)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = () => openPage(ResetPasswordComponent, 'auth/reset-password', '/auth/reset-password?userId=u2&token=t2', auth);

    it('changes the password, ends this browser\'s session and goes to sign in', async () => {
        auth.resetPassword.and.resolveTo();
        const { page, element, router } = await open();
        type(element, 'password', PASSWORD);
        type(element, 'confirmPassword', PASSWORD);
        await page.submit();
        expect(auth.resetPassword).toHaveBeenCalledOnceWith('u2', 't2', PASSWORD);
        expect(auth.endSession).toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login'], { queryParams: { notice: 'password-reset' } });
    });

    it('offers a new link when the reset token is refused', async () => {
        auth.resetPassword.and.rejectWith(authError(400, 'InvalidResetToken'));
        const { page, fixture, element } = await open();
        type(element, 'password', PASSWORD);
        type(element, 'confirmPassword', PASSWORD);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=invalid-link]')).toContain('Ask for a new one');
        expect(Array.from(element.querySelectorAll('a')).map(a => a.getAttribute('href'))).toContain('/auth/forgot-password');
    });
});

describe('ForgotPasswordComponent (/auth/forgot-password)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = () => openPage(ForgotPasswordComponent, 'auth/forgot-password', '/auth/forgot-password', auth);

    it('always answers with the same "if it has an account" message', async () => {
        auth.forgotPassword.and.resolveTo();
        const { page, fixture, element } = await open();
        type(element, 'email', ' someone@example.com ');
        await page.submit();
        fixture.detectChanges();
        expect(auth.forgotPassword).toHaveBeenCalledOnceWith('someone@example.com');
        expect(text(element, '[data-test=sent]')).toContain('If someone@example.com has an account');
    });

    it('explains a rate limit and keeps the form', async () => {
        auth.forgotPassword.and.rejectWith(authError(429, 'TooManyRequests', {}, 3600));
        const { page, fixture, element } = await open();
        type(element, 'email', 'someone@example.com');
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=error]')).toContain('Too many attempts');
        expect(element.querySelector('form')).not.toBeNull();
    });

    it('does not send an invalid address', async () => {
        const { page, element } = await open();
        type(element, 'email', 'not-an-address');
        await page.submit();
        expect(auth.forgotPassword).not.toHaveBeenCalled();
    });
});
