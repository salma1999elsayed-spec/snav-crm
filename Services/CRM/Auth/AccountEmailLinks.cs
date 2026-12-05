using Microsoft.Extensions.Options;

namespace CRM.Auth
{
    /// <summary>The "Frontend" section: where the web client is served, for links in account e-mails.</summary>
    public sealed class FrontendOptions
    {
        public const string SectionName = "Frontend";

        /// <summary>Used in Development when <see cref="BaseUrl"/> is not set (ClientApp's <c>npm start</c>).</summary>
        public const string DevelopmentDefault = "http://localhost:4236";

        /// <summary>Absolute http(s) URL of the client, e.g. https://app.example.com. Unset outside Development: no links.</summary>
        public string? BaseUrl { get; set; }

        internal static bool IsValid(string? value) =>
            value is null
            || (Uri.TryCreate(value, UriKind.Absolute, out var uri)
                && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
                && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment));
    }

    /// <summary>
    /// The client pages the account e-mails link to: <c>/auth/confirm-email</c>, <c>/auth/accept-invite</c> and
    /// <c>/auth/reset-password</c>, each with <c>?userId=…&amp;token=…</c> (escaped). The page posts them to the
    /// matching /api/auth endpoint. Null when no <see cref="FrontendOptions.BaseUrl"/> is configured.
    /// </summary>
    public sealed class AccountEmailLinks
    {
        private readonly string? _baseUrl;

        public AccountEmailLinks(IOptions<FrontendOptions> options) => _baseUrl = options.Value.BaseUrl?.TrimEnd('/');

        public string? ConfirmEmail(string userId, string token) => Build("auth/confirm-email", userId, token);

        public string? AcceptInvite(string userId, string token) => Build("auth/accept-invite", userId, token);

        public string? ResetPassword(string userId, string token) => Build("auth/reset-password", userId, token);

        private string? Build(string path, string userId, string token) => _baseUrl is null
            ? null
            : $"{_baseUrl}/{path}?userId={Uri.EscapeDataString(userId)}&token={Uri.EscapeDataString(token)}";

        /// <summary>The options and the link builder (called by AddCrmSignup).</summary>
        internal static void Register(IServiceCollection services, IConfiguration configuration)
        {
            services.AddOptions<FrontendOptions>()
                .Bind(configuration.GetSection(FrontendOptions.SectionName))
                .PostConfigure<IHostEnvironment>((o, environment) =>
                {
                    if (string.IsNullOrWhiteSpace(o.BaseUrl)) o.BaseUrl = environment.IsDevelopment() ? FrontendOptions.DevelopmentDefault : null;
                })
                .Validate(o => FrontendOptions.IsValid(o.BaseUrl),
                    $"{FrontendOptions.SectionName}:BaseUrl must be an absolute http(s) URL without a query or fragment.")
                .ValidateOnStart();
            services.AddSingleton<AccountEmailLinks>();
        }
    }
}
