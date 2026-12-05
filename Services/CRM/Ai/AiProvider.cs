using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;

namespace CRM.Ai
{
    public enum AiProviderKind
    {
        None,
        OpenAI,
        AzureOpenAI,
    }

    /// <summary>
    /// The "Ai" section. Off by default (<see cref="Provider"/> None): the AI endpoints answer 503 AiNotConfigured and
    /// nothing is sent anywhere. <see cref="ApiKey"/> is a secret (environment or secret store, never appsettings).
    /// <list type="bullet">
    /// <item>OpenAI (or any OpenAI-compatible server): <see cref="Endpoint"/> is the API base including <c>/v1</c>
    /// (default https://api.openai.com/v1); requests go to <c>{Endpoint}/chat/completions</c> with a Bearer key and
    /// <see cref="Model"/>.</item>
    /// <item>AzureOpenAI: <see cref="Endpoint"/> is the resource (https://{name}.openai.azure.com), <see cref="Model"/>
    /// the deployment name; requests go to <c>{Endpoint}/openai/deployments/{Model}/chat/completions?api-version=</c>
    /// <see cref="ApiVersion"/> with an <c>api-key</c> header.</item>
    /// </list>
    /// A provider other than None without its key (or, for Azure, endpoint and deployment) runs as None, with a warning.
    /// </summary>
    public sealed class AiOptions
    {
        public const string SectionName = "Ai";
        public const string DefaultOpenAiEndpoint = "https://api.openai.com/v1";

        public string Provider { get; set; } = nameof(AiProviderKind.None);

        public string? ApiKey { get; set; }

        public string? Endpoint { get; set; }

        public string Model { get; set; } = "gpt-4o-mini";

        /// <summary>Azure OpenAI's api-version query value.</summary>
        public string ApiVersion { get; set; } = "2024-06-01";

        /// <summary>Most tokens one answer may use.</summary>
        public int MaxTokens { get; set; } = 600;

        /// <summary>The whole call, connect to last byte; longer is 504 AiTimeout.</summary>
        public int TimeoutSeconds { get; set; } = 20;

        /// <summary>AI requests per minute per user (in their workspace); more is 429.</summary>
        public int RequestsPerMinutePerUser { get; set; } = 30;

        public AiProviderKind Kind => Enum.TryParse<AiProviderKind>(Provider?.Trim(), ignoreCase: true, out var kind) ? kind : AiProviderKind.None;

        /// <summary>Why the configured provider cannot run (it then runs as None), or null.</summary>
        public string? Unusable() => Kind switch
        {
            AiProviderKind.None => "Ai:Provider is None.",
            _ when string.IsNullOrWhiteSpace(ApiKey) => $"Ai:ApiKey is not set for {Kind}.",
            _ when string.IsNullOrWhiteSpace(Model) => "Ai:Model is not set.",
            AiProviderKind.AzureOpenAI when !IsHttpUrl(Endpoint) => "Ai:Endpoint (the Azure OpenAI resource URL) is not set.",
            AiProviderKind.OpenAI when Endpoint is not null && Endpoint.Trim().Length > 0 && !IsHttpUrl(Endpoint) => "Ai:Endpoint is not an http(s) URL.",
            _ => null,
        };

        internal static bool IsHttpUrl(string? value) =>
            Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http";
    }

    /// <summary>What to ask: a system instruction and the user content; the answer must be one JSON object.</summary>
    public sealed record AiPrompt(string System, string User, int? MaxTokens = null);

    public enum AiFailure
    {
        None,
        NotConfigured,
        Timeout,
        Upstream,
        InvalidResponse,
    }

    /// <summary>The answer's JSON object, or why there is none (<see cref="Detail"/>: safe to show; no prompt, no key).</summary>
    public sealed record AiCompletion(JsonElement? Json, AiFailure Failure, string? Detail)
    {
        public static AiCompletion Of(JsonElement json) => new(json, AiFailure.None, null);

        public static AiCompletion Failed(AiFailure failure, string detail) => new(null, failure, detail);
    }

