import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PortalLayoutComponent } from './portal-layout.component';
import { PortalCasesComponent } from './cases/portal-cases.component';
import { PortalCaseDetailComponent } from './cases/portal-case-detail.component';
import { PortalNewCaseComponent } from './cases/portal-new-case.component';
import { PortalInvoicesComponent } from './invoices/portal-invoices.component';
import { PortalProfileComponent } from './profile/portal-profile.component';
import { PortalCase, PortalProfile, PortalService } from './portal.service';
import { authStub, openPage, session, text, type } from '../auth/auth-pages.testing';

type PortalStub = jasmine.SpyObj<PortalService>;

const PROFILE: PortalProfile = {
    contact: { id: 'k1', fullName: 'Mona Adel', title: 'CFO', email: 'mona@customer.test', phone: '+966 1', mobile: null },
    account: { id: 'a1', name: 'Customer Co', email: 'info@customer.test', phone: null, url: 'customer.test',
        billingStreet: 'King Fahd Rd 1', billingCity: 'Riyadh', billingCountry: 'Saudi Arabia' },
};
const CASE: PortalCase = {
    id: '11111111-2222-4333-8444-555555555555', subject: 'Printer offline', description: 'Since this morning\nSecond line',
    status: 'New', priority: 'High', origin: 'Portal', createdAt: '2026-11-27T09:00:00Z', lastModified: null,
};
const httpError = (status: number, title?: string, errors?: object) =>
    new HttpErrorResponse({ status, error: { title, errors } });

function portalStub(): PortalStub {
    return jasmine.createSpyObj<PortalService>('PortalService', ['me', 'cases', 'getCase', 'openCase', 'invoices', 'reset']);
}

async function open<T>(component: Type<T>, path: string, url: string, portal: PortalStub, auth = authStub()) {
    return openPage(component, path, url, auth, [{ provide: PortalService, useValue: portal }]);
}

