import { Provider, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthError, AuthService } from '../../core/service/auth.service';
import { AuthSession } from '../../core/auth/auth-session.store';

export type AuthStub = jasmine.SpyObj<AuthService>;

/** An AuthService whose calls the test decides. */
export function authStub(): AuthStub {
    return jasmine.createSpyObj<AuthService>('AuthService',
        ['login', 'signup', 'confirmEmail', 'acceptInvite', 'forgotPassword', 'resetPassword', 'logout', 'endSession']);
}

export function session(overrides: Partial<AuthSession> = {}): AuthSession {
    return {
        userId: 'u1', tenantId: 't1', userType: 'InternalStaff', roles: [], email: 'staff@example.com', name: 'Staff User',
        expiresAt: new Date(Date.now() + 3600_000), ...overrides,
    };
}

export function authError(status: number, title: string | null = null, errors: Record<string, string[]> = {}, retryAfter: number | null = null): AuthError {
    return new AuthError(status, title, null, errors, retryAfter);
}

/** Opens `url` (with its query) on `component` through the real router, as a link would. */
export async function openPage<T>(component: Type<T>, path: string, url: string, auth: AuthStub, providers: Provider[] = []):
    Promise<{ page: T; fixture: ComponentFixture<unknown>; router: Router; element: HTMLElement }> {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path, component }, { path: '**', children: [] }]),
            provideNoopAnimations(),
            { provide: AuthService, useValue: auth },
            ...providers,
        ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(url, component);
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    harness.detectChanges();
    return { page, fixture: harness.fixture, router, element: harness.routeNativeElement as HTMLElement };
}

/** Types into an input (by id) and lets the form see it. */
export function type(element: HTMLElement, id: string, value: string): void {
    const input = element.querySelector<HTMLInputElement>(`#${id}`);
    if (!input) { throw new Error(`no input #${id}`); }
    input.value = value;
    input.dispatchEvent(new Event('input'));
}

export function text(element: HTMLElement, selector: string): string {
    return element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
