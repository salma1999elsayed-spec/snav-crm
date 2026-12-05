// -----------------------------------------------------------------------------------------------------
// JWT helpers and the sign-in mode. Decoding only: the browser never checks a token's signature, the API
// does. The session the app shows is built from these claims (see AuthSession).
// -----------------------------------------------------------------------------------------------------

import { DevAuthMode, environment } from 'src/environments/environment';

/**
 * How this build signs in. `real`: the full sign-in flow (always, in a production build).
 * `backend-auto-sign-in` (development only): the API runs with `DevAuth__AutoSignInUser`, so a request without a
 * token is served as that dev user; the guards let a signed-out visitor through and the dev tenant is used.
 */
export function authMode(): DevAuthMode
{
    return environment.production ? 'real' : environment.devAuthMode;
}

/** The claims of a JWT, or null when it is not one. */
export function decodeJwt(token: string | null | undefined): Record<string, unknown> | null
{
    const payload = token?.split('.')[1];
    if (!payload)
    {
        return null;
    }
    try
    {
        const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
        const json = decodeURIComponent(Array.from(atob(base64), c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
        const claims = JSON.parse(json);
        return claims && typeof claims === 'object' && !Array.isArray(claims) ? claims : null;
    }
    catch
    {
        return null;
    }
}

export class AuthUtils
{
    /** Whether the token is missing, not a JWT, without "exp", or expires within offsetSeconds. */
    static isTokenExpired(token: string | null | undefined, offsetSeconds = 0): boolean
    {
        const exp = decodeJwt(token)?.['exp'];
        if (typeof exp !== 'number')
        {
            return true;
        }
        return exp * 1000 <= Date.now() + offsetSeconds * 1000;
    }
}
