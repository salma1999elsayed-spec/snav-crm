import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { SignupComponent } from './signup.component';
import { AuthStub, authError, authStub, openPage, text, type } from '../auth-pages.testing';

describe('SignupComponent (/auth/signup)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = () => openPage(SignupComponent, 'auth/signup', '/auth/signup', auth);
    const fill = (element: HTMLElement, overrides: Record<string, string> = {}) => {
        const values = { companyName: 'Acme Ltd', slug: '', email: 'owner@acme.test', password: 'Valid-Passw0rd!', displayName: 'Owner', ...overrides };
        for (const [id, value] of Object.entries(values)) { type(element, id, value); }
    };

    it('on 202 shows "check your e-mail" for the address', async () => {
        auth.signup.and.resolveTo({ status: 'PendingVerification', message: 'Check your e-mail' });
        const { page, fixture, element } = await open();
        fill(element, { slug: 'acme' });
        await page.submit();
        fixture.detectChanges();
        expect(auth.signup).toHaveBeenCalledWith({ companyName: 'Acme Ltd', slug: 'acme', email: 'owner@acme.test', password: 'Valid-Passw0rd!', displayName: 'Owner' });
        expect(text(element, '[data-test=sent]')).toContain('owner@acme.test');
        expect(element.querySelector('form')).toBeNull();
    });

    it('links to the confirmation when a Development API returns it, and only then', async () => {
        auth.signup.and.resolveTo({ status: 'PendingVerification', message: '', devConfirmation: { userId: 'u-1', token: 'a+b/c=' } });
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=dev-confirmation]')).toContain('no e-mail is sent');
        const link = fixture.debugElement.query(By.css('[data-test=dev-confirm-link]')).injector.get(RouterLink);
        expect(TestBed.inject(Router).serializeUrl(link.urlTree!)).toBe('/auth/confirm-email?userId=u-1&token=a%2Bb%2Fc%3D');
    });

    it('shows no confirmation link without one (any other API, or an address that has an account)', async () => {
        auth.signup.and.resolveTo({ status: 'PendingVerification', message: '' });
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(element.querySelector('[data-test=sent]')).not.toBeNull();
        expect(element.querySelector('[data-test=dev-confirmation]')).toBeNull();
        expect(element.querySelector('[data-test=dev-confirm-link]')).toBeNull();
    });

    it('sends no slug when it is left empty', async () => {
        auth.signup.and.resolveTo({ status: 'PendingVerification', message: '' });
        const { page, element } = await open();
        fill(element, { displayName: '' });
        await page.submit();
        expect(auth.signup.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ slug: null, displayName: null }));
    });

    it('checks the form first: password rules and slug format', async () => {
        const { page, fixture, element } = await open();
        fill(element, { password: 'short', slug: 'Bad Slug' });
        await page.submit();
        fixture.detectChanges();
        expect(auth.signup).not.toHaveBeenCalled();
        expect(text(element, '[data-test=password-error]')).toContain('does not meet the rules');
        expect(text(element, '[data-test=slug-error]')).toContain('not in the expected format');
        expect(element.querySelectorAll('.password-rules li.met').length).toBe(1); // only "a lower-case letter"
    });

    it('shows the API\'s field errors on the fields', async () => {
        auth.signup.and.rejectWith(authError(400, null, { email: ['A valid e-mail address is required.'], account: ['Rejected by policy.'] }));
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=email-error]')).toBe('A valid e-mail address is required.');
        expect(text(element, '[data-test=error]')).toContain('Rejected by policy.');
    });

    it('marks a taken workspace address (409 SlugTaken)', async () => {
        auth.signup.and.rejectWith(authError(409, 'SlugTaken'));
        const { page, fixture, element } = await open();
        fill(element, { slug: 'taken' });
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=slug-error]')).toContain('taken');
        expect(element.querySelector('[data-test=error]')).toBeNull();
    });

    it('explains too many sign-ups', async () => {
        auth.signup.and.rejectWith(authError(429, 'TooManyRequests', {}, 3600));
        const { page, fixture, element } = await open();
        fill(element);
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=error]')).toContain('3600 seconds');
    });
});
