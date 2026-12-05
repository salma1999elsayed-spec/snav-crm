import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ChannelAccount, ChannelsService, channelErrorMessage, channelsUrl, webhookAddress, webhooksUrl } from './channels.service';
import { AuthInterceptor } from '../../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../../core/auth/auth.testing';

const CHANNEL: ChannelAccount = {
    id: 'c1', channelType: 'Sandbox', name: 'Sandbox', externalAccountId: 'sbx-1', status: 'Disconnected', firstResponseSlaMinutes: 15,
    hasCredentials: false, credentialsHint: null, lastHealthCheckAt: null, lastError: null, webhook: null, webhookProvider: 'sandbox',
    supportsTestMessage: true, conversationCount: 0, createdAt: '2026-11-28T10:00:00Z', callbackUrl: null,
};
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('ChannelsService', () => {
    let service: ChannelsService;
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
        service = TestBed.inject(ChannelsService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken({ role: 'CRM.Admin' }));
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const inTenant = (path = '') => channelsUrl(path).replace('__tenant__', TEST_TENANT);

    it('lists from api/{tenant}/CRM/Channels/v1 with the bearer token', async () => {
        expect(inTenant()).toContain(`/api/${TEST_TENANT}/CRM/Channels/v1`);
        const done = firstValueFrom(service.list());
        const request = http.expectOne(r => r.url === inTenant());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        request.flush([CHANNEL]);
        expect(await done).toEqual([CHANNEL]);
    });

    it('creates with POST, updates with PUT …/{id} and deletes with DELETE …/{id}', async () => {
        const created = firstValueFrom(service.create({ channelType: 'Sandbox', name: 'S', credentials: 'tok' }));
        const post = http.expectOne(r => r.url === inTenant());
        expect(post.request.method).toBe('POST');
        expect(post.request.body).toEqual({ channelType: 'Sandbox', name: 'S', credentials: 'tok' });
        post.flush({ ...CHANNEL, id: 'c2' });
        expect((await created).id).toBe('c2');

        const updated = firstValueFrom(service.update('c1', { unlinkWebhookEndpoint: true }));
        const put = http.expectOne(r => r.url === inTenant('c1'));
        expect(put.request.method).toBe('PUT');
        expect(put.request.body).toEqual({ unlinkWebhookEndpoint: true });
        put.flush(CHANNEL);
        await updated;

        const removed = firstValueFrom(service.remove('c1'));
        const del = http.expectOne(r => r.url === inTenant('c1'));
        expect(del.request.method).toBe('DELETE');
        del.flush(null, { status: 204, statusText: 'No Content' });
        await removed;
    });

    it('checks health, sends a test message and lists the webhook endpoints', async () => {
        const checked = firstValueFrom(service.checkHealth('c1'));
        const health = http.expectOne(r => r.url === inTenant('c1/health-check'));
        expect(health.request.method).toBe('POST');
        health.flush({ ...CHANNEL, status: 'Connected' });
        expect((await checked).status).toBe('Connected');

        const sent = firstValueFrom(service.sendTestMessage('c1', { text: 'Hi', handle: 'me' }));
        const test = http.expectOne(r => r.url === inTenant('c1/test-message'));
        expect(test.request.method).toBe('POST');
        expect(test.request.body).toEqual({ text: 'Hi', handle: 'me' });
        test.flush({ conversationId: 'v1', messageId: 'm1' });
        expect((await sent).conversationId).toBe('v1');

        const endpoints = firstValueFrom(service.webhookEndpoints());
        const list = http.expectOne(r => r.url === webhooksUrl().replace('__tenant__', TEST_TENANT));
        expect(list.request.url).toContain(`/api/${TEST_TENANT}/CRM/Webhooks/v1`);
        list.flush([]);
        expect(await endpoints).toEqual([]);
    });

    it('makes the full webhook address from the API origin', () => {
        expect(webhookAddress('/api/webhooks/sandbox/e1', 'http://localhost:5041/api/t/CRM/Channels/v1'))
            .toBe('http://localhost:5041/api/webhooks/sandbox/e1');
        expect(webhookAddress(null)).toBeNull();
    });

    it('says why a call failed: conflicts, validation, rights, gone, offline', () => {
        expect(channelErrorMessage(problem(409, { title: 'HasConversations', detail: 'This channel has 2 conversations, so it cannot be deleted.' })))
            .toBe('This channel has 2 conversations, so it cannot be deleted.');
        expect(channelErrorMessage(problem(409, { title: 'WebhookEndpointInUse' }))).toContain('already linked to another channel');
        expect(channelErrorMessage(problem(409, { title: 'NotSandbox' }))).toContain('sandbox channels only');
        expect(channelErrorMessage(problem(409, { title: 'ProviderUnavailable' }))).toContain('cannot be checked yet');
        expect(channelErrorMessage(problem(400, { errors: { name: ['A name is required.'], webhookEndpointId: ['The webhook endpoint is revoked.'] } })))
            .toBe('A name is required. The webhook endpoint is revoked.');
        expect(channelErrorMessage(problem(400))).toContain('not valid');
        expect(channelErrorMessage(problem(401))).toContain('Sign in again');
        expect(channelErrorMessage(problem(403))).toBe('Only workspace administrators can manage channels.');
        expect(channelErrorMessage(problem(404))).toContain('no longer exists');
        expect(channelErrorMessage(problem(0))).toContain('cannot be reached');
        expect(channelErrorMessage(problem(500), 'save the channel')).toBe('Could not save the channel. Try again in a moment.');
    });
});
