import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, delay, of, throwError, timer, switchMap } from 'rxjs';
import { ChannelsComponent, channelCredentials, channelFormErrors, channelUpdate, emptyChannelForm, emptySmtpForm } from './channels.component';
import { ChannelAccount, ChannelsService, LiveSetup, LiveSetupMeta, WebhookEndpointSummary } from './channels.service';
import { SETTINGS_ROUTES } from '../settings.module';
import { adminGuard } from '../../../../core/guard/auth.guard';

const channel = (over: Partial<ChannelAccount>): ChannelAccount => ({
    id: 'c', channelType: 'Sandbox', name: 'C', externalAccountId: null, status: 'Disconnected', firstResponseSlaMinutes: 15,
    hasCredentials: false, credentialsHint: null, lastHealthCheckAt: null, lastError: null, webhook: null, webhookProvider: 'sandbox',
    supportsTestMessage: true, conversationCount: 0, createdAt: '2026-11-28T10:00:00Z', callbackUrl: null, ...over,
});
const endpoint = (id: string, provider: string, status: 'Active' | 'Revoked' = 'Active'): WebhookEndpointSummary =>
    ({ id, name: `Endpoint ${id}`, provider, url: `/api/webhooks/${provider}/${id}`, status });

const SANDBOX = channel({
    id: 'sbx', name: 'Test sandbox', externalAccountId: 'sbx-1', status: 'Connected', firstResponseSlaMinutes: 20,
    hasCredentials: true, credentialsHint: '••••ab12', conversationCount: 3, lastHealthCheckAt: '2026-11-28T11:00:00Z',
    webhook: { id: 'e1', name: 'Endpoint e1', provider: 'sandbox', url: '/api/webhooks/sandbox/e1', status: 'Active' },
});
const WHATSAPP = channel({
    id: 'wa', channelType: 'WhatsApp', name: 'Support line', status: 'Error', lastError: 'Token expired', webhookProvider: 'whatsapp',
    supportsTestMessage: false, callbackUrl: '/api/webhooks/whatsapp',
});
const ENDPOINTS = [endpoint('e1', 'sandbox'), endpoint('e2', 'sandbox'), endpoint('e3', 'generic'), endpoint('e4', 'sandbox', 'Revoked'),
    endpoint('e5', 'email'), endpoint('e6', 'linkedin')];
const EMAIL = channel({
    id: 'em', channelType: 'Email', name: 'Support inbox', externalAccountId: 'support@acme.test', status: 'Connected', webhookProvider: 'email',
    supportsTestMessage: false, hasCredentials: true, credentialsHint: 'mailer@acme.test@smtp.acme.test:587 (StartTls)',
    webhook: { id: 'e5', name: 'Endpoint e5', provider: 'email', url: '/api/webhooks/email/e5', status: 'Active' },
});
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

const activity = (over: Partial<LiveSetupMeta['activity']> = {}): LiveSetupMeta['activity'] => ({
    lastVerificationAt: null, lastVerificationOk: null, lastDeliveryAt: null, lastDeliveryResult: null, deliveries: 0, refused: 0,
    lastRefusedAt: null, lastRefusedReason: null, lastUnroutedAccountId: null, lastUnroutedAt: null, ...over,
});
const LIVE: LiveSetup = {
    publicBaseUrl: 'https://abc.trycloudflare.com',
    meta: [
        { product: 'WhatsApp', channelType: 'WhatsApp', callbackPath: '/api/webhooks/whatsapp', callbackUrl: 'https://abc.trycloudflare.com/api/webhooks/whatsapp',
            configured: true, secretsFrom: 'WhatsApp', missing: [], graphBaseUrl: 'https://graph.facebook.com', graphIsLocal: false,
            channels: [{ id: 'wa', name: 'Support line', externalAccountId: '1234567', status: 'Connected', lastHealthCheckAt: null, lastError: null }],
            activity: activity({ lastVerificationAt: '2026-12-03T10:00:00Z', lastVerificationOk: true, lastDeliveryAt: '2026-12-03T10:05:00Z',
                lastDeliveryResult: '0 recorded, 0 duplicate, 1 unrouted, 0 ignored', deliveries: 1, lastUnroutedAccountId: '99887766' }) },
        { product: 'Facebook', channelType: 'Facebook', callbackPath: '/api/webhooks/facebook', callbackUrl: 'https://abc.trycloudflare.com/api/webhooks/facebook',
            configured: false, secretsFrom: null, missing: ['Facebook:AppSecret', 'Facebook:VerifyToken'], graphBaseUrl: 'http://localhost:5099',
            graphIsLocal: true, channels: [], activity: activity() },
    ],
    email: [{ id: 'em', name: 'Support inbox', mailbox: 'support@acme.test', status: 'Connected', inbound: 'IMAP', webhookPath: null,
        lastPoll: { at: '2026-12-03T10:06:00Z', read: 2, stored: 2, error: null } }],
    emailPollSeconds: 60,
};

