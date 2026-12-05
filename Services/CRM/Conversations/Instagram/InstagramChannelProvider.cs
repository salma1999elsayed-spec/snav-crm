using CRM.Conversations.Meta;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.Instagram
{
    /// <summary>
    /// The "Instagram" section: the platform's Meta app for Instagram messaging (one for every workspace).
    /// <see cref="AppSecret"/> signs Meta's deliveries (X-Hub-Signature-256), <see cref="VerifyToken"/> answers the
    /// callback verification; when either is not set, the WhatsApp section's (the same Meta app) is used. Secrets: user
    /// secrets or environment, never appsettings. Without both the callback answers 404.
    /// </summary>
    public sealed class InstagramOptions : IMetaGraphSettings
    {
        public const string SectionName = "Instagram";

        public string? AppSecret { get; set; }

        public string? VerifyToken { get; set; }

        public string GraphBaseUrl { get; set; } = "https://graph.instagram.com";

        public string ApiVersion { get; set; } = "v21.0";

        public int TimeoutSeconds { get; set; } = 15;

        public bool IsConfigured => !string.IsNullOrEmpty(AppSecret) && !string.IsNullOrEmpty(VerifyToken);
    }

    /// <summary>
    /// Instagram direct messages through Meta's Instagram messaging API (<see cref="MetaMessengerProvider{TOptions}"/>).
    /// ExternalAccountId is the Instagram professional account id; deliveries have <c>object=instagram</c>; the
    /// customer is their Instagram-scoped id (IGSID); a reply has at most 1000 characters.
    /// </summary>
    public sealed class InstagramChannelProvider : MetaMessengerProvider<InstagramOptions>
    {
        public const string HttpClientName = "InstagramGraph";
        public const string Callback = "/api/webhooks/instagram";
        public const int MaxTextLength = 1000;
        public const string OutsideWindowError = MetaMessenger.OutsideWindowError;

        public static TimeSpan MessagingWindow => MetaMessenger.MessagingWindow;

        public InstagramChannelProvider(IHttpClientFactory http, IOptionsMonitor<InstagramOptions> options, IDataProtectionProvider protection,
            ILogger<InstagramChannelProvider> logger) : base(http, options, protection, logger)
        {
        }

        public static void Register(IServiceCollection services)
        {
            services.AddOptions<InstagramOptions>()
                .BindConfiguration(InstagramOptions.SectionName)
                .PostConfigure<IOptions<WhatsApp.WhatsAppOptions>>((o, meta) =>
                {
                    // The same Meta app may serve both: its secrets once, in the WhatsApp section.
                    if (string.IsNullOrEmpty(o.AppSecret)) o.AppSecret = meta.Value.AppSecret;
                    if (string.IsNullOrEmpty(o.VerifyToken)) o.VerifyToken = meta.Value.VerifyToken;
                })
                .Validate(o => MetaGraph.ValidGraph(o.GraphBaseUrl, o.ApiVersion, o.TimeoutSeconds),
                    $"{InstagramOptions.SectionName}: GraphBaseUrl an absolute http(s) URL, ApiVersion like v21.0, TimeoutSeconds 1-120.")
                .ValidateOnStart();
            services.AddHttpClient(HttpClientName, (sp, client) =>
                client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<InstagramOptions>>().Value.TimeoutSeconds));
            services.AddSingleton<InstagramChannelProvider>();
            services.AddSingleton<IChannelProvider>(sp => sp.GetRequiredService<InstagramChannelProvider>());
        }

        /// <summary>An Instagram account id or IGSID as the Graph API has them (digits only: it goes into request paths).</summary>
        public static bool IsAccountId(string? value) => MetaMessenger.IsId(value);

        /// <summary>Within 24 hours of the customer's last message (<paramref name="lastInboundAt"/>, UTC).</summary>
        public static bool WithinMessagingWindow(DateTime? lastInboundAt, DateTime now) => MetaMessenger.WithinMessagingWindow(lastInboundAt, now);

        protected override string Product => "Instagram";
        protected override string ObjectName => "instagram";
        protected override string AccountIdName => "account id";
        protected override string ScopedIdName => "Instagram-scoped id";
        protected override string GraphClientName => HttpClientName;
        protected override string HealthFields => "id,username";
        public override int ReplyLimit => MaxTextLength;
        public override ChannelType ChannelType => ChannelType.Instagram;
        public override string WebhookProvider => WebhookProviders.Instagram;
        public override string CallbackPath => Callback;
    }
}