    /// <summary>
    /// A chat model that answers with one JSON object. Implementations never log prompts, answers or keys: only the
    /// provider, the HTTP status and how long it took.
    /// </summary>
    public interface IAiProvider
    {
        AiProviderKind Kind { get; }

        bool IsConfigured { get; }

        System.Threading.Tasks.Task<AiCompletion> CompleteJsonAsync(AiPrompt prompt, CancellationToken ct);
    }

    /// <summary>No provider configured: every request is <see cref="AiFailure.NotConfigured"/>; nothing leaves the app.</summary>
    public sealed class NullAiProvider : IAiProvider
    {
        public AiProviderKind Kind => AiProviderKind.None;

        public bool IsConfigured => false;

        public System.Threading.Tasks.Task<AiCompletion> CompleteJsonAsync(AiPrompt prompt, CancellationToken ct) =>
            System.Threading.Tasks.Task.FromResult(AiCompletion.Failed(AiFailure.NotConfigured, "AI assistance is not configured."));
    }

    public static class AiServiceCollectionExtensions
    {
        public const string RateLimitPolicy = "ai";

        public static IServiceCollection AddCrmAi(this IServiceCollection services)
        {
            services.AddOptions<AiOptions>()
                .BindConfiguration(AiOptions.SectionName)
                .Validate(o => Enum.TryParse<AiProviderKind>(o.Provider?.Trim(), ignoreCase: true, out _),
                    $"{AiOptions.SectionName}:Provider must be None, OpenAI or AzureOpenAI.")
                .Validate(o => o.TimeoutSeconds is >= 1 and <= 120 && o.MaxTokens is >= 16 and <= 4096 && o.RequestsPerMinutePerUser is >= 1 and <= 600
                               && Regex.IsMatch(o.ApiVersion ?? string.Empty, @"^[0-9A-Za-z.\-]{1,40}$"),
                    $"{AiOptions.SectionName}: TimeoutSeconds 1-120, MaxTokens 16-4096, RequestsPerMinutePerUser 1-600, ApiVersion like 2024-06-01.")
                .ValidateOnStart();
            services.AddHttpClient(OpenAiCompatibleProvider.HttpClientName, (sp, client) =>
                    client.Timeout = TimeSpan.FromSeconds(sp.GetRequiredService<IOptions<AiOptions>>().Value.TimeoutSeconds))
                .RedactLoggedHeaders(_ => true); // the key travels in a header: never in the HttpClient logs
            services.AddSingleton<IAiProvider>(sp =>
            {
                var options = sp.GetRequiredService<IOptions<AiOptions>>().Value;
                var logger = sp.GetRequiredService<ILoggerFactory>().CreateLogger("CRM.Ai");
                if (options.Unusable() is { } reason)
                {
                    if (options.Kind != AiProviderKind.None) logger.LogWarning("AI assistance is off: {Reason}", reason);
                    return new NullAiProvider();
                }
                logger.LogInformation("AI assistance: {Provider}, model {Model}", options.Kind, options.Model);
                return new OpenAiCompatibleProvider(sp.GetRequiredService<IHttpClientFactory>(), options,
                    sp.GetRequiredService<ILogger<OpenAiCompatibleProvider>>());
            });
            services.Configure<Microsoft.AspNetCore.RateLimiting.RateLimiterOptions>(o => o.AddPolicy(RateLimitPolicy, http =>
            {
                var caller = http.RequestServices.GetRequiredService<BuildingBlocks.Web.ICurrentTenantAndUserProvider>();
                var limit = http.RequestServices.GetRequiredService<IOptions<AiOptions>>().Value.RequestsPerMinutePerUser;
                return System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
                    $"{caller.GetCurrentTenantId()}|{caller.GetCurrentUserId()}",
                    _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions
                    {
                        PermitLimit = limit, Window = TimeSpan.FromMinutes(1), QueueLimit = 0,
                    });
            }));
            return services;
        }
    }
}
