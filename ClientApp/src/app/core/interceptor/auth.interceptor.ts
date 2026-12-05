import { Injectable } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, from, Observable, of, switchMap, throwError } from 'rxjs';
import { environment, getBaseUrl } from 'src/environments/environment';
import { AuthService } from '../service/auth.service';
import { authMode, AuthUtils } from './auth.utils';
import { SUPPRESS_AUTH_REDIRECT } from './error-handler.interceptor';

/** Where a visitor goes to sign in (with ?returnUrl=). */
export const LOGIN_URL = '/auth/login';

/** The tenant placeholder getUrl() puts in every CRM URL. */
export const TENANT_PLACEHOLDER = '__tenant__';

/** The anonymous /api/auth endpoints. /api/auth/me is not one: it needs the access token. */
export const ANONYMOUS_AUTH_PATHS: readonly string[] = [
    'login', 'refresh', 'logout', 'signup', 'confirm-email', 'forgot-password', 'reset-password', 'accept-invite',
];

const ANONYMOUS_AUTH_URL = new RegExp(`/api/auth/(${ANONYMOUS_AUTH_PATHS.join('|')})/?$`, 'i');

/** Public endpoints and static files: sent as they are (no token, no refresh, no redirect). */
export function isSkippedUrl(url: string): boolean {
    const path = url.split(/[?#]/)[0];
    return ANONYMOUS_AUTH_URL.test(path) || /\/api\/dev\//i.test(path) || /(^|\/)assets\//i.test(path);
}

/** A request to the MyCRM API (the only place the access token is sent). */
export function isApiUrl(url: string): boolean {
    const base = getBaseUrl().replace(/\/+$/, '');
    return url.startsWith(`${base}/`) || url.startsWith('/api/');
}

/**
 * For every API request: fills in the tenant (the signed-in user's "tid"; the dev tenant only while signed out in
 * backend-auto-sign-in mode) and adds the access token. A token about to expire is refreshed first. On a 401 the
 * request is retried once after a refresh (single-flight: parallel 401s share one refresh); when the sign-in cannot
 * be refreshed, the session ends and the visitor is sent to sign in, unless the request asked not to be
 * (SUPPRESS_AUTH_REDIRECT). Other errors, 403 included (TenantMismatch, TenantInactive, PortalAccessUnavailable),
 * pass through untouched: they do not end the sign-in.
 */
@Injectable()
export class AuthInterceptor implements HttpInterceptor {
    constructor(private readonly auth: AuthService, private readonly router: Router) { }

    intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
        if (isSkippedUrl(req.url)) {
            return next.handle(req);
        }
        return this.ensureFreshToken().pipe(
            switchMap(() => next.handle(this.authorize(req))),
            catchError((error: unknown) => error instanceof HttpErrorResponse && error.status === 401 && isApiUrl(req.url)
                ? this.recover(req, next, error)
                : throwError(() => error)),
        );
    }

    /** The request with its tenant filled in and the current access token attached. */
    private authorize(req: HttpRequest<unknown>): HttpRequest<unknown> {
        let url = req.url;
        if (url.includes(TENANT_PLACEHOLDER)) {
            const tenant = this.auth.session?.tenantId
                ?? (authMode() === 'backend-auto-sign-in' ? environment.localTenant : null);
            if (tenant) {
                url = url.replace(`/${TENANT_PLACEHOLDER}/`, `/${tenant}/`).replace(`{${TENANT_PLACEHOLDER}}`, tenant);
            }
        }
        const token = this.auth.accessToken;
        return req.clone({
            url,
            setHeaders: token && isApiUrl(url) ? { Authorization: `Bearer ${token}` } : {},
        });
    }

    /** Refreshes first when the access token expires within 10 seconds (saves a 401 round trip). */
    private ensureFreshToken(): Observable<unknown> {
        const token = this.auth.accessToken;
        return token && AuthUtils.isTokenExpired(token, 10) && this.auth.hasSession
            ? from(this.auth.refresh())
            : of(null);
    }

    /** A 401: refresh and send again, once (errors of the retry go straight to the caller). */
    private recover(req: HttpRequest<unknown>, next: HttpHandler, error: HttpErrorResponse): Observable<HttpEvent<unknown>> {
        if (!this.auth.hasSession) {
            this.signInAgain(req);
            return throwError(() => error);
        }
        return from(this.auth.refresh()).pipe(switchMap(result => {
            if (result === 'ok') {
                return next.handle(this.authorize(req));
            }
            if (result === 'invalid') {
                this.signInAgain(req);
            }
            return throwError(() => error); // 'unavailable': still signed in; the caller sees the 401
        }));
    }

    private signInAgain(req: HttpRequest<unknown>): void {
        this.auth.endSession();
        if (req.context.get(SUPPRESS_AUTH_REDIRECT) || this.router.url.startsWith('/auth/')) {
            return;
        }
        const returnUrl = this.router.url && this.router.url !== '/' ? this.router.url : undefined;
        void this.router.navigate([LOGIN_URL], { queryParams: returnUrl ? { returnUrl } : {} });
    }
}
