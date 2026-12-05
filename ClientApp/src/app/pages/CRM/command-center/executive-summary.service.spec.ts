import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthInterceptor } from '../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../core/auth/auth.testing';
import { ExecutiveSummaryService, briefBody, briefProblem, executiveError, executiveParams, executiveSummaryUrl } from './executive-summary.service';

const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('ExecutiveSummaryService', () => {
    let service: ExecutiveSummaryService;
    let http: HttpTestingController;
    let store: AuthSessionStore;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
            ],
        });
        service = TestBed.inject(ExecutiveSummaryService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken());
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const url = () => executiveSummaryUrl().replace('__tenant__', TEST_TENANT);

    it('GETs api/{tenant}/CRM/ExecutiveSummary/v1 with the filters and the bearer token', async () => {
        expect(url()).toContain(`/api/${TEST_TENANT}/CRM/ExecutiveSummary/v1`);
        const answer = firstValueFrom(service.get({ from: '2026-11-01', to: '2026-11-30', ownerId: 'u1', channel: 'WhatsApp', highValueThreshold: 25000 }));
        const request = http.expectOne(r => r.url === url());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toMatch(/^Bearer /);
        const p = request.request.params;
        expect([p.get('from'), p.get('to'), p.get('ownerId'), p.get('channel'), p.get('highValueThreshold')])
            .toEqual(['2026-11-01', '2026-11-30', 'u1', 'WhatsApp', '25000']);
        request.flush({ generatedAt: 'now' });
        expect((await answer).generatedAt).toBe('now');
    });

    it('leaves out empty filters (no filters: the whole view)', () => {
        const params = executiveParams({ from: '', to: null, ownerId: '  ', channel: undefined, highValueThreshold: null });
        expect(params.keys()).toEqual([]);
        expect(executiveParams({ highValueThreshold: 0 }).get('highValueThreshold')).toBe('0');
        expect(executiveParams({ refresh: true }).get('refresh')).toBe('true'); // skip the API's cache
        expect(executiveParams({ refresh: false }).has('refresh')).toBeFalse();
    });

    it('turns the API\'s refusals into what the page shows', () => {
        expect(executiveError(problem(403, { title: 'NotAManager' })).kind).toBe('not-a-manager');
        expect(executiveError(problem(403, { title: 'NotYourTeam' })).kind).toBe('not-your-team');
        expect(executiveError(problem(403)).kind).toBe('not-a-manager');
        const invalid = executiveError(problem(400, { errors: { to: ['To must not be before From.'], channel: ['Bad channel.'] } }));
        expect(invalid).toEqual({ kind: 'invalid', message: 'To must not be before From. Bad channel.' });
        expect(executiveError(problem(400)).kind).toBe('invalid');
        expect(executiveError(problem(401)).kind).toBe('signed-out');
        expect(executiveError(problem(404)).kind).toBe('not-found');
        expect(executiveError(problem(0)).kind).toBe('offline');
        expect(executiveError(problem(500)).kind).toBe('failed');
        expect(executiveError(new Error('x')).message).toContain('Could not load');
    });

    it('POSTs the brief to …/ExecutiveSummary/v1/ai/brief with the filters in the body (no cache flag)', async () => {
        const answer = firstValueFrom(service.brief({ from: '2026-11-01', to: null, ownerId: ' ', channel: 'Email', highValueThreshold: 0, refresh: true }));
        const request = http.expectOne(r => r.url === `${url()}/ai/brief`);
        expect(request.request.method).toBe('POST');
        expect(request.request.headers.get('Authorization')).toMatch(/^Bearer /);
        expect(request.request.body).toEqual({ from: '2026-11-01', channel: 'Email', highValueThreshold: 0 });
        request.flush({ headline: 'H', priorities: ['P'], riskWatch: 'R' });
        expect((await answer).headline).toBe('H');
        expect(briefBody({})).toEqual({});
    });

    it('turns a brief that did not come into a calm note', () => {
        expect(briefProblem(problem(503, { title: 'AiNotConfigured' })).kind).toBe('unavailable');
        expect(briefProblem(problem(429))).toEqual({ kind: 'wait', text: 'Too many AI requests just now. Wait a minute and try again.' });
        expect(briefProblem(problem(504)).text).toContain('took too long');
        expect(briefProblem(problem(502)).text).toContain('could not write the brief');
        expect(briefProblem(problem(403, { title: 'NotYourTeam' })).text).toBe('You can only filter by yourself or a member of your team.');
        expect(briefProblem(problem(400, { errors: { to: ['To must not be before From.'] } })).text).toBe('To must not be before From.');
        expect(briefProblem(problem(0)).text).toContain('cannot be reached');
        expect(briefProblem(new Error('x'))).toEqual({ kind: 'error', text: 'Could not write the brief. Try again in a moment.' });
    });
});
