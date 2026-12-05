import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthInterceptor } from '../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../core/auth/auth.testing';
import { CrmApiClient } from '../api/crm-api-client.service';
import { CrmPageApi } from '../shared/server-paging';
import {
    ConversationsService, aiProblem, conversationErrorMessage, conversationParams, conversationsUrl, recordLabel, recordRoute,
} from './conversations.service';

const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('ConversationsService', () => {
    let service: ConversationsService;
    let http: HttpTestingController;
    let store: AuthSessionStore;
    let api: jasmine.SpyObj<CrmApiClient>;
    let pages: jasmine.SpyObj<CrmPageApi>;

    beforeEach(() => {
        api = jasmine.createSpyObj<CrmApiClient>('CrmApiClient', ['getById']);
        pages = jasmine.createSpyObj<CrmPageApi>('CrmPageApi', ['page']);
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
                { provide: CrmApiClient, useValue: api },
                { provide: CrmPageApi, useValue: pages },
            ],
        });
        service = TestBed.inject(ConversationsService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken());
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    it('asks the AI endpoints of the conversation in the signed-in workspace', async () => {
        const summary = firstValueFrom(service.summarize('c1'));
        const ask = http.expectOne(r => r.url.endsWith(`/api/${TEST_TENANT}/CRM/Conversations/v1/c1/ai/summarize`));
        expect(ask.request.method).toBe('POST');
        ask.flush({ summary: ['Wants a refund.'], intent: 'Refund', urgency: 'Medium' });
        expect((await summary).urgency).toBe('Medium');

        const reply = firstValueFrom(service.suggestReply('c1', 'concise'));
        const suggest = http.expectOne(r => r.url.endsWith(`/api/${TEST_TENANT}/CRM/Conversations/v1/c1/ai/suggest-reply`));
        expect(suggest.request.body).toEqual({ tone: 'concise' });
        suggest.flush({ draftReply: 'Refund issued.' });
        expect((await reply).draftReply).toBe('Refund issued.');
    });

    it('tells what an AI call that did not work means: off, wait, empty, or try again', () => {
        expect(aiProblem(problem(503, { title: 'AiNotConfigured' })).kind).toBe('unavailable');
        expect(aiProblem(problem(429)).kind).toBe('wait');
        expect(aiProblem(problem(409, { title: 'NoMessages' }))).toEqual({ kind: 'empty', text: 'There are no messages in this conversation yet.' });
        expect(aiProblem(problem(504, { title: 'AiTimeout' })).text).toContain('took too long');
        expect(aiProblem(problem(502, { title: 'AiInvalidResponse' })).text).toContain('could not answer');
        expect(aiProblem(problem(404)).text).toContain('no longer available');
        expect(aiProblem(problem(0)).text).toContain('cannot be reached');
        expect(aiProblem(new Error('boom'))).toEqual({ kind: 'error', text: 'Could not reach the AI assistant. Try again in a moment.' });
    });

    const inTenant = (path = '') => conversationsUrl(path).replace('__tenant__', TEST_TENANT);

    it('lists from api/{tenant}/CRM/Conversations/v1 with the filters, and the bearer token', async () => {
        expect(inTenant()).toContain(`/api/${TEST_TENANT}/CRM/Conversations/v1`);
        const answer = firstValueFrom(service.list({ status: ['Open', 'Pending'], channelType: 'Sandbox', ownerId: 'u1', slaBreached: true, search: ' jane ' }));
        const request = http.expectOne(r => r.url === inTenant());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toMatch(/^Bearer /);
        const params = request.request.params;
        expect(params.get('status')).toBe('Open,Pending');
        expect(params.get('channelType')).toBe('Sandbox');
        expect(params.get('ownerId')).toBe('u1');
        expect(params.get('slaBreached')).toBe('true');
        expect(params.get('search')).toBe('jane');
        expect(params.get('pageIndex')).toBe('1');
        expect(params.get('pageSize')).toBe('25');
        request.flush({ items: [], totalCount: 0, pageIndex: 1, pageSize: 25 });
        expect((await answer).totalCount).toBe(0);
    });

    it('sends unassigned instead of an owner, and leaves out empty filters', () => {
        const params = conversationParams({ status: [], ownerId: 'u1', unassigned: true, slaBreached: false, search: '  ', channelType: null });
        expect(params.get('unassigned')).toBe('true');
        expect(params.has('ownerId')).toBeFalse();
        expect(params.has('status')).toBeFalse();
        expect(params.has('slaBreached')).toBeFalse();
        expect(params.has('search')).toBeFalse();
        expect(params.has('channelType')).toBeFalse();
    });

    it('reads a conversation and posts replies, assignment, status, mark-read, links and create-lead', () => {
        const calls: [() => unknown, string, string, unknown][] = [
            [() => service.get('c1').subscribe(), 'GET', 'c1', null],
            [() => service.reply('c1', 'Hello').subscribe(), 'POST', 'c1/replies', { text: 'Hello' }],
            [() => service.assign('c1', 'u2').subscribe(), 'POST', 'c1/assign', { ownerId: 'u2' }],
            [() => service.assign('c1', null).subscribe(), 'POST', 'c1/assign', { ownerId: null }],
            [() => service.setStatus('c1', 'close').subscribe(), 'POST', 'c1/close', {}],
            [() => service.setStatus('c1', 'pending').subscribe(), 'POST', 'c1/pending', {}],
            [() => service.setStatus('c1', 'reopen').subscribe(), 'POST', 'c1/reopen', {}],
            [() => service.markRead('c1').subscribe(), 'POST', 'c1/mark-read', {}],
            [() => service.link('c1', 'Contact', 'k1').subscribe(), 'PUT', 'c1/link', { recordType: 'Contact', recordId: 'k1' }],
            [() => service.unlink('c1', 'Account').subscribe(), 'DELETE', 'c1/link/Account', null],
            [() => service.createLead('c1', { company: 'Acme' }).subscribe(), 'POST', 'c1/create-lead', { company: 'Acme' }],
            [() => service.link('c1', 'Order', 'o1').subscribe(), 'PUT', 'c1/link', { recordType: 'Order', recordId: 'o1' }],
            [() => service.unlink('c1', 'Case').subscribe(), 'DELETE', 'c1/link/Case', null],
            [() => service.createCase('c1', { priority: 'High' }).subscribe(), 'POST', 'c1/create-case', { priority: 'High' }],
            [() => service.createContact('c1', { accountId: 'a1' }).subscribe(), 'POST', 'c1/create-contact', { accountId: 'a1' }],
        ];
        for (const [call, method, path, body] of calls) {
            call();
            const request = http.expectOne(inTenant(path));
            expect(request.request.method).withContext(path).toBe(method);
            if (body !== null) { expect(request.request.body).withContext(path).toEqual(body); }
            request.flush({});
        }
    });

    it('names linked records from the CRM API, and gives "" when one cannot be read', async () => {
        api.getById.and.returnValues(of({ firstName: 'Jane', lastName: 'Doe' }) as never, throwError(() => problem(404)) as never);
        expect(await firstValueFrom(service.recordName('Lead', 'l1'))).toBe('Jane Doe');
        expect(api.getById).toHaveBeenCalledWith('Leads', 'l1', { suppressAuthRedirect: true });
        expect(await firstValueFrom(service.recordName('Account', 'a1'))).toBe('');
    });

    it('names a linked case or order from its page, filtered to the one id', async () => {
        pages.page.and.returnValues(of({ items: [{ id: 'k1', subject: 'Damaged parcel' }], total: 1 }),
            of({ items: [{ id: 'o1', orderNumber: 'NT-10482' }], total: 1 }), of({ items: [], total: 0 }));
        expect(await firstValueFrom(service.recordName('Case', 'k1'))).toBe('Damaged parcel');
        expect(pages.page).toHaveBeenCalledWith('Cases', 1, 1, { filters: { Id: 'k1' } });
        expect(await firstValueFrom(service.recordName('Order', 'o1'))).toBe('Order NT-10482');
        expect(await firstValueFrom(service.recordName('Order', 'gone'))).toBe('');
        expect(api.getById).not.toHaveBeenCalled();
    });

    it('searches records to link with the lists\' search', async () => {
        pages.page.and.returnValue(of({ items: [{ id: 'a1', name: 'Acme' }, { id: 'a2' }, { name: 'no id' }], total: 3 }));
        const options = await firstValueFrom(service.searchRecords('Account', ' acme '));
        expect(pages.page).toHaveBeenCalledWith('Accounts', 1, 10, { search: 'acme' });
        expect(options).toEqual([{ id: 'a1', label: 'Acme' }, { id: 'a2', label: 'Account a2' }]);
    });

    it('labels records by kind and routes to their detail pages', () => {
        expect(recordLabel({ name: 'Acme' })).toBe('Acme');
        expect(recordLabel({ opportunityName: 'Big deal' })).toBe('Big deal');
        expect(recordLabel({ fullName: 'Sam Lee' })).toBe('Sam Lee');
        expect(recordLabel({ company: 'Initech' })).toBe('Initech');
        expect(recordLabel(null)).toBe('');
        expect(recordRoute('Lead', 'x')).toBe('/crm/leads/detail/x');
        expect(recordRoute('Contact', 'x')).toBe('/crm/leads/contact-detail/x');
        expect(recordRoute('Account', 'x')).toBe('/crm/leads/account-detail/x');
        expect(recordRoute('Opportunity', 'x')).toBe('/crm/leads/opportunity-detail/x');
        expect(recordRoute('Case', 'x')).toBe('/crm/leads/service/cases/x');
        expect(recordRoute('Order', 'x')).toBe('/crm/orders/x');
    });

    it('explains the API\'s refusals', () => {
        expect(conversationErrorMessage(problem(409, { title: 'ConversationClosed' }), 'send the reply')).toContain('Reopen it');
        expect(conversationErrorMessage(problem(409, { title: 'DuplicateLead', detail: 'Lead exists. Link that lead instead.' }))).toContain('Link that lead');
        expect(conversationErrorMessage(problem(409, { title: 'LeadAlreadyLinked' }))).toContain('already linked');
        expect(conversationErrorMessage(problem(400, { errors: { text: ['A reply needs text.'] } }))).toBe('A reply needs text.');
        expect(conversationErrorMessage(problem(403, { title: 'NotYourTeam', detail: 'Only the team.' }))).toBe('Only the team.');
        expect(conversationErrorMessage(problem(404))).toContain('no longer available');
        expect(conversationErrorMessage(problem(0))).toContain('cannot be reached');
        expect(conversationErrorMessage(problem(500), 'send the reply')).toBe('Could not send the reply. Try again in a moment.');
    });
});
