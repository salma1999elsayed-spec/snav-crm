import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { getUrl } from 'src/environments/environment';
import { CrmApiClient } from '../api/crm-api-client.service';
import { CRM_RECORD_ENTITIES, CrmRecordEntity } from '../api/crm-api.contract';
import { CrmPageApi } from '../shared/server-paging';

// ---- the API's conversation contracts (Services/CRM/Conversations/ConversationsEndpoint.cs) ----

export type ConversationStatus = 'Open' | 'Pending' | 'Closed';
export type MessageDirection = 'Inbound' | 'Outbound';
export type DeliveryStatus = 'Received' | 'Queued' | 'Sent' | 'Failed';

export interface Conversation {
    id: string;
    channelAccountId: string;
    channelType: string | null;
    channelName: string | null;
    customerHandle: string;
    customerDisplayName: string | null;
    status: ConversationStatus;
    ownerId: string | null;
    leadId: string | null;
    contactId: string | null;
    accountId: string | null;
    opportunityId: string | null;
    caseId: string | null;
    orderId: string | null;
    /** An e-mail thread's subject; null for chat channels. */
    subject: string | null;
    lastMessageAt: string | null;
    lastMessagePreview: string | null;
    firstInboundAt: string | null;
    firstResponseDueAt: string | null;
    firstResponseAt: string | null;
    isSlaBreached: boolean;
    unreadCount: number;
    createdAt: string;
}

export interface ConversationMessage {
    id: string;
    direction: MessageDirection;
    body: string;
    senderHandle: string | null;
    senderName: string | null;
    authorUserId: string | null;
    deliveryStatus: DeliveryStatus;
    errorMessage: string | null;
    createdAt: string;
    sendAttempts: number;
    nextAttemptAt: string | null;
}

export interface ConversationDetail {
    conversation: Conversation;
    messages: ConversationMessage[];
}

export interface ConversationPage {
    items: Conversation[];
    totalCount: number;
    pageIndex: number;
    pageSize: number;
}

/** The list's filters; anything empty is left out. */
export interface ConversationQuery {
    /** One or more statuses; none: all. */
    status?: ConversationStatus[];
    channelType?: string | null;
    channelAccountId?: string | null;
    ownerId?: string | null;
    unassigned?: boolean | null;
    slaBreached?: boolean | null;
    search?: string | null;
    pageIndex?: number;
    pageSize?: number;
}

export type LinkType = 'Lead' | 'Contact' | 'Account' | 'Opportunity' | 'Case' | 'Order';
export const LINK_TYPES: readonly LinkType[] = ['Lead', 'Contact', 'Account', 'Opportunity', 'Case', 'Order'];

/** The conversation field each link is kept in. */
export const LINK_FIELD: Record<LinkType, 'leadId' | 'contactId' | 'accountId' | 'opportunityId' | 'caseId' | 'orderId'> = {
    Lead: 'leadId', Contact: 'contactId', Account: 'accountId', Opportunity: 'opportunityId', Case: 'caseId', Order: 'orderId',
};

/** The CRM entity (api) of each link: its route on the API. */
export const LINK_ENTITY: Record<LinkType, string> = {
    Lead: 'Leads', Contact: 'Contacts', Account: 'Accounts', Opportunity: 'Opportunitys', Case: 'Cases', Order: 'Orders',
};

export function recordRoute(type: LinkType, id: string): string {
    switch (type) {
        case 'Lead': return `/crm/leads/detail/${id}`;
        case 'Contact': return `/crm/leads/contact-detail/${id}`;
        case 'Account': return `/crm/leads/account-detail/${id}`;
        case 'Case': return `/crm/leads/service/cases/${id}`;
        case 'Order': return `/crm/orders/${id}`;
        default: return `/crm/leads/opportunity-detail/${id}`;
    }
}

/** Optional overrides for Create case; empty fields come from the conversation. */
export interface CreateCaseOverrides {
    subject?: string | null;
    description?: string | null;
    priority?: 'Low' | 'Medium' | 'High' | null;
}

/** Optional overrides for Create contact; the account is this one, else the linked account. */
export interface CreateContactOverrides {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    accountId?: string | null;
}

/** A record to link to, as the record search found it. */
export interface RecordOption { id: string; label: string }

export interface CreateLeadOverrides {
    firstName?: string | null;
    lastName?: string | null;
    company?: string | null;
    email?: string | null;
    phone?: string | null;
}