describe('ChannelsComponent (/crm/settings/channels)', () => {
    let fixture: ComponentFixture<ChannelsComponent>;
    let component: ChannelsComponent;
    let service: jasmine.SpyObj<ChannelsService>;
    let element: HTMLElement;
    let channels: ChannelAccount[];

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(ChannelsComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        await settle();
    }

    async function settle(): Promise<void> {
        for (let i = 0; i < 2; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise(resolve => setTimeout(resolve)); // answers to calls made from the test, outside the Angular zone
        }
        fixture.detectChanges();
    }

    const later = <T>(value: T): Observable<T> => of(value).pipe(delay(0)); // answers later, as HTTP does
    const failLater = (error: unknown) => timer(0).pipe(switchMap(() => throwError(() => error)));
    const rows = () => Array.from(element.querySelectorAll('[data-test=channel-row]'));
    const text = (selector: string, root: ParentNode = element) => root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const click = (selector: string, root: ParentNode = element) => {
        const target = root.querySelector(selector) as HTMLElement;
        (target.querySelector('button') ?? target).click();
    };

    beforeEach(() => {
        channels = [SANDBOX, WHATSAPP];
        service = jasmine.createSpyObj<ChannelsService>('ChannelsService',
            ['list', 'create', 'update', 'remove', 'checkHealth', 'sendTestMessage', 'webhookEndpoints', 'liveSetup', 'testCallback', 'pollInbox']);
        service.list.and.callFake(() => later(channels));
        service.liveSetup.and.callFake(() => later(LIVE));
        service.webhookEndpoints.and.callFake(() => later(ENDPOINTS));
        TestBed.configureTestingModule({
            imports: [ChannelsComponent],
            providers: [provideNoopAnimations(), { provide: ChannelsService, useValue: service }],
        });
    });

    it('lists channels with type, status, reply target, webhook address, credential hint and conversations', async () => {
        await create();
        const [sandbox, whatsApp] = rows();
        expect(text('[data-test=name]', sandbox)).toBe('Test sandbox');
        expect(text('[data-test=type]', sandbox)).toBe('Sandbox');
        expect(text('[data-test=external]', sandbox)).toBe('sbx-1');
        expect(text('[data-test=state]', sandbox)).toBe('Connected');
        expect(text('[data-test=checked]', sandbox)).toContain('Checked');
        expect(text('[data-test=sla]', sandbox)).toBe('20 min');
        expect(text('[data-test=webhook-url]', sandbox)).toMatch(/^https?:\/\/[^/]+\/api\/webhooks\/sandbox\/e1$/);
        expect(text('[data-test=credentials]', sandbox)).toBe('••••ab12');
        expect(text('[data-test=conversations]', sandbox)).toBe('3');
        expect(sandbox.querySelector('[data-test=test]')).not.toBeNull();

        expect(text('[data-test=type]', whatsApp)).toBe('WhatsApp');
        expect(text('[data-test=state]', whatsApp)).toBe('Error');
        expect(text('[data-test=last-error]', whatsApp)).toBe('Token expired');
        // WhatsApp: the Meta app's callback, receiving only once connected.
        expect(text('[data-test=callback-url]', whatsApp)).toMatch(/^https?:\/\/[^/]+\/api\/webhooks\/whatsapp$/);
        expect(text('[data-test=callback-hint]', whatsApp)).toBe('Not receiving: check health to connect');
        expect(text('[data-test=credentials]', whatsApp)).toBe('None');
        expect(whatsApp.querySelector('[data-test=test]')).toBeNull(); // test messages are for sandboxes

        channels = [{ ...WHATSAPP, status: 'Connected', lastError: null }, channel({ id: 'li', channelType: 'LinkedIn', webhookProvider: 'linkedin' })];
        component.load();
        await settle();
        expect(text('[data-test=callback-hint]', rows()[0])).toBe('Receiving by phone number id');
        expect(text('[data-test=webhook]', rows()[1])).toBe('Not linked');
    });

    it('checks an Email channel\'s mailbox and SMTP fields, and sends them as JSON credentials', () => {
        const form = { ...emptyChannelForm(), channelType: 'Email' as const, name: 'Inbox', externalAccountId: 'support@acme.test' };
        expect(channelFormErrors(form)).toEqual({});
        expect(channelCredentials(form)).toBeNull(); // no host typed: nothing set (an edit keeps the saved settings)
        expect(channelFormErrors({ ...form, externalAccountId: 'Support <support@acme.test>' }).externalAccountId).toContain('mailbox address');
        expect(channelFormErrors({ ...form, externalAccountId: 'support' }).externalAccountId).toContain('mailbox address');
        const smtp = (over: Partial<ReturnType<typeof emptySmtpForm>>) => ({ ...form, smtp: { ...emptySmtpForm(), ...over } });
        expect(channelFormErrors(smtp({ username: 'u' })).smtpHost).toContain('host is required');
        expect(channelFormErrors(smtp({ host: 'smtp.acme.test', username: 'u' })).smtpPassword).toBe('A username needs its password.');
        expect(channelFormErrors(smtp({ host: 'smtp.acme.test', port: '465' })).smtpPort).toContain('465');
        expect(channelFormErrors(smtp({ host: 'smtp.acme.test', port: '70000' })).smtpPort).toBe('A port from 1 to 65535.');

        const full = smtp({ host: ' smtp.acme.test ', port: '587', username: 'mailer@acme.test', password: 'p@ss word', fromName: ' Acme Support ' });
        expect(channelFormErrors(full)).toEqual({});
        expect(JSON.parse(channelCredentials(full)!)).toEqual({
            host: 'smtp.acme.test', port: 587, security: 'StartTls', username: 'mailer@acme.test', password: 'p@ss word', fromName: 'Acme Support',
        });
        expect(JSON.parse(channelCredentials(smtp({ host: 'relay.local', port: '', security: 'None', password: 'ignored' }))!))
            .toEqual({ host: 'relay.local', port: 587, security: 'None' }); // a password only with a username
        expect(channelCredentials({ ...emptyChannelForm(), credentials: 'token-1' })).toBe('token-1'); // other types: as typed

        // IMAP: saved with the SMTP settings; a blank username and password are the SMTP ones.
        const imap = smtp({ host: 'smtp.gmail.com', username: 'shop@gmail.com', password: 'app-pass', imapEnabled: true, imapHost: 'imap.gmail.com' });
        expect(channelFormErrors(imap)).toEqual({});
        expect(JSON.parse(channelCredentials(imap)!).imap).toEqual({
            host: 'imap.gmail.com', port: 993, security: 'SslOnConnect', username: 'shop@gmail.com', password: 'app-pass', folder: 'INBOX',
        });
        expect(channelFormErrors(smtp({ imapEnabled: true })).smtpHost).toContain('saved together');
        expect(channelFormErrors(smtp({ host: 'smtp.x', imapEnabled: true, imapHost: 'imap.x' })).imapLogin).toContain('username and password');
        expect(channelFormErrors(smtp({ host: 'smtp.x', username: 'u', password: 'p', imapEnabled: true, imapHost: 'imap.x', imapPort: '0' })).imapPort)
            .toBe('A port from 1 to 65535.');
    });

    it('creates and edits an Email channel: mailbox and SMTP fields, an email endpoint, the saved server as the hint', async () => {
        channels = [SANDBOX, EMAIL];
        await create();
        expect(text('[data-test=credentials]', rows()[1])).toBe('mailer@acme.test@smtp.acme.test:587 (StartTls)');

        component.openCreate();
        component.form = { ...component.form, channelType: 'Email', name: 'Sales inbox', externalAccountId: 'sales@acme.test' };
        await settle();
        expect(text('[data-test=form-external-label]')).toBe('Mailbox address');
        expect(text('[data-test=form-credentials-label]')).toBe('Outgoing mail (SMTP)');
        expect(element.querySelector('[data-test=form-smtp-host]')).not.toBeNull();
        expect(element.querySelector('[data-test=form-credentials]')).toBeNull();
        expect(text('[data-test=form-webhook-hint]')).toContain('inbound-parse');
        expect(component.endpointOptions.map(o => o.value)).toEqual(['']); // e5 (email) is linked to the inbox above

        component.form.smtp = { ...component.form.smtp, host: 'smtp.acme.test', username: 'mailer@acme.test' };
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-smtp-password]')).toBe('A username needs its password.');
        expect(service.create).not.toHaveBeenCalled();

        service.create.and.returnValue(later({ ...EMAIL, id: 'em2', name: 'Sales inbox' }));
        component.form.smtp = { ...component.form.smtp, password: 'secret', fromName: 'Acme Sales' };
        click('[data-test=save]');
        await settle();
        const body = service.create.calls.mostRecent().args[0];
        expect(body.externalAccountId).toBe('sales@acme.test');
        expect(JSON.parse(body.credentials!)).toEqual({ host: 'smtp.acme.test', port: 587, security: 'StartTls',
            username: 'mailer@acme.test', password: 'secret', fromName: 'Acme Sales' });
        expect(component.form.smtp.password).toBe(''); // not kept once the dialog closes

        // Editing: the saved server is the hint; blank SMTP fields keep it.
        service.update.and.returnValue(later(EMAIL));
        component.openEdit(EMAIL);
        await settle();
        expect(text('[data-test=credentials-hint]')).toContain('Saved: mailer@acme.test@smtp.acme.test:587 (StartTls)');
        expect(component.endpointOptions.map(o => o.value)).toEqual(['', 'e5']);
        component.form = { ...component.form, name: 'Support mailbox' };
        click('[data-test=save]');
        await settle();
        expect(service.update).toHaveBeenCalledOnceWith('em', { name: 'Support mailbox' });
    });

    it('shows an Instagram channel\'s callback, labels and account ID rule instead of an endpoint', async () => {
        channels = [channel({
            id: 'ig', channelType: 'Instagram', name: 'Shop DMs', externalAccountId: '17841400000000001', status: 'Connected',
            webhookProvider: 'instagram', supportsTestMessage: false, callbackUrl: '/api/webhooks/instagram',
        })];
        await create();
        expect(text('[data-test=callback-url]', rows()[0])).toMatch(/\/api\/webhooks\/instagram$/);
        expect(text('[data-test=callback-hint]', rows()[0])).toBe('Receiving by instagram account id');

        component.openCreate();
        component.form = { ...component.form, channelType: 'Instagram', name: 'IG', externalAccountId: '@acme.store' };
        await settle();
        expect(text('[data-test=form-callback-url]')).toMatch(/\/api\/webhooks\/instagram$/);
        expect(text('[data-test=form-callback-hint]')).toContain('by its Instagram account ID');
        expect(element.querySelector('[data-test=form-webhook]')).toBeNull();
        expect(text('[data-test=form-external-label]')).toBe('Instagram account ID');
        expect(text('[data-test=form-external-hint]')).toContain('not the @username');
        expect(text('[data-test=form-credentials-label]')).toBe('Access token');
        expect(element.querySelector('[data-test=form-credentials]')).not.toBeNull(); // a token, not SMTP fields

        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-external]')).toContain('not the @username');
        expect(service.create).not.toHaveBeenCalled();

        service.create.and.returnValue(later({ ...channels[0], id: 'ig2', name: 'IG' }));
        component.form = { ...component.form, externalAccountId: ' 17841400000000002 ', credentials: 'IGAA-token' };
        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            channelType: 'Instagram', name: 'IG', externalAccountId: '17841400000000002', webhookEndpointId: null,
            credentials: 'IGAA-token', firstResponseSlaMinutes: 15,
        });
    });

    it('shows a WhatsApp channel\'s callback, labels and phone number ID rule instead of an endpoint', async () => {
        await create();
        component.openCreate();
        component.form = { ...component.form, channelType: 'WhatsApp', name: 'WA', externalAccountId: '+1 555 078 3881' };
        await settle();
        expect(text('[data-test=form-callback-url]')).toMatch(/\/api\/webhooks\/whatsapp$/);
        expect(element.querySelector('[data-test=form-webhook]')).toBeNull();
        expect(element.querySelector('[data-test=no-webhooks]')).toBeNull();
        expect(text('[data-test=form-external-label]')).toBe('Phone number ID');
        expect(text('[data-test=form-credentials-label]')).toBe('Access token');

        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-external]')).toContain('5 to 32 digits');
        expect(service.create).not.toHaveBeenCalled();

        service.create.and.returnValue(later({ ...WHATSAPP, id: 'wa2', name: 'WA' }));
        component.form = { ...component.form, externalAccountId: ' 106540352242922 ', credentials: 'EAAG-token' };
        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            channelType: 'WhatsApp', name: 'WA', externalAccountId: '106540352242922', webhookEndpointId: null,
            credentials: 'EAAG-token', firstResponseSlaMinutes: 15,
        });
        expect(channelFormErrors({ ...emptyChannelForm(), channelType: 'Sandbox', name: 'S', externalAccountId: 'sbx-1' })).toEqual({});
    });

    it('shows an empty list, a load error, and still works when the endpoint list cannot be read', async () => {
        channels = [];
        service.webhookEndpoints.and.returnValue(failLater(problem(500)));
        await create();
        expect(text('[data-test=empty]')).toContain('No channels yet');
        expect(component.endpoints).toEqual([]);
        expect(element.querySelector('[data-test=load-error]')).toBeNull();

        service.list.and.returnValue(failLater(problem(403)));
        component.load();
        await settle();
        expect(text('[data-test=load-error]')).toBe('Only workspace administrators can manage channels.');
    });

    it('checks the form as the API does', () => {
        const form = { ...emptyChannelForm(), name: 'Sandbox' };
        expect(channelFormErrors(form)).toEqual({});
        expect(channelFormErrors({ ...form, name: '  ' }).name).toBe('Name is required.');
        expect(channelFormErrors({ ...form, name: 'x'.repeat(101) }).name).toContain('At most 100');
        expect(channelFormErrors({ ...form, externalAccountId: 'x'.repeat(201) }).externalAccountId).toContain('At most 200');
        for (const sla of ['0', '10081', '1.5', 'abc', '']) {
            expect(channelFormErrors({ ...form, firstResponseSlaMinutes: sla }).firstResponseSlaMinutes).withContext(sla).toContain('Whole minutes');
        }
        expect(channelFormErrors({ ...form, firstResponseSlaMinutes: '10080' })).toEqual({});
        expect(channelFormErrors({ ...form, credentials: 'x'.repeat(4001) }).credentials).toContain('At most 4000');
    });

    it('creates a channel: shows errors first, offers only free endpoints for its provider, sends credentials once', async () => {
        await create();
        click('[data-test=new]');
        await settle();
        expect(component.dialogVisible).toBeTrue();
        // e1 is linked to the sandbox above, e3 is generic, e4 is revoked: only e2 is free.
        expect(component.endpointOptions.map(o => o.value)).toEqual(['', 'e2']);

        component.form = { ...component.form, name: ' ', firstResponseSlaMinutes: '0' };
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-name]')).toBe('Name is required.');
        expect(text('[data-test=error-sla]')).toContain('Whole minutes');
        expect(service.create).not.toHaveBeenCalled();

        service.create.and.returnValue(later(channel({ id: 'new', name: 'Second sandbox' })));
        component.form = { ...component.form, name: ' Second sandbox ', externalAccountId: ' sbx-2 ', firstResponseSlaMinutes: '30',
            webhookEndpointId: 'e2', credentials: 'secret-token' };
        await settle();
        expect(text('[data-test=form-webhook-url]')).toContain('/api/webhooks/sandbox/e2');
        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            channelType: 'Sandbox', name: 'Second sandbox', externalAccountId: 'sbx-2', webhookEndpointId: 'e2',
            credentials: 'secret-token', firstResponseSlaMinutes: 30,
        });
        expect(component.dialogVisible).toBeFalse();
        expect(component.form.credentials).toBe(''); // not kept once the dialog closes
        expect(text('[data-test=status]')).toBe('Second sandbox was created.');
        expect(service.list).toHaveBeenCalledTimes(2);
    });

    it('creates a LinkedIn channel: organization URN rule and hint, a linkedin endpoint, the access token', async () => {
        await create();
        component.openCreate();
        component.form = { ...component.form, channelType: 'LinkedIn', name: 'Company page', externalAccountId: 'acme-corp' };
        await settle();
        expect(text('[data-test=form-external-label]')).toBe('Organization URN');
        expect(text('[data-test=form-external-hint]')).toContain('urn:li:organization:12345');
        expect(text('[data-test=form-credentials-label]')).toBe('Access token');
        expect(element.querySelector('[data-test=form-credentials]')).not.toBeNull();
        expect(element.querySelector('[data-test=form-callback]')).toBeNull(); // a workspace endpoint, not an app callback
        expect(element.querySelector('[data-test=no-webhooks]')).toBeNull();
        expect(text('[data-test=form-webhook-hint]')).toContain('Lead Gen form');
        expect(component.endpointOptions.map(o => o.value)).toEqual(['', 'e6']); // only linkedin endpoints

        click('[data-test=save]');
        await settle();
        expect(text('[data-test=error-external]')).toContain('urn:li:organization:12345');
        expect(service.create).not.toHaveBeenCalled();
        for (const bad of ['2414183', 'urn:li:company:2414183', 'urn:li:organization:', 'urn:li:organization:12 34']) {
            expect(channelFormErrors({ ...component.form, externalAccountId: bad }).externalAccountId).withContext(bad).toContain('URN');
        }
        expect(channelFormErrors({ ...component.form, externalAccountId: 'urn:li:person:AbC-123_x' })).toEqual({});

        service.create.and.returnValue(later(channel({ id: 'li', channelType: 'LinkedIn', name: 'Company page', webhookProvider: 'linkedin' })));
        component.form = { ...component.form, externalAccountId: ' urn:li:organization:2414183 ', webhookEndpointId: 'e6', credentials: 'AQX-token' };
        await settle();
        expect(text('[data-test=form-webhook-url]')).toContain('/api/webhooks/linkedin/e6');
        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            channelType: 'LinkedIn', name: 'Company page', externalAccountId: 'urn:li:organization:2414183', webhookEndpointId: 'e6',
            credentials: 'AQX-token', firstResponseSlaMinutes: 15,
        });
    });

    it('keeps the dialog open with the API reason', async () => {
        await create();
        component.openCreate();
        component.form = { ...component.form, name: 'Another sandbox' };
        await settle();

        service.create.and.returnValue(failLater(problem(409, { title: 'WebhookEndpointInUse' })));
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=dialog-error]')).toContain('already linked to another channel');
        expect(component.dialogVisible).toBeTrue();
        expect(component.saving).toBeFalse();
    });

    it('edits a channel: the type is fixed, the hint is shown, only changes are sent', async () => {
        await create();
        click('[data-test=edit]', rows()[0]);
        await settle();
        expect(component.editing).toBe(SANDBOX);
        expect(text('[data-test=credentials-hint]')).toContain('Saved: ••••ab12');
        expect((element.querySelector('[data-test=form-credentials]') as HTMLInputElement).value).toBe('');
        expect((element.querySelector('[data-test=form-credentials]') as HTMLInputElement).type).toBe('password');
        expect(element.querySelector('[data-test=form-type] .p-disabled, [data-test=form-type].p-disabled, [data-test=form-type] [aria-disabled=true]')).not.toBeNull();
        expect(component.endpointOptions.map(o => o.value)).toEqual(['', 'e1', 'e2']); // its own endpoint stays listed

        // Nothing changed: no call.
        click('[data-test=save]');
        await settle();
        expect(service.update).not.toHaveBeenCalled();
        expect(component.dialogVisible).toBeFalse();

        service.update.and.returnValue(later(SANDBOX));
        component.openEdit(SANDBOX);
        component.form = { ...component.form, firstResponseSlaMinutes: '45', webhookEndpointId: '', clearCredentials: true };
        await settle();
        click('[data-test=save]');
        await settle();
        expect(service.update).toHaveBeenCalledOnceWith('sbx', { firstResponseSlaMinutes: 45, unlinkWebhookEndpoint: true, clearCredentials: true });
        expect(text('[data-test=status]')).toBe('Test sandbox was saved.');
    });

    it('builds the update from what changed', () => {
        const form = { ...emptyChannelForm(), name: 'Test sandbox', externalAccountId: 'sbx-1', firstResponseSlaMinutes: '20', webhookEndpointId: 'e1' };
        expect(channelUpdate(SANDBOX, form)).toEqual({});
        expect(channelUpdate(SANDBOX, { ...form, name: ' Renamed ', externalAccountId: '' })).toEqual({ name: 'Renamed', externalAccountId: '' });
        expect(channelUpdate(SANDBOX, { ...form, webhookEndpointId: 'e2', credentials: 'new-token' }))
            .toEqual({ webhookEndpointId: 'e2', credentials: 'new-token' });
        expect(channelUpdate(SANDBOX, { ...form, credentials: '   ' })).toEqual({});
    });

    it('shows the live setup: public callback URLs, missing secrets, a local mock, what Meta sent, and the mailbox reads', async () => {
        await create();
        const [whatsApp, facebook] = Array.from(element.querySelectorAll('[data-test=live-meta]'));
        expect(text('[data-test=live-public]')).toContain('https://abc.trycloudflare.com');
        expect(text('[data-test=live-callback]', whatsApp)).toBe('https://abc.trycloudflare.com/api/webhooks/whatsapp');
        expect(text('[data-test=live-configured]', whatsApp)).toBe('App secrets set');
        expect(text('[data-test=live-verified]', whatsApp)).toContain('accepted');
        expect(text('[data-test=live-unrouted]', whatsApp)).toContain('99887766');
        expect(text('[data-test=live-channel]', whatsApp)).toBe('Support line (1234567): Connected');
        expect(text('[data-test=live-configured]', facebook)).toBe('App secrets missing');
        expect(text('[data-test=live-missing]', facebook)).toContain('Facebook:AppSecret, Facebook:VerifyToken');
        expect(text('[data-test=live-mock]', facebook)).toContain('local mock');
        expect(text('[data-test=live-email-poll]')).toContain('2 read, 2 stored');

        service.testCallback.and.returnValue(later({ ok: true, url: 'x', status: 200, detail: 'The tunnel reaches this API.' }));
        click('[data-test=live-test]', whatsApp);
        await settle();
        expect(service.testCallback).toHaveBeenCalledOnceWith('WhatsApp');
        expect(text('[data-test=live-test-result]', element.querySelector('[data-test=live-meta]')!)).toBe('Verified (200): The tunnel reaches this API.');
        // Facebook cannot be tested before its secrets are set.
        expect((facebook.querySelector('[data-test=live-test] button') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('warns when there is no public address, and the page works when the live setup cannot be read', async () => {
        service.liveSetup.and.callFake(() => later({ ...LIVE, publicBaseUrl: null }));
        await create();
        expect(text('[data-test=live-no-public]')).toContain('configure-real-channels.ps1 -PublicBaseUrl');
        service.liveSetup.and.callFake(() => failLater(problem(500)));
        component.loadLiveSetup();
        await settle();
        expect(element.querySelector('[data-test=live-setup]')).toBeNull();
        expect(rows().length).toBe(2);
    });

    it('reads an Email channel\'s inbox now and says what came in or why not', async () => {
        channels = [EMAIL];
        await create();
        service.pollInbox.and.returnValue(later({ channelAccountId: 'em', read: 3, stored: 2, error: null }));
        click('[data-test=poll-inbox]', rows()[0]);
        await settle();
        expect(service.pollInbox).toHaveBeenCalledOnceWith('em');
        expect(text('[data-test=status]')).toBe('Support inbox: 3 new e-mail read, 2 stored as messages.');
        service.pollInbox.and.returnValue(later({ channelAccountId: 'em', read: 0, stored: 0, error: 'IMAP imap.acme.test refused the sign-in for x.' }));
        click('[data-test=poll-inbox]', rows()[0]);
        await settle();
        expect(text('[data-test=status]')).toBe('Support inbox: IMAP imap.acme.test refused the sign-in for x.');
    });

    it('checks a channel\'s health and shows the outcome', async () => {
        service.checkHealth.and.returnValue(later({ ...WHATSAPP, status: 'Error', lastError: 'Token expired' }));
        await create();
        click('[data-test=health]', rows()[1]);
        await settle();
        expect(service.checkHealth).toHaveBeenCalledOnceWith('wa');
        expect(text('[data-test=status]')).toBe('Support line has a problem: Token expired');

        service.checkHealth.and.returnValue(later({ ...SANDBOX, status: 'Connected' }));
        click('[data-test=health]', rows()[0]);
        await settle();
        expect(text('[data-test=status]')).toBe('Test sandbox is connected.');

        service.checkHealth.and.returnValue(failLater(problem(409, { title: 'ProviderUnavailable', detail: 'No WhatsApp provider is available yet, so its health cannot be checked.' })));
        click('[data-test=health]', rows()[1]);
        await settle();
        expect(text('[data-test=status]')).toBe('No WhatsApp provider is available yet, so its health cannot be checked.');
        expect(component.busy).toBeFalse();
    });

    it('sends a sandbox test message, and shows why one failed', async () => {
        await create();
        click('[data-test=test]', rows()[0]);
        await settle();
        expect(text('[data-test=test-form]')).toContain('Test sandbox');

        service.sendTestMessage.and.returnValue(failLater(problem(400, { errors: { text: ['At most 4000 characters.'] } })));
        component.testText = 'x';
        click('[data-test=test-send]');
        await settle();
        expect(text('[data-test=test-error]')).toBe('At most 4000 characters.');
        expect(component.testTarget).toBe(SANDBOX);

        service.sendTestMessage.and.returnValue(later({ conversationId: 'v1', messageId: 'm1' }));
        component.testText = '  Hello  ';
        component.testHandle = ' jane@example.com ';
        click('[data-test=test-send]');
        await settle();
        expect(service.sendTestMessage).toHaveBeenCalledWith('sbx', { text: 'Hello', handle: 'jane@example.com' });
        expect(component.testTarget).toBeNull();
        expect(text('[data-test=status]')).toContain('Test message sent to Test sandbox');
        expect(service.list).toHaveBeenCalledTimes(2);

        // Left blank: the API's defaults.
        component.openTest(SANDBOX);
        component.sendTest();
        await settle();
        expect(service.sendTestMessage).toHaveBeenCalledWith('sbx', { text: null, handle: null });
    });

    it('deletes a channel, and keeps the dialog open with the reason when it has conversations', async () => {
        await create();
        click('[data-test=delete]', rows()[0]);
        await settle();
        expect(text('[data-test=delete-text]')).toContain('Test sandbox');

        service.remove.and.returnValue(failLater(problem(409, { title: 'HasConversations',
            detail: 'This channel has 3 conversations, so it cannot be deleted. Unlink its webhook endpoint to stop new messages.' })));
        click('[data-test=delete-confirm]');
        await settle();
        expect(text('[data-test=delete-error]')).toContain('3 conversations');
        expect(component.deleteTarget).toBe(SANDBOX);

        click('[data-test=delete-cancel]');
        await settle();
        expect(component.deleteTarget).toBeNull();

        service.remove.and.returnValue(later(undefined));
        component.askDelete(WHATSAPP);
        component.confirmDelete();
        await settle();
        expect(service.remove).toHaveBeenCalledWith('wa');
        expect(component.deleteTarget).toBeNull();
        expect(text('[data-test=status]')).toBe('Support line was deleted.');
    });

    it('is reached at settings/channels behind adminGuard', () => {
        const route = SETTINGS_ROUTES.find(r => r.path === 'channels')!;
        expect(route.canActivate).toEqual([adminGuard]);
        expect(route.data?.['breadcrumb']).toBe('Channels');
    });
});
