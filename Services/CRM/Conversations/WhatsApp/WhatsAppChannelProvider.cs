using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.WhatsApp
{
    /// <summary>
    /// The "WhatsApp" section: the platform's Meta app (one for every workspace). <see cref="AppSecret"/> signs Meta's
    /// deliveries (X-Hub-Signature-256) and <see cref="VerifyToken"/> answers the callback verification; both are
    /// secrets (user secrets or environment, never appsettings). Without them the callback answers 404.
    /// </summary>
    public sealed class WhatsAppOptions : Meta.IMetaGraphSettings
    {
        public const string SectionName = "WhatsApp";

        public string? AppSecret { get; set; }

        public string? VerifyToken { get; set; }

        public string GraphBaseUrl { get; set; } = "https://graph.facebook.com";

        public string ApiVersion { get; set; } = "v21.0";

        public int TimeoutSeconds { get; set; } = 15;

        public bool IsConfigured => !string.IsNullOrEmpty(AppSecret) && !string.IsNullOrEmpty(VerifyToken);
    }

    /// <summary>
    /// WhatsApp Business through Meta's Cloud API. A channel account's ExternalAccountId is the WhatsApp phone number
    /// id and its credentials the access token (Bearer) for the Graph API.
    /// <list type="bullet">
    /// <item>Deliveries come to the app's callback (<see cref="Meta.MetaCallback"/>), signed with the app secret, and are
    /// routed by <c>metadata.phone_number_id</c> (<see cref="Route"/>);</item>
    /// <item>inbound text, interactive replies, quick-reply buttons and media captions become messages (the wamid is the
    /// message id, the sender's wa_id the customer's handle and thread); media without a caption, locations and contact
    /// cards are kept as a placeholder ("[audio]"); reactions and system notices are skipped; status events are not
    /// recorded yet;</item>
    /// <item>a reply is a text message, only within 24 hours of the customer's last message (WhatsApp's customer service
    /// window; outside it only templates may be sent, which MyCRM does not send yet). Refusals that a retry cannot
    /// change (4xx, the window, a bad token) are not retried; rate limits, 5xx and time-outs are;</item>
    /// <item>health is the phone number as the Graph API sees it with the token.</item>
    /// </list>
    /// </summary>
    public sealed class WhatsAppChannelProvider : IRoutedChannelProvider
    {
        public const string HttpClientName = "WhatsAppGraph";
        public const string Callback = "/api/webhooks/whatsapp";
        public const int MaxTextLength = 4096;
        public const int MaxIdLength = 200;
        public const int MaxNameLength = 200;
        public static readonly TimeSpan ServiceWindow = TimeSpan.FromHours(24);
        public const string OutsideWindowError = "OutsideCustomerServiceWindow";
        private const string Product = "WhatsApp";

        private static readonly Regex PhoneNumberIdPattern = new(@"^\d{5,32}$", RegexOptions.CultureInvariant);
        private static readonly Regex WaIdPattern = new(@"^\d{6,20}$", RegexOptions.CultureInvariant);

        /// <summary>Message types that are not something the customer said (a reaction, a number change): skipped.</summary>
        private static readonly HashSet<string> SkippedTypes = new(StringComparer.Ordinal) { "reaction", "system", "request_welcome" };

        private readonly IHttpClientFactory _http;
        private readonly IOptionsMonitor<WhatsAppOptions> _options;
        private readonly IDataProtectionProvider _protection;
        private readonly ILogger<WhatsAppChannelProvider> _logger;

        public WhatsAppChannelProvider(IHttpClientFactory http, IOptionsMonitor<WhatsAppOptions> options, IDataProtectionProvider protection,
            ILogger<WhatsAppChannelProvider> logger)
        {
            _http = http;
            _options = options;
            _protection = protection;
            _logger = logger;
        }

        public static void Register(IServiceCollection services)
        {
            services.AddOptions<WhatsAppOptions>()
                .BindConfiguration(WhatsAppOptions.SectionName)
                .Validate(o => Meta.MetaGraph.ValidGraph(o.GraphBaseUrl, o.ApiVersion, o.TimeoutSeconds),
                    $"{WhatsAppOptions.SectionName}: GraphBaseUrl an absolute http(s) URL, ApiVersion like v21.0, TimeoutSeconds 1-120.")
                .ValidateOnStart();
            services.AddHttpClient(HttpClientName, (sp, client) =>
                client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<WhatsAppOptions>>().Value.TimeoutSeconds));
            services.AddSingleton<WhatsAppChannelProvider>();
            services.AddSingleton<IChannelProvider>(sp => sp.GetRequiredService<WhatsAppChannelProvider>());
        }

        public ChannelType ChannelType => ChannelType.WhatsApp;

        public string WebhookProvider => WebhookProviders.WhatsApp;

        public string CallbackPath => Callback;

        /// <summary>A phone number id as the Graph API has them (digits only: it goes into request paths).</summary>
        public static bool IsPhoneNumberId(string? value) => value is not null && PhoneNumberIdPattern.IsMatch(value);

        /// <summary>Within 24 hours of the customer's last message (<paramref name="lastInboundAt"/>, UTC).</summary>
        public static bool WithinServiceWindow(DateTime? lastInboundAt, DateTime now) =>
            lastInboundAt is { } last && now - DateTime.SpecifyKind(last, DateTimeKind.Utc) < ServiceWindow;

        // ---- webhooks ----

        /// <summary>Meta's X-Hub-Signature-256 with the app secret (<see cref="Meta.MetaSignature.VerifyAsync"/>).</summary>
        public System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext context, CancellationToken ct) =>
            Meta.MetaSignature.VerifyAsync(context, "WhatsApp", ct);

        /// <summary>
        /// Splits a delivery by phone number id: each part keeps the entries' "messages" changes for that number only.
        /// Changes without a phone number (account and template events) are not routed.
        /// </summary>
        public IReadOnlyList<RoutedPayload> Route(string payload)
        {
            using var document = Parse(payload);
            var parts = new Dictionary<string, List<(string? EntryId, List<JsonElement> Changes)>>(StringComparer.Ordinal);
            var hasMessages = new HashSet<string>(StringComparer.Ordinal);
            foreach (var (entryId, change, value) in MessageChanges(document.RootElement))
            {
                var phoneNumberId = PhoneNumberIdOf(value);
                if (!parts.TryGetValue(phoneNumberId, out var entries))
                {
                    parts[phoneNumberId] = entries = new();
                }
                if (entries.Count == 0 || entries[^1].EntryId != entryId)
                {
                    entries.Add((entryId, new List<JsonElement>()));
                }
                entries[^1].Changes.Add(change);
                if (value.TryGetProperty("messages", out var messages) && messages.ValueKind == JsonValueKind.Array && messages.GetArrayLength() > 0)
                {
                    hasMessages.Add(phoneNumberId);
                }
            }

            return parts.Select(p => new RoutedPayload(p.Key, Write(p.Value), hasMessages.Contains(p.Key))).ToList();
        }

        public InboundBatch ParseInbound(string payload)
        {
            using var document = Parse(payload);
            string? accountId = null;
            var messages = new List<InboundMessage>();
            foreach (var (_, _, value) in MessageChanges(document.RootElement))
            {
                var phoneNumberId = PhoneNumberIdOf(value);
                if (accountId is not null && accountId != phoneNumberId)
                {
                    throw new ChannelPayloadException("A delivery is for one phone number id.");
                }
                accountId = phoneNumberId;

                var names = new Dictionary<string, string>(StringComparer.Ordinal);
                if (value.TryGetProperty("contacts", out var contacts) && contacts.ValueKind == JsonValueKind.Array)
                {
                    foreach (var contact in contacts.EnumerateArray())
                    {
                        if (OptionalString(contact, "wa_id") is { } waId
                            && contact.TryGetProperty("profile", out var profile) && OptionalString(profile, "name") is { } name)
                        {
                            names[waId] = Clip(name, MaxNameLength);
                        }
                    }
                }
                if (!value.TryGetProperty("messages", out var list)) continue;
                if (list.ValueKind != JsonValueKind.Array) throw new ChannelPayloadException("value.messages must be an array.");
                var index = 0;
                foreach (var item in list.EnumerateArray())
                {
                    var at = $"messages[{index++}]";
                    if (item.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException($"{at} must be an object.");
                    var type = OptionalString(item, "type") ?? "unknown";
                    if (SkippedTypes.Contains(type)) continue;
                    var id = RequiredString(item, "id", $"{at}.id");
                    if (id.Length > MaxIdLength) throw new ChannelPayloadException($"{at}.id has at most {MaxIdLength} characters.");
                    var from = RequiredString(item, "from", $"{at}.from");
                    if (!WaIdPattern.IsMatch(from)) throw new ChannelPayloadException($"{at}.from must be a WhatsApp id (digits).");
                    messages.Add(new InboundMessage(
                        ThreadId: from,
                        ExternalMessageId: id,
                        CustomerHandle: from,
                        CustomerName: names.GetValueOrDefault(from),
                        Body: BodyOf(item, type),
                        SentAt: SentAtOf(item, at)));
                }
            }
            return accountId is null
                ? throw new ChannelPayloadException("No WhatsApp \"messages\" change with a phone number id.")
                : new InboundBatch(accountId, messages);
        }

        // ---- sending ----

        public async System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation,
            ConversationMessage message, CancellationToken ct)
        {
            if (!IsPhoneNumberId(account.ExternalAccountId))
                return Failed("The WhatsApp channel has no valid phone number id.");
            if (Token(account) is not { } token)
                return Failed(account.Credentials is null
                    ? "The WhatsApp channel has no access token."
                    : "The WhatsApp channel's access token cannot be read; enter it again.");
            var to = conversation.CustomerHandle.Trim();
            if (!WaIdPattern.IsMatch(to))
                return Failed("The customer's WhatsApp id is not valid.");
            if (!WithinServiceWindow(conversation.LastInboundAt, DateTime.UtcNow))
                return Failed($"{OutsideWindowError}: more than 24 hours since the customer's last message; WhatsApp only accepts an approved template now.");
            if (message.Body.Length > MaxTextLength)
                return Failed($"A WhatsApp text has at most {MaxTextLength} characters.");

            using var request = new HttpRequestMessage(HttpMethod.Post, GraphUrl(account.ExternalAccountId!, "messages"))
            {
                Content = JsonContent.Create(new
                {
                    messaging_product = "whatsapp",
                    recipient_type = "individual",
                    to,
                    type = "text",
                    text = new { preview_url = false, body = message.Body },
                }),
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var (status, body, failure) = await SendGraphAsync(request, ct);
            if (failure is not null) return new ChannelSendResult(false, null, failure, Retryable: true);
            if ((int)status is >= 200 and < 300)
            {
                return new ChannelSendResult(true, MessageIdOf(body), null);
            }
            var error = Meta.MetaGraphError.Of(body);
            if (error.Code == 131047)
            {
                return Failed($"{OutsideWindowError}: {error.Describe(Product, status)}");
            }
            return new ChannelSendResult(false, null, error.Describe(Product, status), Retryable: error.IsRetryable(status));
        }

        public async System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct)
        {
            if (!IsPhoneNumberId(account.ExternalAccountId))
                return new ChannelHealth(ChannelAccountStatus.Disconnected, "Set the WhatsApp phone number id (digits) first.");
            if (Token(account) is not { } token)
                return new ChannelHealth(ChannelAccountStatus.Disconnected, account.Credentials is null
                    ? "Set the access token (credentials) first."
                    : "The saved access token cannot be read; enter it again.");

            using var request = new HttpRequestMessage(HttpMethod.Get,
                GraphUrl(account.ExternalAccountId!, null) + "?fields=display_phone_number,verified_name,quality_rating");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var (status, body, failure) = await SendGraphAsync(request, ct);
            if (failure is not null) return new ChannelHealth(ChannelAccountStatus.Error, failure);
            if ((int)status is >= 200 and < 300)
            {
                return new ChannelHealth(ChannelAccountStatus.Connected, null);
            }
            return new ChannelHealth(ChannelAccountStatus.Error, Meta.MetaGraphError.Of(body).Describe(Product, status));
        }

        private System.Threading.Tasks.Task<(HttpStatusCode Status, string Body, string? Failure)> SendGraphAsync(HttpRequestMessage request,
            CancellationToken ct) => Meta.MetaGraph.SendAsync(_http.CreateClient(HttpClientName), request, Product, _logger, ct);

        private string GraphUrl(string phoneNumberId, string? edge)
        {
            var options = _options.CurrentValue;
            var url = $"{options.GraphBaseUrl.TrimEnd('/')}/{options.ApiVersion}/{phoneNumberId}";
            return edge is null ? url : $"{url}/{edge}";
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

        private static string? MessageIdOf(string body)
        {
            try
            {
                using var document = JsonDocument.Parse(body);
                return document.RootElement.TryGetProperty("messages", out var messages) && messages.ValueKind == JsonValueKind.Array
                       && messages.GetArrayLength() > 0 && OptionalString(messages[0], "id") is { } id
                    ? id
                    : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        // ---- payload reading ----

        private static JsonDocument Parse(string payload)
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
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object || OptionalString(root, "object") != "whatsapp_business_account")
            {
                document.Dispose();
                throw new ChannelPayloadException("\"object\" must be \"whatsapp_business_account\".");
            }
            if (!root.TryGetProperty("entry", out var entry) || entry.ValueKind != JsonValueKind.Array)
            {
                document.Dispose();
                throw new ChannelPayloadException("\"entry\" must be an array.");
            }
            return document;
        }

        /// <summary>The entries' "messages" changes that name a phone number: (entry id, change, change value).</summary>
        private static IEnumerable<(string? EntryId, JsonElement Change, JsonElement Value)> MessageChanges(JsonElement root)
        {
            foreach (var entry in root.GetProperty("entry").EnumerateArray())
            {
                if (entry.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException("Each entry must be an object.");
                if (!entry.TryGetProperty("changes", out var changes) || changes.ValueKind != JsonValueKind.Array) continue;
                var entryId = OptionalString(entry, "id");
                foreach (var change in changes.EnumerateArray())
                {
                    if (change.ValueKind != JsonValueKind.Object || OptionalString(change, "field") != "messages") continue;
                    if (!change.TryGetProperty("value", out var value) || value.ValueKind != JsonValueKind.Object
                        || !value.TryGetProperty("metadata", out var metadata) || metadata.ValueKind != JsonValueKind.Object)
                    {
                        continue;
                    }
                    yield return (entryId, change, value);
                }
            }
        }

        private static string PhoneNumberIdOf(JsonElement value)
        {
            var id = OptionalString(value.GetProperty("metadata"), "phone_number_id");
            return id is not null && IsPhoneNumberId(id)
                ? id
                : throw new ChannelPayloadException("value.metadata.phone_number_id must be a phone number id (digits).");
        }

        private static string Write(List<(string? EntryId, List<JsonElement> Changes)> entries)
        {
            using var buffer = new MemoryStream();
            using (var writer = new Utf8JsonWriter(buffer))
            {
                writer.WriteStartObject();
                writer.WriteString("object", "whatsapp_business_account");
                writer.WriteStartArray("entry");
                foreach (var (entryId, changes) in entries)
                {
                    writer.WriteStartObject();
                    if (entryId is not null) writer.WriteString("id", entryId);
                    writer.WriteStartArray("changes");
                    foreach (var change in changes) change.WriteTo(writer);
                    writer.WriteEndArray();
                    writer.WriteEndObject();
                }
                writer.WriteEndArray();
                writer.WriteEndObject();
            }
            return Encoding.UTF8.GetString(buffer.ToArray());
        }

        /// <summary>What the customer sent, as text: the text, the chosen reply, the caption, or "[type]".</summary>
        private static string BodyOf(JsonElement message, string type)
        {
            string? text = type switch
            {
                "text" => Nested(message, "text", "body"),
                "button" => Nested(message, "button", "text"),
                "interactive" => InteractiveReply(message),
                "image" or "video" or "document" => Nested(message, type, "caption"),
                _ => null,
            };
            if (!string.IsNullOrWhiteSpace(text)) return text.Trim();
            return type == "document" && Nested(message, "document", "filename") is { Length: > 0 } file
                ? $"[document: {Clip(file, MaxNameLength)}]"
                : $"[{Clip(type, 40)}]";
        }

        private static string? InteractiveReply(JsonElement message)
        {
            if (!message.TryGetProperty("interactive", out var interactive) || interactive.ValueKind != JsonValueKind.Object) return null;
            return OptionalString(interactive, "type") switch
            {
                "button_reply" => Nested(interactive, "button_reply", "title"),
                "list_reply" => Nested(interactive, "list_reply", "title") is { } title
                    ? (Nested(interactive, "list_reply", "description") is { Length: > 0 } description ? $"{title} — {description}" : title)
                    : null,
                _ => null,
            };
        }

        private static DateTime? SentAtOf(JsonElement message, string at)
        {
            if (!message.TryGetProperty("timestamp", out var ts) || ts.ValueKind == JsonValueKind.Null) return null;
            if (ts.ValueKind == JsonValueKind.String && long.TryParse(ts.GetString(), NumberStyles.None, CultureInfo.InvariantCulture, out var seconds)
                && seconds is > 0 and < 253402300800)
            {
                return DateTimeOffset.FromUnixTimeSeconds(seconds).UtcDateTime;
            }
            throw new ChannelPayloadException($"{at}.timestamp must be unix seconds.");
        }

        private static string? Nested(JsonElement parent, string child, string name) =>
            parent.TryGetProperty(child, out var inner) && inner.ValueKind == JsonValueKind.Object ? OptionalString(inner, name) : null;

        private static string RequiredString(JsonElement parent, string name, string path) =>
            OptionalString(parent, name) ?? throw new ChannelPayloadException($"{path} is required (text).");

        private static string? OptionalString(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(value.GetString())
                ? value.GetString()!.Trim()
                : null;

        private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];
    }
}
