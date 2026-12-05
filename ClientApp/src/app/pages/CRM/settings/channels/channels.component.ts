import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, catchError, forkJoin, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import {
    CHANNEL_ACCOUNT_ID_LABELS, CHANNEL_CALLBACK_PATHS, CHANNEL_CREDENTIAL_LABELS, CHANNEL_RULES, CHANNEL_TYPES, CHANNEL_TYPE_LABELS,
    CHANNEL_WEBHOOK_PROVIDERS, ChannelAccount, ChannelStatus, ChannelType, ChannelsService, MAILBOX_ADDRESS, SMTP_IMPLICIT_TLS_PORT,
    SmtpSettings, UpdateChannelAccount, WHATSAPP_PHONE_NUMBER_ID, WebhookEndpointSummary, channelErrorMessage, webhookAddress,
    CHANNEL_ACCOUNT_ID_HINTS, INSTAGRAM_ACCOUNT_ID, LINKEDIN_ACCOUNT_URN, CallbackTestResult, ImapSettings, LiveSetup, LiveSetupMeta,
} from './channels.service';

/** An Email channel's SMTP fields as typed (sent as the channel's credentials, JSON). Blank host: keep the saved ones. */
export interface SmtpForm {
    host: string;
    port: string;
    security: SmtpSettings['security'];
    username: string;
    password: string;
    fromName: string;
    /** Read incoming mail from the mailbox by IMAP (the API polls it every minute). */
    imapEnabled: boolean;
    imapHost: string;
    imapPort: string;
    imapSecurity: ImapSettings['security'];
    /** Blank: the SMTP username. */
    imapUsername: string;
    /** Blank: the SMTP password. */
    imapPassword: string;
    imapFolder: string;
}

/** What the create / edit dialog holds. Credentials are typed in only to set or replace them: they are never shown. */
export interface ChannelForm {
    channelType: ChannelType;
    name: string;
    externalAccountId: string;
    /** The linked webhook endpoint, or '' for none. */
    webhookEndpointId: string;
    firstResponseSlaMinutes: string;
    credentials: string;
    clearCredentials: boolean;
    /** Email channels: the credentials, field by field. */
    smtp: SmtpForm;
}

export type ChannelFormErrors = Partial<Record<'name' | 'externalAccountId' | 'firstResponseSlaMinutes' | 'credentials'
    | 'smtpHost' | 'smtpPort' | 'smtpPassword' | 'imapHost' | 'imapPort' | 'imapLogin', string>>;

export const emptySmtpForm = (): SmtpForm => ({
    host: '', port: '587', security: 'StartTls', username: '', password: '', fromName: '',
    imapEnabled: false, imapHost: '', imapPort: '993', imapSecurity: 'SslOnConnect', imapUsername: '', imapPassword: '', imapFolder: 'INBOX',
});

const validPort = (port: string) => /^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535;

export const emptyChannelForm = (): ChannelForm => ({
    channelType: 'Sandbox', name: '', externalAccountId: '', webhookEndpointId: '',
    firstResponseSlaMinutes: String(CHANNEL_RULES.defaultSlaMinutes), credentials: '', clearCredentials: false, smtp: emptySmtpForm(),
});

/**
 * The credentials the form sets, or null (none typed: on an edit the saved ones stay). An Email channel's are its SMTP
 * fields as JSON, sent only when a host is typed; the password only with a username.
 */
export function channelCredentials(form: ChannelForm): string | null {
    if (form.channelType !== 'Email') { return form.credentials.trim() ? form.credentials : null; }
    const smtp = form.smtp;
    if (!smtp.host.trim()) { return null; }
    const settings: SmtpSettings = { host: smtp.host.trim(), port: Number(smtp.port.trim() || '587'), security: smtp.security };
    if (smtp.username.trim()) { settings.username = smtp.username.trim(); settings.password = smtp.password; }
    if (smtp.fromName.trim()) { settings.fromName = smtp.fromName.trim(); }
    if (smtp.imapEnabled) {
        settings.imap = {
            host: smtp.imapHost.trim(), port: Number(smtp.imapPort.trim() || '993'), security: smtp.imapSecurity,
            username: smtp.imapUsername.trim() || smtp.username.trim(), password: smtp.imapPassword || smtp.password,
            folder: smtp.imapFolder.trim() || 'INBOX',
        };
    }
    return JSON.stringify(settings);
}

