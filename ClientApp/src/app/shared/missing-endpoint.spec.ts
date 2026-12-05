import { HttpErrorResponse } from '@angular/common/http';
import { isMissingEndpoint, isUnavailableEndpoint, quietUnlessUnavailable } from './missing-endpoint';

const response = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('missing endpoints', () => {
    it('tells a route the server does not have from a record it does not have', () => {
        // The framework's status page (no route): no body, or the bare reason phrase.
        expect(isUnavailableEndpoint(response(404, null))).toBeTrue();
        expect(isUnavailableEndpoint(response(404, ''))).toBeTrue();
        expect(isUnavailableEndpoint(response(404, { type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5', title: 'Not Found', status: 404, detail: 'Not Found' }))).toBeTrue();
        expect(isUnavailableEndpoint(response(405, { title: 'Method Not Allowed', status: 405, detail: 'Method Not Allowed' }))).toBeTrue();
        // A handler's own answer: it says what it did not find.
        expect(isUnavailableEndpoint(response(404, { title: 'NotFound', status: 404, detail: 'No conversation c1.' }))).toBeFalse();
        expect(isUnavailableEndpoint(response(404, { title: 'Not Found', detail: 'Workflow rule r1 was not found.' }))).toBeFalse();
        expect(isUnavailableEndpoint(response(404, { title: 'Not Found', errors: { id: ['Unknown'] } }))).toBeFalse();
        // Anything else is a real failure.
        for (const status of [0, 400, 401, 403, 409, 500, 502]) { expect(isUnavailableEndpoint(response(status, null))).toBeFalse(); }
        expect(isUnavailableEndpoint(new Error('Not Found'))).toBeFalse();
        // The older, broader check is unchanged (any 404).
        expect(isMissingEndpoint(response(404, { title: 'NotFound', detail: 'No conversation c1.' }))).toBeTrue();
    });

    it('logs a real failure, and nothing for an endpoint the server does not have', () => {
        const error = spyOn(console, 'error');
        quietUnlessUnavailable('[Test] Could not load.', response(404, null));
        expect(error).not.toHaveBeenCalled();
        const failure = response(500, null);
        quietUnlessUnavailable('[Test] Could not load.', failure);
        expect(error).toHaveBeenCalledOnceWith('[Test] Could not load.', failure);
    });
});
