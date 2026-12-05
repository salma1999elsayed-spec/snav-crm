using BuildingBlocks.Web;
using CRM.Auth;
using CRM.CustomFields;
using CRM.Data;
using CRM.Webhooks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace CRM.Conversations
{
    public sealed record CreateChannelAccount(string? ChannelType, string? Name, string? ExternalAccountId, Guid? WebhookEndpointId,
        string? Credentials, int? FirstResponseSlaMinutes);

    /// <summary>
    /// A partial update: a missing (null) field is left as it is. "" clears <see cref="ExternalAccountId"/>;
    /// <see cref="UnlinkWebhookEndpoint"/> and <see cref="ClearCredentials"/> remove those. The channel type is fixed.
    /// </summary>
    public sealed record UpdateChannelAccount(string? ChannelType, string? Name, string? ExternalAccountId, Guid? WebhookEndpointId,
        bool? UnlinkWebhookEndpoint, string? Credentials, bool? ClearCredentials, int? FirstResponseSlaMinutes);

    public sealed record SandboxTestMessage(string? Text, string? Handle, string? Name);

    /// <summary>The linked webhook endpoint: Active, Revoked, or Missing (no longer in this workspace).</summary>
    public sealed record ChannelWebhookView(Guid Id, string? Name, string? Provider, string? Url, string Status);

    /// <summary>
    /// A channel account for its admins. Credentials are write-only: only whether there are any and a hint (their
    /// last four characters, or "(unreadable)" when the key ring that encrypted them is gone). <see cref="CallbackUrl"/> is
    /// set for a routed channel (WhatsApp): the app-level callback its messages arrive on, by ExternalAccountId.
    /// </summary>
    public sealed record ChannelAccountView(Guid Id, string ChannelType, string Name, string? ExternalAccountId, string Status,
        int FirstResponseSlaMinutes, bool HasCredentials, string? CredentialsHint, DateTime? LastHealthCheckAt, string? LastError,
        ChannelWebhookView? Webhook, string? WebhookProvider, bool SupportsTestMessage, int ConversationCount, DateTime CreatedAt,
        string? CallbackUrl);

    /// <summary>
    /// The workspace's channel accounts, for its admins (CRM.Admin): list, create, update (credentials write-only;
    /// link or unlink a webhook endpoint of this workspace), delete (not while it has conversations), check health,
    /// and send a sandbox channel a test message. The context's tenant filter limits every query to the URL's tenant:
    /// another workspace's channel is a 404.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Channels/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Admin)]
    public class ChannelsEndpoint : ServiceControllerBase
    {
        public const int NameMaxLength = 100;
        public const int ExternalAccountIdMaxLength = 200;
        public const int CredentialsMaxLength = 4000;
        public const int MinSlaMinutes = 1;
        public const int MaxSlaMinutes = 7 * 24 * 60;
        public const int TestTextMaxLength = 4000;
        public const int TestHandleMaxLength = 190;
        public const string DefaultTestHandle = "sandbox-tester";

        private readonly ApplicationDbContext _db;
        private readonly AuthDbContext _authDb;
        private readonly ChannelProviderRegistry _providers;
        private readonly IDataProtectionProvider _protection;
        private readonly ICurrentTenantAndUserProvider _caller;

        public ChannelsEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, AuthDbContext authDb,
            ChannelProviderRegistry providers, IDataProtectionProvider protection, ICurrentTenantAndUserProvider caller) : base(logger)
        {
            _db = db;
            _authDb = authDb;
            _providers = providers;
            _protection = protection;
            _caller = caller;
        }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, CancellationToken ct)
        {
            var accounts = await _db.Set<ChannelAccount>().AsNoTracking().OrderBy(a => a.ChannelType).ThenBy(a => a.Name).ToListAsync(ct);
            return Results.Json(await ViewsAsync(accounts, ct));
        }

        [HttpGet("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, Guid id, CancellationToken ct) =>
            await _db.Set<ChannelAccount>().AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, ct) is { } account
                ? Results.Json((await ViewsAsync(new[] { account }, ct))[0])
                : NotFound(id);

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CreateChannelAccount body, CancellationToken ct)
        {
            var errors = new Dictionary<string, string[]>();
            if (!CustomFieldRules.TryParse<ChannelType>(body.ChannelType, out var type))
                errors["channelType"] = new[] { $"ChannelType must be one of: {CustomFieldRules.Names<ChannelType>()}." };
            CheckName(body.Name, required: true, errors);
            CheckExternalAccountId(errors.ContainsKey("channelType") ? null : type, body.ExternalAccountId, errors);
            CheckCredentials(errors.ContainsKey("channelType") ? null : type, body.Credentials, errors);
            CheckSla(body.FirstResponseSlaMinutes, errors);
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            if (body.WebhookEndpointId is { } endpointId && await LinkProblemAsync(type, endpointId, null, ct) is { } linkProblem)
            {
                return linkProblem;
            }

            var account = new ChannelAccount
            {
                Id = Guid.NewGuid(),
                ChannelType = type,
                Name = body.Name!.Trim(),
                ExternalAccountId = ExternalAccountIdOf(type, body.ExternalAccountId),
                WebhookEndpointId = body.WebhookEndpointId,
                Credentials = ChannelCredentials.Protect(_protection, Blank(body.Credentials)),
                FirstResponseSlaMinutes = body.FirstResponseSlaMinutes ?? ChannelAccount.DefaultFirstResponseSlaMinutes,
                Status = ChannelAccountStatus.Disconnected,
            };
            _db.Add(account);
            if (await SaveAsync(account.WebhookEndpointId, ct) is { } conflict) return conflict;
            _logger.LogInformation("Channel account {ChannelAccountId} ({ChannelType}) created by {UserId}", account.Id, type, _caller.GetCurrentUserId());
            return Results.Json((await ViewsAsync(new[] { account }, ct))[0], statusCode: StatusCodes.Status201Created);
        }

        [HttpPut("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, Guid id, [FromBody] UpdateChannelAccount body, CancellationToken ct)
        {
            if (await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == id, ct) is not { } account)
            {
                return NotFound(id);
            }
            var errors = new Dictionary<string, string[]>();
            if (body.ChannelType is not null && (!CustomFieldRules.TryParse<ChannelType>(body.ChannelType, out var type) || type != account.ChannelType))
                errors["channelType"] = new[] { "ChannelType cannot be changed." };
            if (body.Name is not null) CheckName(body.Name, required: true, errors);
            CheckExternalAccountId(account.ChannelType, body.ExternalAccountId, errors);
            CheckCredentials(account.ChannelType, body.Credentials, errors);
            CheckSla(body.FirstResponseSlaMinutes, errors);
            if (body.UnlinkWebhookEndpoint == true && body.WebhookEndpointId is not null)
                errors["webhookEndpointId"] = new[] { "Link an endpoint or unlink it, not both." };
            if (body.ClearCredentials == true && !string.IsNullOrEmpty(body.Credentials))
                errors["credentials"] = new[] { "Set credentials or clear them, not both." };
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            if (body.WebhookEndpointId is { } endpointId && endpointId != account.WebhookEndpointId
                && await LinkProblemAsync(account.ChannelType, endpointId, account.Id, ct) is { } linkProblem)
            {
                return linkProblem;
            }

            if (body.Name is not null) account.Name = body.Name.Trim();
            var externalBefore = account.ExternalAccountId;
            if (body.ExternalAccountId is not null) account.ExternalAccountId = ExternalAccountIdOf(account.ChannelType, body.ExternalAccountId);
            // A routed channel gets deliveries by its id once connected: a new id (or no token) is not connected until a
            // health check proves the token can read it.
            if (_providers.For(account.ChannelType) is IRoutedChannelProvider
                && (account.ExternalAccountId != externalBefore || body.ClearCredentials == true))
            {
                account.Status = ChannelAccountStatus.Disconnected;
            }
            if (body.FirstResponseSlaMinutes is { } sla) account.FirstResponseSlaMinutes = sla;
            if (body.UnlinkWebhookEndpoint == true) account.WebhookEndpointId = null;
            else if (body.WebhookEndpointId is { } link) account.WebhookEndpointId = link;
            if (body.ClearCredentials == true) account.Credentials = null;
            else if (Blank(body.Credentials) is { } credentials) account.Credentials = ChannelCredentials.Protect(_protection, credentials);

            if (await SaveAsync(account.WebhookEndpointId, ct) is { } conflict) return conflict;
            return Results.Json((await ViewsAsync(new[] { account }, ct))[0]);
        }

        /// <summary>Deletes a channel account with no conversations (they and their messages keep it otherwise).</summary>
        [HttpDelete("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == id, ct) is not { } account)
            {
                return NotFound(id);
            }
            var conversations = await _db.Set<Conversation>().CountAsync(c => c.ChannelAccountId == id, ct);
            if (conversations > 0)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "HasConversations",
                    detail: $"This channel has {conversations} conversation{(conversations == 1 ? "" : "s")}, so it cannot be deleted. "
                            + "Unlink its webhook endpoint to stop new messages.");
            }
            _db.Remove(account);
            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 547 })
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "HasConversations",
                    detail: "This channel has conversations now, so it cannot be deleted.");
            }
            _logger.LogInformation("Channel account {ChannelAccountId} deleted by {UserId}", id, _caller.GetCurrentUserId());
            return Results.NoContent();
        }

        /// <summary>Asks the channel's provider for its health and records it (Status, LastHealthCheckAt, LastError).</summary>
        [HttpPost("{id:guid}/health-check")]
        public async System.Threading.Tasks.Task<IResult> HealthCheck(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == id, ct) is not { } account)
            {
                return NotFound(id);
            }
            if (_providers.For(account.ChannelType) is not { } provider)
            {
                return ProviderUnavailable(account.ChannelType);
            }
            ChannelHealth health;
            try
            {
                health = await provider.CheckHealthAsync(account, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Channel account {ChannelAccountId}: health check failed", id);
                health = new ChannelHealth(ChannelAccountStatus.Error, ex.GetBaseException().Message);
            }
            account.Status = health.Status;
            account.LastHealthCheckAt = DateTime.UtcNow;
            account.LastError = health.Error is { Length: > 1000 } error ? error[..1000] : health.Error;
            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (health.Status == ChannelAccountStatus.Connected
                                               && ex.InnerException is SqlException { Number: 2601 or 2627 } sql
                                               && sql.Message.Contains(EfConfigChannelAccount.ConnectedRouteIndex, StringComparison.Ordinal))
            {
                // Another channel account (perhaps in another workspace) has this id connected: its deliveries go there.
                _db.ChangeTracker.Clear();
                account = await _db.Set<ChannelAccount>().FirstAsync(a => a.Id == id, ct);
                account.Status = ChannelAccountStatus.Error;
                account.LastHealthCheckAt = DateTime.UtcNow;
                account.LastError = $"This {account.ChannelType} account id is already connected to another channel, so its messages go there.";
                await _db.SaveChangesAsync(ct);
            }
            return Results.Json((await ViewsAsync(new[] { account }, ct))[0]);
        }

        /// <summary>
        /// A sandbox channel only: stores a test message from a customer as an inbound message would be (conversation,
        /// SLA due time, auto-link by handle), with no webhook. One conversation per test handle.
        /// </summary>
        [HttpPost("{id:guid}/test-message")]
        public async System.Threading.Tasks.Task<IResult> TestMessage(string __tenant__, Guid id, [FromBody] SandboxTestMessage? body, CancellationToken ct)
        {
            if (await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == id, ct) is not { } account)
            {
                return NotFound(id);
            }
            if (account.ChannelType != ChannelType.Sandbox)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "NotSandbox",
                    detail: "Test messages are for sandbox channels only.");
            }
            var text = string.IsNullOrWhiteSpace(body?.Text) ? "Test message from MyCRM channel settings." : body.Text.Trim();
            var handle = string.IsNullOrWhiteSpace(body?.Handle) ? DefaultTestHandle : body.Handle.Trim();
            var name = string.IsNullOrWhiteSpace(body?.Name) ? "Sandbox tester" : body.Name.Trim();
            var errors = new Dictionary<string, string[]>();
            if (text.Length > TestTextMaxLength) errors["text"] = new[] { $"At most {TestTextMaxLength} characters." };
            if (handle.Length > TestHandleMaxLength) errors["handle"] = new[] { $"At most {TestHandleMaxLength} characters." };
            if (name.Length > 200) errors["name"] = new[] { "At most 200 characters." };
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            var processor = HttpContext.RequestServices.GetRequiredService<ChannelDeliveryProcessor>();
            var (conversationId, messageId) = await processor.AddTestMessageAsync(account,
                new InboundMessage($"test:{handle}", $"test-{Guid.NewGuid():N}", handle, name, text, DateTime.UtcNow), ct);
            _logger.LogInformation("Channel account {ChannelAccountId}: test message {MessageId} by {UserId}", id, messageId, _caller.GetCurrentUserId());
            return Results.Json(new { conversationId, messageId });
        }

        // ---- views ----

        private async System.Threading.Tasks.Task<IReadOnlyList<ChannelAccountView>> ViewsAsync(IReadOnlyList<ChannelAccount> accounts, CancellationToken ct)
        {
            var tenant = _caller.GetCurrentTenantId();
            var endpointIds = accounts.Where(a => a.WebhookEndpointId is not null).Select(a => a.WebhookEndpointId!.Value).ToList();
            var endpoints = endpointIds.Count == 0
                ? new Dictionary<Guid, WebhookEndpoint>()
                : await _authDb.WebhookEndpoints.AsNoTracking().Where(e => e.TenantId == tenant && endpointIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
            var ids = accounts.Select(a => a.Id).ToList();
            var counts = await _db.Set<Conversation>().AsNoTracking().Where(c => ids.Contains(c.ChannelAccountId))
                .GroupBy(c => c.ChannelAccountId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);

            return accounts.Select(a =>
            {
                ChannelWebhookView? webhook = null;
                if (a.WebhookEndpointId is { } endpointId)
                {
                    webhook = endpoints.TryGetValue(endpointId, out var e)
                        ? new ChannelWebhookView(e.Id, e.Name, e.Provider, WebhookService.PathOf(e), e.RevokedAt is null ? "Active" : "Revoked")
                        : new ChannelWebhookView(endpointId, null, null, null, "Missing");
                }
                return new ChannelAccountView(a.Id, a.ChannelType.ToString(), a.Name, a.ExternalAccountId, a.Status.ToString(),
                    a.FirstResponseSlaMinutes, a.Credentials is not null, CredentialsHint(a.ChannelType, a.Credentials), a.LastHealthCheckAt, a.LastError,
                    webhook, _providers.For(a.ChannelType)?.WebhookProvider, a.ChannelType == ChannelType.Sandbox,
                    counts.GetValueOrDefault(a.Id), a.CreatedAt, (_providers.For(a.ChannelType) as IRoutedChannelProvider)?.CallbackPath);
            }).ToList();
        }

        /// <summary>The last four characters; for an Email channel its SMTP server ("user@host:587 (StartTls)"), never the password.</summary>
        private string? CredentialsHint(ChannelType type, string? protectedValue)
        {
            if (protectedValue is null) return null;
            try
            {
                var plain = ChannelCredentials.Unprotect(_protection, protectedValue) ?? string.Empty;
                if (type == ChannelType.Email)
                {
                    return Email.EmailSmtpSettings.Parse(plain).Settings?.Hint ?? "(not valid SMTP settings)";
                }
                return plain.Length >= 12 ? "••••" + plain[^4..] : "••••";
            }
            catch (System.Security.Cryptography.CryptographicException)
            {
                return "(unreadable)";
            }
        }

        // ---- checks ----

        /// <summary>
        /// Why <paramref name="endpointId"/> cannot be linked to a <paramref name="type"/> channel, or null: it must be an
        /// active endpoint of this workspace, for the channel provider's webhook provider, and not linked to another account.
        /// </summary>
        private async System.Threading.Tasks.Task<IResult?> LinkProblemAsync(ChannelType type, Guid endpointId, Guid? accountId, CancellationToken ct)
        {
            var tenant = _caller.GetCurrentTenantId();
            var endpoint = await _authDb.WebhookEndpoints.AsNoTracking().FirstOrDefaultAsync(e => e.Id == endpointId && e.TenantId == tenant, ct);
            string? problem = null;
            if (endpoint is null) problem = "No such webhook endpoint in this workspace.";
            else if (endpoint.RevokedAt is not null) problem = "The webhook endpoint is revoked.";
            else if (_providers.For(type) is not { } provider) problem = $"{type} channels cannot receive webhooks yet.";
            else if (provider is IRoutedChannelProvider routed)
                problem = $"{type} channels are not linked to an endpoint: their messages arrive on {routed.CallbackPath}, by the channel's account id.";
            else if (!string.Equals(endpoint.Provider, provider.WebhookProvider, StringComparison.OrdinalIgnoreCase))
                problem = $"A {type} channel needs a '{provider.WebhookProvider}' webhook endpoint; this one is '{endpoint.Provider}'.";
            if (problem is not null)
            {
                return Results.BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]> { ["webhookEndpointId"] = new[] { problem } }));
            }
            return await _db.Set<ChannelAccount>().AnyAsync(a => a.WebhookEndpointId == endpointId && a.Id != accountId, ct)
                ? WebhookInUse()
                : null;
        }

        /// <summary>Saves; a webhook endpoint linked to another account in the meantime (the unique index) is a 409.</summary>
        private async System.Threading.Tasks.Task<IResult?> SaveAsync(Guid? endpointId, CancellationToken ct)
        {
            try
            {
                await _db.SaveChangesAsync(ct);
                return null;
            }
            catch (DbUpdateException ex) when (endpointId is not null && ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                return WebhookInUse();
            }
        }

        private static void CheckName(string? name, bool required, Dictionary<string, string[]> errors)
        {
            var trimmed = name?.Trim() ?? string.Empty;
            if ((required && trimmed.Length == 0) || trimmed.Length > NameMaxLength)
                errors["name"] = new[] { $"A name is required (at most {NameMaxLength} characters)." };
        }

        private static void CheckExternalAccountId(ChannelType? type, string? value, Dictionary<string, string[]> errors)
        {
            if (value is not null && value.Trim().Length > ExternalAccountIdMaxLength)
                errors["externalAccountId"] = new[] { $"At most {ExternalAccountIdMaxLength} characters." };
            // It goes into Graph API paths: digits only.
            else if (type == ChannelType.WhatsApp && !string.IsNullOrWhiteSpace(value) && !WhatsApp.WhatsAppChannelProvider.IsPhoneNumberId(value.Trim()))
                errors["externalAccountId"] = new[] { "A WhatsApp phone number id is 5 to 32 digits (Meta's phone number id, not the phone number)." };
            else if (type == ChannelType.Instagram && !string.IsNullOrWhiteSpace(value) && !Instagram.InstagramChannelProvider.IsAccountId(value.Trim()))
                errors["externalAccountId"] = new[] { "An Instagram account id is 5 to 32 digits (the professional account's id, not the @username)." };
            else if (type == ChannelType.Facebook && !string.IsNullOrWhiteSpace(value) && !Facebook.FacebookChannelProvider.IsPageId(value.Trim()))
                errors["externalAccountId"] = new[] { "A Facebook Page id is 5 to 32 digits (Page settings › About › Page ID, not the Page name)." };
            // Deliveries must name it; it is the replies' author.
            else if (type == ChannelType.LinkedIn && !string.IsNullOrWhiteSpace(value) && !LinkedIn.LinkedInChannelProvider.IsAccountUrn(value.Trim()))
                errors["externalAccountId"] = new[] { "A LinkedIn account id is the company page's URN (urn:li:organization:12345), or urn:li:person:… for a member." };
            // The mailbox: inbound e-mail must be addressed to it, replies come from it.
            else if (type == ChannelType.Email && !string.IsNullOrWhiteSpace(value) && Email.EmailChannelProvider.NormalizeAddress(value) is null)
                errors["externalAccountId"] = new[] { "An Email channel's account id is its mailbox address (e.g. support@example.com)." };
        }

        /// <summary>The stored ExternalAccountId: trimmed, null when blank; an Email channel's mailbox in lower case.</summary>
        private static string? ExternalAccountIdOf(ChannelType type, string? value) =>
            type == ChannelType.Email ? Email.EmailChannelProvider.NormalizeAddress(value) : Blank(value);

        private static void CheckCredentials(ChannelType? type, string? value, Dictionary<string, string[]> errors)
        {
            if (value is not null && value.Length > CredentialsMaxLength)
                errors["credentials"] = new[] { $"At most {CredentialsMaxLength} characters." };
            else if (type == ChannelType.Email && !string.IsNullOrWhiteSpace(value) && Email.EmailSmtpSettings.Parse(value).Error is { } error)
                errors["credentials"] = new[] { error };
        }

        private static void CheckSla(int? minutes, Dictionary<string, string[]> errors)
        {
            if (minutes is { } m && (m < MinSlaMinutes || m > MaxSlaMinutes))
                errors["firstResponseSlaMinutes"] = new[] { $"Between {MinSlaMinutes} and {MaxSlaMinutes} minutes (7 days)." };
        }

        private static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        private static IResult WebhookInUse() =>
            Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "WebhookEndpointInUse",
                detail: "That webhook endpoint is already linked to another channel account.");

        private static IResult ProviderUnavailable(ChannelType type) =>
            Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "ProviderUnavailable",
                detail: $"No {type} provider is available yet, so its health cannot be checked.");

        private static IResult NotFound(Guid id) =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"No channel account {id}.");
    }
}
