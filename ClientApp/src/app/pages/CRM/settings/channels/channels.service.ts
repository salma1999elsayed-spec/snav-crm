import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's channel admin contracts (Services/CRM/Conversations/ChannelsEndpoint.cs) ----

export const CHANNEL_TYPES = ['Sandbox', 'Email', 'WhatsApp', 'Facebook', 'Instagram', 'LinkedIn'] as const;
export type ChannelType = typeof CHANNEL_TYPES[number];

export type ChannelStatus = 'Connected' | 'Disconnected' | 'Error';

export const CHANNEL_TYPE_LABELS: Record<ChannelType, string> = {
    Sandbox: 'Sandbox', Email: 'E-mail', WhatsApp: 'WhatsApp', Facebook: 'Facebook Messenger', Instagram: 'Instagram', LinkedIn: 'LinkedIn',
};

/**
 * The webhook provider each channel type receives on (the API's channel providers). A type that is not here cannot
 * receive webhooks yet; the API refuses a link for it as well.
 */
export const CHANNEL_WEBHOOK_PROVIDERS: Partial<Record<ChannelType, string>> = {
    Sandbox: 'sandbox', Email: 'email', LinkedIn: 'linkedin',
};

/**
 * Channel types whose messages arrive on one app-level callback (not a workspace endpoint) and are routed by the
 * channel's provider account id once a health check connects it: WhatsApp, Facebook and Instagram (the Meta app's callbacks).
 */
export const CHANNEL_CALLBACK_PATHS: Partial<Record<ChannelType, string>> = {
    WhatsApp: '/api/webhooks/whatsapp', Facebook: '/api/webhooks/facebook', Instagram: '/api/webhooks/instagram',
};

/** What the provider account id is called for each type (the API's ExternalAccountId). */
export const CHANNEL_ACCOUNT_ID_LABELS: Partial<Record<ChannelType, string>> = {
    WhatsApp: 'Phone number ID', Email: 'Mailbox address', Facebook: 'Facebook Page ID', Instagram: 'Instagram account ID',
    LinkedIn: 'Organization URN',
};

/** Where a channel's account id is found. */
export const CHANNEL_ACCOUNT_ID_HINTS: Partial<Record<ChannelType, string>> = {
    WhatsApp: 'Meta\'s ID of the number (WhatsApp Manager › API setup), not the phone number.',
    Facebook: 'The Page\'s numeric ID (Page settings › About › Page ID, or Meta app › Messenger › API setup), not its name.',
    Instagram: 'The Instagram professional account\'s numeric ID (Meta app › Instagram › API setup), not the @username.',
    LinkedIn: 'The company page\'s URN, urn:li:organization:12345 (the number is in the page admin URL), or urn:li:person:… for a member. '
        + 'Deliveries must name it; replies are sent as it.',
};

/** What the credentials are for each type. */
export const CHANNEL_CREDENTIAL_LABELS: Partial<Record<ChannelType, string>> = {
    WhatsApp: 'Access token', Email: 'Outgoing mail (SMTP)', Facebook: 'Page access token', Instagram: 'Access token',
    LinkedIn: 'Access token',
};

/** An Instagram professional account id or a Facebook Page id (digits; not the @username or Page name). */
export const INSTAGRAM_ACCOUNT_ID = /^\d{5,32}$/;

/** A LinkedIn channel's account: a company page or member URN. */
export const LINKEDIN_ACCOUNT_URN = /^urn:li:(organization|person):[A-Za-z0-9_-]{1,64}$/;

/** An Email channel's SMTP server, as the API stores it (encrypted) in the channel's credentials (JSON). */
export interface SmtpSettings {
    host: string;
    port: number;
    security: 'StartTls' | 'None';
    username?: string;
    password?: string;
    fromName?: string;
    /** Incoming mail read by IMAP (optional): the API reads new mail from the mailbox every minute. */
    imap?: ImapSettings;
}

/** An Email channel's IMAP server, inside its credentials. */
export interface ImapSettings {
    host: string;
    port: number;
    security: 'SslOnConnect' | 'StartTls' | 'None';
    username: string;
    password: string;
    folder?: string;
}

// ---- Live setup (Services/CRM/Conversations/ChannelLiveSetupEndpoint.cs): never secrets, only whether they are set ----

