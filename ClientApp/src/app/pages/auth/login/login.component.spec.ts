import { LoginComponent } from './login.component';
import { AuthStub, authError, authStub, openPage, session, text, type } from '../auth-pages.testing';

describe('LoginComponent (/auth/login)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = (query = '') => openPage(LoginComponent, 'auth/login', `/auth/login${query}`, auth);
    const signIn = async (element: HTMLElement, fixture: { detectChanges(): void }, page: LoginComponent) => {
        type(element, 'email', ' staff@example.com ');
        type(element, 'password', 'Secret-Passw0rd!');
        await page.submit();
        fixture.detectChanges();
    };

    it('signs in and goes back to the requested page', async () => {
        auth.login.and.resolveTo(session());
        const { page, fixture, router, element } = await open('?returnUrl=%2Fcrm%2Fopportunities');
        await signIn(element, fixture, page);
        expect(auth.login).toHaveBeenCalledWith('staff@example.com', 'Secret-Passw0rd!');
        expect(router.navigateByUrl).toHaveBeenCalledWith('/crm/opportunities');
    });

    it('sends staff home without a return URL, and never to another site', async () => {
        auth.login.and.resolveTo(session());
        const { page, fixture, router, element } = await open('?returnUrl=https%3A%2F%2Fevil.example%2F');
        await signIn(element, fixture, page);
        expect(router.navigateByUrl).toHaveBeenCalledWith('/crm');
    });

    it('sends a portal customer to the portal', async () => {
        auth.login.and.resolveTo(session({ userType: 'PortalCustomer' }));
        const { page, fixture, router, element } = await open('?returnUrl=%2Fcrm%2Fleads');
        await signIn(element, fixture, page);
        expect(router.navigateByUrl).toHaveBeenCalledWith('/portal');
    });

    it('a page that cannot be opened after sign-in is not shown as a failed sign-in', async () => {
        auth.login.and.resolveTo(session({ userType: 'PortalCustomer' }));
        const { page, fixture, router, element } = await open();
        (router.navigateByUrl as jasmine.Spy).and.rejectWith(new Error('NG04002: Cannot match any routes'));
        await signIn(element, fixture, page);
        expect(page.error).toBeNull();
        expect(text(element, '[data-test=notice]')).toContain('You are signed in, but /portal could not be opened.');
        expect(page.busy).toBeFalse();
    });

    it('does not call the API with an incomplete form', async () => {
        const { page, fixture, element } = await open();
        await page.submit();
        fixture.detectChanges();
        expect(auth.login).not.toHaveBeenCalled();
        expect(element.textContent).toContain('E-mail is required.');
        expect(element.textContent).toContain('Password is required.');
    });

    it('explains wrong credentials and clears the password', async () => {
        auth.login.and.rejectWith(authError(401, 'InvalidCredentials'));
        const { page, fixture, element } = await open();
        await signIn(element, fixture, page);
        expect(text(element, '[data-test=error]')).toContain('incorrect');
        expect(page.form.controls.password.value).toBe('');
        expect(page.form.controls.email.value.trim()).toBe('staff@example.com');
    });

    it('explains an inactive workspace', async () => {
        auth.login.and.rejectWith(authError(403, 'TenantInactive'));
        const { page, fixture, element } = await open();
        await signIn(element, fixture, page);
        expect(text(element, '[data-test=error]')).toContain('workspace is not active');
    });

    it('on 429 counts down Retry-After and keeps the button disabled until then', async () => {
        auth.login.and.rejectWith(authError(429, 'TooManyRequests', {}, 3));
        const { page, fixture, element } = await open();
        jasmine.clock().install();
        try {
            await signIn(element, fixture, page);
            const button = () => element.querySelector<HTMLButtonElement>('[data-test=submit] button')!;
            expect(page.retryIn).toBe(3);
            expect(button().disabled).toBeTrue();
            expect(text(element, '[data-test=error]')).toContain('Try again in 3 s');

            jasmine.clock().tick(1000);
            fixture.detectChanges();
            expect(page.retryIn).toBe(2);
            await page.submit(); // ignored while waiting
            expect(auth.login).toHaveBeenCalledTimes(1);

            jasmine.clock().tick(2000);
            fixture.detectChanges();
            expect(page.retryIn).toBe(0);
            expect(button().disabled).toBeFalse();
            expect(page.error).toBeNull();
        } finally {
            jasmine.clock().uninstall();
        }
    });

    it('shows the notice of the page that sent the user here, with their e-mail filled in', async () => {
        const { page, element } = await open('?notice=password-set&email=new%40example.com');
        expect(text(element, '[data-test=notice]')).toContain('Your password is set');
        expect(page.form.controls.email.value).toBe('new@example.com');
    });

    it('links to sign-up and forgot password', async () => {
        const { element } = await open();
        const links = Array.from(element.querySelectorAll('a')).map(a => a.getAttribute('href'));
        expect(links).toContain('/auth/forgot-password');
        expect(links).toContain('/auth/signup');
    });
});