/** Why the form cannot be saved, by field (none: it can). */
export function channelFormErrors(form: ChannelForm): ChannelFormErrors {
    const errors: ChannelFormErrors = {};
    const name = form.name.trim();
    if (!name) { errors.name = 'Name is required.'; }
    else if (name.length > CHANNEL_RULES.nameMaxLength) { errors.name = `At most ${CHANNEL_RULES.nameMaxLength} characters.`; }
    const external = form.externalAccountId.trim();
    if (external.length > CHANNEL_RULES.externalAccountIdMaxLength) {
        errors.externalAccountId = `At most ${CHANNEL_RULES.externalAccountIdMaxLength} characters.`;
    } else if (form.channelType === 'WhatsApp' && external && !WHATSAPP_PHONE_NUMBER_ID.test(external)) {
        errors.externalAccountId = 'A WhatsApp phone number ID is 5 to 32 digits (Meta\'s phone number ID, not the phone number).';
    } else if (form.channelType === 'Instagram' && external && !INSTAGRAM_ACCOUNT_ID.test(external)) {
        errors.externalAccountId = 'An Instagram account ID is 5 to 32 digits (the professional account\'s ID, not the @username).';
    } else if (form.channelType === 'Facebook' && external && !INSTAGRAM_ACCOUNT_ID.test(external)) {
        errors.externalAccountId = 'A Facebook Page ID is 5 to 32 digits (Page settings › About › Page ID, not the Page name).';
    } else if (form.channelType === 'LinkedIn' && external && !LINKEDIN_ACCOUNT_URN.test(external)) {
        errors.externalAccountId = 'The company page\'s URN, e.g. urn:li:organization:12345 (or urn:li:person:… for a member).';
    } else if (form.channelType === 'Email' && external && !MAILBOX_ADDRESS.test(external)) {
        errors.externalAccountId = 'The mailbox address, e.g. support@example.com (no name).';
    }
    if (form.channelType === 'Email') {
        const smtp = form.smtp;
        const typed = [smtp.host, smtp.username, smtp.password, smtp.fromName].some(v => v.trim());
        const port = smtp.port.trim();
        if (typed && !smtp.host.trim()) { errors.smtpHost = 'The SMTP host is required to change the settings.'; }
        if (port && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) { errors.smtpPort = 'A port from 1 to 65535.'; }
        else if (Number(port) === SMTP_IMPLICIT_TLS_PORT) { errors.smtpPort = 'Port 465 (implicit TLS) is not supported: use 587 with STARTTLS.'; }
        if (smtp.username.trim() && !smtp.password) { errors.smtpPassword = 'A username needs its password.'; }
        if (smtp.imapEnabled) {
            if (!smtp.host.trim()) { errors.smtpHost = 'Type the SMTP settings too: they are saved together with IMAP.'; }
            if (!smtp.imapHost.trim()) { errors.imapHost = 'The IMAP host, e.g. imap.gmail.com.'; }
            if (!validPort(smtp.imapPort.trim() || '993')) { errors.imapPort = 'A port from 1 to 65535.'; }
            if (!(smtp.imapUsername.trim() || smtp.username.trim()) || !(smtp.imapPassword || smtp.password)) {
                errors.imapLogin = 'IMAP needs a username and password (blank: the SMTP ones).';
            }
        }
    }
    const sla = form.firstResponseSlaMinutes.trim();
    const minutes = Number(sla);
    if (!/^\d+$/.test(sla) || minutes < CHANNEL_RULES.minSlaMinutes || minutes > CHANNEL_RULES.maxSlaMinutes) {
        errors.firstResponseSlaMinutes = `Whole minutes from ${CHANNEL_RULES.minSlaMinutes} to ${CHANNEL_RULES.maxSlaMinutes} (7 days).`;
    }
    if (form.credentials.length > CHANNEL_RULES.credentialsMaxLength) {
        errors.credentials = `At most ${CHANNEL_RULES.credentialsMaxLength} characters.`;
    }
    return errors;
}

/** The PUT body for an edit: only what changed (the API leaves the rest as it is). */
export function channelUpdate(channel: ChannelAccount, form: ChannelForm): UpdateChannelAccount {
    const update: UpdateChannelAccount = {};
    const name = form.name.trim();
    if (name !== channel.name) { update.name = name; }
    const external = form.externalAccountId.trim();
    if (external !== (channel.externalAccountId ?? '')) { update.externalAccountId = external; }
    const sla = Number(form.firstResponseSlaMinutes.trim());
    if (sla !== channel.firstResponseSlaMinutes) { update.firstResponseSlaMinutes = sla; }
    const linked = channel.webhook?.id ?? '';
    if (form.webhookEndpointId !== linked) {
        if (form.webhookEndpointId) { update.webhookEndpointId = form.webhookEndpointId; } else { update.unlinkWebhookEndpoint = true; }
    }
    const credentials = channelCredentials(form);
    if (form.clearCredentials) { update.clearCredentials = true; }
    else if (credentials) { update.credentials = credentials; }
    return update;
}

interface Status { severity: 'success' | 'info' | 'warn' | 'error'; text: string }
interface Option { value: string; label: string }

const STATUS_SEVERITY: Record<ChannelStatus, 'success' | 'secondary' | 'danger'> = {
    Connected: 'success', Disconnected: 'secondary', Error: 'danger',
};

/**
 * /crm/settings/channels (CRM.Admin, adminGuard): the workspace's channel accounts, the accounts conversations come
 * in on. Create and edit (credentials are write-only, the type is fixed), link a webhook endpoint of the workspace,
 * set the first-response target, check health, send a sandbox channel a test message, and delete a channel that
 * has no conversations.
 */