export interface MetaCallbackActivity {
    lastVerificationAt: string | null;
    lastVerificationOk: boolean | null;
    lastDeliveryAt: string | null;
    lastDeliveryResult: string | null;
    deliveries: number;
    refused: number;
    lastRefusedAt: string | null;
    lastRefusedReason: string | null;
    lastUnroutedAccountId: string | null;
    lastUnroutedAt: string | null;
}

export interface LiveSetupChannel {
    id: string;
    name: string;
    externalAccountId: string | null;
    status: ChannelStatus;
    lastHealthCheckAt: string | null;
    lastError: string | null;
}

export interface LiveSetupMeta {
    product: 'WhatsApp' | 'Facebook' | 'Instagram';
    channelType: ChannelType;
    callbackPath: string;
    /** The full public callback URL; null until Webhooks:PublicBaseUrl is set. */
    callbackUrl: string | null;
    configured: boolean;
    secretsFrom: string | null;
    missing: string[];
    graphBaseUrl: string;
    /** Replies go to a local mock (start-api.ps1), not to Meta. */
    graphIsLocal: boolean;
    channels: LiveSetupChannel[];
    activity: MetaCallbackActivity;
}

export interface EmailPoll {
    at: string;
    read: number;
    stored: number;
    error: string | null;
}

export interface LiveSetupEmail {
    id: string;
    name: string;
    mailbox: string | null;
    status: ChannelStatus;
    /** "IMAP", "Webhook", "IMAP and webhook" or "None". */
    inbound: string;
    webhookPath: string | null;
    lastPoll: EmailPoll | null;
}

export interface LiveSetup {
    publicBaseUrl: string | null;
    meta: LiveSetupMeta[];
    email: LiveSetupEmail[];
    emailPollSeconds: number;
}

export interface CallbackTestResult {
    ok: boolean;
    url: string;
    status: number | null;
    detail: string;
}

export interface EmailPollResult {
    channelAccountId: string;
    read: number;
    stored: number;
    error: string | null;
}

/** One mailbox address (no display name), as the API accepts it. */
export const MAILBOX_ADDRESS = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

/** Implicit TLS: not supported by the API's SMTP transport (use 587 with StartTls). */
export const SMTP_IMPLICIT_TLS_PORT = 465;

/** A WhatsApp phone number id (Meta's id of the number, digits only; not the phone number itself). */
export const WHATSAPP_PHONE_NUMBER_ID = /^\d{5,32}$/;

/** The linked webhook endpoint: Active, Revoked, or Missing (no longer in this workspace). */
export interface ChannelWebhook {
    id: string;
    name: string | null;
    provider: string | null;
    url: string | null;
    status: 'Active' | 'Revoked' | 'Missing';
}

/** Credentials are write-only: only whether there are any, and a hint ("••••ab12", or "(unreadable)"). */
export interface ChannelAccount {
    id: string;
    channelType: ChannelType;
    name: string;
    externalAccountId: string | null;
    status: ChannelStatus;
    firstResponseSlaMinutes: number;
    hasCredentials: boolean;
    credentialsHint: string | null;
    lastHealthCheckAt: string | null;
    lastError: string | null;
    webhook: ChannelWebhook | null;
    webhookProvider: string | null;
    supportsTestMessage: boolean;
    conversationCount: number;
    createdAt: string;
    /** A routed channel's app-level callback path (WhatsApp), else null. */
    callbackUrl: string | null;
}

export interface CreateChannelAccount {
    channelType: ChannelType;
    name: string;
    externalAccountId?: string | null;
    webhookEndpointId?: string | null;
    credentials?: string | null;
    firstResponseSlaMinutes?: number | null;
}

/** PUT: what is sent changes, what is left out stays; '' clears the external account id. The type never changes. */
export interface UpdateChannelAccount {
    name?: string;
    externalAccountId?: string;
    webhookEndpointId?: string;
    unlinkWebhookEndpoint?: boolean;
    credentials?: string;
    clearCredentials?: boolean;
    firstResponseSlaMinutes?: number;
}

export interface SandboxTestMessage {
    text?: string | null;
    handle?: string | null;
    name?: string | null;
}

export interface SandboxTestMessageResult {
    conversationId: string;
    messageId: string;
}

/** A webhook endpoint of the workspace (Webhooks/v1), to link to a channel. */
export interface WebhookEndpointSummary {
    id: string;
    name: string;
    provider: string;
    url: string;
    status: 'Active' | 'Revoked';
}

