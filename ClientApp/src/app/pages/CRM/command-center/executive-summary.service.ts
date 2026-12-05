import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's contract (Services/CRM/ExecutiveSummary/ExecutiveSummaryEndpoint.cs) ----

/** The canonical SourceChannel names (Services/CRM/Shared/SourceChannels.cs). */
export const SOURCE_CHANNELS = ['Unknown', 'Manual', 'Web', 'Sandbox', 'Email', 'WhatsApp', 'Facebook', 'Instagram', 'LinkedIn'] as const;
export type SourceChannel = typeof SOURCE_CHANNELS[number];

export const SOURCE_CHANNEL_LABELS: Record<SourceChannel, string> = {
    Unknown: 'Unknown', Manual: 'Manual', Web: 'Web form', Sandbox: 'Sandbox', Email: 'E-mail', WhatsApp: 'WhatsApp',
    Facebook: 'Facebook', Instagram: 'Instagram', LinkedIn: 'LinkedIn',
};

export type ThresholdSource = 'query' | 'workspace' | 'default';

export interface ExecutiveFilters {
    from: string | null;
    to: string | null;
    ownerId: string | null;
    channel: string | null;
    highValueThreshold: number;
    thresholdSource: ThresholdSource;
}

export interface ChannelPipeline {
    channel: string;
    openCount: number;
    openAmount: number;
    weightedAmount: number;
    wonCount: number;
    wonAmount: number;
    lostCount: number;
    lostAmount: number;
    winRate: number | null;
}

export interface SlaSection {
    conversations: number;
    eligibleConversations: number;
    answeredWithinSla: number;
    withinSlaPercent: number | null;
    answeredConversations: number;
    medianFirstResponseMinutes: number | null;
    leads: number;
    leadsTouched: number;
    leadsAwaitingFirstTouch: number;
    medianSpeedToLeadMinutes: number | null;
}

export interface BreachedConversation {
    conversationId: string;
    customer: string;
    channelType: string | null;
    channelName: string | null;
    status: string;
    ownerId: string | null;
    firstInboundAt: string | null;
    firstResponseDueAt: string | null;
    answered: boolean;
    minutesOverdue: number;
}

export interface HighValueItem {
    kind: 'AwaitingReply' | 'StalledOpportunity';
    opportunityId: string;
    opportunityName: string | null;
    amount: number;
    sourceChannel: string;
    ownerId: string | null;
    lastActivityAt: string;
    daysSinceActivity: number;
    conversationId: string | null;
    customer: string | null;
}

export interface ChannelAccountAlert {
    id: string;
    name: string;
    channelType: string;
    status: 'Disconnected' | 'Error' | string;
    lastError: string | null;
    lastHealthCheckAt: string | null;
}

export interface ChannelVolume { channel: string; conversations: number; leads: number }

export interface RepSnapshot {
    userId: string;
    name: string | null;
    openConversations: number;
    breachedOpenConversations: number;
    answeredConversations: number;
    averageFirstResponseMinutes: number | null;
}

export interface ExecutiveSummary {
    generatedAt: string;
    filters: ExecutiveFilters;
    /** allRecords: the caller is a workspace admin (the whole workspace). */
    scope: { allRecords: boolean; teamSize: number };
    pipeline: { byChannel: ChannelPipeline[]; totals: ChannelPipeline };
    sla: SlaSection;
    risk: {
        breachedConversationCount: number;
        breachedConversations: BreachedConversation[];
        highValue: HighValueItem[];
        channelAccounts: ChannelAccountAlert[];
    };
    snapshot: { byChannel: ChannelVolume[]; reps: RepSnapshot[]; unassignedOpenConversations: number };
}

/** What the page asks for; empty values are left out. Dates are yyyy-mm-dd (a date alone covers its whole day). */
export interface ExecutiveQuery {
    from?: string | null;
    to?: string | null;
    ownerId?: string | null;
    channel?: string | null;
    highValueThreshold?: number | null;
    /** Skip the API's short-lived cache: fresh figures from the database. */
    refresh?: boolean;
}

/** api/{tenant}/CRM/ExecutiveSummary/v1; AuthInterceptor fills in the tenant. */
export function executiveSummaryUrl(): string {
    return getUrl('ExecutiveSummary').replace(/\/+$/, '');
}

