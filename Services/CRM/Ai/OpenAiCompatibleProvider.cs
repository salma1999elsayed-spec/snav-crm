using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace CRM.Ai
{
    /// <summary>
    /// Chat completions on OpenAI (or an OpenAI-compatible server) and Azure OpenAI, asking for a JSON object
    /// (<c>response_format: json_object</c>, temperature 0.2). The answer's <c>choices[0].message.content</c> must be
    /// one JSON object (a ```json fence around it is accepted). Failures: time-out → <see cref="AiFailure.Timeout"/>;
    /// unreachable or a non-2xx answer → <see cref="AiFailure.Upstream"/>; anything else unreadable →
    /// <see cref="AiFailure.InvalidResponse"/>. Logs carry the provider, status and duration only: never the prompt,
    /// the answer, the key or the provider's error text (which may quote the key).
    /// </summary>
    public sealed class OpenAiCompatibleProvider : IAiProvider
    {
        public const string HttpClientName = "AiProvider";

        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

        private readonly IHttpClientFactory _http;
        private readonly AiOptions _options;
        private readonly ILogger<OpenAiCompatibleProvider> _logger;

        public OpenAiCompatibleProvider(IHttpClientFactory http, AiOptions options, ILogger<OpenAiCompatibleProvider> logger)
        {
            _http = http;
            _options = options;
            _logger = logger;
        }

        public AiProviderKind Kind => _options.Kind;

        public bool IsConfigured => true;

        /// <summary>The chat completions URL for the configured provider.</summary>
        public string Url => Kind == AiProviderKind.AzureOpenAI
            ? $"{_options.Endpoint!.Trim().TrimEnd('/')}/openai/deployments/{Uri.EscapeDataString(_options.Model.Trim())}/chat/completions?api-version={Uri.EscapeDataString(_options.ApiVersion)}"
            : $"{(string.IsNullOrWhiteSpace(_options.Endpoint) ? AiOptions.DefaultOpenAiEndpoint : _options.Endpoint.Trim()).TrimEnd('/')}/chat/completions";

        public async System.Threading.Tasks.Task<AiCompletion> CompleteJsonAsync(AiPrompt prompt, CancellationToken ct)
        {
            var body = new Dictionary<string, object?>
            {
                ["messages"] = new object[]
                {
                    new { role = "system", content = prompt.System },
                    new { role = "user", content = prompt.User },
                },
                ["max_tokens"] = Math.Min(prompt.MaxTokens ?? _options.MaxTokens, _options.MaxTokens),
                ["temperature"] = 0.2,
                ["response_format"] = new { type = "json_object" },
            };
            if (Kind != AiProviderKind.AzureOpenAI) body["model"] = _options.Model.Trim(); // Azure: the deployment is in the URL

            using var request = new HttpRequestMessage(HttpMethod.Post, Url) { Content = JsonContent.Create(body, options: Json) };
            if (Kind == AiProviderKind.AzureOpenAI) request.Headers.Add("api-key", _options.ApiKey);
            else request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.ApiKey);

            var started = Stopwatch.GetTimestamp();
            HttpResponseMessage response;
            try
            {
                response = await _http.CreateClient(HttpClientName).SendAsync(request, ct);
            }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            {
                _logger.LogWarning("AI {Provider}: no answer within {Timeout}s", Kind, _options.TimeoutSeconds);
                return AiCompletion.Failed(AiFailure.Timeout, $"The AI provider did not answer within {_options.TimeoutSeconds} seconds.");
            }
            catch (HttpRequestException ex)
            {
                _logger.LogWarning("AI {Provider}: unreachable ({Error})", Kind, ex.HttpRequestError);
                return AiCompletion.Failed(AiFailure.Upstream, "The AI provider could not be reached.");
            }

            using (response)
            {
                var elapsed = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
                string text;
                try
                {
                    text = await response.Content.ReadAsStringAsync(ct);
                }
                catch (TaskCanceledException) when (!ct.IsCancellationRequested)
                {
                    return AiCompletion.Failed(AiFailure.Timeout, $"The AI provider did not answer within {_options.TimeoutSeconds} seconds.");
                }
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("AI {Provider}: HTTP {Status} after {Elapsed:0}ms", Kind, (int)response.StatusCode, elapsed);
                    return AiCompletion.Failed(AiFailure.Upstream, response.StatusCode switch
                    {
                        HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => $"The AI provider refused the credentials (HTTP {(int)response.StatusCode}).",
                        HttpStatusCode.TooManyRequests => "The AI provider is rate limiting requests (HTTP 429); try again shortly.",
                        _ => $"The AI provider answered HTTP {(int)response.StatusCode}.",
                    });
                }
                _logger.LogInformation("AI {Provider}: answered in {Elapsed:0}ms", Kind, elapsed);
                return ParseContent(text) is { } json
                    ? AiCompletion.Of(json)
                    : AiCompletion.Failed(AiFailure.InvalidResponse, "The AI provider's answer was not the JSON asked for.");
            }
        }

        /// <summary>The JSON object in <c>choices[0].message.content</c>, or null.</summary>
        public static JsonElement? ParseContent(string responseBody)
        {
            try
            {
                using var document = JsonDocument.Parse(responseBody);
                if (!document.RootElement.TryGetProperty("choices", out var choices) || choices.ValueKind != JsonValueKind.Array
                    || choices.GetArrayLength() == 0 || !choices[0].TryGetProperty("message", out var message)
                    || !message.TryGetProperty("content", out var content) || content.ValueKind != JsonValueKind.String)
                {
                    return null;
                }
                var raw = content.GetString()!.Trim();
                if (raw.StartsWith("```", StringComparison.Ordinal))
                {
                    raw = raw.Trim('`').Trim();
                    if (raw.StartsWith("json", StringComparison.OrdinalIgnoreCase)) raw = raw[4..].Trim();
                }
                using var answer = JsonDocument.Parse(raw);
                return answer.RootElement.ValueKind == JsonValueKind.Object ? answer.RootElement.Clone() : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }
    }
}
