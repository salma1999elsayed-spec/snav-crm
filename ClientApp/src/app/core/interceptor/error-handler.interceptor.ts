import { Injectable } from '@angular/core';
import { HttpContextToken, HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { isUnavailableEndpoint } from '../../shared/missing-endpoint';

/** Set on a request whose 401 must not send the visitor to sign in (AuthInterceptor still refreshes and retries). */
export const SUPPRESS_AUTH_REDIRECT = new HttpContextToken<boolean>(() => false);

/**
 * Logs server errors. It never touches the sign-in or the browser's storage: 401s are AuthInterceptor's, and a 403
 * (TenantMismatch, TenantInactive, PortalAccessUnavailable, a record the user may not change) is an answer for
 * the page that asked, not a reason to sign out.
 */
@Injectable()
export class ErrorHandlerInterceptor implements HttpInterceptor {
  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    return next.handle(request).pipe(catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        if (isUnavailableEndpoint(error)) {
          // A route this server does not have (the standalone backend lacks some sub-panels' endpoints): the shared
          // readers show an empty state for it, so it is no warning.
          console.debug(`HTTP ${error.status} (endpoint not available):`, error.url);
        } else if (error.status === 404) {
          console.warn('HTTP 404 Not Found:', error.url);
        } else if (error.status >= 500) {
          console.error(`HTTP ${error.status} Server Error:`, error.url);
        }
      }
      return throwError(() => error);
    }));
  }
}