@Component({
    selector: 'app-channels',
    standalone: true,
    imports: [NgIf, NgFor, DatePipe, FormsModule, ButtonModule, CheckboxModule, DialogModule, DropdownModule, InputTextModule,
        InputTextareaModule, MessageModule, TableModule, TagModule, TooltipModule],
    template: `
        <div class="ch">
          <div class="ch-title">
            <div>
              <h1>Channels</h1>
              <p class="ch-muted ch-hint">The accounts customer conversations come in on. WhatsApp, Facebook Messenger and Instagram
                receive through the Meta app's callbacks, by their account ID once a health check connects them; e-mail by IMAP or a linked
                webhook endpoint; LinkedIn and Sandbox through a linked webhook endpoint.</p>
            </div>
            <p-button label="New channel" icon="pi pi-plus" (onClick)="openCreate()" [disabled]="loading || !!loadError"
              data-test="new"></p-button>
          </div>

          <div aria-live="polite">
            <p-message *ngIf="status" [severity]="status.severity" [text]="status.text" data-test="status"></p-message>
          </div>
          <p-message *ngIf="loadError" severity="error" [text]="loadError" data-test="load-error"></p-message>

          <!-- Live setup: what the real channels need, and whether their callbacks receive -->
          <section class="ch-live" *ngIf="live" data-test="live-setup">
            <div class="ch-live-head">
              <h2>Live setup</h2>
              <p-button icon="pi pi-refresh" [text]="true" [rounded]="true" (onClick)="loadLiveSetup()" pTooltip="Refresh"
                aria-label="Refresh the live setup" data-test="live-refresh"></p-button>
            </div>
            <p class="ch-muted ch-hint" *ngIf="live.publicBaseUrl; else noPublic" data-test="live-public">Public address:
              <span class="ch-mono">{{ live.publicBaseUrl }}</span> (Webhooks:PublicBaseUrl). Paste the callback URLs below into the Meta app.</p>
            <ng-template #noPublic>
              <p-message severity="warn" data-test="live-no-public"
                text="No public address set. Start a tunnel to http://localhost:5041 (cloudflared or ngrok), then run tools/omnichannel/configure-real-channels.ps1 -PublicBaseUrl https://… and restart the API."></p-message>
            </ng-template>
            <div class="ch-live-grid">
              <div class="ch-live-card" *ngFor="let meta of live.meta" data-test="live-meta" [attr.data-product]="meta.product">
                <div class="ch-live-row">
                  <strong>{{ productLabel(meta.product) }}</strong>
                  <p-tag [value]="meta.configured ? 'App secrets set' : 'App secrets missing'" [severity]="meta.configured ? 'success' : 'danger'"
                    data-test="live-configured"></p-tag>
                </div>
                <small class="ch-muted" *ngIf="meta.configured">From {{ meta.secretsFrom }}.</small>
                <small class="ch-error" *ngIf="!meta.configured" data-test="live-missing">Set {{ meta.missing.join(', ') }}: the callback answers 404 until then.</small>
                <small class="ch-error" *ngIf="meta.graphIsLocal" data-test="live-mock">Replies go to a local mock ({{ meta.graphBaseUrl }}), not to Meta:
                  start the API with configure-real-channels.ps1 -Start.</small>
                <label class="ch-live-label">Callback URL</label>
                <span class="ch-mono ch-url" data-test="live-callback">{{ meta.callbackUrl || meta.callbackPath }}</span>
                <div class="ch-inline">
                  <p-button label="Copy" icon="pi pi-copy" size="small" [text]="true" [disabled]="!meta.callbackUrl"
                    (onClick)="copy(meta.callbackUrl)" data-test="live-copy"></p-button>
                  <p-button label="Test through the tunnel" icon="pi pi-check-circle" size="small" [outlined]="true"
                    [disabled]="!live.publicBaseUrl || !meta.configured || testing === meta.product" [loading]="testing === meta.product"
                    (onClick)="testCallback(meta)" data-test="live-test"></p-button>
                </div>
                <small *ngIf="callbackTests[meta.product] as result" [class]="result.ok ? 'ch-ok' : 'ch-error'" data-test="live-test-result">
                  {{ result.ok ? 'Verified' : 'Not verified' }}{{ result.status ? ' (' + result.status + ')' : '' }}: {{ result.detail }}</small>
                <small class="ch-muted" data-test="live-verified">Meta verification: {{ meta.activity.lastVerificationAt
                  ? (meta.activity.lastVerificationOk ? 'accepted ' : 'refused (verify token differs) ') + (meta.activity.lastVerificationAt | date: 'short')
                  : 'not requested yet' }}</small>
                <small class="ch-muted" data-test="live-deliveries">Deliveries: {{ meta.activity.lastDeliveryAt
                  ? meta.activity.deliveries + ', last ' + (meta.activity.lastDeliveryAt | date: 'short') + ' (' + meta.activity.lastDeliveryResult + ')'
                  : 'none received yet' }}</small>
                <small class="ch-error" *ngIf="meta.activity.refused" data-test="live-refused">{{ meta.activity.refused }} refused, last:
                  {{ meta.activity.lastRefusedReason }}</small>
                <small class="ch-error" *ngIf="meta.activity.lastUnroutedAccountId" data-test="live-unrouted">Meta sent a message for
                  {{ meta.activity.lastUnroutedAccountId }}, but no Connected {{ productLabel(meta.product) }} channel has that
                  {{ accountIdLabel(meta.channelType).toLowerCase() }}: create it with that ID and check its health.</small>
                <small class="ch-muted" *ngFor="let c of meta.channels" data-test="live-channel">{{ c.name }} ({{ c.externalAccountId || 'no ID' }}): {{ c.status }}</small>
                <small class="ch-muted" *ngIf="!meta.channels.length">No {{ productLabel(meta.product) }} channel yet.</small>
              </div>
              <div class="ch-live-card" data-test="live-email">
                <div class="ch-live-row"><strong>E-mail</strong></div>
                <small class="ch-muted">Incoming mail: IMAP (no tunnel needed), checked every {{ live.emailPollSeconds }} s, or "Check inbox now".</small>
                <ng-container *ngFor="let e of live.email">
                  <small class="ch-muted" data-test="live-email-channel">{{ e.name }} ({{ e.mailbox || 'no mailbox' }}): {{ e.status }}, incoming by {{ e.inbound }}</small>
                  <small *ngIf="e.lastPoll as poll" [class]="poll.error ? 'ch-error' : 'ch-muted'" data-test="live-email-poll">Last read
                    {{ poll.at | date: 'short' }}: {{ poll.error || (poll.read + ' read, ' + poll.stored + ' stored') }}</small>
                </ng-container>
                <small class="ch-muted" *ngIf="!live.email.length">No Email channel yet.</small>
              </div>
            </div>
          </section>

          <p-table [value]="channels" [loading]="loading" dataKey="id" [tableStyle]="{ 'min-width': '60rem' }" data-test="channels">
            <ng-template pTemplate="header">
              <tr><th>Channel</th><th>Status</th><th>Reply within</th><th>Webhook</th><th>Credentials</th><th>Conversations</th>
                <th class="ch-actions"></th></tr>
            </ng-template>
            <ng-template pTemplate="body" let-channel>
              <tr data-test="channel-row">
                <td>
                  <div class="ch-name" data-test="name">{{ channel.name }}</div>
                  <small class="ch-muted" data-test="type">{{ typeLabels[channel.channelType] || channel.channelType }}</small>
                  <small *ngIf="channel.externalAccountId" class="ch-muted ch-mono" data-test="external">{{ channel.externalAccountId }}</small>
                </td>
                <td>
                  <p-tag [value]="channel.status" [severity]="statusSeverity(channel.status)" data-test="state"></p-tag>
                  <small *ngIf="channel.lastHealthCheckAt" class="ch-muted ch-block" data-test="checked">Checked {{ channel.lastHealthCheckAt | date: 'short' }}</small>
                  <small *ngIf="channel.lastError" class="ch-error ch-block" data-test="last-error">{{ channel.lastError }}</small>
                </td>
                <td data-test="sla">{{ channel.firstResponseSlaMinutes }} min</td>
                <td data-test="webhook">
                  <ng-container *ngIf="channel.webhook as webhook; else notLinked">
                    <span class="ch-mono ch-url" data-test="webhook-url">{{ address(webhook.url) || '—' }}</span>
                    <p-tag *ngIf="webhook.status !== 'Active'" [value]="webhook.status" severity="warning" data-test="webhook-state"></p-tag>
                  </ng-container>
                  <ng-template #notLinked>
                    <ng-container *ngIf="channel.callbackUrl; else noCallback">
                      <span class="ch-mono ch-url" data-test="callback-url">{{ address(channel.callbackUrl) }}</span>
                      <small class="ch-muted" data-test="callback-hint">{{ channel.status === 'Connected'
                        ? 'Receiving by ' + accountIdLabel(channel.channelType).toLowerCase()
                        : 'Not receiving: check health to connect' }}</small>
                    </ng-container>
                    <ng-template #noCallback><span class="ch-muted">Not linked</span></ng-template>
                  </ng-template>
                </td>
                <td data-test="credentials">
                  <span *ngIf="channel.hasCredentials; else noCredentials" class="ch-mono">{{ channel.credentialsHint }}</span>
                  <ng-template #noCredentials><span class="ch-muted">None</span></ng-template>
                </td>
                <td data-test="conversations">{{ channel.conversationCount }}</td>
                <td class="ch-actions">
                  <p-button *ngIf="channel.supportsTestMessage" icon="pi pi-send" [text]="true" [rounded]="true" [disabled]="busy"
                    (onClick)="openTest(channel)" pTooltip="Send test message" [attr.aria-label]="'Send a test message to ' + channel.name"
                    data-test="test"></p-button>
                  <p-button *ngIf="channel.channelType === 'Email'" icon="pi pi-inbox" [text]="true" [rounded]="true" [disabled]="busy"
                    (onClick)="pollInbox(channel)" pTooltip="Check inbox now (IMAP)" [attr.aria-label]="'Check the inbox of ' + channel.name"
                    data-test="poll-inbox"></p-button>
                  <p-button icon="pi pi-heart" [text]="true" [rounded]="true" [disabled]="busy" (onClick)="checkHealth(channel)"
                    pTooltip="Check health" [attr.aria-label]="'Check the health of ' + channel.name" data-test="health"></p-button>
                  <p-button icon="pi pi-pencil" [text]="true" [rounded]="true" [disabled]="busy" (onClick)="openEdit(channel)"
                    pTooltip="Edit" [attr.aria-label]="'Edit ' + channel.name" data-test="edit"></p-button>
                  <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" [disabled]="busy"
                    (onClick)="askDelete(channel)" pTooltip="Delete" [attr.aria-label]="'Delete ' + channel.name" data-test="delete"></p-button>
                </td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr><td colspan="7" data-test="empty">No channels yet. Start with a sandbox channel to try conversations out.</td></tr>
            </ng-template>
          </p-table>
        </div>

        <!-- Create / edit -->
        <p-dialog [(visible)]="dialogVisible" [modal]="true" [style]="{ width: '36rem' }" [breakpoints]="{ '640px': '95vw' }"
          [header]="editing ? 'Edit ' + editing.name : 'New channel'" [closable]="!saving" (onHide)="closeDialog()">
          <form class="ch-form" (ngSubmit)="save()" data-test="form" *ngIf="dialogVisible">
            <div class="ch-field">
              <label for="ch-type">Type</label>
              <p-dropdown inputId="ch-type" name="channelType" [(ngModel)]="form.channelType" [options]="typeOptions" optionLabel="label"
                optionValue="value" [disabled]="!!editing" (onChange)="form.webhookEndpointId = ''" appendTo="body" data-test="form-type"></p-dropdown>
              <small class="ch-muted" *ngIf="editing">The type cannot change.</small>
            </div>
            <div class="ch-field">
              <label for="ch-name">Name</label>
              <input pInputText id="ch-name" name="name" [(ngModel)]="form.name" [maxlength]="rules.nameMaxLength" autocomplete="off"
                data-test="form-name" />
              <small class="ch-error" *ngIf="submitted && errors.name" data-test="error-name">{{ errors.name }}</small>
            </div>
            <div class="ch-field">
              <label for="ch-external" data-test="form-external-label">{{ accountIdLabel(form.channelType) }}</label>
              <input pInputText id="ch-external" name="externalAccountId" [(ngModel)]="form.externalAccountId" autocomplete="off"
                spellcheck="false" [maxlength]="rules.externalAccountIdMaxLength" data-test="form-external" />
              <small class="ch-muted" *ngIf="callbackPath; else genericExternal" data-test="form-external-hint">{{ accountIdHint(form.channelType) }}
                Changing it disconnects the channel until the next health check.</small>
              <ng-template #genericExternal>
                <small class="ch-muted" *ngIf="isEmail; else otherExternal" data-test="form-external-hint">The address customers write to
                  (e.g. support&#64;example.com). Inbound e-mail must be addressed to it; replies are sent from it.</small>
                <ng-template #otherExternal>
                  <small class="ch-muted" *ngIf="accountIdHint(form.channelType) as hint; else plainExternal" data-test="form-external-hint">{{ hint }}</small>
                  <ng-template #plainExternal>
                    <small class="ch-muted">The phone number id, mailbox or page id deliveries name. A delivery for another account is rejected.</small>
                  </ng-template>
                </ng-template>
              </ng-template>
              <small class="ch-error" *ngIf="submitted && errors.externalAccountId" data-test="error-external">{{ errors.externalAccountId }}</small>
            </div>
            <div class="ch-field">
              <label for="ch-sla">Reply within (minutes)</label>
              <input pInputText id="ch-sla" name="firstResponseSlaMinutes" inputmode="numeric" [(ngModel)]="form.firstResponseSlaMinutes"
                autocomplete="off" data-test="form-sla" />
              <small class="ch-muted">The first-response target for a new conversation, in calendar minutes.</small>
              <small class="ch-error" *ngIf="submitted && errors.firstResponseSlaMinutes" data-test="error-sla">{{ errors.firstResponseSlaMinutes }}</small>
            </div>
            <div class="ch-field" *ngIf="callbackPath; else endpointField" data-test="form-callback">
              <label>Callback URL</label>
              <span class="ch-mono" data-test="form-callback-url">{{ address(callbackPath) }}</span>
              <small class="ch-muted" data-test="form-callback-hint">The Meta app's callback for every workspace. Messages reach this channel by
                its {{ accountIdLabel(form.channelType) }} once a health check with the access token connects it.</small>
            </div>
            <ng-template #endpointField>
            <div class="ch-field">
              <label for="ch-webhook">Webhook endpoint</label>
              <ng-container *ngIf="webhookProvider; else noWebhooks">
                <p-dropdown inputId="ch-webhook" name="webhookEndpointId" [(ngModel)]="form.webhookEndpointId" [options]="endpointOptions"
                  optionLabel="label" optionValue="value" appendTo="body" data-test="form-webhook"></p-dropdown>
                <small class="ch-muted" *ngIf="endpointOptions.length === 1">No free '{{ webhookProvider }}' endpoint yet: register one with the Webhooks API.</small>
                <small class="ch-muted" *ngIf="isEmail" data-test="form-webhook-hint">Your mail service's inbound-parse hook posts each e-mail here,
                  signed with the endpoint's secret.</small>
                <small class="ch-muted" *ngIf="form.channelType === 'LinkedIn'" data-test="form-webhook-hint">LinkedIn messages and Lead Gen form
                  responses are posted here, signed with the endpoint's secret (or LinkedIn's X-LI-Signature when the platform's LinkedIn app is set up).</small>
                <small class="ch-muted ch-mono" *ngIf="selectedEndpointAddress" data-test="form-webhook-url">{{ selectedEndpointAddress }}</small>
              </ng-container>
              <ng-template #noWebhooks>
                <small class="ch-muted" data-test="no-webhooks">{{ typeLabels[form.channelType] }} channels cannot receive webhooks yet.</small>
              </ng-template>
            </div>
            </ng-template>
            <div class="ch-field">
              <label [attr.for]="isEmail ? 'ch-smtp-host' : 'ch-credentials'" data-test="form-credentials-label">{{ credentialsLabel(form.channelType) }}</label>
              <div class="ch-smtp" *ngIf="isEmail; else secretField" data-test="form-smtp">
                <input pInputText id="ch-smtp-host" name="smtpHost" [(ngModel)]="form.smtp.host" placeholder="smtp.example.com" autocomplete="off"
                  spellcheck="false" [disabled]="form.clearCredentials" aria-label="SMTP host" data-test="form-smtp-host" />
                <input pInputText name="smtpPort" [(ngModel)]="form.smtp.port" inputmode="numeric" placeholder="587" autocomplete="off"
                  [disabled]="form.clearCredentials" aria-label="SMTP port" data-test="form-smtp-port" />
                <p-dropdown name="smtpSecurity" [(ngModel)]="form.smtp.security" [options]="securityOptions" optionLabel="label" optionValue="value"
                  [disabled]="form.clearCredentials" appendTo="body" ariaLabel="SMTP security" data-test="form-smtp-security"></p-dropdown>
                <input pInputText name="smtpUsername" [(ngModel)]="form.smtp.username" placeholder="Username (optional)" autocomplete="off"
                  spellcheck="false" [disabled]="form.clearCredentials" aria-label="SMTP username" data-test="form-smtp-username" />
                <input pInputText name="smtpPassword" type="password" [(ngModel)]="form.smtp.password" placeholder="Password" autocomplete="new-password"
                  [disabled]="form.clearCredentials" aria-label="SMTP password" data-test="form-smtp-password" />
                <input pInputText name="smtpFromName" [(ngModel)]="form.smtp.fromName" placeholder="Sender name (optional)" autocomplete="off"
                  [disabled]="form.clearCredentials" aria-label="Sender name" data-test="form-smtp-from-name" />
              </div>
              <ng-template #secretField>
                <input pInputText id="ch-credentials" name="credentials" type="password" [(ngModel)]="form.credentials" autocomplete="new-password"
                  [disabled]="form.clearCredentials" spellcheck="false" data-test="form-credentials" />
              </ng-template>
              <small class="ch-error" *ngIf="submitted && errors.smtpHost" data-test="error-smtp-host">{{ errors.smtpHost }}</small>
              <small class="ch-error" *ngIf="submitted && errors.smtpPort" data-test="error-smtp-port">{{ errors.smtpPort }}</small>
              <small class="ch-error" *ngIf="submitted && errors.smtpPassword" data-test="error-smtp-password">{{ errors.smtpPassword }}</small>
              <ng-container *ngIf="isEmail">
                <div class="ch-check">
                  <p-checkbox inputId="ch-imap" name="imapEnabled" [(ngModel)]="form.smtp.imapEnabled" [binary]="true"
                    [disabled]="form.clearCredentials" data-test="form-imap-enabled"></p-checkbox>
                  <label for="ch-imap">Read incoming mail from this mailbox (IMAP, checked every minute)</label>
                </div>
                <div class="ch-smtp" *ngIf="form.smtp.imapEnabled" data-test="form-imap">
                  <input pInputText name="imapHost" [(ngModel)]="form.smtp.imapHost" placeholder="imap.gmail.com" autocomplete="off"
                    spellcheck="false" aria-label="IMAP host" data-test="form-imap-host" />
                  <input pInputText name="imapPort" [(ngModel)]="form.smtp.imapPort" inputmode="numeric" placeholder="993" autocomplete="off"
                    aria-label="IMAP port" data-test="form-imap-port" />
                  <p-dropdown name="imapSecurity" [(ngModel)]="form.smtp.imapSecurity" [options]="imapSecurityOptions" optionLabel="label"
                    optionValue="value" appendTo="body" ariaLabel="IMAP security" data-test="form-imap-security"></p-dropdown>
                  <input pInputText name="imapUsername" [(ngModel)]="form.smtp.imapUsername" placeholder="Username (blank: SMTP's)" autocomplete="off"
                    spellcheck="false" aria-label="IMAP username" data-test="form-imap-username" />
                  <input pInputText name="imapPassword" type="password" [(ngModel)]="form.smtp.imapPassword" placeholder="Password (blank: SMTP's)"
                    autocomplete="new-password" aria-label="IMAP password" data-test="form-imap-password" />
                  <input pInputText name="imapFolder" [(ngModel)]="form.smtp.imapFolder" placeholder="INBOX" autocomplete="off"
                    aria-label="IMAP folder" data-test="form-imap-folder" />
                </div>
                <small class="ch-error" *ngIf="submitted && errors.imapHost" data-test="error-imap-host">{{ errors.imapHost }}</small>
                <small class="ch-error" *ngIf="submitted && errors.imapPort" data-test="error-imap-port">{{ errors.imapPort }}</small>
                <small class="ch-error" *ngIf="submitted && errors.imapLogin" data-test="error-imap-login">{{ errors.imapLogin }}</small>
                <small class="ch-muted" *ngIf="form.smtp.imapEnabled">Unread mail from the last 2 days is read, stored and marked read; replies
                  thread by In-Reply-To / References. Gmail: imap.gmail.com 993 SSL with an app password (Google account › Security ›
                  App passwords). SMTP and IMAP are saved together: on an edit, type both.</small>
              </ng-container>
              <small class="ch-muted" *ngIf="editing?.hasCredentials" data-test="credentials-hint">Saved: {{ editing?.credentialsHint }}.
                Leave blank to keep them; they are never shown again.</small>
              <small class="ch-muted" *ngIf="!editing?.hasCredentials && isEmail" data-test="smtp-hint">The server replies are sent through, from the
                mailbox address (587 with STARTTLS). Stored encrypted; the password is never shown again.</small>
              <small class="ch-muted" *ngIf="!editing?.hasCredentials && !isEmail">The provider's token or key. Stored encrypted and never shown again.</small>
              <small class="ch-error" *ngIf="submitted && errors.credentials" data-test="error-credentials">{{ errors.credentials }}</small>
              <div class="ch-check" *ngIf="editing?.hasCredentials">
                <p-checkbox inputId="ch-clear" name="clearCredentials" [(ngModel)]="form.clearCredentials" [binary]="true"
                  data-test="form-clear-credentials"></p-checkbox>
                <label for="ch-clear">Remove the saved credentials</label>
              </div>
            </div>
            <p-message *ngIf="dialogError" severity="error" [text]="dialogError" data-test="dialog-error"></p-message>
            <div class="ch-buttons">
              <p-button type="button" label="Cancel" severity="secondary" [text]="true" [disabled]="saving" (onClick)="dialogVisible = false"
                data-test="cancel"></p-button>
              <p-button type="submit" [label]="editing ? 'Save' : 'Create'" icon="pi pi-check" [loading]="saving" data-test="save"></p-button>
            </div>
          </form>
        </p-dialog>

        <!-- Sandbox test message -->
        <p-dialog [visible]="!!testTarget" (visibleChange)="onTestVisibleChange($event)" [modal]="true" [style]="{ width: '30rem' }"
          [breakpoints]="{ '640px': '95vw' }" header="Send a test message" [closable]="!sending">
          <form *ngIf="testTarget" class="ch-form" (ngSubmit)="sendTest()" data-test="test-form">
            <p class="ch-muted ch-hint">A message "from a customer" on <strong>{{ testTarget.name }}</strong>, stored as an inbound message.
              The same handle continues the same conversation.</p>
            <div class="ch-field">
              <label for="ch-test-text">Message</label>
              <textarea pInputTextarea id="ch-test-text" name="text" rows="3" [(ngModel)]="testText" [maxlength]="rules.testTextMaxLength"
                placeholder="Test message from MyCRM channel settings." data-test="test-text"></textarea>
            </div>
            <div class="ch-field">
              <label for="ch-test-handle">From (handle)</label>
              <input pInputText id="ch-test-handle" name="handle" [(ngModel)]="testHandle" [maxlength]="rules.testHandleMaxLength"
                placeholder="sandbox-tester" autocomplete="off" data-test="test-handle" />
              <small class="ch-muted">An e-mail or phone number of one contact or lead links the conversation to it.</small>
            </div>
            <p-message *ngIf="testError" severity="error" [text]="testError" data-test="test-error"></p-message>
            <div class="ch-buttons">
              <p-button type="button" label="Cancel" severity="secondary" [text]="true" [disabled]="sending" (onClick)="testTarget = null"
                data-test="test-cancel"></p-button>
              <p-button type="submit" label="Send" icon="pi pi-send" [loading]="sending" data-test="test-send"></p-button>
            </div>
          </form>
        </p-dialog>

        <!-- Delete -->
        <p-dialog [visible]="!!deleteTarget" (visibleChange)="onDeleteVisibleChange($event)" [modal]="true"
          [style]="{ width: '28rem' }" [breakpoints]="{ '640px': '95vw' }" header="Delete channel" [closable]="!deleting">
          <ng-container *ngIf="deleteTarget">
            <p data-test="delete-text">Delete <strong>{{ deleteTarget.name }}</strong>? A channel that has conversations cannot be deleted;
              unlink its webhook endpoint to stop new messages instead.</p>
            <p-message *ngIf="deleteError" severity="error" [text]="deleteError" data-test="delete-error"></p-message>
            <div class="ch-buttons">
              <p-button label="Cancel" severity="secondary" [text]="true" [disabled]="deleting" (onClick)="deleteTarget = null"
                data-test="delete-cancel"></p-button>
              <p-button label="Delete" icon="pi pi-trash" severity="danger" [loading]="deleting" (onClick)="confirmDelete()"
                data-test="delete-confirm"></p-button>
            </div>
          </ng-container>
        </p-dialog>`,
    styles: [`
        .ch-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
        .ch-title h1 { margin: 0 0 .25rem; }
        .ch-hint { margin: 0; max-width: 46rem; }
        .ch-muted { color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .ch-block { display: block; margin-top: .25rem; }
        .ch-mono { font-family: monospace; overflow-wrap: anywhere; }
        .ch-name { font-weight: 600; }
        td > small { display: block; }
        .ch-url { display: block; max-width: 22rem; font-size: .8125rem; }
        .ch-actions { width: 11rem; white-space: nowrap; text-align: right; }
        .ch-form { display: flex; flex-direction: column; gap: 1rem; }
        .ch-field { display: flex; flex-direction: column; gap: .3rem; }
        .ch-field > label { font-weight: 600; font-size: .875rem; }
        .ch-field input, .ch-field textarea { width: 100%; }
        .ch-check { display: flex; align-items: center; gap: .5rem; margin-top: .25rem; }
        .ch-smtp { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.4fr); gap: .5rem; }
        .ch-smtp p-dropdown { min-width: 0; }
        @media (max-width: 640px) { .ch-smtp { grid-template-columns: minmax(0, 1fr); } }
        .ch-error { color: var(--red-600, var(--brand-danger)); overflow-wrap: anywhere; }
        .ch-buttons { display: flex; justify-content: flex-end; gap: .5rem; margin-top: .5rem; }
        .ch-live { background: var(--surface-card, #fff); border: 1px solid var(--brand-border); border-radius: 8px; padding: 1rem; margin-bottom: 1rem; }
        .ch-live-head { display: flex; justify-content: space-between; align-items: center; }
        .ch-live-head h2 { margin: 0; font-size: 1.1rem; }
        .ch-live-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: .75rem; margin-top: .75rem; }
        .ch-live-card { display: flex; flex-direction: column; gap: .3rem; border: 1px solid var(--brand-border); border-radius: 6px; padding: .75rem; min-width: 0; }
        .ch-live-row { display: flex; justify-content: space-between; align-items: center; gap: .5rem; }
        .ch-live-label { font-weight: 600; font-size: .8125rem; margin-top: .25rem; }
        .ch-inline { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
        .ch-ok { color: var(--brand-success); }
        p-message { display: block; margin-bottom: 1rem; }`],
})
export class ChannelsComponent implements OnInit, OnDestroy {
    private readonly service = inject(ChannelsService);
    private loadSubscription?: Subscription;

