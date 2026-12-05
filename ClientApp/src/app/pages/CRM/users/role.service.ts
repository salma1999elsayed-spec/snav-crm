import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { describeApiError, unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';

export interface CrmRole {
  id: string;
  name: string;
  /** The role this one reports to; empty at the top of the hierarchy. */
  parentRoleId: string;
}

/** A role with its depth in the hierarchy, for showing it as an indented tree. */
export interface RoleTreeRow extends CrmRole {
  depth: number;
}

/**
 * The CRM role hierarchy (CRMRoles). A user sees the records of the users in the roles below
 * theirs, and a discount request can be approved by someone in a higher role than the requester.
 */
@Injectable({ providedIn: 'root' })
export class RoleService {

  constructor(private http: HttpClient) { }

  /** Null when the gateway does not have the route yet. */
  list(): Observable<CrmRole[] | null> {
    return this.http.post<unknown>(getUrl('Roles') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body).map(fromServer)),
      catchError(err => isUnreachable(err) ? of(null) : throwError(() => new Error(describe(err)))),
    );
  }

  create(name: string, parentRoleId: string | null): Observable<CrmRole> {
    return this.http.post<unknown>(getUrl('Roles'), { name: name.trim(), parentRoleId: parentRoleId || '' }).pipe(
      map(body => fromServer(unwrapEnvelope<any>(body))),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Roles') + id).pipe(
      map(body => {
        const status = (body as any)?.status;
        if (typeof status === 'number' && status >= 400) {
          throw { error: { title: (body as any).title ?? null, errors: (body as any).errors ?? null } };
        }
      }),
      catchError(err => throwError(() => new Error(describe(err)))),
    );
  }
}

/** Each role under its parent, by name; a role whose parent is missing shows at the top. */
export function roleTree(roles: CrmRole[]): RoleTreeRow[] {
  const ids = new Set(roles.map(r => r.id));
  const children = (parentId: string) => roles
    .filter(r => (ids.has(r.parentRoleId) ? r.parentRoleId : '') === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows: RoleTreeRow[] = [];
  const walk = (parentId: string, depth: number, seen: Set<string>) => {
    for (const role of children(parentId)) {
      if (seen.has(role.id)) { continue; }
      seen.add(role.id);
      rows.push({ ...role, depth });
      walk(role.id, depth + 1, seen);
    }
  };
  walk('', 0, new Set());
  return rows;
}

function fromServer(row: any): CrmRole {
  return { id: row?.id ?? '', name: row?.name ?? '', parentRoleId: row?.parentRoleId ?? '' };
}

function isUnreachable(err: unknown): boolean {
  return err instanceof HttpErrorResponse && (err.status === 0 || err.status === 404 || err.status === 405);
}

function describe(err: any): string {
  if (err instanceof HttpErrorResponse) { return describeApiError(err); }
  const errors = err?.error?.errors;
  if (errors && typeof errors === 'object') {
    return Object.values(errors).map(v => Array.isArray(v) ? v.join(' ') : String(v)).join(' ');
  }
  return err?.error?.title || err?.message || 'The server did not accept the change.';
}
