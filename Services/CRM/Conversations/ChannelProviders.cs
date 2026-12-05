using System.Globalization;
using System.Text.Json;
using CRM.Webhooks;

namespace CRM.Conversations
{
    /// <summary>One message from a customer, as every provider's payload is turned into.</summary>
    /// <param name="ThreadId">The provider's thread (or the customer's id where the provider has no threads).</param>
    /// <param name="ExternalMessageId">The provider's message id: a message delivered again is stored once.</param>
    /// <param name="SentAt">When the customer sent it (UTC), when the provider says.</param>
    /// <param name="Subject">The thread's subject (e-mail), kept on a new conversation.</param>
    /// <param name="RelatedMessageIds">
    /// Provider ids of earlier messages it answers (e-mail In-Reply-To / References): when no conversation has
    /// <paramref name="ThreadId"/>, the conversation of any of them (or whose thread one of them is) continues.
    /// </param>
    /// <param name="CustomerEmail">
    /// The customer's e-mail when the channel's handle is not one (a LinkedIn Lead Gen form): kept on the conversation for
    /// auto-link and create-lead.
    /// </param>
    public sealed record InboundMessage(string ThreadId, string ExternalMessageId, string CustomerHandle, string? CustomerName,
        string Body, DateTime? SentAt, string? Subject = null, IReadOnlyList<string>? RelatedMessageIds = null, string? CustomerEmail = null);

    /// <summary>A parsed delivery: the provider's account it is for, and its messages (none for status-only events).</summary>
    public sealed record InboundBatch(string AccountId, IReadOnlyList<InboundMessage> Messages);

    /// <summary>
    /// Sending a message: the provider's message id, or why it failed and whether trying again may help (a refused
    /// recipient will not; a timeout may).
    /// </summary>
    public sealed record ChannelSendResult(bool Sent, string? ExternalMessageId, string? Error, bool Retryable = true);

    /// <summary>A channel's health: <see cref="ChannelAccountStatus"/> and, when not connected, why.</summary>
    public sealed record ChannelHealth(ChannelAccountStatus Status, string? Error);

    /// <summary>A payload a provider cannot read: the delivery is rejected (a retry would read it the same way).</summary>
    public sealed class ChannelPayloadException : Exception
    {
        public ChannelPayloadException(string message) : base(message) { }
    }

    /// <summary>
    /// One kind of channel (WhatsApp, e-mail, …): how its webhooks are verified and read, how a message is sent and how
    /// its health is checked. Providers are stateless singletons; credentials come with the ChannelAccount.
    /// </summary>
    public interface IChannelProvider
    {
        ChannelType ChannelType { get; }

        /// <summary>The provider name in webhook URLs (<c>/api/webhooks/{provider}/{endpointId}</c>).</summary>
        string WebhookProvider { get; }

        /// <summary>Checks a delivery's signature (before anything else is read) and returns its body and dedupe key.</summary>
        System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext request, CancellationToken ct);

        /// <summary>The account and messages of a verified payload; <see cref="ChannelPayloadException"/> when it cannot be read.</summary>
        InboundBatch ParseInbound(string payload);

