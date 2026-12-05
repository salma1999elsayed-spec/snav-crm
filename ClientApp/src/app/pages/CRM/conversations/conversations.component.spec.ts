import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { AuthSessionStore } from '../../../core/auth/auth-session.store';
import { TEST_USER, staffToken } from '../../../core/auth/auth.testing';
import { CrmRealtimeService, RealtimeEvent, RealtimeStatus } from '../../../core/realtime/crm-realtime.service';
import { AuthService } from '../../../core/service/auth.service';
import { CrmUsersService } from '../shared/crm-users.service';
import {
    CLOCK_MS, ConversationsComponent, REFRESH_DEBOUNCE_MS, SEARCH_DEBOUNCE_MS, anonymousCustomer, defaultFilters, filtersToQuery,
    insertSuggestion, slaBadge,
} from './conversations.component';
import { Conversation, ConversationMessage, ConversationPage, ConversationQuery, ConversationsService } from './conversations.service';

const conv = (over: Partial<Conversation> = {}): Conversation => ({
    id: 'c1', channelAccountId: 'ch1', channelType: 'Sandbox', channelName: 'Test sandbox', customerHandle: '+966500000001',
    customerDisplayName: 'Jane Doe', status: 'Open', ownerId: null, leadId: null, contactId: null, accountId: null, opportunityId: null,
    caseId: null, orderId: null, subject: null,
    lastMessageAt: '2026-11-28T10:00:00Z', lastMessagePreview: 'Hello there', firstInboundAt: '2026-11-28T10:00:00Z',
    firstResponseDueAt: null, firstResponseAt: null, isSlaBreached: false, unreadCount: 0, createdAt: '2026-11-28T10:00:00Z', ...over,
});
const msg = (over: Partial<ConversationMessage> = {}): ConversationMessage => ({
    id: 'm1', direction: 'Inbound', body: 'Hello there', senderHandle: '+966500000001', senderName: 'Jane Doe', authorUserId: null,
    deliveryStatus: 'Received', errorMessage: null, createdAt: '2026-11-28T10:00:00Z', sendAttempts: 0, nextAttemptAt: null, ...over,
});
const page = (items: Conversation[]): ConversationPage => ({ items, totalCount: items.length, pageIndex: 1, pageSize: 25 });
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

class FakeRealtime {
    readonly events = new Subject<RealtimeEvent>();
    readonly events$ = this.events.asObservable();
    readonly statusSubject = new BehaviorSubject<RealtimeStatus>('connected');
    readonly status$ = this.statusSubject.asObservable();
    start = jasmine.createSpy('start');
    stop = jasmine.createSpy('stop');
}