export const CONVERSATION_RULES = { replyMaxLength: 10_000, searchMaxLength: 200, pageSize: 25 } as const;

/** api/{tenant}/CRM/Conversations/v1[/path]; AuthInterceptor fills in the tenant. */
export function conversationsUrl(path = ''): string {
    const base = getUrl('Conversations').replace(/\/+$/, '');
    return path ? `${base}/${path}` : base;
}

/** The query string of a list request. */
export function conversationParams(query: ConversationQuery): HttpParams {
    let params = new HttpParams();
    const set = (key: string, value: string | number | boolean | null | undefined) => {
        if (value !== null && value !== undefined && value !== '') { params = params.set(key, String(value)); }
    };
    if (query.status?.length) { set('status', query.status.join(',')); }
    set('channelType', query.channelType);
    set('channelAccountId', query.channelAccountId);
    if (query.unassigned) { set('unassigned', true); } else { set('ownerId', query.ownerId); }
    if (query.slaBreached) { set('slaBreached', true); }
    set('search', query.search?.trim());
    set('pageIndex', query.pageIndex ?? 1);
    set('pageSize', query.pageSize ?? CONVERSATION_RULES.pageSize);
    return params;
}

/** A record's name, from whichever field its kind keeps it in. */
export function recordLabel(dto: Record<string, unknown> | null | undefined): string {
    if (!dto) { return ''; }
    const text = (key: string) => typeof dto[key] === 'string' ? (dto[key] as string).trim() : '';
    const person = `${text('firstName')} ${text('lastName')}`.trim();
    const order = text('orderNumber') ? `Order ${text('orderNumber')}` : '';
    return text('name') || text('opportunityName') || text('fullName') || person || text('company') || text('subject') || order
        || text('description');
}

// ---- AI assist (Services/CRM/Conversations/ConversationAiEndpoint.cs) ----

export type AiUrgency = 'Low' | 'Medium' | 'High';
export type AiTone = 'professional' | 'friendly' | 'concise';
export const AI_TONES: readonly AiTone[] = ['professional', 'friendly', 'concise'];
export const AI_TONE_LABELS: Record<AiTone, string> = { professional: 'Professional', friendly: 'Friendly', concise: 'Concise' };

export interface ConversationSummary {
    summary: string[];
    intent: string;
    urgency: AiUrgency;
}

export interface SuggestedReply {
    draftReply: string;
}

/**
 * What an AI call that did not work means for the user: `unavailable` (503 AiNotConfigured: AI is off for this
 * installation; the buttons are switched off and a calm notice says so), `wait` (429), `empty` (409: no messages),
 * or `error` (anything else, with its reason).
 */
export interface AiProblem {
    kind: 'unavailable' | 'wait' | 'empty' | 'error';
    text: string;
}

