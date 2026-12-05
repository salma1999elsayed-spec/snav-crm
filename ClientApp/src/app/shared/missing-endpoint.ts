import { HttpErrorResponse } from '@angular/common/http';

/**
 * Lookups this standalone backend does not serve (404: Labels over gRPC only, no LabelAssignments page, no GNavHR
 * Employees). Their reads answer empty, say nothing (no toast, no banner, no console warning) and are not asked again
 * for the rest of the session. Any other failure (500, 401, offline) still fails as before.
 */
export function isMissingEndpoint(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

/**
 * A route the server does not have, as opposed to a record it does not have: 405, or a 404 that is only the
 * framework's status page (no body, or the bare reason phrase "Not Found" as title and detail). A handler's own 404
 * says what was not found ("No conversation …", title "NotFound") and is not this. Used by the shared list readers,
 * so a sub-panel whose endpoint the standalone backend lacks shows its empty state instead of a red error.
 */
export function isUnavailableEndpoint(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) { return false; }
  if (error.status === 405) { return true; }
  if (error.status !== 404) { return false; }
  const body = error.error;
  if (body === null || body === undefined || body === '' || typeof body !== 'object') { return true; }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const detail = typeof body.detail === 'string' ? body.detail.trim() : '';
  const generic = (text: string) => text === '' || text.toLowerCase() === 'not found';
  return generic(title) && generic(detail) && !body.errors;
}

/** console.error for a real failure; nothing for an endpoint this server does not have (its read answered empty). */
export function quietUnlessUnavailable(message: string, error: unknown): void {
  if (!isUnavailableEndpoint(error)) { console.error(message, error); }
}

const missingUrls = new Set<string>();

/** Remembers that this URL answered 404, so later reads skip it. */
export function markEndpointMissing(url: string): void {
  missingUrls.add(url);
}

export function isEndpointKnownMissing(url: string): boolean {
  return missingUrls.has(url);
}

/** For tests: forget what was found missing. */
export function forgetMissingEndpoints(): void {
  missingUrls.clear();
}