describe('ConversationsComponent (/crm/conversations)', () => {
    let fixture: ComponentFixture<ConversationsComponent>;
    let component: ConversationsComponent;
    let element: HTMLElement;
    let service: jasmine.SpyObj<ConversationsService>;
    let realtime: FakeRealtime;
    let rows: Conversation[];
    let detail: Map<string, { conversation: Conversation; messages: ConversationMessage[] }>;

    const SLA_SOON = () => new Date(Date.now() + 10 * 60_000).toISOString();

    beforeEach(() => {
        rows = [
            conv({ id: 'c1', unreadCount: 2, firstResponseDueAt: SLA_SOON() }),
            conv({ id: 'c2', customerDisplayName: null, customerHandle: 'sam@example.com', channelType: 'Email', isSlaBreached: true,
                ownerId: TEST_USER, lastMessagePreview: 'Where is my order?' }),
            conv({ id: 'c3', customerDisplayName: 'Closed Carl', status: 'Closed' }),
        ];
        detail = new Map([
            ['c1', { conversation: rows[0], messages: [
                msg({ id: 'm1' }),
                msg({ id: 'm2', direction: 'Outbound', body: 'We are on it', senderName: 'Test User', authorUserId: TEST_USER,
                    deliveryStatus: 'Sent', createdAt: '2026-11-28T10:01:00Z' }),
                msg({ id: 'm3', direction: 'Outbound', body: 'Retry me', deliveryStatus: 'Failed', errorMessage: 'Provider timeout',
                    sendAttempts: 1, nextAttemptAt: '2026-11-28T10:03:00Z', createdAt: '2026-11-28T10:02:00Z' }),
            ] }],
            ['c3', { conversation: rows[2], messages: [msg({ id: 'm9', body: 'Bye' })] }],
        ]);
        service = jasmine.createSpyObj<ConversationsService>('ConversationsService',
            ['list', 'get', 'reply', 'assign', 'setStatus', 'markRead', 'link', 'unlink', 'createLead', 'createCase', 'createContact',
                'recordName', 'searchRecords',
                'summarize', 'suggestReply']);
        service.list.and.callFake(() => of(page(rows)));
        service.get.and.callFake((id: string) => detail.has(id) ? of(detail.get(id)!) : throwError(() => problem(404)));
        service.markRead.and.callFake((id: string) => of({ ...detail.get(id)!.conversation, unreadCount: 0 }));
        service.recordName.and.returnValue(of('Acme Ltd'));
        realtime = new FakeRealtime();

        TestBed.configureTestingModule({
            imports: [ConversationsComponent],
            providers: [
                provideNoopAnimations(),
                provideRouter([]),
                { provide: ConversationsService, useValue: service },
                { provide: CrmRealtimeService, useValue: realtime },
                { provide: CrmUsersService, useValue: { users: () => of([{ id: TEST_USER, name: 'Test User' }, { id: 'u2', name: 'Sam Rep' }]) } },
                { provide: AuthService, useValue: { profile: () => throwError(() => new Error('no')) } },
            ],
        });
        TestBed.inject(AuthSessionStore).set(staffToken());
    });

    afterEach(() => TestBed.inject(AuthSessionStore).clear());

    function create(): void {
        fixture = TestBed.createComponent(ConversationsComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
    }
    function finish(): void {
        fixture.destroy();
        flush();
    }
    const all = (selector: string, root: ParentNode = element) => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const one = (selector: string, root: ParentNode = element) => root.querySelector<HTMLElement>(selector);
    const text = (selector: string, root: ParentNode = element) => one(selector, root)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const click = (selector: string, root: ParentNode = element) => { one(selector, root)!.click(); settle(); };
    const settle = () => { fixture.detectChanges(); tick(); fixture.detectChanges(); };
    const choose = (selector: string, value: string) => {
        const select = one(selector) as HTMLSelectElement;
        select.value = value;
        select.dispatchEvent(new Event('change'));
        settle();
    };
    const type = (selector: string, value: string) => {
        const input = one(selector) as HTMLInputElement | HTMLTextAreaElement;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
    };
    const lastQuery = (): ConversationQuery => service.list.calls.mostRecent().args[0];
    const open = (id: string) => click(`[data-test=conversation-row][data-id=${id}]`);

    it('starts the real-time service, lists open & pending conversations with their badges, and stops on leaving', fakeAsync(() => {
        create();
        expect(realtime.start).toHaveBeenCalled();
        expect(lastQuery().status).toEqual(['Open', 'Pending']);
        const list = all('[data-test=conversation-row]');
        expect(list.length).toBe(3);
        expect(list[0].textContent).toContain('Jane Doe');
        expect(list[0].textContent).toContain('+966500000001');
        expect(text('[data-test=row-channel]', list[0])).toBe('Sandbox');
        expect(text('[data-test=row-preview]', list[0])).toBe('Hello there');
        expect(text('[data-test=row-unread]', list[0])).toBe('2');
        expect(text('[data-test=row-sla]', list[0])).toMatch(/^Due in (9|10) min$/);
        expect(text('[data-test=row-sla]', list[1])).toBe('SLA breached');
        expect(list[1].textContent).toContain('sam@example.com');
        expect(text('[data-test=row-channel]', list[1])).toBe('E-mail');
        expect(one('[data-test=row-unread]', list[1])).toBeNull();
        expect(text('[data-test=row-status]', list[2])).toBe('Closed');
        expect(one('[data-test=no-selection]')).not.toBeNull();
        expect(text('[data-test=realtime-status]')).toBe('Live');
        finish();
        expect(realtime.stop).toHaveBeenCalled();
    }));

    it('filters by status, channel, assignment, SLA breach and (debounced) search', fakeAsync(() => {
        create();
        choose('[data-test=filter-status]', 'Closed');
        expect(lastQuery().status).toEqual(['Closed']);
        choose('[data-test=filter-status]', 'all');
        expect(lastQuery().status).toEqual([]);
        choose('[data-test=filter-channel]', 'WhatsApp');
        expect(lastQuery().channelType).toBe('WhatsApp');
        click('[data-test=filter-assign-mine]');
        expect(lastQuery().ownerId).toBe(TEST_USER);
        expect(lastQuery().unassigned).toBeNull();
        click('[data-test=filter-assign-unassigned]');
        expect(lastQuery().unassigned).toBeTrue();
        expect(lastQuery().ownerId).toBeNull();
        (one('[data-test=filter-sla]') as HTMLInputElement).click();
        settle();
        expect(lastQuery().slaBreached).toBeTrue();

        const before = service.list.calls.count();
        type('[data-test=filter-search]', 'jan');
        tick(100);
        type('[data-test=filter-search]', 'jane');
        expect(service.list.calls.count()).toBe(before);
        tick(SEARCH_DEBOUNCE_MS);
        expect(service.list.calls.count()).toBe(before + 1);
        expect(lastQuery().search).toBe('jane');

        rows = [];
        click('[data-test=filter-assign-all]');
        expect(one('[data-test=list-empty]')).not.toBeNull();
        finish();
    }));

    it('opens a thread: messages in order, delivery status and failure, marks it read, and keeps the id in the URL', fakeAsync(() => {
        create();
        open('c1');
        expect(service.get).toHaveBeenCalledWith('c1');
        expect(text('[data-test=thread-title]')).toBe('Jane Doe');
        const messages = all('[data-test=message]');
        expect(messages.map(m => m.getAttribute('data-id'))).toEqual(['m1', 'm2', 'm3']);
        expect(messages[0].classList).toContain('cv-msg-in');
        expect(one('[data-test=delivery]', messages[0])).toBeNull();
        expect(one('[data-test=delivery]', messages[1])!.getAttribute('data-status')).toBe('Sent');
        expect(one('[data-test=delivery]', messages[2])!.getAttribute('data-status')).toBe('Failed');
        expect(text('[data-test=delivery-error]', messages[2])).toContain('Provider timeout');
        expect(text('[data-test=delivery-error]', messages[2])).toContain('Retrying at');
        expect(service.markRead).toHaveBeenCalledOnceWith('c1');
        expect(one('[data-test=row-unread]', one('[data-test=conversation-row][data-id=c1]')!)).toBeNull();
        expect(TestBed.inject(Router).url).toContain('id=c1');
        finish();
    }));

    it('does not mark a read conversation read again, and shows a conversation that is gone', fakeAsync(() => {
        create();
        detail.set('c2', { conversation: rows[1], messages: [] });
        open('c2');
        expect(service.markRead).not.toHaveBeenCalled();
        component.select('c9'); // not in the list (a link someone shared, say), and not visible to this user
        settle();
        expect(text('[data-test=thread-error]')).toContain('no longer available');
        expect(one('[data-test=reply-text]')).toBeNull();
        finish();
    }));

    it('sends a reply (button or Ctrl+Enter), shows it, and clears only the sent draft', fakeAsync(() => {
        create();
        open('c1');
        expect((one('[data-test=reply-send]') as HTMLButtonElement).disabled).toBeTrue();
        service.reply.and.returnValue(of(msg({ id: 'm4', direction: 'Outbound', body: 'On its way', deliveryStatus: 'Queued' })));
        type('[data-test=reply-text]', '  On its way  ');
        click('[data-test=reply-send]');
        expect(service.reply).toHaveBeenCalledWith('c1', 'On its way');
        const last = all('[data-test=message]').pop()!;
        expect(last.getAttribute('data-id')).toBe('m4');
        expect(one('[data-test=delivery]', last)!.getAttribute('data-status')).toBe('Queued');
        expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('');

        service.reply.and.returnValue(of(msg({ id: 'm5', direction: 'Outbound', body: 'Second', deliveryStatus: 'Sent' })));
        type('[data-test=reply-text]', 'Second');
        one('[data-test=reply-text]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
        settle();
        expect(service.reply).toHaveBeenCalledWith('c1', 'Second');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('keeps the draft when the reply fails, and says why', fakeAsync(() => {
        create();
        open('c1');
        service.reply.and.returnValue(throwError(() => problem(409, { title: 'ConversationClosed' })));
        type('[data-test=reply-text]', 'Too late');
        click('[data-test=reply-send]');
        expect(text('[data-test=reply-error]')).toContain('Reopen it to reply');
        expect(component.draft).toBe('Too late');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('turns the composer off for a closed conversation, with a reason and Reopen', fakeAsync(() => {
        create();
        open('c3');
        expect(one('[data-test=reply-text]')).toBeNull();
        expect(text('[data-test=closed-notice]')).toContain('This conversation is closed');
        service.setStatus.and.returnValue(of({ ...rows[2], status: 'Open' }));
        click('[data-test=closed-reopen]');
        expect(service.setStatus).toHaveBeenCalledWith('c3', 'reopen');
        expect(one('[data-test=reply-text]')).not.toBeNull();
        expect(text('[data-test=thread-status]')).toBe('Open');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('assigns (to a user, to me, unassigned) and changes the status', fakeAsync(() => {
        create();
        open('c1');
        expect(text('[data-test=owner-name]')).toBe('Unassigned');
        service.assign.and.callFake((_id: string, owner: string | null) => of({ ...rows[0], unreadCount: 0, ownerId: owner }));
        choose('[data-test=assign-select]', 'u2');
        click('[data-test=assign-apply]');
        expect(service.assign).toHaveBeenCalledWith('c1', 'u2');
        expect(text('[data-test=owner-name]')).toBe('Sam Rep');
        expect(text('[data-test=notice]')).toBe('Assigned.');
        click('[data-test=assign-me]');
        expect(service.assign).toHaveBeenCalledWith('c1', TEST_USER);
        expect(text('[data-test=owner-name]')).toBe('Me');
        expect(one('[data-test=assign-me]')).toBeNull();
        choose('[data-test=assign-select]', '');
        click('[data-test=assign-apply]');
        expect(service.assign).toHaveBeenCalledWith('c1', null);

        service.setStatus.and.callFake((_id: string, action: string) =>
            of({ ...rows[0], unreadCount: 0, status: action === 'pending' ? 'Pending' : action === 'close' ? 'Closed' : 'Open' } as Conversation));
        click('[data-test=status-pending]');
        expect(service.setStatus).toHaveBeenCalledWith('c1', 'pending');
        expect(one('[data-test=status-pending]')).toBeNull();
        expect(one('[data-test=status-reopen]')).not.toBeNull();
        click('[data-test=status-close]');
        expect(service.setStatus).toHaveBeenCalledWith('c1', 'close');
        expect(one('[data-test=status-close]')).toBeNull();
        expect(one('[data-test=closed-notice]')).not.toBeNull();

        service.assign.and.returnValue(throwError(() => problem(403, { title: 'NotYourTeam', detail: 'Only the assignee\'s team or an admin can reassign this conversation.' })));
        choose('[data-test=assign-select]', 'u2');
        click('[data-test=assign-apply]');
        expect(text('[data-test=action-error]')).toContain('assignee\'s team');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('links a record found by search, shows it with a link to its page, and unlinks it', fakeAsync(() => {
        create();
        open('c1');
        expect(text('[data-test=links-card]')).toContain('Nothing linked yet.');
        choose('[data-test=link-type]', 'Account');
        service.searchRecords.and.returnValue(of([{ id: 'a1', label: 'Acme Ltd' }]));
        type('[data-test=link-search]', 'acme');
        click('[data-test=link-search-go]');
        expect(service.searchRecords).toHaveBeenCalledWith('Account', 'acme');
        service.link.and.returnValue(of({ ...rows[0], unreadCount: 0, accountId: 'a1' }));
        click('[data-test=link-option]');
        expect(service.link).toHaveBeenCalledWith('c1', 'Account', 'a1');
        const row = one('[data-test=link-row][data-type=Account]')!;
        expect(text('[data-test=link-open]', row)).toBe('Acme Ltd');
        expect(one('[data-test=link-open]', row)!.getAttribute('href')).toBe('/crm/leads/account-detail/a1');
        expect(Array.from((one('[data-test=link-type]') as HTMLSelectElement).options).map(o => o.value)).not.toContain('Account');

        service.searchRecords.and.returnValue(of([]));
        type('[data-test=link-search]', 'nobody');
        click('[data-test=link-search-go]');
        expect(one('[data-test=link-none]')).not.toBeNull();

        service.unlink.and.returnValue(of({ ...rows[0], unreadCount: 0, accountId: null }));
        click('[data-test=link-remove]');
        expect(service.unlink).toHaveBeenCalledWith('c1', 'Account');
        expect(one('[data-test=link-row]')).toBeNull();
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('names linked records when a conversation opens', fakeAsync(() => {
        detail.set('c2', { conversation: { ...rows[1], contactId: 'k1', opportunityId: 'o1' }, messages: [] });
        service.recordName.and.callFake((type: string) => of(type === 'Contact' ? 'Sam Lee' : ''));
        create();
        open('c2');
        expect(text('[data-test=link-row][data-type=Contact] [data-test=link-open]')).toBe('Sam Lee');
        expect(text('[data-test=link-row][data-type=Opportunity] [data-test=link-open]')).toBe('Opportunity o1');
        expect(one('[data-test=link-row][data-type=Opportunity] [data-test=link-open]')!.getAttribute('href')).toBe('/crm/leads/opportunity-detail/o1');
        finish();
    }));

    it('creates a lead from the conversation (only the fields typed in), then shows it linked', fakeAsync(() => {
        create();
        open('c1');
        click('[data-test=create-lead-open]');
        type('[data-test=lead-company]', ' Acme ');
        service.createLead.and.returnValue(of({ ...rows[0], unreadCount: 0, leadId: 'l1' }));
        click('[data-test=create-lead-submit]');
        expect(service.createLead).toHaveBeenCalledWith('c1', { company: 'Acme' });
        expect(text('[data-test=notice]')).toBe('Lead created and linked.');
        expect(one('[data-test=create-lead-open]')).toBeNull();
        expect(one('[data-test=link-row][data-type=Lead]')).not.toBeNull();
        expect(service.recordName).toHaveBeenCalledWith('Lead', 'l1');

        detail.set('c2', { conversation: rows[1], messages: [] });
        open('c2');
        click('[data-test=create-lead-open]');
        service.createLead.and.returnValue(throwError(() => problem(409, { title: 'DuplicateLead' })));
        click('[data-test=create-lead-submit]');
        expect(text('[data-test=action-error]')).toContain('Link that lead instead');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('opens a case from the conversation with the chosen priority, then shows it linked', fakeAsync(() => {
        create();
        open('c1');
        click('[data-test=create-case-open]');
        type('[data-test=case-subject]', ' Wrong colour delivered ');
        choose('[data-test=case-priority]', 'High');
        service.createCase.and.returnValue(of({ ...rows[0], unreadCount: 0, caseId: 'k1' }));
        click('[data-test=create-case-submit]');
        expect(service.createCase).toHaveBeenCalledWith('c1', { priority: 'High', subject: 'Wrong colour delivered' });
        expect(text('[data-test=notice]')).toBe('Case created and linked.');
        expect(one('[data-test=case-card]')).toBeNull();
        expect(one('[data-test=link-row][data-type=Case]')).not.toBeNull();
        expect(service.recordName).toHaveBeenCalledWith('Case', 'k1');
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('asks to link an account before Create contact, then creates it under that account', fakeAsync(() => {
        create();
        open('c1');
        expect(one('[data-test=contact-needs-account]')).not.toBeNull();
        expect(one('[data-test=create-contact-open]')).toBeNull();

        detail.set('c2', { conversation: { ...rows[1], accountId: 'a1' }, messages: [] });
        open('c2');
        click('[data-test=create-contact-open]');
        service.createContact.and.returnValue(of({ ...rows[1], accountId: 'a1', contactId: 'k9' }));
        click('[data-test=create-contact-submit]');
        expect(service.createContact).toHaveBeenCalledWith('c2', {});
        expect(text('[data-test=notice]')).toBe('Contact created and linked.');
        expect(one('[data-test=link-row][data-type=Contact]')).not.toBeNull();
        tick(REFRESH_DEBOUNCE_MS);
        finish();
    }));

    it('reloads on real-time hints (once per burst) without touching the reply being typed', fakeAsync(() => {
        create();
        open('c1');
        type('[data-test=reply-text]', 'Half-written answer');
        const lists = service.list.calls.count();
        const gets = service.get.calls.count();
        detail.get('c1')!.messages = [...detail.get('c1')!.messages, msg({ id: 'm7', body: 'One more thing' })];
        detail.get('c1')!.conversation = { ...rows[0], unreadCount: 1 };

        realtime.events.next({ type: 'messageCreated', data: { conversationId: 'c1', messageId: 'm7', direction: 'Inbound', at: '' } });
        realtime.events.next({ type: 'conversationUpdated', data: { conversationId: 'c1', reason: 'message', at: '' } });
        expect(service.list.calls.count()).toBe(lists);
        tick(REFRESH_DEBOUNCE_MS);
        settle();
        expect(service.list.calls.count()).toBe(lists + 1);
        expect(service.get.calls.count()).toBe(gets + 1);
        expect(all('[data-test=message]').pop()!.getAttribute('data-id')).toBe('m7');
        expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('Half-written answer');
        expect(service.markRead).toHaveBeenCalledTimes(2); // the new inbound message, read as it is shown

        // Another conversation: the list only. A status change of a message: the open thread too.
        realtime.events.next({ type: 'conversationUpdated', data: { conversationId: 'c2', reason: 'assigned', at: '' } });
        tick(REFRESH_DEBOUNCE_MS);
        expect(service.list.calls.count()).toBe(lists + 2);
        expect(service.get.calls.count()).toBe(gets + 1);
        realtime.events.next({ type: 'messageStatusChanged', data: { conversationId: 'c1', messageId: 'm3', deliveryStatus: 'Sent', at: '' } });
        tick(REFRESH_DEBOUNCE_MS);
        expect(service.get.calls.count()).toBe(gets + 2);

        // A resync (back online, or the fallback poll): both. A notification: neither.
        realtime.events.next({ type: 'resync', data: { reason: 'poll' } });
        tick(REFRESH_DEBOUNCE_MS);
        expect(service.list.calls.count()).toBe(lists + 4);
        expect(service.get.calls.count()).toBe(gets + 3);
        realtime.events.next({ type: 'notificationCreated', data: { notificationId: 'n', targetEntityName: 'Conversation', targetEntityId: 'c1', at: '' } });
        tick(REFRESH_DEBOUNCE_MS);
        expect(service.list.calls.count()).toBe(lists + 4);
        expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('Half-written answer');
        finish();
    }));

    it('keeps one draft per conversation', fakeAsync(() => {
        create();
        open('c1');
        type('[data-test=reply-text]', 'For Jane');
        detail.set('c2', { conversation: rows[1], messages: [] });
        open('c2');
        expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('');
        open('c1');
        expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('For Jane');
        finish();
    }));

    it('shows the live status, and offline when it falls back to polling', fakeAsync(() => {
        create();
        realtime.statusSubject.next('polling');
        settle();
        expect(text('[data-test=realtime-status]')).toBe('Offline');
        finish();
    }));

    it('recomputes the SLA badges as time passes', fakeAsync(() => {
        rows = [conv({ id: 'c1', firstResponseDueAt: new Date(Date.now() + 60_000).toISOString() })];
        create();
        expect(text('[data-test=row-sla]')).toBe('Due in 1 min');
        tick(CLOCK_MS * 3);
        fixture.detectChanges();
        expect(text('[data-test=row-sla]')).toBe('Overdue');
        finish();
    }));

    it('opens the conversation named in the URL', fakeAsync(() => {
        TestBed.inject(Router).navigateByUrl('/?id=c3');
        tick();
        create();
        expect(service.get).toHaveBeenCalledWith('c3');
        expect(text('[data-test=thread-title]')).toBe('Closed Carl');
        finish();
    }));

    describe('AI assist', () => {
        const summary = { summary: ['Order 1042 has not arrived.', 'The customer wants a new delivery date.'], intent: 'Delivery complaint', urgency: 'High' as const };

        it('summarizes the open thread: the bullets, the intent and an urgency badge', fakeAsync(() => {
            service.summarize.and.returnValue(of(summary));
            create();
            open('c1');
            expect(one('[data-test=ai-summary]')).toBeNull();
            click('[data-test=ai-summarize]');
            expect(service.summarize).toHaveBeenCalledOnceWith('c1');
            expect(all('[data-test=ai-point]').map(li => li.textContent!.trim())).toEqual(summary.summary);
            expect(text('[data-test=ai-intent]')).toBe('Delivery complaint');
            expect(text('[data-test=ai-urgency]')).toBe('High urgency');
            expect(one('[data-test=ai-urgency]')!.classList).toContain('cv-badge-danger');
            expect(one('[data-test=ai-notice]')).toBeNull();

            // Another conversation starts without it.
            detail.set('c2', { conversation: rows[1], messages: [msg({ id: 'm5' })] });
            open('c2');
            expect(one('[data-test=ai-summary]')).toBeNull();
            finish();
        }));

        it('suggests a reply in the chosen tone and inserts it into the composer to edit, never sending it', fakeAsync(() => {
            service.suggestReply.and.returnValue(of({ draftReply: 'Hi Jane, sorry about the delay. It ships on [date].' }));
            create();
            open('c1');
            choose('[data-test=ai-tone]', 'friendly');
            click('[data-test=ai-suggest]');
            expect(service.suggestReply).toHaveBeenCalledOnceWith('c1', 'friendly');
            expect(text('[data-test=ai-suggestion-text]')).toBe('Hi Jane, sorry about the delay. It ships on [date].');
            expect(component.draft).toBe(''); // only shown until inserted

            click('[data-test=ai-insert]');
            expect(one('[data-test=ai-suggestion]')).toBeNull();
            expect((one('[data-test=reply-text]') as HTMLTextAreaElement).value).toBe('Hi Jane, sorry about the delay. It ships on [date].');
            expect(service.reply).not.toHaveBeenCalled();

            // What is typed stays: the next suggestion goes after it; Discard drops one.
            type('[data-test=reply-text]', 'Hello!');
            click('[data-test=ai-suggest]');
            click('[data-test=ai-insert]');
            expect(component.draft).toBe('Hello!\n\nHi Jane, sorry about the delay. It ships on [date].');
            click('[data-test=ai-suggest]');
            click('[data-test=ai-discard]');
            expect(one('[data-test=ai-suggestion]')).toBeNull();
            expect(component.draft).toBe('Hello!\n\nHi Jane, sorry about the delay. It ships on [date].');

            // Editable before sending.
            type('[data-test=reply-text]', 'Hi Jane, it ships on Friday.');
            service.reply.and.returnValue(of(msg({ id: 'm7', direction: 'Outbound', body: 'Hi Jane, it ships on Friday.', deliveryStatus: 'Sent' })));
            click('[data-test=reply-send]');
            expect(service.reply).toHaveBeenCalledOnceWith('c1', 'Hi Jane, it ships on Friday.');
            finish();
        }));

        it('says calmly that AI is not set up (503), and switches the buttons off without an error', fakeAsync(() => {
            const notConfigured = problem(503, { title: 'AiNotConfigured', detail: 'AI assistance is not configured.' });
            service.summarize.and.returnValue(throwError(() => notConfigured));
            create();
            open('c1');
            click('[data-test=ai-summarize]');
            const notice = one('[data-test=ai-notice]')!;
            expect(notice.getAttribute('data-kind')).toBe('unavailable');
            expect(notice.getAttribute('role')).toBe('status'); // a note, not an alert
            expect(notice.textContent).toContain('AI assist is not set up for this workspace');
            expect(one('[data-test=ai-summarize]')).toBeNull();
            expect((one('[data-test=ai-suggest]') as HTMLButtonElement).disabled).toBeTrue();
            expect((one('[data-test=ai-tone]') as HTMLSelectElement).disabled).toBeTrue();
            expect(one('.cv-error')).toBeNull();
            expect(one('[role=alert]')).toBeNull();

            // It stays known in another conversation, and the composer still works.
            detail.set('c2', { conversation: rows[1], messages: [msg({ id: 'm5' })] });
            open('c2');
            expect(one('[data-test=ai-notice]')!.getAttribute('data-kind')).toBe('unavailable');
            expect(component.aiAvailable).toBeFalse();
            type('[data-test=reply-text]', 'Manual reply');
            expect((one('[data-test=reply-send]') as HTMLButtonElement).disabled).toBeFalse();
            finish();
        }));

        it('explains a rate limit (429), an empty thread (409) and a failing AI service, next to the action', fakeAsync(() => {
            create();
            open('c1');
            service.suggestReply.and.returnValue(throwError(() => problem(429, { title: 'Too Many Requests' })));
            click('[data-test=ai-suggest]');
            expect(one('[data-test=ai-reply-notice]')!.getAttribute('data-kind')).toBe('wait');
            expect(text('[data-test=ai-reply-notice]')).toContain('Wait a minute');
            expect(one('[data-test=ai-notice]')).toBeNull(); // shown by the composer, not the card
            expect(component.aiAvailable).toBeTrue();

            service.summarize.and.returnValue(throwError(() => problem(409, { title: 'NoMessages' })));
            click('[data-test=ai-summarize]');
            expect(one('[data-test=ai-notice]')!.getAttribute('data-kind')).toBe('empty');
            expect(text('[data-test=ai-notice]')).toBe('There are no messages in this conversation yet.');

            service.summarize.and.returnValue(throwError(() => problem(504, { title: 'AiTimeout' })));
            click('[data-test=ai-summarize]');
            expect(text('[data-test=ai-notice]')).toBe('The AI service took too long to answer. Try again.');
            service.summarize.and.returnValue(throwError(() => problem(502, { title: 'AiUpstreamError' })));
            click('[data-test=ai-summarize]');
            expect(text('[data-test=ai-notice]')).toContain('could not answer right now');
            // A retry that works clears it.
            service.summarize.and.returnValue(of(summary));
            click('[data-test=ai-summarize]');
            expect(one('[data-test=ai-notice]')).toBeNull();
            expect(one('[data-test=ai-summary]')).not.toBeNull();
            finish();
        }));

        it('drops an answer that comes after another conversation was opened', fakeAsync(() => {
            const late = new Subject<typeof summary>();
            service.summarize.and.returnValue(late.asObservable());
            create();
            open('c1');
            click('[data-test=ai-summarize]');
            detail.set('c2', { conversation: rows[1], messages: [msg({ id: 'm5' })] });
            open('c2');
            late.next(summary);
            settle();
            expect(one('[data-test=ai-summary]')).toBeNull();
            expect(component.aiSummarizing).toBeFalse();
            finish();
        }));

        it('has no Suggest reply on a closed conversation, where Summarize still works', fakeAsync(() => {
            detail.set('c3', { conversation: rows[2], messages: [msg({ id: 'm9', body: 'Bye' })] });
            service.summarize.and.returnValue(of({ ...summary, urgency: 'Low' }));
            create();
            open('c3');
            expect(one('[data-test=ai-suggest]')).toBeNull();
            click('[data-test=ai-summarize]');
            expect(one('[data-test=ai-urgency]')!.classList).toContain('cv-badge-info');
            finish();
        }));

        it('inserts after what is typed, within the reply limit', () => {
            expect(insertSuggestion('', 'Draft')).toBe('Draft');
            expect(insertSuggestion('Hi  \n', 'Draft')).toBe('Hi\n\nDraft');
            expect(insertSuggestion('abc', 'x'.repeat(20), 10)).toBe('abc\n\nxxxxx');
        });
    });
});

describe('conversation list helpers', () => {
    it('names Facebook and Instagram customers, who come without a name, by channel and the end of their id', () => {
        expect(anonymousCustomer({ channelType: 'Facebook', customerHandle: '7100000000000001' })).toBe('Facebook customer ·0001');
        expect(anonymousCustomer({ channelType: 'Instagram', customerHandle: '1780000000007330' })).toBe('Instagram customer ·7330');
        expect(anonymousCustomer({ channelType: 'WhatsApp', customerHandle: '201001234567' })).toBeNull();
        expect(anonymousCustomer({ channelType: 'Facebook', customerHandle: 'not-an-id' })).toBeNull();
    });

    it('turns the filters into the list request', () => {
        expect(filtersToQuery(defaultFilters(), 'me', 25)).toEqual(jasmine.objectContaining({
            status: ['Open', 'Pending'], channelType: null, ownerId: null, unassigned: null, slaBreached: null, search: null, pageSize: 25,
        }));
        const mine = filtersToQuery({ status: 'Pending', channelType: 'Email', assignment: 'mine', slaBreached: true, search: ' x ' }, 'me', 50);
        expect(mine).toEqual(jasmine.objectContaining({ status: ['Pending'], channelType: 'Email', ownerId: 'me', slaBreached: true, search: 'x', pageSize: 50 }));
        expect(filtersToQuery({ ...defaultFilters(), assignment: 'unassigned' }, 'me', 25).unassigned).toBeTrue();
    });

    it('shows the first-response SLA: breached, overdue, due soon, due later, or nothing', () => {
        const now = Date.parse('2026-11-28T10:00:00Z');
        const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
        expect(slaBadge(conv({ isSlaBreached: true }), now)).toEqual({ label: 'SLA breached', tone: 'danger' });
        expect(slaBadge(conv({ firstResponseDueAt: at(-1) }), now)).toEqual({ label: 'Overdue', tone: 'danger' });
        expect(slaBadge(conv({ firstResponseDueAt: at(4) }), now)).toEqual({ label: 'Due in 4 min', tone: 'warn' });
        expect(slaBadge(conv({ firstResponseDueAt: at(30) }), now)).toEqual({ label: 'Due in 30 min', tone: 'info' });
        expect(slaBadge(conv({ firstResponseDueAt: at(120) }), now)!.label).toMatch(/^Due /);
        expect(slaBadge(conv({ firstResponseDueAt: at(5), firstResponseAt: at(0) }), now)).toBeNull();
        expect(slaBadge(conv({ firstResponseDueAt: at(5), status: 'Closed' }), now)).toBeNull();
        expect(slaBadge(conv(), now)).toBeNull();
    });
});

describe('the /crm/conversations route', () => {
    it('loads the conversations page, next to the untouched /crm/inbox', async () => {
        const { AppRoutingModule } = await import('../../../app-routing.module');
        TestBed.configureTestingModule({ imports: [AppRoutingModule] });
        const crm = TestBed.inject(Router).config.find(r => r.path === 'crm')!;
        const route = crm.children!.find(r => r.path === 'conversations')!;
        expect(await (route.loadComponent!() as Promise<unknown>)).toBe(ConversationsComponent);
        expect(crm.children!.some(r => r.path === 'inbox' && !!r.loadChildren)).toBeTrue();
    });
});