export function aiProblem(error: unknown): AiProblem {
    if (error instanceof HttpErrorResponse) {
        const title = error.error && typeof error.error === 'object' ? (error.error as Problem).title : undefined;
        if (error.status === 503) {
            return { kind: 'unavailable', text: 'AI assist is not set up for this workspace. An administrator can turn it on in the server settings (Ai).' };
        }
        if (error.status === 429) { return { kind: 'wait', text: 'Too many AI requests just now. Wait a minute and try again.' }; }
        if (error.status === 409 && title === 'NoMessages') { return { kind: 'empty', text: 'There are no messages in this conversation yet.' }; }
        if (error.status === 504) { return { kind: 'error', text: 'The AI service took too long to answer. Try again.' }; }
        if (error.status === 502) { return { kind: 'error', text: 'The AI service could not answer right now. Try again in a moment.' }; }
        if (error.status === 404) { return { kind: 'error', text: conversationErrorMessage(error) }; }
    }
    return { kind: 'error', text: conversationErrorMessage(error, 'reach the AI assistant') };
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

const CONFLICTS: Record<string, string> = {
    ConversationClosed: 'This conversation is closed. Reopen it to reply.',
    LeadAlreadyLinked: 'This conversation is already linked to a lead. Unlink it first.',
    DuplicateLead: 'A lead with this e-mail or phone already exists. Link that lead instead.',
    CaseAlreadyLinked: 'This conversation already has a case. Unlink it first.',
    ContactAlreadyLinked: 'This conversation is already linked to a contact. Unlink it first.',
};

/** What to tell the user when a call fails; `what` names what was being done ("send the reply"). */
export function conversationErrorMessage(error: unknown, what = 'load the conversations'): string {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 409 && problem?.title && CONFLICTS[problem.title]) {
            return problem.detail ?? CONFLICTS[problem.title];
        }
        if (error.status === 400 && problem?.errors) {
            const reasons = Object.values(problem.errors).flat();
            if (reasons.length) { return reasons.join(' '); }
        }
        if (error.status === 400) { return 'That was not accepted. Check what you entered.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) { return problem?.detail ?? 'You are not allowed to do that.'; }
        if (error.status === 404) { return 'This conversation is no longer available to you. It may have been reassigned.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Could not ${what}. Try again in a moment.`;
}

/** The staff conversations API (everyone sees what the API lets them: their team's and the unassigned ones). */
@Injectable({ providedIn: 'root' })
export class ConversationsService {
    private readonly http = inject(HttpClient);
    private readonly api = inject(CrmApiClient);
    private readonly pages = inject(CrmPageApi);

    list(query: ConversationQuery): Observable<ConversationPage> {
        return this.http.get<ConversationPage>(conversationsUrl(), { params: conversationParams(query) });
    }

    get(id: string): Observable<ConversationDetail> {
        return this.http.get<ConversationDetail>(conversationsUrl(id));
    }

    /** The reply as stored: Sent, or Failed (retried by the API), or still Queued. */
    reply(id: string, text: string): Observable<ConversationMessage> {
        return this.http.post<ConversationMessage>(conversationsUrl(`${id}/replies`), { text });
    }

    /** null unassigns. */
    assign(id: string, ownerId: string | null): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/assign`), { ownerId });
    }

    setStatus(id: string, action: 'close' | 'reopen' | 'pending'): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/${action}`), {});
    }

    markRead(id: string): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/mark-read`), {});
    }

    link(id: string, recordType: LinkType, recordId: string): Observable<Conversation> {
        return this.http.put<Conversation>(conversationsUrl(`${id}/link`), { recordType, recordId });
    }

    unlink(id: string, recordType: LinkType): Observable<Conversation> {
        return this.http.delete<Conversation>(conversationsUrl(`${id}/link/${recordType}`));
    }

    createLead(id: string, overrides: CreateLeadOverrides = {}): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/create-lead`), overrides);
    }

    /** Opens a support case about the conversation and links it. */
    createCase(id: string, overrides: CreateCaseOverrides = {}): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/create-case`), overrides);
    }

    /** Creates a contact for the customer (under the linked or given account) and links it. */
    createContact(id: string, overrides: CreateContactOverrides = {}): Observable<Conversation> {
        return this.http.post<Conversation>(conversationsUrl(`${id}/create-contact`), overrides);
    }

    /** AI: a short summary of the thread (nothing is saved). */
    summarize(id: string): Observable<ConversationSummary> {
        return this.http.post<ConversationSummary>(conversationsUrl(`${id}/ai/summarize`), {});
    }

    /** AI: a draft reply within the channel's limit, in this tone (nothing is sent). */
    suggestReply(id: string, tone: AiTone): Observable<SuggestedReply> {
        return this.http.post<SuggestedReply>(conversationsUrl(`${id}/ai/suggest-reply`), { tone });
    }

    /** The name of a linked record ('' when it cannot be read: it is shown by kind then). */
    recordName(type: LinkType, id: string): Observable<string> {
        const entity = LINK_ENTITY[type];
        // Cases and orders are not in the record client: their page, filtered to the one id.
        const read = (CRM_RECORD_ENTITIES as readonly string[]).includes(entity)
            ? this.api.getById<Record<string, unknown>>(entity as CrmRecordEntity, id, { suppressAuthRedirect: true })
            : this.pages.page<Record<string, unknown>>(entity, 1, 1, { filters: { Id: id } }).pipe(map(page => page.items[0] ?? null));
        return read.pipe(
            map(dto => recordLabel(dto)),
            catchError(() => of('')),
        );
    }

    /** Records of a kind matching the search (the lists' own search), to link. */
    searchRecords(type: LinkType, search: string): Observable<RecordOption[]> {
        return this.pages.page<Record<string, unknown>>(LINK_ENTITY[type], 1, 10, { search: search.trim() }).pipe(
            map(page => page.items
                .map(dto => ({ id: String(dto['id'] ?? ''), label: recordLabel(dto) }))
                .filter(o => o.id)
                .map(o => ({ ...o, label: o.label || `${type} ${o.id.slice(0, 8)}` }))),
        );
    }
}