describe('PortalLayoutComponent (portal frame)', () => {
    it('shows the customer\'s contact name and e-mail, the portal navigation and a working log out', async () => {
        const portal = portalStub();
        portal.me.and.returnValue(of(PROFILE));
        const auth = authStub();
        Object.assign(auth, { session: session({ userType: 'PortalCustomer', name: null, email: 'mona@customer.test' }) });
        auth.logout.and.resolveTo();
        const { page, element, router } = await open(PortalLayoutComponent, 'portal', '/portal', portal, auth);

        expect(text(element, '[data-test=portal-user-name]')).toBe('Mona Adel');
        expect(text(element, '[data-test=portal-user-email]')).toBe('mona@customer.test');
        const links = Array.from(element.querySelectorAll('nav a')).map(a => a.getAttribute('href'));
        expect(links).toEqual(['/portal/cases', '/portal/invoices', '/portal/profile']);
        expect(element.querySelector('app-sidebar, app-header')).toBeNull();

        await page.logOut();
        expect(auth.logout).toHaveBeenCalledTimes(1);
        expect(portal.reset).toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('falls back to the e-mail when the profile cannot be read', async () => {
        const portal = portalStub();
        portal.me.and.returnValue(throwError(() => httpError(403, 'PortalAccessUnavailable')));
        const auth = authStub();
        Object.assign(auth, { session: session({ userType: 'PortalCustomer', name: null, email: 'x@customer.test' }) });
        const { element } = await open(PortalLayoutComponent, 'portal', '/portal', portal, auth);
        expect(text(element, '[data-test=portal-user-name]')).toBe('x@customer.test');
    });
});

describe('PortalProfileComponent (/portal/profile)', () => {
    it('shows the contact and the company', async () => {
        const portal = portalStub();
        portal.me.and.returnValue(of(PROFILE));
        const { element } = await open(PortalProfileComponent, 'portal/profile', '/portal/profile', portal);
        expect(text(element, '[data-test=contact-name]')).toBe('Mona Adel');
        expect(text(element, '[data-test=contact-email]')).toBe('mona@customer.test');
        expect(text(element, '[data-test=account-name]')).toBe('Customer Co');
        expect(text(element, '[data-test=account-address]')).toBe('King Fahd Rd 1, Riyadh, Saudi Arabia');
    });

    it('says when the contact has no company, and explains unavailable access', async () => {
        const portal = portalStub();
        portal.me.and.returnValue(of({ ...PROFILE, account: null }));
        const { element } = await open(PortalProfileComponent, 'portal/profile', '/portal/profile', portal);
        expect(element.querySelector('[data-test=no-account]')).not.toBeNull();

        const denied = portalStub();
        denied.me.and.returnValue(throwError(() => httpError(403, 'PortalAccessUnavailable')));
        TestBed.resetTestingModule();
        const second = await open(PortalProfileComponent, 'portal/profile', '/portal/profile', denied);
        expect(text(second.element, '[data-test=error]')).toContain('portal access is not active');
    });
});

describe('PortalCasesComponent (/portal/cases)', () => {
    it('lists the cases with links to each', async () => {
        const portal = portalStub();
        portal.cases.and.returnValue(of([CASE, { ...CASE, id: 'c2', subject: 'Second', status: 'Closed', priority: 'Low' }]));
        const { element } = await open(PortalCasesComponent, 'portal/cases', '/portal/cases', portal);
        const rows = element.querySelectorAll('[data-test=case-row]');
        expect(rows.length).toBe(2);
        expect(rows[0].textContent).toContain('Printer offline');
        expect(rows[0].textContent).toContain('High');
        expect(element.querySelector('[data-test=case-link]')!.getAttribute('href')).toBe(`/portal/cases/${CASE.id}`);
        expect(element.querySelector('[data-test=new-case]')).not.toBeNull();
    });

    it('shows an empty state and errors', async () => {
        const portal = portalStub();
        portal.cases.and.returnValue(of([]));
        const { element } = await open(PortalCasesComponent, 'portal/cases', '/portal/cases', portal);
        expect(text(element, '[data-test=empty]')).toContain('No cases yet');

        TestBed.resetTestingModule();
        const failing = portalStub();
        failing.cases.and.returnValue(throwError(() => httpError(0)));
        const second = await open(PortalCasesComponent, 'portal/cases', '/portal/cases', failing);
        expect(text(second.element, '[data-test=error]')).toContain('cannot be reached');
    });
});

describe('PortalCaseDetailComponent (/portal/cases/:id)', () => {
    it('shows the case, and the "received" note right after opening it', async () => {
        const portal = portalStub();
        portal.getCase.and.returnValue(of(CASE));
        const { element } = await open(PortalCaseDetailComponent, 'portal/cases/:id', `/portal/cases/${CASE.id}?created=1`, portal);
        expect(portal.getCase).toHaveBeenCalledOnceWith(CASE.id);
        expect(text(element, '[data-test=subject]')).toBe('Printer offline');
        expect(text(element, '[data-test=status]')).toBe('New');
        expect(element.querySelector('[data-test=description]')!.textContent).toContain('Since this morning\nSecond line');
        expect(element.querySelector('[data-test=created]')).not.toBeNull();
    });

    it('shows "not found" for a 404 (another customer\'s case or none)', async () => {
        const portal = portalStub();
        portal.getCase.and.returnValue(throwError(() => httpError(404, 'NotFound')));
        const { element } = await open(PortalCaseDetailComponent, 'portal/cases/:id', '/portal/cases/somebody-elses', portal);
        expect(text(element, '[data-test=not-found]')).toContain('does not exist or is not one of your company');
        expect(element.querySelector('[data-test=subject], [data-test=error]')).toBeNull();
        expect(element.querySelector('[data-test=back]')!.getAttribute('href')).toBe('/portal/cases');
    });
});

describe('PortalNewCaseComponent (/portal/cases/new)', () => {
    const openForm = (portal: PortalStub) => open(PortalNewCaseComponent, 'portal/cases/new', '/portal/cases/new', portal);

    it('sends the request and opens the new case', async () => {
        const portal = portalStub();
        portal.openCase.and.returnValue(of(CASE));
        const { page, element, router } = await openForm(portal);
        type(element, 'subject', 'Printer offline');
        type(element, 'description', 'Since this morning');
        page.form.controls.priority.setValue('High');
        await page.submit();
        expect(portal.openCase).toHaveBeenCalledOnceWith({ subject: 'Printer offline', description: 'Since this morning', priority: 'High' });
        expect(router.navigate).toHaveBeenCalledWith(['/portal/cases', CASE.id], { queryParams: { created: 1 } });
    });

    it('needs a subject (not just spaces) and starts at Medium', async () => {
        const portal = portalStub();
        const { page, fixture, element } = await openForm(portal);
        expect(page.form.controls.priority.value).toBe('Medium');
        type(element, 'subject', '   ');
        await page.submit();
        fixture.detectChanges();
        expect(portal.openCase).not.toHaveBeenCalled();
        expect(text(element, '[data-test=subject-error]')).toContain('A subject');
    });

    it('shows the API\'s field errors and other failures', async () => {
        const portal = portalStub();
        portal.openCase.and.returnValue(throwError(() => httpError(400, 'One or more validation errors occurred.', { subject: ['A subject is required (at most 200 characters).'] })));
        const { page, fixture, element } = await openForm(portal);
        type(element, 'subject', 'x');
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=subject-error]')).toBe('A subject is required (at most 200 characters).');

        portal.openCase.and.returnValue(throwError(() => httpError(403, 'PortalAccessUnavailable')));
        type(element, 'subject', 'y');
        await page.submit();
        fixture.detectChanges();
        expect(text(element, '[data-test=error]')).toContain('portal access is not active');
    });
});

describe('PortalInvoicesComponent (/portal/invoices)', () => {
    it('lists the invoices with their amounts', async () => {
        const portal = portalStub();
        portal.invoices.and.returnValue(of([
            { id: 'i1', invoiceNumber: 'INV-0001', invoiceDate: '2026-11-01', dueDate: '2026-12-01', totalAmount: 1250.5, currency: 'SAR' },
            { id: 'i2', invoiceNumber: 'INV-0002', invoiceDate: '2026-10-01', dueDate: '2026-11-01', totalAmount: 99, currency: null },
        ]));
        const { element } = await open(PortalInvoicesComponent, 'portal/invoices', '/portal/invoices', portal);
        const rows = element.querySelectorAll('[data-test=invoice-row]');
        expect(rows.length).toBe(2);
        expect(text(rows[0] as HTMLElement, '[data-test=invoice-number]')).toBe('INV-0001');
        expect(text(rows[0] as HTMLElement, '[data-test=invoice-amount]')).toBe('SAR1,250.50');
        expect(text(rows[1] as HTMLElement, '[data-test=invoice-amount]')).toBe('99.00');
    });

    it('shows an empty state', async () => {
        const portal = portalStub();
        portal.invoices.and.returnValue(of([]));
        const { element } = await open(PortalInvoicesComponent, 'portal/invoices', '/portal/invoices', portal);
        expect(text(element, '[data-test=empty]')).toBe('No invoices yet.');
    });
});

