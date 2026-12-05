using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CRM.Auth;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.LinkedIn
{
    /// <summary>
    /// The "LinkedIn" section. <see cref="ClientSecret"/> (the platform's LinkedIn app; user secrets or environment, never
    /// appsettings) is optional: when set, a <c>linkedin</c> endpoint also accepts LinkedIn's own signature
    /// (<c>X-LI-Signature</c>) and answers LinkedIn's GET challenge; without it, deliveries use MyCRM's generic signature.
    /// </summary>
    public sealed class LinkedInOptions
    {
        public const string SectionName = "LinkedIn";

        public string? ClientSecret { get; set; }

        public string ApiBaseUrl { get; set; } = "https://api.linkedin.com";

        /// <summary>The <c>LinkedIn-Version</c> header of the REST API (YYYYMM).</summary>
        public string ApiVersion { get; set; } = "202411";

        public int TimeoutSeconds { get; set; } = 15;

        public bool HasClientSecret => !string.IsNullOrEmpty(ClientSecret);
    }

    /// <summary>
    /// LinkedIn: a LinkedIn channel account is a company page (<c>urn:li:organization:{id}</c>) or a member
    /// (<c>urn:li:person:{id}</c>): its ExternalAccountId; its credentials are the access token (Bearer) for LinkedIn's
    /// REST API.
    /// <list type="bullet">
    /// <item>Inbound: posted to the workspace's <c>linkedin</c> webhook endpoint linked to the channel, signed with MyCRM's
    /// generic HMAC (a relay) or, when <see cref="LinkedInOptions.ClientSecret"/> is set, with <c>X-LI-Signature</c>
    /// (HMAC-SHA256 of the raw body with the app's client secret). The payload:
    /// <code>
    /// { "organizationUrn": "urn:li:organization:2414183",          // the channel's ExternalAccountId ("accountUrn" too)
    ///   "events": [
    ///     { "type": "message", "messageId": "…", "conversationUrn": "urn:li:messagingThread:…",   // or eventId / threadId
    ///       "senderId": "urn:li:person:…", "senderName": "Jane Doe", "text": "…", "attachments": [ { "type": "image" } ],
    ///       "createdAt": 1764410000000 },                            // unix ms or ISO 8601
    ///     { "type": "leadGenForm", "eventId": "…", "memberUrn": "urn:li:person:…", "senderName": "Jane Doe",
    ///       "senderEmail": "jane@customer.test", "formName": "Demo request",
    ///       "answers": [ { "question": "Company", "answer": "Customer Co" } ], "submittedAt": "2026-11-29T10:00:00Z" } ] }
    /// </code>
    /// A message's thread is its conversation URN (else the sender); a Lead Gen form's is the member (else the e-mail),
    /// so a member's submissions share one conversation, and its e-mail is the conversation's CustomerEmail (auto-link,
    /// create-lead). Other event types (read receipts, reactions) and our own messages are skipped.</item>
    /// <item>Outbound: <c>POST /rest/messages</c> (author: the account, recipients: the member, the thread when known).
    /// 401/403/404 and other 4xx are not retried; 429, 5xx and network failures are. A Lead Gen conversation without a
    /// member cannot be answered on LinkedIn.</item>
    /// <item>Health: the organization (<c>GET /rest/organizations/{id}</c>), or for a member <c>GET /v2/me</c> (the
    /// token's member must be the account).</item>
    /// </list>
    /// </summary>
    public sealed class LinkedInChannelProvider : IChannelProvider
    {
        public const string HttpClientName = "LinkedInApi";
        public const string SignatureHeader = "X-LI-Signature";
        public const int MaxIdLength = 200;
        public const int MaxBodyLength = 20_000;
        public const int MaxTextLength = 8000;
        public const string RestliProtocolVersion = "2.0.0";

        private static readonly Regex AccountUrnPattern = new(@"^urn:li:(organization|person):([A-Za-z0-9_-]{1,64})$", RegexOptions.CultureInvariant);
        private static readonly Regex MemberUrnPattern = new(@"^urn:li:(person|member):[A-Za-z0-9_-]{1,100}$", RegexOptions.CultureInvariant);

        private static readonly Dictionary<string, string> Attachments = new(StringComparer.OrdinalIgnoreCase)
        {
            ["image"] = "[image]", ["video"] = "[video]", ["audio"] = "[audio]", ["file"] = "[file]", ["document"] = "[file]",
            ["link"] = "[link]", ["post"] = "[shared post]", ["share"] = "[shared post]",
        };

        private readonly IHttpClientFactory _http;
        private readonly IOptionsMonitor<LinkedInOptions> _options;
        private readonly IDataProtectionProvider _protection;
        private readonly ILogger<LinkedInChannelProvider> _logger;

        public LinkedInChannelProvider(IHttpClientFactory http, IOptionsMonitor<LinkedInOptions> options, IDataProtectionProvider protection,
            ILogger<LinkedInChannelProvider> logger)
        {
            _http = http;
            _options = options;
            _protection = protection;
            _logger = logger;
        }

        public static void Register(IServiceCollection services)
        {
            services.AddOptions<LinkedInOptions>()
                .BindConfiguration(LinkedInOptions.SectionName)
                .Validate(o => Uri.TryCreate(o.ApiBaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http"
                               && Regex.IsMatch(o.ApiVersion ?? string.Empty, @"^\d{6}$") && o.TimeoutSeconds is >= 1 and <= 120,
                    $"{LinkedInOptions.SectionName}: ApiBaseUrl an absolute http(s) URL, ApiVersion like 202411, TimeoutSeconds 1-120.")
                .ValidateOnStart();
            services.AddHttpClient(HttpClientName, (sp, client) =>
                client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<LinkedInOptions>>().Value.TimeoutSeconds));
            services.AddSingleton<LinkedInChannelProvider>();
            services.AddSingleton<IChannelProvider>(sp => sp.GetRequiredService<LinkedInChannelProvider>());
        }

        public ChannelType ChannelType => ChannelType.LinkedIn;

        public string WebhookProvider => WebhookProviders.LinkedIn;

        /// <summary>An organization or member URN as a LinkedIn channel's account id.</summary>
        public static bool IsAccountUrn(string? value) => value is not null && AccountUrnPattern.IsMatch(value);

        /// <summary>A LinkedIn member (person) URN: a customer that can be messaged.</summary>
        public static bool IsMemberUrn(string? value) => value is not null && MemberUrnPattern.IsMatch(value);

        // ---- webhooks ----

        /// <summary>
        /// <c>X-LI-Signature</c> when the delivery has one (the client secret must be configured, else 401), otherwise
        /// MyCRM's generic signature with the endpoint's secret. LinkedIn's signature has no timestamp: the signature is
        /// the dedupe key (the same body again is a replay) and SignedAt is when it arrived.
        /// </summary>
        public async System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext context, CancellationToken ct)
        {
            var header = context.Request.Headers[SignatureHeader].ToString();
            if (string.IsNullOrWhiteSpace(header))
            {
                return await HmacWebhookVerification.VerifyAsync(context, ct);
            }
            var secret = _options.CurrentValue.ClientSecret;
            if (string.IsNullOrEmpty(secret))
            {
                return Refused("SignatureNotConfigured", $"{SignatureHeader} is not accepted here: LinkedIn's client secret is not configured.");
            }
            var body = await HmacWebhookVerification.ReadBodyAsync(context.Request, context.Options.MaxBodyBytes, ct);
            if (body is null)
            {
                return WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status413PayloadTooLarge, title: "PayloadTooLarge",
                    detail: $"At most {context.Options.MaxBodyBytes} bytes."));
            }
            if (MatchSignature(header, secret, body) is not { } signature)
            {
                context.Logger.LogWarning("Webhook {EndpointId}: invalid {Header}", context.EndpointId, SignatureHeader);
                return Refused("InvalidSignature", "The signature does not match.");
            }
            return new WebhookVerification(null, body, signature, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        }

        /// <summary>Lower-case hex HMAC-SHA256 of <paramref name="data"/> with <paramref name="secret"/>.</summary>
        public static string Sign(string secret, ReadOnlySpan<byte> data) =>
            Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), data)).ToLowerInvariant();

        /// <summary>The signature (lower-case hex) when the header ("hmacsha256=&lt;hex&gt;" or the bare hex) matches; constant time.</summary>
        public static string? MatchSignature(string header, string secret, ReadOnlySpan<byte> body)
        {
            var value = header.Trim();
            var eq = value.IndexOf('=');
            if (eq >= 0) value = value[(eq + 1)..];
            var given = Encoding.ASCII.GetBytes(value.Trim().ToLowerInvariant());
            var expected = Encoding.ASCII.GetBytes(Sign(secret, body));
            return given.Length == expected.Length && CryptographicOperations.FixedTimeEquals(given, expected)
                ? Encoding.ASCII.GetString(expected)
                : null;
        }

        public InboundBatch ParseInbound(string payload)
        {
            JsonDocument document;
            try
            {
                document = JsonDocument.Parse(payload);
            }
            catch (JsonException)
            {
                throw new ChannelPayloadException("The payload is not JSON.");
            }
            using (document)
            {
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException("The payload must be a JSON object.");
                var account = Text(root, "organizationUrn") ?? Text(root, "accountUrn");
                if (!IsAccountUrn(account))
                    throw new ChannelPayloadException("organizationUrn must be the channel's urn:li:organization:… (or urn:li:person:…).");
                if (!root.TryGetProperty("events", out var events) || events.ValueKind != JsonValueKind.Array)
                    throw new ChannelPayloadException("\"events\" must be an array.");

                var messages = new List<InboundMessage>();
                var index = 0;
                foreach (var e in events.EnumerateArray())
                {
                    var at = $"events[{index++}]";
                    if (e.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException($"{at} must be an object.");
                    var kind = (Text(e, "type") ?? string.Empty).Replace("_", string.Empty).ToLowerInvariant();
                    var message = kind switch
                    {
                        "message" => Message(account!, e, at),
                        "leadgenform" or "leadgenformresponse" or "leadgen" => LeadGen(e, at),
                        _ => null, // read receipts, reactions, …
                    };
                    if (message is not null) messages.Add(message);
                }
                return new InboundBatch(account!, messages);
            }
        }

        private static InboundMessage? Message(string account, JsonElement e, string at)
        {
            var sender = Text(e, "senderId") ?? Text(e, "memberUrn");
            if (sender is null) throw new ChannelPayloadException($"{at}.senderId (the member URN) is required.");
            if (sender == account) return null; // our own message coming back
            Id(sender, $"{at}.senderId");
            var lines = new List<string>();
            if (Text(e, "text") is { } text) lines.Add(text);
            if (e.TryGetProperty("attachments", out var attachments) && attachments.ValueKind == JsonValueKind.Array)
            {
                foreach (var attachment in attachments.EnumerateArray())
                {
                    var type = Text(attachment, "type") ?? "attachment";
                    lines.Add(Attachments.TryGetValue(type, out var label) ? label : $"[{(type.Length <= 40 ? type : type[..40]).ToLowerInvariant()}]");
                }
            }
            var thread = Text(e, "conversationUrn") ?? Text(e, "threadId") ?? sender;
            return new InboundMessage(Id(thread, $"{at}.conversationUrn"), EventId(e, at), sender, Name(e),
                lines.Count == 0 ? "[empty message]" : Clip(string.Join('\n', lines), MaxBodyLength), When(e, at, "createdAt"));
        }

        private static InboundMessage LeadGen(JsonElement e, string at)
        {
            var member = Text(e, "memberUrn") ?? Text(e, "senderId");
            var email = Email.EmailChannelProvider.NormalizeAddress(Text(e, "senderEmail"));
            var handle = member ?? email ?? throw new ChannelPayloadException($"{at}: a Lead Gen form needs memberUrn or senderEmail.");
            Id(handle, $"{at}.memberUrn");
            var lines = new List<string> { $"[Lead Gen form] {Text(e, "formName") ?? "form"}" };
            if (email is not null) lines.Add($"Email: {email}");
            if (e.TryGetProperty("answers", out var answers) && answers.ValueKind == JsonValueKind.Array)
            {
                foreach (var answer in answers.EnumerateArray())
                {
                    if (Text(answer, "answer") is not { } value) continue;
                    lines.Add(Text(answer, "question") is { } question ? $"{question}: {value}" : value);
                }
            }
            var thread = Text(e, "threadId") ?? Text(e, "conversationUrn") ?? handle;
            return new InboundMessage(Id(thread, $"{at}.threadId"), EventId(e, at), handle, Name(e), Clip(string.Join('\n', lines), MaxBodyLength),
                When(e, at, "submittedAt") ?? When(e, at, "createdAt"), CustomerEmail: email);
        }

        private static string EventId(JsonElement e, string at) =>
            Id(Text(e, "messageId") ?? Text(e, "eventId") ?? throw new ChannelPayloadException($"{at}.messageId (or eventId) is required."),
                $"{at}.messageId");

        private static string Id(string value, string path) =>
            value.Length > MaxIdLength ? throw new ChannelPayloadException($"{path} has at most {MaxIdLength} characters.") : value;

        private static string? Name(JsonElement e) =>
            Text(e, "senderName") is { } name ? Clip(string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)), 200) : null;

        private static DateTime? When(JsonElement e, string at, string name)
        {
            if (!e.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null) return null;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var ms) && ms is > 0 and < 253402300800000)
                return DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime;
            if (value.ValueKind == JsonValueKind.String
                && DateTimeOffset.TryParse(value.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed))
                return parsed.UtcDateTime;
            throw new ChannelPayloadException($"{at}.{name} must be unix milliseconds or an ISO 8601 date and time.");
        }

        // ---- sending ----

        public async System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation,
            ConversationMessage message, CancellationToken ct)
        {
            if (!IsAccountUrn(account.ExternalAccountId))
                return Failed("The LinkedIn channel has no valid organization (or member) URN.");
            if (Token(account) is not { } token)
                return Failed(account.Credentials is null
                    ? "The LinkedIn channel has no access token."
                    : "The LinkedIn channel's access token cannot be read; enter it again.");
            var recipient = conversation.CustomerHandle.Trim();
            if (!IsMemberUrn(recipient))
                return Failed("This customer has no LinkedIn member URN (a Lead Gen form without a member): reply by e-mail instead.");
            if (message.Body.Length > MaxTextLength)
                return Failed($"A LinkedIn message has at most {MaxTextLength} characters.");

            var thread = conversation.ExternalThreadId != recipient && conversation.ExternalThreadId.StartsWith("urn:li:", StringComparison.Ordinal)
                ? conversation.ExternalThreadId
                : null;
            using var request = Request(HttpMethod.Post, "/rest/messages", token);
            request.Content = JsonContent.Create(new Dictionary<string, object?>
            {
                ["author"] = account.ExternalAccountId,
                ["recipients"] = new[] { recipient },
                ["body"] = message.Body,
                ["thread"] = thread,
            }.Where(p => p.Value is not null).ToDictionary(p => p.Key, p => p.Value));
            var (response, body, failure) = await SendRequestAsync(request, ct);
            if (failure is not null) return new ChannelSendResult(false, null, failure, Retryable: true);
            using (response)
            {
                var status = (int)response!.StatusCode;
                if (status is >= 200 and < 300)
                {
                    var id = response.Headers.TryGetValues("x-restli-id", out var values) ? values.FirstOrDefault() : null;
                    return new ChannelSendResult(true, Clip(id ?? JsonText(body, "id") ?? $"linkedin-out-{Guid.NewGuid():N}", MaxIdLength), null);
                }
                return new ChannelSendResult(false, null, Describe("LinkedIn refused the message", response.StatusCode, body),
                    Retryable: status is 429 or >= 500);
            }
        }

        public async System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct)
        {
            if (account.ExternalAccountId is null || AccountUrnPattern.Match(account.ExternalAccountId) is not { Success: true } urn)
                return new ChannelHealth(ChannelAccountStatus.Disconnected, "Set the organization URN (urn:li:organization:…) first.");
            if (Token(account) is not { } token)
                return new ChannelHealth(ChannelAccountStatus.Disconnected, account.Credentials is null
                    ? "Set the access token (credentials) first."
                    : "The saved access token cannot be read; enter it again.");

            var (kind, id) = (urn.Groups[1].Value, urn.Groups[2].Value);
            using var request = Request(HttpMethod.Get, kind == "organization" ? $"/rest/organizations/{id}" : "/v2/me", token);
            var (response, body, failure) = await SendRequestAsync(request, ct);
            if (failure is not null) return new ChannelHealth(ChannelAccountStatus.Error, failure);
            using (response)
            {
                if (!response!.IsSuccessStatusCode)
                    return new ChannelHealth(ChannelAccountStatus.Error, Describe("LinkedIn refused the check", response.StatusCode, body));
                if (kind == "person" && JsonText(body, "id") is { } me && me != id)
                    return new ChannelHealth(ChannelAccountStatus.Error, "The access token belongs to another LinkedIn member than this channel's.");
                return new ChannelHealth(ChannelAccountStatus.Connected, null);
            }
        }

        private HttpRequestMessage Request(HttpMethod method, string path, string token)
        {
            var options = _options.CurrentValue;
            var request = new HttpRequestMessage(method, options.ApiBaseUrl.TrimEnd('/') + path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            request.Headers.Add("LinkedIn-Version", options.ApiVersion);
            request.Headers.Add("X-Restli-Protocol-Version", RestliProtocolVersion);
            return request;
        }

        private async System.Threading.Tasks.Task<(HttpResponseMessage? Response, string Body, string? Failure)> SendRequestAsync(
            HttpRequestMessage request, CancellationToken ct)
        {
            try
            {
                var response = await _http.CreateClient(HttpClientName).SendAsync(request, ct);
                return (response, await response.Content.ReadAsStringAsync(ct), null);
            }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            {
                return (null, string.Empty, "LinkedIn did not answer in time.");
            }
            catch (HttpRequestException ex)
            {
                _logger.LogWarning("LinkedIn API unreachable: {Error}", ex.Message);
                return (null, string.Empty, "LinkedIn could not be reached.");
            }
        }

        /// <summary>"LinkedIn refused …: the token is not valid or has expired (HTTP 401, EXPIRED_ACCESS_TOKEN)".</summary>
        private static string Describe(string what, HttpStatusCode status, string body)
        {
            var code = JsonText(body, "code");
            var reason = (int)status switch
            {
                401 => "the access token is not valid or has expired",
                403 => "the access token is not allowed to do this (permissions or the organization's admin role)",
                404 => "not found on LinkedIn",
                429 => "too many requests; it will be tried again",
                _ => JsonText(body, "message") ?? "no reason given",
            };
            var detail = code is null ? $"HTTP {(int)status}" : $"HTTP {(int)status}, {Clip(code, 60)}";
            return Clip($"{what}: {reason} ({detail}).", 500);
        }

        private string? Token(ChannelAccount account)
        {
            try
            {
                return ChannelCredentials.Unprotect(_protection, account.Credentials) is { Length: > 0 } token ? token.Trim() : null;
            }
            catch (CryptographicException)
            {
                return null;
            }
        }

        private static ChannelSendResult Failed(string error) => new(false, null, error, Retryable: false);

        private static WebhookVerification Refused(string title, string detail) =>
            WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: title, detail: detail));

        private static string? JsonText(string body, string name)
        {
            try
            {
                using var document = JsonDocument.Parse(body);
                return document.RootElement.ValueKind == JsonValueKind.Object ? Text(document.RootElement, name) : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        private static string? Text(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(value.GetString())
                ? value.GetString()!.Trim()
                : null;

        private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];
    }

    /// <summary>
    /// LinkedIn's webhook validation: <c>GET /api/webhooks/linkedin/{endpointId}?challengeCode=…</c> answers
    /// <c>{ challengeCode, challengeResponse: hex HMAC-SHA256(client secret, challengeCode) }</c>, for an active
    /// <c>linkedin</c> endpoint, only when the client secret is configured (else 404, as for an unknown endpoint).
    /// </summary>
    public static class LinkedInChallenge
    {
        public const int MaxChallengeLength = 200;

        public static void MapLinkedInChallenge(this WebApplication app)
        {
            app.MapGet($"/api/webhooks/{WebhookProviders.LinkedIn}/{{endpointId:guid}}", AnswerAsync)
                .AllowAnonymous()
                .RequireRateLimiting(WebhookReceiver.RateLimitPolicy)
                .WithTags("Webhooks")
                .WithName("LinkedInWebhookChallenge")
                .WithDescription("Answers LinkedIn's webhook validation challenge for a linkedin endpoint.");
        }

        private static async System.Threading.Tasks.Task<IResult> AnswerAsync(Guid endpointId, string? challengeCode, AuthDbContext authDb,
            IOptionsMonitor<LinkedInOptions> options, CancellationToken ct)
        {
            var secret = options.CurrentValue.ClientSecret;
            var endpoint = string.IsNullOrEmpty(secret)
                ? null
                : await authDb.WebhookEndpoints.AsNoTracking().FirstOrDefaultAsync(e => e.Id == endpointId, ct);
            if (endpoint is null || endpoint.RevokedAt is not null
                || !string.Equals(endpoint.Provider, WebhookProviders.LinkedIn, StringComparison.OrdinalIgnoreCase))
            {
                return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: "No such webhook endpoint.");
            }
            if (string.IsNullOrWhiteSpace(challengeCode) || challengeCode.Length > MaxChallengeLength)
            {
                return Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "ChallengeRequired",
                    detail: $"challengeCode is required (at most {MaxChallengeLength} characters).");
            }
            return Results.Json(new { challengeCode, challengeResponse = LinkedInChannelProvider.Sign(secret!, Encoding.UTF8.GetBytes(challengeCode)) });
        }
    }
}
