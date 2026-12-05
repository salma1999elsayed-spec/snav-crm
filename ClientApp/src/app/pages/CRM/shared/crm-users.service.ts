import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { unwrapItems } from '../api/crm-api.contract';
import { currentUserId, currentUserName, rememberUserNames } from './user-display.util';

/** A person a record can be assigned to: their user id (what assignTo holds) and their name. */
export interface CrmUser {
  id: string;
  name: string;
  email?: string;
}

/** A row of the workspace's user directory (Users/v1/all); only the fields used here. */
interface DirectoryRow {
  id?: string | null;
  userId?: string | null;
  name?: string | null;
  email?: string | null;
  isActive?: boolean | null;
}

/** A directory row as a user; one without an id, or one that can no longer sign in, cannot be assigned anything. */
export function userFromDirectory(row: DirectoryRow): CrmUser | null {
  const id = String(row.id ?? row.userId ?? '').trim();
  if (!id || row.isActive === false) { return null; }
  const email = String(row.email ?? '').trim();
  const name = String(row.name ?? '').trim() || email;
  return name ? { id, name, email: email || undefined } : null;
}

/**
 * The people records can be owned by or assigned to: the workspace's own users (Users/v1/all), for every Owner /
 * Assigned To / Manager picker. Read once per session; a read that failed is not kept, so the next caller asks again.
 *
 * The signed-in user is always on the list, so a record can be assigned to oneself even when the list cannot be read.
 * Loading the list also teaches userDisplayName() everyone's names, so ids shown elsewhere (owners, "created by")
 * read as names instead of "User 1a2b3c4d".
 */
@Injectable({ providedIn: 'root' })
export class CrmUsersService {
  private users$?: Observable<CrmUser[]>;

  constructor(private http: HttpClient) {}

  users(): Observable<CrmUser[]> {
    this.users$ ??= this.http.post<unknown>(getUrl('Users') + 'all', {}).pipe(
      map(body => unwrapItems<DirectoryRow>(body).map(userFromDirectory).filter((u): u is CrmUser => !!u)),
      catchError(() => { this.users$ = undefined; return of([] as CrmUser[]); }),
      map(list => withCurrentUser(list)),
      map(list => {
        const unique = list.filter((u, i) => list.findIndex(o => o.id.toLowerCase() === u.id.toLowerCase()) === i)
          .sort((a, b) => a.name.localeCompare(b.name));
        rememberUserNames(unique);
        return unique;
      }),
      shareReplay(1),
    );
    return this.users$;
  }
}

function withCurrentUser(list: CrmUser[]): CrmUser[] {
  const id = currentUserId();
  if (!id || list.some(u => u.id.toLowerCase() === id.toLowerCase())) { return list; }
  return [...list, { id, name: currentUserName() || 'Me' }];
}