    readonly typeLabels: Record<string, string> = CHANNEL_TYPE_LABELS;
    readonly typeOptions: Option[] = CHANNEL_TYPES.map(value => ({ value, label: CHANNEL_TYPE_LABELS[value] }));
    readonly rules = CHANNEL_RULES;
    readonly securityOptions: Option[] = [
        { value: 'StartTls', label: 'STARTTLS' }, { value: 'None', label: 'None (local relay only)' },
    ];
    readonly imapSecurityOptions: Option[] = [
        { value: 'SslOnConnect', label: 'SSL/TLS (993)' }, { value: 'StartTls', label: 'STARTTLS (143)' }, { value: 'None', label: 'None (local only)' },
    ];

    /** Live setup (real channels); null while it loads or when it cannot be read (the rest of the page still works). */
    live: LiveSetup | null = null;
    /** The product whose callback is being tested through the tunnel. */
    testing: LiveSetupMeta['product'] | null = null;
    callbackTests: Partial<Record<LiveSetupMeta['product'], CallbackTestResult>> = {};
    private liveSubscription?: Subscription;

    get isEmail(): boolean {
        return this.form.channelType === 'Email';
    }

    channels: ChannelAccount[] = [];
    endpoints: WebhookEndpointSummary[] = [];
    loading = true;
    loadError: string | null = null;
    status: Status | null = null;
    /** A row action (health check) is running: the row buttons wait. */
    busy = false;

