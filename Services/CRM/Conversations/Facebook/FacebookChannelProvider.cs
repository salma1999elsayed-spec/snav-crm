using CRM.Conversations.Meta;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.Facebook
{
    /// <summary>
    /// The "Facebook" section: the platform's Meta app for Facebook Messenger (one for every workspace).
    /// <see cref="AppSecret"/> signs Meta's deliveries (X-Hub-Signature-256), <see cref="VerifyToken"/> answers the
    /// callback verification; when either is not set, the WhatsApp section's (the same Meta app) is used. Secrets: user
    /// secrets or environment, never appsettings. Without both the callback answers 404.
    /// </summary>
    public sealed class FacebookOptions : IMetaGraphSettings
    {
        public const string SectionName = "Facebook";

        public string? AppSecret { get; set; }

        public string? VerifyToken { get; set; }

        public string GraphBaseUrl { get; set; } = "https://graph.facebook.com";

        public string ApiVersion { get; set; } = "v21.0";

        public int TimeoutSeconds { get; set; } = 15;

        public bool IsConfigured => !string.IsNullOrEmpty(AppSecret) && !string.IsNullOrEmpty(VerifyToken);
    }

    /// <summary>
    /// Facebook Messenger: messages to a Facebook Page (<see cref="MetaMessengerProvider{TOptions}"/>). ExternalAccountId
    /// is the Page id and the credentials a Page access token; deliveries have <c>object=page</c> and come to
    /// <c>/api/webhooks/facebook</c>, routed by <c>entry.id</c> (the Page); the customer is their page-scoped id (PSID);
    /// a reply is a standard-window RESPONSE of at most 2000 characters.
    /// </summary>
    public sealed class FacebookChannelProvider : MetaMessengerProvider<FacebookOptions>
    {
        public const string HttpClientName = "FacebookGraph";
        public const string Callback = "/api/webhooks/facebook";
        public const int MaxTextLength = 2000;

        public FacebookChannelProvider(IHttpClientFactory http, IOptionsMonitor<FacebookOptions> options, IDataProtectionProvider protection,
            ILogger<FacebookChannelProvider> logger) : base(http, options, protection, logger)
        {
        }

        public static void Register(IServiceCollection services)
        {
            services.AddOptions<FacebookOptions>()
                .BindConfiguration(FacebookOptions.SectionName)
                .PostConfigure<IOptions<WhatsApp.WhatsAppOptions>>((o, meta) =>
                {
                    // The same Meta app may serve all three: its secrets once, in the WhatsApp section.
                    if (string.IsNullOrEmpty(o.AppSecret)) o.AppSecret = meta.Value.AppSecret;
                    if (string.IsNullOrEmpty(o.VerifyToken)) o.VerifyToken = meta.Value.VerifyToken;
                })
                .Validate(o => MetaGraph.ValidGraph(o.GraphBaseUrl, o.ApiVersion, o.TimeoutSeconds),
                    $"{FacebookOptions.SectionName}: GraphBaseUrl an absolute http(s) URL, ApiVersion like v21.0, TimeoutSeconds 1-120.")
                .ValidateOnStart();
            services.AddHttpClient(HttpClientName, (sp, client) =>
                client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<FacebookOptions>>().Value.TimeoutSeconds));
            services.AddSingleton<FacebookChannelProvider>();
            services.AddSingleton<IChannelProvider>(sp => sp.GetRequiredService<FacebookChannelProvider>());
        }

        /// <summary>A Page id or PSID (digits only: it goes into Graph API paths).</summary>
        public static bool IsPageId(string? value) => MetaMessenger.IsId(value);

        protected override string Product => "Facebook";
        protected override string ObjectName => "page";
        protected override string AccountIdName => "Page id";
        protected override string ScopedIdName => "page-scoped id";
        protected override string GraphClientName => HttpClientName;
        protected override string HealthFields => "id,name";
        public override int ReplyLimit => MaxTextLength;
        public override ChannelType ChannelType => ChannelType.Facebook;
        public override string WebhookProvider => WebhookProviders.Facebook;
        public override string CallbackPath => Callback;

        /// <summary>A reply to the customer's message, inside the standard messaging window.</summary>
        protected override object SendBody(string recipient, string text) =>
            new { recipient = new { id = recipient }, messaging_type = "RESPONSE", message = new { text } };
    }
}
