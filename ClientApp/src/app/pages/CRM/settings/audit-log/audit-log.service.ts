import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's audit log contracts (Services/CRM/Audit) ----

export const AUDIT_ACTIONS = ['Create', 'Update', 'Delete', 'Login', 'LoginFailed', 'Logout', 'Export'] as const;
export type AuditAction = typeof AUDIT_ACTIONS[number];

export interface AuditChange {
    field: string;
    old: string | null;
    new: string | null;
}

export interface AuditLogItem {
    id: string;
    createdAt: string;
    action: string;
    actorType: string;
    actorId: string | null;
    actorEmail: string | null;
    actorName: string | null;
    ipAddress: string | null;
    entityName: string | null;
    entityId: string | null;
    changes: AuditChange[];
    correlationId: string | null;
}

export interface AuditLogPage {
    items: AuditLogItem[];
    pageIndex: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
}

/** The filters of the page and the export; empty values are not sent. `to` is exclusive (the API's rule). */
export interface AuditLogFilter {
    from?: Date | null;
    to?: Date | null;
    actorId?: string | null;
    action?: string | null;
    entityName?: string | null;
    entityId?: string | null;
}

export interface AuditExportFile {
    blob: Blob;
    fileName: string;
}

/** api/{tenant}/CRM/AuditLog/v1[/path]; AuthInterceptor fills in the tenant. */
export function auditLogUrl(path = ''): string {
    const base = getUrl('AuditLog').replace(/\/+$/, '');
    return path ? `${base}/${path}` : base;
}

/** The query string of a filter: trimmed text, dates as ISO 8601 (UTC). */
export function auditParams(filter: AuditLogFilter): HttpParams {
    let params = new HttpParams();
    const set = (name: string, value: string | null | undefined) => {
        const text = value?.trim();
        if (text) { params = params.set(name, text); }
    };
    set('from', filter.from ? filter.from.toISOString() : null);
    set('to', filter.to ? filter.to.toISOString() : null);
    set('actorId', filter.actorId);
    set('action', filter.action);
    set('entityName', filter.entityName);
    set('entityId', filter.entityId);
    return params;
}

/**
 * The file name of a Content-Disposition header (`filename*=UTF-8''…` first, then `filename=`), or null. Cross-origin
 * the browser only shows the header when the API exposes it; the caller then names the file itself.
 */
export function fileNameFrom(contentDisposition: string | null): string | null {
    if (!contentDisposition) { return null; }
    const extended = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(contentDisposition);
    if (extended) {
        try { return decodeURIComponent(extended[1].trim()); } catch { /* fall through to filename= */ }
    }
    const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(contentDisposition);
    const name = (plain?.[2] ?? plain?.[1])?.trim();
    return name ? name : null;
}

/** The name the API gives an export (audit-log-yyyyMMdd-HHmmss.csv, UTC), for when its header cannot be read. */
export function defaultExportName(now = new Date()): string {
    const two = (n: number) => String(n).padStart(2, '0');
    return `audit-log-${now.getUTCFullYear()}${two(now.getUTCMonth() + 1)}${two(now.getUTCDate())}`
        + `-${two(now.getUTCHours())}${two(now.getUTCMinutes())}${two(now.getUTCSeconds())}.csv`;
}

/** The API's problem body of a failed call; a blob response (the export) is read as text first. */
async function problemOf(error: HttpErrorResponse): Promise<{ title?: string; detail?: string; errors?: Record<string, string[]> } | null> {
    let body: unknown = error.error;
    if (body instanceof Blob) {
        try { body = await body.text(); } catch { return null; }
    }
    if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch { return null; }
    }
    return body && typeof body === 'object' ? body as { title?: string; detail?: string; errors?: Record<string, string[]> } : null;
}

/** What to tell the admin when a call fails; `what` names what was asked for. */
export async function auditErrorMessage(error: unknown, what = 'the audit log'): Promise<string> {
    if (error instanceof HttpErrorResponse) {
        const problem = await problemOf(error);
        if (error.status === 400 && problem?.title === 'ExportTooLarge') {
            return problem.detail ?? 'Too many rows for one export. Narrow the date range or add filters.';
        }
        if (error.status === 400 && problem?.errors) {
            const reasons = Object.values(problem.errors).flat();
            if (reasons.length) { return reasons.join(' '); }
        }
        if (error.status === 400) { return 'The filters are not valid. Check the dates and values.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) { return 'Only workspace administrators can see the audit log.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Something went wrong while loading ${what}. Try again in a moment.`;
}

/** The workspace's audit log (admins only; the API enforces it): a page of rows, newest first, and the CSV export. */
@Injectable({ providedIn: 'root' })
export class AuditLogService {
    private readonly http = inject(HttpClient);

    /** One page (1-based) of the rows that match. */
    page(filter: AuditLogFilter, pageIndex: number, pageSize: number): Observable<AuditLogPage> {
        const params = auditParams(filter).set('pageIndex', pageIndex).set('pageSize', pageSize);
        return this.http.get<AuditLogPage>(auditLogUrl(), { params });
    }

    /** The CSV of the rows that match, as the API sent it (bytes untouched: its UTF-8 BOM stays), and its file name. */
    export(filter: AuditLogFilter): Observable<AuditExportFile> {
        return this.http.get(auditLogUrl('export'), { params: auditParams(filter), responseType: 'blob', observe: 'response' })
            .pipe(map((response: HttpResponse<Blob>) => ({
                blob: response.body ?? new Blob([], { type: 'text/csv' }),
                fileName: fileNameFrom(response.headers.get('Content-Disposition')) ?? defaultExportName(),
            })));
    }
}

/** Saves a blob as a file through a temporary link (one place, so tests can watch it). */
@Injectable({ providedIn: 'root' })
export class FileDownloader {
    save(blob: Blob, fileName: string): void {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    }
}