/** The API's rules, checked here first so the admin hears about them before saving. */
export const CHANNEL_RULES = {
    nameMaxLength: 100,
    externalAccountIdMaxLength: 200,
    credentialsMaxLength: 4000,
    minSlaMinutes: 1,
    maxSlaMinutes: 7 * 24 * 60,
    defaultSlaMinutes: 15,
    testTextMaxLength: 4000,
    testHandleMaxLength: 190,
} as const;

/** api/{tenant}/CRM/Channels/v1[/path]; AuthInterceptor fills in the tenant. */
export function channelsUrl(path = ''): string {
    const base = getUrl('Channels').replace(/\/+$/, '');
    return path ? `${base}/${path}` : base;
}

export function webhooksUrl(): string {
    return getUrl('Webhooks').replace(/\/+$/, '');
}

/** The full address a provider posts to: the API's origin and the endpoint's path ("/api/webhooks/sandbox/…"). */
export function webhookAddress(path: string | null | undefined, apiUrl = channelsUrl()): string | null {
    if (!path) { return null; }
    try {
        return new URL(path, new URL(apiUrl, globalThis.location?.href ?? 'http://localhost/')).toString();
    } catch {
        return path;
    }
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

const CONFLICTS: Record<string, string> = {
    WebhookEndpointInUse: 'That webhook endpoint is already linked to another channel. Unlink it there first.',
    HasConversations: 'This channel has conversations, so it cannot be deleted. Unlink its webhook endpoint to stop new messages.',
    NotSandbox: 'Test messages are for sandbox channels only.',
    ProviderUnavailable: 'This kind of channel cannot be checked yet: its provider is not available.',
};

/** What to tell the admin when a call fails; `what` names what was being done ("save the channel"). */
export function channelErrorMessage(error: unknown, what = 'load the channels'): string {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 409 && problem?.title && CONFLICTS[problem.title]) {
            return problem.detail ?? CONFLICTS[problem.title];
        }
        if (error.status === 400 && problem?.errors) {
            const reasons = Object.values(problem.errors).flat();
            if (reasons.length) { return reasons.join(' '); }
        }
        if (error.status === 400) { return 'The channel is not valid. Check what you entered.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) { return 'Only workspace administrators can manage channels.'; }
        if (error.status === 404) { return 'This channel no longer exists. It may have been deleted by someone else.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Could not ${what}. Try again in a moment.`;
}

/** The workspace's channel accounts (admins; the API enforces it). */
@Injectable({ providedIn: 'root' })
export class ChannelsService {
    private readonly http = inject(HttpClient);

    list(): Observable<ChannelAccount[]> {
        return this.http.get<ChannelAccount[]>(channelsUrl());
    }

    create(body: CreateChannelAccount): Observable<ChannelAccount> {
        return this.http.post<ChannelAccount>(channelsUrl(), body);
    }

    update(id: string, body: UpdateChannelAccount): Observable<ChannelAccount> {
        return this.http.put<ChannelAccount>(channelsUrl(id), body);
    }

    /** Refused (409 HasConversations) while the channel has conversations. */
    remove(id: string): Observable<void> {
        return this.http.delete<void>(channelsUrl(id));
    }

    /** Asks the channel's provider for its health; the channel as recorded afterwards. */
    checkHealth(id: string): Observable<ChannelAccount> {
        return this.http.post<ChannelAccount>(channelsUrl(`${id}/health-check`), {});
    }

    /** Sandbox channels only: a test message from a customer, stored as an inbound message. */
    sendTestMessage(id: string, body: SandboxTestMessage): Observable<SandboxTestMessageResult> {
        return this.http.post<SandboxTestMessageResult>(channelsUrl(`${id}/test-message`), body);
    }

    /** What the real channels need and what their callbacks received (Live setup). */
    liveSetup(): Observable<LiveSetup> {
        return this.http.get<LiveSetup>(channelsUrl('live-setup'));
    }

    /** The server calls its own Meta callback through the public address, as Meta's "Verify and save" does. */
    testCallback(product: LiveSetupMeta['product']): Observable<CallbackTestResult> {
        return this.http.post<CallbackTestResult>(channelsUrl(`live-setup/${product}/test-callback`), {});
    }

    /** Email channels with IMAP settings: reads new mail now. */
    pollInbox(id: string): Observable<EmailPollResult> {
        return this.http.post<EmailPollResult>(channelsUrl(`${id}/poll-inbox`), {});
    }

    /** The workspace's webhook endpoints, revoked ones included. */
    webhookEndpoints(): Observable<WebhookEndpointSummary[]> {
        return this.http.get<WebhookEndpointSummary[]>(webhooksUrl());
    }
}