    dialogVisible = false;
    editing: ChannelAccount | null = null;
    form: ChannelForm = emptyChannelForm();
    submitted = false;
    saving = false;
    dialogError: string | null = null;

    testTarget: ChannelAccount | null = null;
    testText = '';
    testHandle = '';
    sending = false;
    testError: string | null = null;

    deleteTarget: ChannelAccount | null = null;
    deleting = false;
    deleteError: string | null = null;

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.loadSubscription?.unsubscribe();
        this.liveSubscription?.unsubscribe();
    }

    productLabel(product: LiveSetupMeta['product']): string {
        return product === 'Facebook' ? 'Facebook Messenger' : product;
    }

    loadLiveSetup(): void {
        this.liveSubscription?.unsubscribe();
        this.liveSubscription = this.service.liveSetup().pipe(catchError(() => of(null))).subscribe(live => { this.live = live; });
    }

    /** The server calls its own callback through the public address (the verify token never comes to the browser). */
    testCallback(meta: LiveSetupMeta): void {
        if (this.testing) { return; }
        this.testing = meta.product;
        this.service.testCallback(meta.product).subscribe({
            next: result => {
                this.testing = null;
                this.callbackTests = { ...this.callbackTests, [meta.product]: result };
                this.loadLiveSetup();
            },
            error: error => {
                this.testing = null;
                this.callbackTests = { ...this.callbackTests,
                    [meta.product]: { ok: false, url: '', status: null, detail: channelErrorMessage(error, 'test the callback') } };
            },
        });
    }

    copy(text: string | null): void {
        if (!text) { return; }
        navigator.clipboard?.writeText(text).then(
            () => this.say('success', 'Copied to the clipboard.'),
            () => this.say('info', text));
    }

    pollInbox(channel: ChannelAccount): void {
        if (this.busy) { return; }
        this.busy = true;
        this.status = null;
        this.service.pollInbox(channel.id).subscribe({
            next: result => {
                this.busy = false;
                this.say(result.error ? 'warn' : 'success', result.error
                    ? `${channel.name}: ${result.error}`
                    : `${channel.name}: ${result.read} new e-mail read, ${result.stored} stored as messages.`);
                this.loadLiveSetup();
            },
            error: error => {
                this.busy = false;
                this.say('error', channelErrorMessage(error, 'read the inbox'));
            },
        });
    }

    get errors(): ChannelFormErrors {
        return channelFormErrors(this.form);
    }

    /** The webhook provider the form's channel type receives on, or null (cannot receive webhooks yet). */
    get webhookProvider(): string | null {
        return CHANNEL_WEBHOOK_PROVIDERS[this.form.channelType] ?? null;
    }

    /**
     * "None", then the active endpoints for this channel type's provider that no other channel uses (and the one this
     * channel is linked to, whatever its state, so the form shows it).
     */
    get endpointOptions(): Option[] {
        const provider = this.webhookProvider;
        const current = this.editing?.webhook?.id ?? null;
        const taken = new Set(this.channels.filter(c => c.id !== this.editing?.id && c.webhook).map(c => c.webhook!.id));
        const usable = this.endpoints.filter(e => e.id === current
            || (e.provider === provider && e.status === 'Active' && !taken.has(e.id)));
        return [{ value: '', label: 'None' },
            ...usable.map(e => ({ value: e.id, label: e.status === 'Active' ? e.name : `${e.name} (${e.status.toLowerCase()})` }))];
    }

    /** The app-level callback the form's channel type receives on (WhatsApp), or null (a workspace endpoint, if any). */
    get callbackPath(): string | null {
        return CHANNEL_CALLBACK_PATHS[this.form.channelType] ?? null;
    }

    accountIdLabel(type: ChannelType): string {
        return CHANNEL_ACCOUNT_ID_LABELS[type] ?? 'Provider account id';
    }

    accountIdHint(type: ChannelType): string {
        return CHANNEL_ACCOUNT_ID_HINTS[type] ?? '';
    }

    credentialsLabel(type: ChannelType): string {
        return CHANNEL_CREDENTIAL_LABELS[type] ?? 'Credentials';
    }

    get selectedEndpointAddress(): string | null {
        const endpoint = this.endpoints.find(e => e.id === this.form.webhookEndpointId);
        return endpoint ? this.address(endpoint.url) : null;
    }

    address(path: string | null): string | null {
        return webhookAddress(path);
    }

    statusSeverity(status: ChannelStatus): 'success' | 'secondary' | 'danger' {
        return STATUS_SEVERITY[status] ?? 'secondary';
    }

    load(): void {
        this.loadSubscription?.unsubscribe();
        this.loading = true;
        this.loadError = null;
        this.loadSubscription = forkJoin({
            channels: this.service.list(),
            // Without the endpoint list the page still works: only linking waits.
            endpoints: this.service.webhookEndpoints().pipe(catchError(() => of([] as WebhookEndpointSummary[]))),
        }).subscribe({
            next: ({ channels, endpoints }) => {
                this.channels = channels;
                this.endpoints = endpoints;
                this.loading = false;
                this.loadLiveSetup();
            },
            error: error => {
                this.channels = [];
                this.loadError = channelErrorMessage(error);
                this.loading = false;
            },
        });
    }

    openCreate(): void {
        this.editing = null;
        this.form = emptyChannelForm();
        this.openDialog();
    }

    openEdit(channel: ChannelAccount): void {
        this.editing = channel;
        this.form = {
            channelType: channel.channelType, name: channel.name, externalAccountId: channel.externalAccountId ?? '',
            webhookEndpointId: channel.webhook?.id ?? '', firstResponseSlaMinutes: String(channel.firstResponseSlaMinutes),
            credentials: '', clearCredentials: false, smtp: emptySmtpForm(),
        };
        this.openDialog();
    }

    closeDialog(): void {
        this.dialogVisible = false;
        this.editing = null;
        this.dialogError = null;
        this.submitted = false;
        // Typed credentials do not stay in memory.
        this.form = { ...this.form, credentials: '', smtp: { ...this.form.smtp, password: '', imapPassword: '' } };
    }

    save(): void {
        if (this.saving) { return; }
        this.submitted = true;
        this.dialogError = null;
        if (Object.keys(this.errors).length) { return; }

        const form = this.form;
        const editing = this.editing;
        let request: Observable<ChannelAccount>;
        if (editing) {
            const update = channelUpdate(editing, form);
            if (!Object.keys(update).length) {
                this.closeDialog();
                return;
            }
            request = this.service.update(editing.id, update);
        } else {
            request = this.service.create({
                channelType: form.channelType, name: form.name.trim(), externalAccountId: form.externalAccountId.trim() || null,
                webhookEndpointId: form.webhookEndpointId || null, credentials: channelCredentials(form),
                firstResponseSlaMinutes: Number(form.firstResponseSlaMinutes.trim()),
            });
        }
        this.saving = true;
        request.subscribe({
            next: saved => {
                this.saving = false;
                this.closeDialog();
                this.say('success', editing ? `${saved.name} was saved.` : `${saved.name} was created.`);
                this.load();
            },
            error: error => {
                this.saving = false;
                this.dialogError = channelErrorMessage(error, editing ? 'save the channel' : 'create the channel');
            },
        });
    }

    checkHealth(channel: ChannelAccount): void {
        if (this.busy) { return; }
        this.busy = true;
        this.status = null;
        this.service.checkHealth(channel.id).subscribe({
            next: checked => {
                this.busy = false;
                this.channels = this.channels.map(c => c.id === checked.id ? checked : c);
                const reason = checked.lastError ? `: ${checked.lastError}` : '.';
                this.say(checked.status === 'Connected' ? 'success' : 'warn', checked.status === 'Connected'
                    ? `${checked.name} is connected.`
                    : checked.status === 'Error' ? `${checked.name} has a problem${reason}` : `${checked.name} is disconnected${reason}`);
            },
            error: error => {
                this.busy = false;
                this.say('error', channelErrorMessage(error, 'check the channel'));
            },
        });
    }

    openTest(channel: ChannelAccount): void {
        this.testTarget = channel;
        this.testText = '';
        this.testHandle = '';
        this.testError = null;
    }

    onTestVisibleChange(visible: boolean): void {
        if (!visible && !this.sending) { this.testTarget = null; }
    }

    sendTest(): void {
        const channel = this.testTarget;
        if (!channel || this.sending) { return; }
        this.sending = true;
        this.testError = null;
        this.service.sendTestMessage(channel.id, { text: this.testText.trim() || null, handle: this.testHandle.trim() || null }).subscribe({
            next: () => {
                this.sending = false;
                this.testTarget = null;
                this.say('success', `Test message sent to ${channel.name}. It is in the channel's conversations.`);
                this.load();
            },
            error: error => {
                this.sending = false;
                this.testError = channelErrorMessage(error, 'send the test message');
            },
        });
    }

    askDelete(channel: ChannelAccount): void {
        this.deleteTarget = channel;
        this.deleteError = null;
    }

    onDeleteVisibleChange(visible: boolean): void {
        if (!visible && !this.deleting) { this.deleteTarget = null; }
    }

    confirmDelete(): void {
        const channel = this.deleteTarget;
        if (!channel || this.deleting) { return; }
        this.deleting = true;
        this.deleteError = null;
        this.service.remove(channel.id).subscribe({
            next: () => {
                this.deleting = false;
                this.deleteTarget = null;
                this.say('success', `${channel.name} was deleted.`);
                this.load();
            },
            error: error => {
                this.deleting = false;
                this.deleteError = channelErrorMessage(error, 'delete the channel');
            },
        });
    }

    private openDialog(): void {
        this.submitted = false;
        this.dialogError = null;
        this.dialogVisible = true;
    }

    private say(severity: Status['severity'], text: string): void {
        this.status = { severity, text };
    }
}
