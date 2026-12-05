import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, distinctUntilChanged, map, shareReplay, skip } from 'rxjs';
import { getBaseUrl } from 'src/environments/environment';
import { AuthSessionStore } from '../../core/auth/auth-session.store';
import { TENANT_PLACEHOLDER } from '../../core/interceptor/auth.interceptor';

// ---- the API's portal contracts (Services/CRM/Portal) ----

export interface PortalContact {
    id: string;
    fullName: string | null;
    title: string | null;
    email: string | null;
    phone: string | null;
    mobile: string | null;
}

export interface PortalAccount {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    url: string | null;
    billingStreet: string | null;
    billingCity: string | null;
    billingCountry: string | null;
}

export interface PortalProfile {
    contact: PortalContact;
    account: PortalAccount | null;
}

export interface PortalCase {
    id: string;
    subject: string;
    description: string | null;
    status: string;
    priority: string;
    origin: string | null;
    createdAt: string;
    lastModified: string | null;
}

export interface PortalInvoice {
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    dueDate: string;
    totalAmount: number;
    currency: string | null;
}

export type PortalPriority = 'Low' | 'Medium' | 'High';

export interface PortalNewCase {
    subject: string;
    description?: string | null;
    priority?: PortalPriority;
}

export const PORTAL_PRIORITIES: readonly PortalPriority[] = ['Low', 'Medium', 'High'];

/** api/{tenant}/portal/v1/{path}; AuthInterceptor fills in the tenant from the portal user's token. */
export function portalUrl(path: string): string {
    const base = getBaseUrl().replace(/\/+$/, '');
    return `${base.endsWith('/api') ? base : `${base}/api`}/${TENANT_PLACEHOLDER}/portal/v1/${path}`;
}

/** What to tell the customer when a portal call fails; `what` names the thing that was asked for. */
export function portalErrorMessage(error: unknown, what = 'this page'): string {
    if (error instanceof HttpErrorResponse) {
        if (error.status === 403 && error.error?.title === 'PortalAccessUnavailable') {
            return 'Your portal access is not active. Please contact the company that invited you.';
        }
        if (error.status === 403) { return 'You do not have access to the portal.'; }
        if (error.status === 404) { return `We could not find ${what}.`; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Something went wrong while loading ${what}. Try again in a moment.`;
}

/**
 * The customer portal API: the signed-in contact's profile, their account's cases (read and open) and invoices.
 * The API limits everything to the caller's own contact and account; a record outside it is a 404.
 */
@Injectable({ providedIn: 'root' })
export class PortalService {
    private readonly http = inject(HttpClient);
    private profile$: Observable<PortalProfile> | null = null;

    constructor() {
        // A different (or no) user from now on: never show the previous customer's profile.
        inject(AuthSessionStore).session$
            .pipe(map(session => session?.userId ?? null), distinctUntilChanged(), skip(1))
            .subscribe(() => this.reset());
    }

    /** GET me. Kept for the page's lifetime (the header and the profile page both use it); a failure is not kept. */
    me(): Observable<PortalProfile> {
        if (!this.profile$) {
            const request = this.http.get<PortalProfile>(portalUrl('me')).pipe(shareReplay({ bufferSize: 1, refCount: false }));
            this.profile$ = request;
            request.subscribe({ error: () => { if (this.profile$ === request) { this.profile$ = null; } } });
        }
        return this.profile$;
    }

    /** Forgets the cached profile (on sign-out, so the next customer never sees it). */
    reset(): void {
        this.profile$ = null;
    }

    /** GET cases, newest first. */
    cases(): Observable<PortalCase[]> {
        return this.http.get<PortalCase[]>(portalUrl('cases'));
    }

    /** GET cases/{id}; a case of another customer, or none, is a 404. */
    getCase(id: string): Observable<PortalCase> {
        return this.http.get<PortalCase>(portalUrl(`cases/${encodeURIComponent(id)}`));
    }

    /** POST cases → 201 with the new case (origin "Portal", status "New"). */
    openCase(request: PortalNewCase): Observable<PortalCase> {
        return this.http.post<PortalCase>(portalUrl('cases'), {
            subject: request.subject.trim(),
            description: request.description?.trim() || null,
            priority: request.priority ?? 'Medium',
        });
    }

    /** GET invoices, newest first (none when the contact has no account). */
    invoices(): Observable<PortalInvoice[]> {
        return this.http.get<PortalInvoice[]>(portalUrl('invoices')).pipe(map(list => list ?? []));
    }
}
