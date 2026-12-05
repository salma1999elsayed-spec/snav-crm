import { ConfirmEmailComponent } from './confirm-email.component';
import { AuthStub, authError, authStub, openPage, text } from '../auth-pages.testing';
import { settle } from '../../../core/auth/auth.testing';

describe('ConfirmEmailComponent (/auth/confirm-email)', () => {
    let auth: AuthStub;

    beforeEach(() => auth = authStub());

    const open = async (query: string) => {
        const opened = await openPage(ConfirmEmailComponent, 'auth/confirm-email', `/auth/confirm-email${query}`, auth);
        await settle();
        opened.fixture.detectChanges();
        return opened;
    };

    it('confirms with the link\'s userId and token and offers sign-in', async () => {
        auth.confirmEmail.and.resolveTo({ tenantId: 't1', slug: 'acme', status: 'Active' });
        const { element } = await open('?userId=u1&token=CfDJ8%2Ba%2Fb%3D%3D');
        expect(auth.confirmEmail).toHaveBeenCalledOnceWith('u1', 'CfDJ8+a/b==');
        expect(text(element, '[data-test=done]')).toContain('acme');
        expect(element.querySelector('p-button')).not.toBeNull();
    });

    it('without both parameters calls nothing and says the link is incomplete', async () => {
        const { element } = await open('?userId=u1');
        expect(auth.confirmEmail).not.toHaveBeenCalled();
        expect(text(element, '[data-test=error]')).toContain('incomplete');
    });

    it('explains an invalid or expired link', async () => {
        auth.confirmEmail.and.rejectWith(authError(400, 'InvalidConfirmation'));
        const { element } = await open('?userId=u1&token=t');
        expect(text(element, '[data-test=error]')).toContain('invalid or has expired');
        expect(element.textContent).not.toContain('Try again');
    });

    it('offers to try again when the server could not be reached', async () => {
        auth.confirmEmail.and.rejectWith(authError(0));
        const { page, fixture, element } = await open('?userId=u1&token=t');
        expect(text(element, '[data-test=error]')).toContain('cannot be reached');
        auth.confirmEmail.and.resolveTo({ tenantId: 't1', slug: 'acme', status: 'Active' });
        await page.confirm();
        fixture.detectChanges();
        expect(auth.confirmEmail).toHaveBeenCalledTimes(2);
        expect(page.state).toBe('done');
    });
});
