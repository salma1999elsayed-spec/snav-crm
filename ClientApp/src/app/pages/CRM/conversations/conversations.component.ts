import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { DatePipe, NgClass, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subject, Subscription, catchError, debounceTime, distinctUntilChanged, forkJoin, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { TooltipModule } from 'primeng/tooltip';
import { AuthSessionStore } from '../../../core/auth/auth-session.store';
import { CrmRealtimeService, RealtimeEvent, RealtimeStatus } from '../../../core/realtime/crm-realtime.service';
import { AuthService } from '../../../core/service/auth.service';
import { CHANNEL_TYPES, CHANNEL_TYPE_LABELS, ChannelType } from '../settings/channels/channels.service';
import { CrmUser, CrmUsersService } from '../shared/crm-users.service';
import { userDisplayName } from '../shared/user-display.util';
import {
    AI_TONES, AI_TONE_LABELS, AiProblem, AiTone, CONVERSATION_RULES, Conversation, ConversationMessage, ConversationQuery,
    ConversationStatus, ConversationSummary, ConversationsService, CreateCaseOverrides, CreateContactOverrides, CreateLeadOverrides, LINK_FIELD, LINK_TYPES, LinkType,
    RecordOption, aiProblem, conversationErrorMessage, recordRoute,
} from './conversations.service';

/** The urgency badge's tone (the list's badge colours). */
export const URGENCY_TONE: Record<ConversationSummary['urgency'], 'danger' | 'warn' | 'info'> = { High: 'danger', Medium: 'warn', Low: 'info' };

/**
 * A suggested reply put into the composer: the draft when nothing is typed yet, else after what is typed (a blank
 * line between), cut to the reply limit. The user edits it before sending; nothing is sent by itself.
 */
export function insertSuggestion(draft: string, suggestion: string, max: number = CONVERSATION_RULES.replyMaxLength): string {
    const typed = draft.trimEnd();
    return (typed ? `${typed}\n\n${suggestion}` : suggestion).slice(0, max);
}

export type StatusFilter = 'active' | ConversationStatus | 'all';
export type AssignmentFilter = 'all' | 'mine' | 'unassigned';

export interface ConversationFilters {
    status: StatusFilter;
    channelType: ChannelType | '';
    assignment: AssignmentFilter;
    slaBreached: boolean;
    search: string;
}

export const defaultFilters = (): ConversationFilters =>
    ({ status: 'active', channelType: '', assignment: 'all', slaBreached: false, search: '' });

/** The list request for the filters (meId: the signed-in user, for "Mine"). */
export function filtersToQuery(filters: ConversationFilters, meId: string | null, pageSize: number): ConversationQuery {
    const status: ConversationStatus[] = filters.status === 'active' ? ['Open', 'Pending']
        : filters.status === 'all' ? [] : [filters.status];
    return {
        status,
        channelType: filters.channelType || null,
        ownerId: filters.assignment === 'mine' ? meId : null,
        unassigned: filters.assignment === 'unassigned' ? true : null,
        slaBreached: filters.slaBreached || null,
        search: filters.search.trim().slice(0, CONVERSATION_RULES.searchMaxLength) || null,
        pageIndex: 1,
        pageSize,
    };
}

export interface SlaBadge { label: string; tone: 'danger' | 'warn' | 'info' }

/**
 * The first-response SLA, as the list shows it: breached (the API's flag), overdue (past due, the minutely sweep has
 * not flagged it yet), or due (in under an hour: "Due in 12 min"; later: the time). Nothing once answered or closed.
 */
export function slaBadge(c: Conversation, now: number = Date.now()): SlaBadge | null {
    if (c.isSlaBreached) { return { label: 'SLA breached', tone: 'danger' }; }
    if (c.firstResponseAt || c.status === 'Closed' || !c.firstResponseDueAt) { return null; }
    const due = Date.parse(c.firstResponseDueAt);
    if (Number.isNaN(due)) { return null; }
    const minutes = Math.ceil((due - now) / 60_000);
    if (minutes <= 0) { return { label: 'Overdue', tone: 'danger' }; }
    if (minutes < 60) { return { label: `Due in ${minutes} min`, tone: minutes <= 5 ? 'warn' : 'info' }; }
    const at = new Date(due);
    return { label: `Due ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, tone: 'info' };
}

/** Hints that come in close together reload once. */
export const REFRESH_DEBOUNCE_MS = 250;
export const SEARCH_DEBOUNCE_MS = 300;
/** How often the SLA badges are recomputed. */
export const CLOCK_MS = 30_000;

/**
 * /crm/conversations: the omnichannel inbox. Left, the conversations the user may see (filters, search, badges);
 * centre, the selected thread with its replies and their delivery; right, the owner, the status, the linked records
 * and "Create lead". Opening a conversation marks it read. The real-time hints (CrmRealtimeService, started here)
 * reload the list and the open thread; the reply being typed is never touched by a reload (one draft per conversation).
 */
@Component({
    selector: 'crm-conversations',
    standalone: true,
    imports: [NgIf, NgFor, NgClass, DatePipe, FormsModule, RouterLink, ButtonModule, InputTextModule, InputTextareaModule, TooltipModule],
    templateUrl: './conversations.component.html',
    styleUrls: ['./conversations.component.scss'],
})
export class ConversationsComponent implements OnInit, OnDestroy {
    private readonly service = inject(ConversationsService);
    private readonly realtime = inject(CrmRealtimeService);
    private readonly usersService = inject(CrmUsersService);
    private readonly store = inject(AuthSessionStore);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly zone = inject(NgZone);

    @ViewChild('thread') threadElement?: ElementRef<HTMLElement>;

    readonly channelTypes = CHANNEL_TYPES;
    readonly channelLabels = CHANNEL_TYPE_LABELS;
    readonly linkTypes = LINK_TYPES;
    readonly replyMaxLength = CONVERSATION_RULES.replyMaxLength;
    readonly recordRoute = recordRoute;

    filters: ConversationFilters = defaultFilters();
    conversations: Conversation[] = [];
    total = 0;
    listLoading = false;
    listError: string | null = null;

    selectedId: string | null = null;
    conversation: Conversation | null = null;
    messages: ConversationMessage[] = [];
    threadLoading = false;
    threadError: string | null = null;

    /** The reply being typed, per conversation: a reload or a switch never loses it. */
    private readonly drafts = new Map<string, string>();
    sending = false;
    replyError: string | null = null;

    busy: string | null = null;
    actionError: string | null = null;
    notice: string | null = null;

    users: CrmUser[] = [];
    assignee = '';
    meId: string | null = null;

    linkNames: Partial<Record<LinkType, string>> = {};
    linkType: LinkType = 'Contact';
    linkSearch = '';
    linkOptions: RecordOption[] | null = null;
    linkSearching = false;

    showCreateLead = false;
    leadForm: Required<{ [K in keyof CreateLeadOverrides]: string }> = emptyLeadForm();

    showCreateContact = false;
    contactForm = emptyContactForm();

    showCreateCase = false;
    caseForm = emptyCaseForm();

    // AI assist (summary and suggested reply for the open conversation; reset when another one is opened).
    readonly aiTones = AI_TONES;
    readonly aiToneLabels = AI_TONE_LABELS;
    readonly urgencyTone = URGENCY_TONE;
    /** False once the API said AI is not configured (503): the buttons are switched off for this visit. */
    aiAvailable = true;
    aiSummary: ConversationSummary | null = null;
    aiSummarizing = false;
    aiTone: AiTone = 'professional';
    aiSuggesting = false;
    aiSuggestion: string | null = null;
    aiProblem: AiProblem | null = null;
    /** Where the problem is shown: next to the action that met it (the AI card, or the composer). */
    aiProblemSource: 'summary' | 'reply' = 'summary';
    private aiRequests = new Subscription();

    realtimeStatus: RealtimeStatus = 'idle';
    now = Date.now();

    private pageSize: number = CONVERSATION_RULES.pageSize;
    private readonly subscriptions = new Subscription();
    private listRequest: Subscription | null = null;
    private threadRequest: Subscription | null = null;
    private readonly listRefresh = new Subject<void>();
    private readonly threadRefresh = new Subject<void>();
    private readonly searchChanges = new Subject<string>();
    private clock: ReturnType<typeof setInterval> | null = null;

    get draft(): string { return this.selectedId ? this.drafts.get(this.selectedId) ?? '' : ''; }
    set draft(value: string) { if (this.selectedId) { this.drafts.set(this.selectedId, value); } }

    get isClosed(): boolean { return this.conversation?.status === 'Closed'; }
    get canSend(): boolean {
        const text = this.draft.trim();
        return !!this.conversation && !this.isClosed && !this.sending && text.length > 0 && text.length <= this.replyMaxLength;
    }
    get hasMore(): boolean { return this.conversations.length < this.total; }
    get linkedTypes(): LinkType[] { return this.conversation ? LINK_TYPES.filter(t => !!this.conversation![LINK_FIELD[t]]) : []; }
    get unlinkedTypes(): LinkType[] { return this.conversation ? LINK_TYPES.filter(t => !this.conversation![LINK_FIELD[t]]) : []; }

    ngOnInit(): void {
        this.meId = this.store.session?.userId ?? null;
        if (!this.meId) {
            // Backend auto sign-in (no token here): the API says who the dev user is.
            this.subscriptions.add(this.auth.profile().pipe(catchError(() => of(null))).subscribe(me => {
                if (me?.userId) { this.meId = me.userId; this.addMe(); }
            }));
        }
        this.subscriptions.add(this.usersService.users().subscribe(list => { this.users = list; this.addMe(); }));

        this.subscriptions.add(this.listRefresh.pipe(debounceTime(REFRESH_DEBOUNCE_MS)).subscribe(() => this.loadList()));
        this.subscriptions.add(this.threadRefresh.pipe(debounceTime(REFRESH_DEBOUNCE_MS)).subscribe(() => this.loadThread(false)));
        this.subscriptions.add(this.searchChanges.pipe(debounceTime(SEARCH_DEBOUNCE_MS), distinctUntilChanged()).subscribe(() => this.applyFilters()));

        this.realtime.start();
        this.subscriptions.add(this.realtime.status$.subscribe(status => this.realtimeStatus = status));
        this.subscriptions.add(this.realtime.events$.subscribe(event => this.onRealtime(event)));
        this.zone.runOutsideAngular(() => {
            this.clock = setInterval(() => this.zone.run(() => this.now = Date.now()), CLOCK_MS);
        });

        this.loadList();
        const id = this.route.snapshot.queryParamMap.get('id');
        if (id) { this.select(id); }
    }

    ngOnDestroy(): void {
        this.subscriptions.unsubscribe();
        this.listRequest?.unsubscribe();
        this.threadRequest?.unsubscribe();
        this.aiRequests.unsubscribe();
        if (this.clock !== null) { clearInterval(this.clock); }
        this.realtime.stop();
    }

    // ---- the list ----

    applyFilters(): void {
        this.pageSize = CONVERSATION_RULES.pageSize;
        this.loadList();
    }

    onSearch(value: string): void {
        this.filters.search = value;
        this.searchChanges.next(value);
    }

    loadMore(): void {
        this.pageSize = Math.min(this.pageSize + CONVERSATION_RULES.pageSize, 100);
        this.loadList();
    }

    /** Page 1 with as many rows as are shown (a reload keeps what was loaded). */
    loadList(): void {
        if (this.filters.assignment === 'mine' && !this.meId) {
            this.conversations = [];
            this.total = 0;
            this.listError = 'Your user could not be identified, so "Mine" cannot be shown.';
            return;
        }
        this.listRequest?.unsubscribe();
        this.listLoading = true;
        this.listRequest = this.service.list(filtersToQuery(this.filters, this.meId, this.pageSize)).subscribe({
            next: page => {
                this.conversations = page.items;
                this.total = page.totalCount;
                this.listLoading = false;
                this.listError = null;
            },
            error: error => {
                this.listLoading = false;
                this.listError = conversationErrorMessage(error);
            },
        });
    }

    // ---- the thread ----

    select(id: string): void {
        if (id !== this.selectedId) {
            this.selectedId = id;
            this.conversation = this.conversations.find(c => c.id === id) ?? null;
            this.messages = [];
            this.replyError = null;
            this.actionError = null;
            this.notice = null;
            this.showCreateLead = false;
            this.showCreateContact = false;
            this.showCreateCase = false;
            this.linkOptions = null;
            this.linkSearch = '';
            this.linkNames = {};
            this.resetAi();
            void this.router.navigate([], { relativeTo: this.route, queryParams: { id }, replaceUrl: true });
        }
        this.loadThread(true);
    }

    closeThread(): void {
        this.selectedId = null;
        this.conversation = null;
        this.messages = [];
        this.threadRequest?.unsubscribe();
        this.resetAi();
        void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    }

    /** Reloads the open conversation; the first load (opening it) shows the loading state and scrolls to the end. */
    loadThread(opening: boolean): void {
        const id = this.selectedId;
        if (!id) { return; }
        this.threadRequest?.unsubscribe();
        if (opening) { this.threadLoading = true; }
        const atEnd = opening || this.isScrolledToEnd();
        this.threadRequest = this.service.get(id).subscribe({
            next: detail => {
                if (this.selectedId !== id) { return; }
                const linksChanged = !this.conversation || LINK_TYPES.some(t => this.conversation![LINK_FIELD[t]] !== detail.conversation[LINK_FIELD[t]]);
                this.setConversation(detail.conversation);
                this.messages = detail.messages;
                this.threadLoading = false;
                this.threadError = null;
                if (opening || linksChanged) { this.loadLinkNames(); }
                if (detail.conversation.unreadCount > 0) { this.markRead(id); }
                if (atEnd) { this.scrollToEnd(); }
            },
            error: error => {
                if (this.selectedId !== id) { return; }
                this.threadLoading = false;
                this.threadError = conversationErrorMessage(error, 'load the conversation');
                if (error?.status === 404) { this.conversation = null; this.messages = []; }
            },
        });
    }

    private markRead(id: string): void {
        this.service.markRead(id).subscribe({
            next: c => this.setConversation(c),
            error: () => { /* the badge stays; the next open tries again */ },
        });
    }

    send(): void {
        const id = this.selectedId;
        const text = this.draft.trim();
        if (!id || !this.canSend) { return; }
        this.sending = true;
        this.replyError = null;
        this.service.reply(id, text).subscribe({
            next: message => {
                this.sending = false;
                if (this.drafts.get(id)?.trim() === text) { this.drafts.delete(id); }
                if (this.selectedId === id && !this.messages.some(m => m.id === message.id)) {
                    this.messages = [...this.messages, message];
                    this.scrollToEnd();
                }
                this.listRefresh.next();
                this.threadRefresh.next();
            },
            error: error => {
                this.sending = false;
                this.replyError = conversationErrorMessage(error, 'send the reply');
                if (error?.status === 409) { this.threadRefresh.next(); }
            },
        });
    }

    onComposerKey(event: KeyboardEvent): void {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            this.send();
        }
    }

    // ---- AI assist ----

    /** Summarize Thread: the bullets, intent and urgency of the open conversation. */
    summarize(): void {
        const id = this.selectedId;
        if (!id || !this.aiAvailable || this.aiSummarizing) { return; }
        this.aiSummarizing = true;
        this.aiProblem = null;
        this.aiRequests.add(this.service.summarize(id).subscribe({
            next: summary => {
                if (this.selectedId !== id) { return; }
                this.aiSummarizing = false;
                this.aiSummary = summary;
            },
            error: error => {
                if (this.selectedId !== id) { return; }
                this.aiSummarizing = false;
                this.onAiProblem(error, 'summary');
            },
        }));
    }

    /** Suggest Reply: a draft in the chosen tone, shown for the user to insert into the composer (never sent by itself). */
    suggestReply(): void {
        const id = this.selectedId;
        if (!id || !this.aiAvailable || this.aiSuggesting || this.isClosed) { return; }
        this.aiSuggesting = true;
        this.aiProblem = null;
        this.aiRequests.add(this.service.suggestReply(id, this.aiTone).subscribe({
            next: reply => {
                if (this.selectedId !== id) { return; }
                this.aiSuggesting = false;
                this.aiSuggestion = reply.draftReply;
            },
            error: error => {
                if (this.selectedId !== id) { return; }
                this.aiSuggesting = false;
                this.onAiProblem(error, 'reply');
            },
        }));
    }

    /** Puts the suggestion into the composer (after what is typed), to edit and send. */
    useSuggestion(): void {
        if (this.aiSuggestion === null || !this.selectedId) { return; }
        this.draft = insertSuggestion(this.draft, this.aiSuggestion, this.replyMaxLength);
        this.aiSuggestion = null;
    }

    discardSuggestion(): void {
        this.aiSuggestion = null;
    }

    private onAiProblem(error: unknown, source: 'summary' | 'reply'): void {
        const problem = aiProblem(error);
        if (problem.kind === 'unavailable') { this.aiAvailable = false; }
        this.aiProblem = problem;
        this.aiProblemSource = source;
    }

    /** The AI problem to show in the AI card ("not configured" always shows there) or beside the composer. */
    aiProblemIn(place: 'card' | 'composer'): AiProblem | null {
        const problem = this.aiProblem;
        if (!problem) { return null; }
        if (problem.kind === 'unavailable') { return place === 'card' ? problem : null; }
        return (place === 'card') === (this.aiProblemSource === 'summary') ? problem : null;
    }

    private resetAi(): void {
        this.aiRequests.unsubscribe();
        this.aiRequests = new Subscription();
        this.aiSummary = null;
        this.aiSummarizing = false;
        this.aiSuggestion = null;
        this.aiSuggesting = false;
        // "Not configured" stays known for the visit; a passing problem does not follow to another conversation.
        if (this.aiProblem?.kind !== 'unavailable') { this.aiProblem = null; }
    }

    // ---- actions (right pane) ----

    assign(ownerId: string | null): void {
        const id = this.selectedId;
        if (!id) { return; }
        this.run('assign', this.service.assign(id, ownerId), ownerId ? 'Assigned.' : 'Unassigned.');
    }

    assignToMe(): void {
        if (this.meId) { this.assign(this.meId); }
    }

    setStatus(action: 'close' | 'reopen' | 'pending'): void {
        const id = this.selectedId;
        if (!id) { return; }
        const done = { close: 'Closed.', reopen: 'Reopened.', pending: 'Marked pending.' }[action];
        this.run(action, this.service.setStatus(id, action), done);
    }

    searchLinks(): void {
        const term = this.linkSearch.trim();
        if (!term) { this.linkOptions = null; return; }
        this.linkSearching = true;
        this.service.searchRecords(this.linkType, term).subscribe({
            next: options => { this.linkSearching = false; this.linkOptions = options; },
            error: error => {
                this.linkSearching = false;
                this.linkOptions = [];
                this.actionError = conversationErrorMessage(error, `search ${this.linkType.toLowerCase()}s`);
            },
        });
    }

    onLinkTypeChange(): void {
        this.linkOptions = null;
    }

    link(option: RecordOption): void {
        const id = this.selectedId;
        if (!id) { return; }
        const type = this.linkType;
        this.run('link', this.service.link(id, type, option.id), `Linked ${type.toLowerCase()} ${option.label}.`, () => {
            this.linkNames = { ...this.linkNames, [type]: option.label };
            this.linkOptions = null;
            this.linkSearch = '';
        });
    }

    unlink(type: LinkType): void {
        const id = this.selectedId;
        if (!id) { return; }
        this.run(`unlink-${type}`, this.service.unlink(id, type), `Unlinked the ${type.toLowerCase()}.`, () => {
            const names = { ...this.linkNames };
            delete names[type];
            this.linkNames = names;
        });
    }

    openCreateLead(): void {
        this.leadForm = emptyLeadForm();
        this.showCreateLead = true;
    }

    createLead(): void {
        const id = this.selectedId;
        if (!id) { return; }
        const overrides: CreateLeadOverrides = {};
        for (const [key, value] of Object.entries(this.leadForm) as [keyof CreateLeadOverrides, string][]) {
            if (value.trim()) { overrides[key] = value.trim(); }
        }
        this.run('create-lead', this.service.createLead(id, overrides), 'Lead created and linked.', () => {
            this.showCreateLead = false;
            this.loadLinkNames();
        });
    }

    openCreateContact(): void {
        this.contactForm = emptyContactForm();
        this.showCreateContact = true;
    }

    createContact(): void {
        const id = this.selectedId;
        if (!id) { return; }
        const overrides: CreateContactOverrides = {};
        for (const [key, value] of Object.entries(this.contactForm) as [keyof ReturnType<typeof emptyContactForm>, string][]) {
            if (value.trim()) { overrides[key] = value.trim(); }
        }
        this.run('create-contact', this.service.createContact(id, overrides), 'Contact created and linked.', () => {
            this.showCreateContact = false;
            this.loadLinkNames();
        });
    }

    openCreateCase(): void {
        this.caseForm = emptyCaseForm();
        this.showCreateCase = true;
    }

    createCase(): void {
        const id = this.selectedId;
        if (!id) { return; }
        const overrides: CreateCaseOverrides = { priority: this.caseForm.priority };
        if (this.caseForm.subject.trim()) { overrides.subject = this.caseForm.subject.trim(); }
        if (this.caseForm.description.trim()) { overrides.description = this.caseForm.description.trim(); }
        this.run('create-case', this.service.createCase(id, overrides), 'Case created and linked.', () => {
            this.showCreateCase = false;
            this.loadLinkNames();
        });
    }

    // ---- view helpers ----

    customerName(c: Conversation): string { return c.customerDisplayName?.trim() || anonymousCustomer(c) || c.customerHandle; }
    /** The handle under the name, when the name is not the handle itself. */
    showsHandle(c: Conversation): boolean { return this.customerName(c) !== c.customerHandle; }
    channelLabel(c: Conversation): string {
        return (c.channelType && CHANNEL_TYPE_LABELS[c.channelType as ChannelType]) || c.channelType || 'Channel';
    }
    ownerName(ownerId: string | null): string {
        if (!ownerId) { return 'Unassigned'; }
        if (ownerId.toLowerCase() === this.meId?.toLowerCase()) { return 'Me'; }
        return this.users.find(u => u.id.toLowerCase() === ownerId.toLowerCase())?.name ?? userDisplayName(ownerId);
    }
    sla(c: Conversation): SlaBadge | null { return slaBadge(c, this.now); }
    linkLabel(type: LinkType): string { return this.linkNames[type] || `${type} ${String(this.conversation?.[LINK_FIELD[type]] ?? '').slice(0, 8)}`; }
    linkId(type: LinkType): string { return String(this.conversation?.[LINK_FIELD[type]] ?? ''); }
    trackById(_: number, item: { id: string }): string { return item.id; }

    // ---- internals ----

    /** A call from the right pane: one at a time; on success the conversation as the API returned it. */
    private run(name: string, call$: Observable<Conversation>, done: string, after?: () => void): void {
        const id = this.selectedId;
        this.busy = name;
        this.actionError = null;
        this.notice = null;
        call$.subscribe({
            next: c => {
                this.busy = null;
                if (this.selectedId !== id) { return; }
                this.setConversation(c);
                this.notice = done;
                after?.();
                this.listRefresh.next();
            },
            error: error => {
                this.busy = null;
                this.actionError = conversationErrorMessage(error, 'save the change');
                if (error?.status === 404) { this.threadRefresh.next(); }
            },
        });
    }

    private setConversation(c: Conversation): void {
        this.conversation = c;
        this.assignee = c.ownerId ?? '';
        if (c[LINK_FIELD[this.linkType]]) { this.linkType = this.unlinkedTypes[0] ?? this.linkType; }
        this.conversations = this.conversations.map(row => row.id === c.id ? c : row);
    }

    private loadLinkNames(): void {
        const c = this.conversation;
        if (!c) { return; }
        const types = this.linkedTypes;
        if (!types.length) { this.linkNames = {}; return; }
        forkJoin(types.map(t => this.service.recordName(t, c[LINK_FIELD[t]]!))).subscribe(names => {
            if (this.selectedId !== c.id) { return; }
            const linkNames: Partial<Record<LinkType, string>> = {};
            types.forEach((t, i) => { if (names[i]) { linkNames[t] = names[i]; } });
            this.linkNames = linkNames;
        });
    }

    private onRealtime(event: RealtimeEvent): void {
        if (event.type === 'notificationCreated') { return; }
        this.listRefresh.next();
        const forOpen = event.type === 'resync' || (this.selectedId !== null && event.data.conversationId === this.selectedId);
        if (forOpen && this.selectedId) { this.threadRefresh.next(); }
    }

    private addMe(): void {
        if (this.meId && !this.users.some(u => u.id.toLowerCase() === this.meId!.toLowerCase())) {
            this.users = [...this.users, { id: this.meId, name: 'Me' }];
        }
    }

    private isScrolledToEnd(): boolean {
        const el = this.threadElement?.nativeElement;
        return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    }

    private scrollToEnd(): void {
        setTimeout(() => {
            const el = this.threadElement?.nativeElement;
            if (el) { el.scrollTop = el.scrollHeight; }
        });
    }
}

/**
 * Facebook and Instagram send no name with a message, only the customer's page- or Instagram-scoped id (16+ digits):
 * "Facebook customer ·0001" reads better than the id, which stays shown under it.
 */
export function anonymousCustomer(c: Pick<Conversation, 'channelType' | 'customerHandle'>): string | null {
    if ((c.channelType !== 'Facebook' && c.channelType !== 'Instagram') || !/^\d{5,}$/.test(c.customerHandle ?? '')) { return null; }
    return `${c.channelType} customer ·${c.customerHandle.slice(-4)}`;
}

function emptyLeadForm(): Required<{ [K in keyof CreateLeadOverrides]: string }> {
    return { firstName: '', lastName: '', company: '', email: '', phone: '' };
}

function emptyContactForm(): { firstName: string; lastName: string; email: string; phone: string } {
    return { firstName: '', lastName: '', email: '', phone: '' };
}

function emptyCaseForm(): { subject: string; description: string; priority: 'Low' | 'Medium' | 'High' } {
    return { subject: '', description: '', priority: 'Medium' };
}
