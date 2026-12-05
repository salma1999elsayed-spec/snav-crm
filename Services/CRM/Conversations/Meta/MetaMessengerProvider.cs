using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.Meta
{
    /// <summary>A Meta messaging product's settings: the app's webhook secrets and its Graph API.</summary>
    public interface IMetaGraphSettings : IMetaAppSettings
    {
        string GraphBaseUrl { get; }

        string ApiVersion { get; }

        int TimeoutSeconds { get; }
    }

    /// <summary>What Meta's Messenger-style products (Instagram, Facebook Messenger) share.</summary>
    public static class MetaMessenger
    {
        public const string OutsideWindowError = "OutsideMessagingWindow";
        public static readonly TimeSpan MessagingWindow = TimeSpan.FromHours(24);
        private static readonly Regex IdPattern = new(@"^\d{5,32}$", RegexOptions.CultureInvariant);

        /// <summary>An account, page or scoped user id as the Graph API has them (digits only: it goes into request paths).</summary>
        public static bool IsId(string? value) => value is not null && IdPattern.IsMatch(value);

        /// <summary>Within 24 hours of the customer's last message (<paramref name="lastInboundAt"/>, UTC).</summary>
        public static bool WithinMessagingWindow(DateTime? lastInboundAt, DateTime now) =>
            lastInboundAt is { } last && now - DateTime.SpecifyKind(last, DateTimeKind.Utc) < MessagingWindow;
    }

    /// <summary>
    /// A Meta product whose deliveries are Messenger-style (<c>{ object, entry: [ { id, messaging: [ … ] } ] }</c>) and
    /// whose replies go to <c>POST /{v}/{account id}/messages</c>: Instagram direct messages and Facebook Messenger.
    /// A channel account's ExternalAccountId is the receiving account (Instagram professional account, Facebook Page)
    /// and its credentials the access token (Bearer) for the Graph API.
    /// <list type="bullet">
    /// <item>Deliveries come to the app's callback (<see cref="MetaCallback"/>) and are routed by <c>entry.id</c>, the
    /// account that received them (<see cref="Route"/>);</item>
    /// <item>inbound messages: text; attachments as "[image]", "[video]", "[audio]", "[file]"… (after the text); a postback
    /// (button) as its title; the message id (<c>mid</c>) is the message's id, the sender's scoped id the customer's
    /// handle and thread. Echoes (our own messages), deleted messages, reactions and receipts are skipped;</item>
    /// <item>a reply is a text message, only within 24 hours of the customer's last message (the standard messaging
    /// window). Refusals a retry cannot change (the window, other 4xx, a bad token) are not retried; rate limits, 5xx
    /// and time-outs are;</item>
    /// <item>health is the account as the Graph API sees it with the token (<c>GET /{v}/{account id}</c>).</item>
    /// </list>
    /// </summary>
    public abstract class MetaMessengerProvider<TOptions> : IRoutedChannelProvider where TOptions : class, IMetaGraphSettings
    {
        public const int MaxIdLength = 200;

        /// <summary>Attachment types and how they read in the conversation.</summary>
        private static readonly Dictionary<string, string> Attachments = new(StringComparer.Ordinal)
        {
            ["image"] = "[image]", ["video"] = "[video]", ["audio"] = "[audio]", ["file"] = "[file]", ["share"] = "[shared post]",
            ["ig_reel"] = "[reel]", ["reel"] = "[reel]", ["story_mention"] = "[story mention]", ["animated_image"] = "[sticker]",
            ["sticker"] = "[sticker]", ["fallback"] = "[link]", ["template"] = "[template]", ["location"] = "[location]",
        };

        private readonly IHttpClientFactory _http;
        private readonly IOptionsMonitor<TOptions> _options;
        private readonly IDataProtectionProvider _protection;
        private readonly ILogger _logger;

        protected MetaMessengerProvider(IHttpClientFactory http, IOptionsMonitor<TOptions> options, IDataProtectionProvider protection, ILogger logger)
        {
            _http = http;
            _options = options;
            _protection = protection;
            _logger = logger;
        }

        /// <summary>The product's name in messages and logs ("Instagram", "Facebook").</summary>
        protected abstract string Product { get; }

        /// <summary>The delivery's <c>object</c> ("instagram", "page").</summary>
        protected abstract string ObjectName { get; }

        /// <summary>What the receiving account is called ("account id", "Page id").</summary>
        protected abstract string AccountIdName { get; }

        /// <summary>What the customer's id is called ("Instagram-scoped id", "page-scoped id").</summary>
        protected abstract string ScopedIdName { get; }

        protected abstract string GraphClientName { get; }

        /// <summary>The fields read by the health check ("id,username").</summary>
        protected abstract string HealthFields { get; }

        public abstract int ReplyLimit { get; }

        public abstract ChannelType ChannelType { get; }

        public abstract string WebhookProvider { get; }

        public abstract string CallbackPath { get; }

        /// <summary>The reply's request body.</summary>
        protected virtual object SendBody(string recipient, string text) =>
            new { recipient = new { id = recipient }, message = new { text } };

        // ---- webhooks ----

        public System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext context, CancellationToken ct) =>
            MetaSignature.VerifyAsync(context, Product, ct);

        /// <summary>
        /// Splits a delivery by <c>entry.id</c> (the receiving account). A part has messages when one of its events is a
        /// customer's message or postback (not an echo, a deletion, an edit or a receipt).
        /// </summary>
        public IReadOnlyList<RoutedPayload> Route(string payload)
        {
            using var document = Parse(payload);
            var parts = new Dictionary<string, List<JsonElement>>(StringComparer.Ordinal);
            var hasMessages = new HashSet<string>(StringComparer.Ordinal);
            foreach (var entry in document.RootElement.GetProperty("entry").EnumerateArray())
            {
                var accountId = EntryAccountId(entry);
                if (!parts.TryGetValue(accountId, out var entries)) parts[accountId] = entries = new();
                entries.Add(entry);
                if (Events(entry).Any(e => IsCustomerMessage(accountId, e))) hasMessages.Add(accountId);
            }
            return parts.Select(p => new RoutedPayload(p.Key, Write(p.Value), hasMessages.Contains(p.Key))).ToList();
        }

        public InboundBatch ParseInbound(string payload)
        {
            using var document = Parse(payload);
            string? accountId = null;
            var messages = new List<InboundMessage>();
            foreach (var entry in document.RootElement.GetProperty("entry").EnumerateArray())
            {
                var id = EntryAccountId(entry);
                if (accountId is not null && accountId != id) throw new ChannelPayloadException($"A delivery is for one {Product} {AccountIdName}.");
                accountId = id;
                var index = 0;
                foreach (var e in Events(entry))
                {
                    var at = $"messaging[{index++}]";
                    if (!IsCustomerMessage(id, e)) continue;
                    var sender = Text(Child(e, "sender"), "id");
                    if (!MetaMessenger.IsId(sender)) throw new ChannelPayloadException($"{at}.sender.id must be an {ScopedIdName} (digits).");
                    var (mid, body) = e.TryGetProperty("message", out var message) ? (Text(message, "mid"), MessageText(message)) : PostbackOf(e);
                    if (mid is null) throw new ChannelPayloadException($"{at}: the message id (mid) is required.");
                    if (mid.Length > MaxIdLength) throw new ChannelPayloadException($"{at}: a message id has at most {MaxIdLength} characters.");
                    messages.Add(new InboundMessage(sender!, mid, sender!, null, body, Timestamp(e)));
                }
            }
            return new InboundBatch(accountId ?? throw new ChannelPayloadException("\"entry\" is empty."), messages);
        }

        /// <summary>The customer's message or postback to the account: not our echo, a deletion, an edit, a reaction or a receipt.</summary>
        private static bool IsCustomerMessage(string accountId, JsonElement e)
        {
            if (Text(Child(e, "sender"), "id") == accountId) return false; // sent by the account itself
            if (e.TryGetProperty("message", out var message) && message.ValueKind == JsonValueKind.Object)
            {
                return !True(message, "is_echo") && !True(message, "is_deleted");
            }
            return e.TryGetProperty("postback", out var postback) && postback.ValueKind == JsonValueKind.Object;
        }

        /// <summary>The text, then each attachment as "[kind]"; "[unsupported message]" when Meta cannot show it.</summary>
        private static string MessageText(JsonElement message)
        {
            var lines = new List<string>();
            if (Text(message, "text") is { } text) lines.Add(text);
            if (message.TryGetProperty("attachments", out var attachments) && attachments.ValueKind == JsonValueKind.Array)
            {
                foreach (var attachment in attachments.EnumerateArray())
                {
                    var type = Text(attachment, "type") ?? "attachment";
                    lines.Add(Attachments.TryGetValue(type, out var label) ? label : $"[{(type.Length <= 40 ? type : type[..40])}]");
                }
            }
            if (lines.Count == 0 && message.TryGetProperty("sticker_id", out _)) lines.Add("[sticker]");
            if (lines.Count == 0 && True(message, "is_unsupported")) lines.Add("[unsupported message]");
            return lines.Count == 0 ? "[empty message]" : string.Join('\n', lines);
        }

        /// <summary>A postback (an ice breaker or button): its title, else its payload.</summary>
        private static (string? Mid, string Body) PostbackOf(JsonElement e)
        {
            var postback = Child(e, "postback");
            return (Text(postback, "mid"), Text(postback, "title") ?? Text(postback, "payload") ?? "[button]");
        }

        private static DateTime? Timestamp(JsonElement e) =>
            e.TryGetProperty("timestamp", out var ts) && ts.TryGetInt64(out var ms) && ms is > 0 and < 253402300800000
                ? DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime
                : null;

        // ---- sending ----

        public async System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation,
            ConversationMessage message, CancellationToken ct)
        {
            if (!MetaMessenger.IsId(account.ExternalAccountId))
                return Failed($"The {Product} channel has no valid {AccountIdName}.");
            if (Token(account) is not { } token)
                return Failed(account.Credentials is null
                    ? $"The {Product} channel has no access token."
                    : $"The {Product} channel's access token cannot be read; enter it again.");
            var recipient = conversation.CustomerHandle.Trim();
            if (!MetaMessenger.IsId(recipient))
                return Failed($"The customer's {ScopedIdName} is not valid.");
            if (!MetaMessenger.WithinMessagingWindow(conversation.LastInboundAt, DateTime.UtcNow))
                return Failed($"{MetaMessenger.OutsideWindowError}: more than 24 hours since the customer's last message; {Product} does not accept a reply now.");
            if (message.Body.Length > ReplyLimit)
                return Failed($"A {Product} message has at most {ReplyLimit} characters.");

            using var request = new HttpRequestMessage(HttpMethod.Post, GraphUrl(account.ExternalAccountId!, "messages"))
            {
                Content = JsonContent.Create(SendBody(recipient, message.Body)),
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var (status, body, failure) = await MetaGraph.SendAsync(_http.CreateClient(GraphClientName), request, Product, _logger, ct);
            if (failure is not null) return new ChannelSendResult(false, null, failure, Retryable: true);
            if ((int)status is >= 200 and < 300)
            {
                return new ChannelSendResult(true, MessageIdOf(body), null);
            }
            var error = MetaGraphError.Of(body);
            if (error is { Code: 10, Subcode: 2534022 } or { Code: 10, Subcode: 2018278 })
            {
                return Failed($"{MetaMessenger.OutsideWindowError}: {error.Describe(Product, status)}");
            }
            return new ChannelSendResult(false, null, error.Describe(Product, status), Retryable: error.IsRetryable(status));
        }

        public async System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct)
        {
            if (!MetaMessenger.IsId(account.ExternalAccountId))
                return new ChannelHealth(ChannelAccountStatus.Disconnected, $"Set the {Product} {AccountIdName} (digits) first.");
            if (Token(account) is not { } token)
                return new ChannelHealth(ChannelAccountStatus.Disconnected, account.Credentials is null
                    ? "Set the access token (credentials) first."
                    : "The saved access token cannot be read; enter it again.");

            using var request = new HttpRequestMessage(HttpMethod.Get, GraphUrl(account.ExternalAccountId!, null) + "?fields=" + HealthFields);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var (status, body, failure) = await MetaGraph.SendAsync(_http.CreateClient(GraphClientName), request, Product, _logger, ct);
            if (failure is not null) return new ChannelHealth(ChannelAccountStatus.Error, failure);
            return (int)status is >= 200 and < 300
                ? new ChannelHealth(ChannelAccountStatus.Connected, null)
                : new ChannelHealth(ChannelAccountStatus.Error, MetaGraphError.Of(body).Describe(Product, status));
        }

        private string GraphUrl(string accountId, string? edge)
        {
            var options = _options.CurrentValue;
            var url = $"{options.GraphBaseUrl.TrimEnd('/')}/{options.ApiVersion}/{accountId}";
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
                return Text(document.RootElement, "message_id");
            }
            catch (JsonException)
            {
                return null;
            }
        }

        // ---- payload reading ----

        private JsonDocument Parse(string payload)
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
            if (root.ValueKind != JsonValueKind.Object || Text(root, "object") != ObjectName)
            {
                document.Dispose();
                throw new ChannelPayloadException($"\"object\" must be \"{ObjectName}\".");
            }
            if (!root.TryGetProperty("entry", out var entry) || entry.ValueKind != JsonValueKind.Array
                || entry.EnumerateArray().Any(e => e.ValueKind != JsonValueKind.Object))
            {
                document.Dispose();
                throw new ChannelPayloadException("\"entry\" must be an array of objects.");
            }
            return document;
        }

        private string EntryAccountId(JsonElement entry) =>
            Text(entry, "id") is { } id && MetaMessenger.IsId(id) ? id : throw new ChannelPayloadException($"entry.id must be a {Product} {AccountIdName} (digits).");

        private static IEnumerable<JsonElement> Events(JsonElement entry) =>
            entry.TryGetProperty("messaging", out var messaging) && messaging.ValueKind == JsonValueKind.Array
                ? messaging.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object)
                : Enumerable.Empty<JsonElement>();

        private string Write(List<JsonElement> entries)
        {
            using var buffer = new MemoryStream();
            using (var writer = new Utf8JsonWriter(buffer))
            {
                writer.WriteStartObject();
                writer.WriteString("object", ObjectName);
                writer.WriteStartArray("entry");
                foreach (var entry in entries) entry.WriteTo(writer);
                writer.WriteEndArray();
                writer.WriteEndObject();
            }
            return Encoding.UTF8.GetString(buffer.ToArray());
        }

        private static JsonElement Child(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var child) ? child : default;

        private static bool True(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

        private static string? Text(JsonElement parent, string name) =>
            parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(value.GetString())
                ? value.GetString()!.Trim()
                : null;
    }
}