        System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation, ConversationMessage message,
            CancellationToken ct);

        System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct);
    }

    /// <summary>One routed account's part of an app-level delivery: its provider account id, and the part's own payload.</summary>
    /// <param name="HasMessages">False for a part with only status events (not recorded yet).</param>
    public sealed record RoutedPayload(string AccountId, string Payload, bool HasMessages);

    /// <summary>
    /// A provider whose deliveries come to one app-level URL for every workspace (WhatsApp: the Meta app's callback),
    /// not to a workspace's webhook endpoint. Each delivery is split by provider account id and routed to the one
    /// <see cref="ChannelAccountStatus.Connected"/> channel account with that ExternalAccountId (any workspace: the
    /// tenant comes from that row, never from the payload). Its WebhookDelivery rows have the channel account's id as
    /// their EndpointId.
    /// </summary>
    public interface IRoutedChannelProvider : IChannelProvider
    {
        /// <summary>The app-level callback path (e.g. <c>/api/webhooks/whatsapp</c>).</summary>
        string CallbackPath { get; }

        /// <summary>The verified payload split by provider account id; <see cref="ChannelPayloadException"/> when it cannot be read.</summary>
        IReadOnlyList<RoutedPayload> Route(string payload);
    }

    /// <summary>The channel providers, by channel type and by webhook provider name.</summary>
    public sealed class ChannelProviderRegistry
    {
        private readonly IReadOnlyList<IChannelProvider> _providers;

        public ChannelProviderRegistry(IEnumerable<IChannelProvider> providers) => _providers = providers.ToList();

        public IReadOnlyList<IChannelProvider> All => _providers;

        public IChannelProvider? For(ChannelType type) => _providers.FirstOrDefault(p => p.ChannelType == type);

        public IChannelProvider? ForWebhookProvider(string? provider) =>
            _providers.FirstOrDefault(p => string.Equals(p.WebhookProvider, provider, StringComparison.OrdinalIgnoreCase));

        public IReadOnlyList<string> WebhookProviders => _providers.Select(p => p.WebhookProvider).ToList();
    }

    /// <summary>
    /// The sandbox: test conversations with no outside service. Its webhooks use MyCRM's generic HMAC signature
    /// (<see cref="HmacWebhookVerification"/>), and its payload is:
    /// <code>
    /// { "accountId": "&lt;the ChannelAccount's ExternalAccountId&gt;",
    ///   "messages": [ { "id": "m-1", "threadId": "t-1", "from": { "handle": "+15550001111", "name": "Jane" },
    ///                   "text": "Hello", "timestamp": "2026-11-28T10:00:00Z" } ] }
    /// </code>
    /// "name" and "timestamp" are optional. Sending always succeeds (with a sandbox message id); health is Connected.
    /// </summary>
    public sealed class SandboxChannelProvider : IChannelProvider
    {
        public const int MaxIdLength = 200;
        public const int MaxHandleLength = 320;

        public ChannelType ChannelType => ChannelType.Sandbox;

        public string WebhookProvider => CRM.Webhooks.WebhookProviders.Sandbox;

        public System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext request, CancellationToken ct) =>
            HmacWebhookVerification.VerifyAsync(request, ct);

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
                var accountId = Text(root, "accountId", MaxIdLength, "accountId");
                if (!root.TryGetProperty("messages", out var list) || list.ValueKind != JsonValueKind.Array)
                {
                    throw new ChannelPayloadException("\"messages\" must be an array.");
                }

                var messages = new List<InboundMessage>();
                var index = 0;
                foreach (var item in list.EnumerateArray())
                {
                    var at = $"messages[{index++}]";
                    if (item.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException($"{at} must be an object.");
                    if (!item.TryGetProperty("from", out var from) || from.ValueKind != JsonValueKind.Object)
                    {
                        throw new ChannelPayloadException($"{at}.from must be an object.");
                    }
                    DateTime? sentAt = null;
                    if (item.TryGetProperty("timestamp", out var ts) && ts.ValueKind != JsonValueKind.Null)
                    {
                        if (ts.ValueKind != JsonValueKind.String || !DateTimeOffset.TryParse(ts.GetString(), CultureInfo.InvariantCulture,
                                DateTimeStyles.AssumeUniversal, out var parsed))
                        {
                            throw new ChannelPayloadException($"{at}.timestamp must be an ISO 8601 date and time.");
                        }
                        sentAt = parsed.UtcDateTime;
                    }
                    messages.Add(new InboundMessage(
                        ThreadId: Text(item, "threadId", MaxIdLength, $"{at}.threadId"),
                        ExternalMessageId: Text(item, "id", MaxIdLength, $"{at}.id"),
                        CustomerHandle: Text(from, "handle", MaxHandleLength, $"{at}.from.handle"),
                        CustomerName: OptionalText(from, "name", 200),
                        Body: Text(item, "text", int.MaxValue, $"{at}.text"),
                        SentAt: sentAt));
                }
                return new InboundBatch(accountId, messages);
            }
        }

        public System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation,
            ConversationMessage message, CancellationToken ct) =>
            System.Threading.Tasks.Task.FromResult(new ChannelSendResult(true, $"sandbox-out-{Guid.NewGuid():N}", null));

        public System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct) =>
            System.Threading.Tasks.Task.FromResult(new ChannelHealth(ChannelAccountStatus.Connected, null));

        private static string Text(JsonElement parent, string name, int max, string path)
        {
            if (!parent.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(value.GetString()))
            {
                throw new ChannelPayloadException($"{path} is required (text).");
            }
            var text = value.GetString()!.Trim();
            if (text.Length > max) throw new ChannelPayloadException($"{path} has at most {max} characters.");
            return text;
        }

        private static string? OptionalText(JsonElement parent, string name, int max) =>
            parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString())
                ? (value.GetString()!.Trim() is var text && text.Length > max ? text[..max] : text)
                : null;
    }

    public static class ConversationServiceCollectionExtensions
    {
        public static IServiceCollection AddCrmConversations(this IServiceCollection services)
        {
            services.AddSingleton<IChannelProvider, SandboxChannelProvider>();
            WhatsApp.WhatsAppChannelProvider.Register(services);
            Instagram.InstagramChannelProvider.Register(services);
            Facebook.FacebookChannelProvider.Register(services);
            Email.EmailChannelProvider.Register(services);
            LinkedIn.LinkedInChannelProvider.Register(services);
            services.AddSingleton<ChannelProviderRegistry>();
            services.AddScoped<ChannelDeliveryProcessor>();
            services.AddScoped<OutboundMessageDispatcher>();
            services.AddScoped<ConversationSlaSweep>();
            services.AddSingleton<LiveChannelActivity>();
            services.AddScoped<Email.EmailInboxPoller>();
            services.AddHttpClient(ChannelLiveSetupEndpoint.SelfTestClient, client => client.Timeout = TimeSpan.FromSeconds(15));
            return services;
        }
    }
}
