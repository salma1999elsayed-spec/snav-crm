/**
 * Names for the user ids the BFF returns (assignTo, createdBy).
 *
 * Names come from the user directory once CrmUsersService has loaded it. Before that, the one user
 * known is the one signed in:
 * their access token carries both their id and their name, so their own records show a name.
 * Any other id is shortened rather than shown as a 36-character Guid.
 */

import { currentAccessToken } from '../../../core/auth/auth-session.store';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Names learnt from the user directory (CrmUsersService), by lower-cased user id. */
const knownNames = new Map<string, string>();

/** Lets userDisplayName() name these users from now on. */
export function rememberUserNames(users: { id: string; name: string }[]): void {
  users.forEach(u => { if (u.id && u.name) { knownNames.set(u.id.trim().toLowerCase(), u.name); } });
}

const ID_CLAIMS = [
  'sub', 'nameid', 'oid', 'user_id', 'userId', 'uid',
  'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier',
];

const NAME_CLAIMS = [
  'name', 'unique_name',
  'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name',
  'preferred_username', 'email',
];

/**
 * The signed-in user when there is no access token to read them from: with the API's dev auto sign-in
 * (`backend-auto-sign-in`) requests carry no token, and the user is known from /api/auth/me instead
 * (AuthService.profile remembers it here). Used only when no token is held.
 */
let profileUser: { id: string; name: string } | null = null;

/** Who /api/auth/me says is signed in; null forgets it (signed out). */
export function rememberSignedInUser(user: { id: string; name: string } | null): void {
  profileUser = user?.id?.trim() ? { id: user.id.trim(), name: (user.name || '').trim() } : null;
}

/** The profile's user, only while no token is held (a token always says who is signed in). */
function profileFallback(token: string | null | undefined): { id: string; name: string } | null {
  return token ? null : profileUser;
}

/** The signed-in user's access token (memory only, see AuthSessionStore); null when signed out. */
function readStoredToken(): string | null {
  return currentAccessToken();
}

/** The claims in a JWT, or null when it is not one. */
export function tokenClaims(token: string | null | undefined): Record<string, unknown> | null {
  const payload = token?.split('.')[1];
  if (!payload) { return null; }
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const json = decodeURIComponent(Array.from(atob(base64), c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
    const claims = JSON.parse(json);
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

function nameFromClaims(claims: Record<string, unknown>): string {
  const given = typeof claims['given_name'] === 'string' ? claims['given_name'] : '';
  const family = typeof claims['family_name'] === 'string' ? claims['family_name'] : '';
  const full = `${given} ${family}`.trim();
  if (typeof claims['name'] === 'string' && claims['name'].trim()) { return claims['name'].trim(); }
  if (full) { return full; }
  const named = NAME_CLAIMS.map(c => claims[c]).find(v => typeof v === 'string' && v.trim());
  return typeof named === 'string' ? named.trim() : '';
}

/**
 * How to show a user id: the signed-in user's name when the id is theirs, a short
 * "User 1a2b3c4d" for any other Guid, the value itself when it is already a name, and ''
 * when there is none.
 */
export function userDisplayName(userId: string | null | undefined, token: string | null | undefined = readStoredToken()): string {
  const id = (userId ?? '').trim();
  if (!id) { return ''; }
  const claims = tokenClaims(token);
  if (claims && ID_CLAIMS.some(c => typeof claims[c] === 'string' && (claims[c] as string).toLowerCase() === id.toLowerCase())) {
    const name = nameFromClaims(claims);
    if (name) { return name; }
  }
  const me = profileFallback(token);
  if (me?.name && me.id.toLowerCase() === id.toLowerCase()) { return me.name; }
  const known = knownNames.get(id.toLowerCase());
  if (known) { return known; }
  return GUID.test(id) ? `User ${id.slice(0, 8)}` : id;
}

/** The signed-in user's name, from their access token; '' when it carries none. */
export function currentUserName(token: string | null | undefined = readStoredToken()): string {
  const claims = tokenClaims(token);
  return claims ? nameFromClaims(claims) : profileFallback(token)?.name ?? '';
}

/** Whether a user id is the signed-in user's own. */
export function isCurrentUser(userId: string | null | undefined, token: string | null | undefined = readStoredToken()): boolean {
  const id = (userId ?? '').trim().toLowerCase();
  const claims = tokenClaims(token);
  if (!id) { return false; }
  if (!claims) { return profileFallback(token)?.id.toLowerCase() === id; }
  return ID_CLAIMS.some(c => typeof claims[c] === 'string' && (claims[c] as string).toLowerCase() === id);
}

/** The signed-in user's id, from their access token; '' when it carries none. */
export function currentUserId(token: string | null | undefined = readStoredToken()): string {
  const claims = tokenClaims(token);
  const id = claims ? ID_CLAIMS.map(c => claims[c]).find(v => typeof v === 'string' && v.trim()) : profileFallback(token)?.id;
  return typeof id === 'string' ? id.trim() : '';
}

const ROLE_CLAIMS = ['role', 'roles', 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

/** The signed-in user's roles in the token: a claim may hold one role, a list, or a comma separated text. */
export function currentUserRoles(token: string | null | undefined = readStoredToken()): string[] {
  const claims = tokenClaims(token);
  if (!claims) { return []; }
  return ROLE_CLAIMS.flatMap(c => {
    const value = claims[c];
    const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,;]/) : [];
    return list.map(v => String(v).trim()).filter(Boolean);
  });
}
