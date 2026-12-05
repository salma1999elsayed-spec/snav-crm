import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { WorkflowsService, actionsFor, workflowErrorMessage, workflowsUrl } from './workflows.service';
import { AuthInterceptor } from '../../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../../core/auth/auth.testing';

const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('WorkflowsService', () => {
    let service: WorkflowsService;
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
        service = TestBed.inject(WorkflowsService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken({ role: 'CRM.Admin' }));
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const inTenant = (path = '') => workflowsUrl(path).replace('__tenant__', TEST_TENANT);

    it('lists from api/{tenant}/CRM/Workflows/v1 with the bearer token', async () => {
        expect(inTenant()).toContain(`/api/${TEST_TENANT}/CRM/Workflows/v1`);
        const done = firstValueFrom(service.list());
        const request = http.expectOne(r => r.url === inTenant());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        request.flush({ items: [], canEdit: true });
        expect(await done).toEqual({ items: [], canEdit: true });
    });

    it('creates with POST, updates with PUT …/{id}, deletes with DELETE …/{id}', async () => {
        const body = { name: 'R', trigger: 'LeadCreated' as const, action: 'AssignOwner' as const, conditions: [], actionConfig: { mode: 'RoundRobin' as const } };
        const created = firstValueFrom(service.create(body));
        const post = http.expectOne(r => r.url === inTenant());
        expect(post.request.method).toBe('POST');
        expect(post.request.body).toEqual(body);
        post.flush({ id: 'r1' });
        expect((await created).id).toBe('r1');

        const updated = firstValueFrom(service.update('r1', { isEnabled: false }));
        const put = http.expectOne(r => r.url === inTenant('r1'));
        expect(put.request.method).toBe('PUT');
        expect(put.request.body).toEqual({ isEnabled: false });
        put.flush({ id: 'r1', isEnabled: false });
        expect((await updated).isEnabled).toBeFalse();

        const removed = firstValueFrom(service.remove('r1'), { defaultValue: undefined });
        const del = http.expectOne(r => r.url === inTenant('r1'));
        expect(del.request.method).toBe('DELETE');
        del.flush(null, { status: 204, statusText: 'No Content' });
        await removed;
    });

    it('reads recent runs with filters, and the users rules can assign to', async () => {
        const logs = firstValueFrom(service.logs({ ruleId: 'r1', status: 'Failed' }, 20));
        const get = http.expectOne(r => r.url === inTenant('logs'));
        expect([get.request.params.get('ruleId'), get.request.params.get('status'), get.request.params.get('take')]).toEqual(['r1', 'Failed', '20']);
        get.flush([]);
        await logs;

        const all = firstValueFrom(service.logs());
        const plain = http.expectOne(r => r.url === inTenant('logs'));
        expect(plain.request.params.keys()).toEqual(['take']);
        plain.flush([]);
        await all;

        const users = firstValueFrom(service.assignees());
        http.expectOne(r => r.url === inTenant('assignees')).flush([{ id: 'u1', displayName: 'Rae', email: null }]);
        expect((await users)[0].displayName).toBe('Rae');
    });

    it('offers an automated reply only for customer messages', () => {
        expect(actionsFor('LeadCreated')).toEqual(['AssignOwner', 'CreateFollowUpTask']);
        expect(actionsFor('InboundMessageReceived')).toEqual(['AssignOwner', 'CreateFollowUpTask', 'SendAutoReply']);
    });

    it('turns the API\'s refusals into what the page shows', () => {
        expect(workflowErrorMessage(problem(400, { errors: { name: ['A name is required.'], 'conditions[0].value': ['A value is required.'] } })))
            .toBe('A name is required. A value is required.');
        expect(workflowErrorMessage(problem(409, { title: 'LimitReached', detail: 'At most 100.' }))).toBe('At most 100.');
        expect(workflowErrorMessage(problem(403, { title: 'NotAManager' }))).toContain('administrators and managers');
        expect(workflowErrorMessage(problem(403))).toContain('Only workspace administrators can change');
        expect(workflowErrorMessage(problem(404))).toContain('no longer exists');
        expect(workflowErrorMessage(problem(401))).toContain('Sign in again');
        expect(workflowErrorMessage(problem(0))).toContain('cannot be reached');
        expect(workflowErrorMessage(problem(500), 'save the rule')).toBe('Could not save the rule. Try again in a moment.');
    });
});