export function executiveParams(query: ExecutiveQuery): HttpParams {
    let params = new HttpParams();
    const set = (key: string, value: string | number | null | undefined) => {
        if (value !== null && value !== undefined && String(value).trim() !== '') { params = params.set(key, String(value).trim()); }
    };
    set('from', query.from);
    set('to', query.to);
    set('ownerId', query.ownerId);
    set('channel', query.channel);
    set('highValueThreshold', query.highValueThreshold);
    if (query.refresh) { set('refresh', 'true'); }
    return params;
}

/** Why the page cannot show the summary: a kind the page reacts to, and what to tell the user. */
export interface ExecutiveError {
    kind: 'not-a-manager' | 'not-your-team' | 'invalid' | 'signed-out' | 'not-found' | 'offline' | 'failed';
    message: string;
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

export function executiveError(error: unknown): ExecutiveError {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 403 && problem?.title === 'NotAManager') {
            return { kind: 'not-a-manager', message: 'The Command Center is for managers (people with a team) and workspace administrators.' };
        }
        if (error.status === 403 && problem?.title === 'NotYourTeam') {
            return { kind: 'not-your-team', message: 'You can only filter by yourself or a member of your team.' };
        }
        if (error.status === 403) {
            return { kind: 'not-a-manager', message: 'You do not have access to the Command Center.' };
        }
        if (error.status === 400) {
            const reasons = problem?.errors ? Object.values(problem.errors).flat() : [];
            return { kind: 'invalid', message: reasons.length ? reasons.join(' ') : 'These filters are not valid. Check them and apply again.' };
        }
        if (error.status === 401) { return { kind: 'signed-out', message: 'Your session has ended. Sign in again.' }; }
        if (error.status === 404) { return { kind: 'not-found', message: 'The Command Center is not available on this server.' }; }
        if (error.status === 0) { return { kind: 'offline', message: 'The server cannot be reached. Check your connection and try again.' }; }
    }
    return { kind: 'failed', message: 'Could not load the Command Center. Try again in a moment.' };
}

// ---- the AI executive brief (POST ExecutiveSummary/v1/ai/brief, step AI3) ----

export interface ExecutiveBrief {
    headline: string;
    priorities: string[];
    riskWatch: string;
}

/** The brief's body: the command center's filters (empty ones left out; the cache flag does not apply). */
export function briefBody(query: ExecutiveQuery): Record<string, string | number> {
    const body: Record<string, string | number> = {};
    for (const key of ['from', 'to', 'ownerId', 'channel', 'highValueThreshold'] as const) {
        const value = query[key];
        if (value !== null && value !== undefined && String(value).trim() !== '') { body[key] = typeof value === 'number' ? value : String(value).trim(); }
    }
    return body;
}

/**
 * What a brief that did not come means: `unavailable` (503 AiNotConfigured: AI is off for this installation; the
 * button is switched off with a calm note), `wait` (429), or `error` (anything else, with its reason). The rest of the
 * command center is never affected.
 */
export interface BriefProblem {
    kind: 'unavailable' | 'wait' | 'error';
    text: string;
}

export function briefProblem(error: unknown): BriefProblem {
    if (error instanceof HttpErrorResponse) {
        if (error.status === 503) {
            return { kind: 'unavailable', text: 'The AI brief is not set up for this workspace. An administrator can turn AI on in the server settings (Ai).' };
        }
        if (error.status === 429) { return { kind: 'wait', text: 'Too many AI requests just now. Wait a minute and try again.' }; }
        if (error.status === 504) { return { kind: 'error', text: 'The AI service took too long to answer. Try again.' }; }
        if (error.status === 502) { return { kind: 'error', text: 'The AI service could not write the brief right now. Try again in a moment.' }; }
        if (error.status === 403 || error.status === 400 || error.status === 401 || error.status === 0) {
            return { kind: 'error', text: executiveError(error).message };
        }
    }
    return { kind: 'error', text: 'Could not write the brief. Try again in a moment.' };
}

@Injectable({ providedIn: 'root' })
export class ExecutiveSummaryService {
    private readonly http = inject(HttpClient);

    get(query: ExecutiveQuery = {}): Observable<ExecutiveSummary> {
        return this.http.get<ExecutiveSummary>(executiveSummaryUrl(), { params: executiveParams(query) });
    }

    /** An AI-written brief of the figures for these filters (nothing is saved). */
    brief(query: ExecutiveQuery = {}): Observable<ExecutiveBrief> {
        return this.http.post<ExecutiveBrief>(`${executiveSummaryUrl()}/ai/brief`, briefBody(query));
    }
}
