using Microsoft.AspNetCore.HttpOverrides;

namespace CRM.Health
{
    /// <summary>
    /// The security headers every response carries (API, errors, Swagger, health): <c>X-Content-Type-Options: nosniff</c>,
    /// <c>X-Frame-Options: DENY</c>, <c>Referrer-Policy: no-referrer</c>. Set when the response starts, so error
    /// responses written by the exception handler (which clears headers) carry them too. HSTS belongs to the TLS
    /// terminator (deploy/nginx.conf).
    /// </summary>
    public static class SecurityHeaders
    {
        public static readonly IReadOnlyDictionary<string, string> Values = new Dictionary<string, string>
        {
            ["X-Content-Type-Options"] = "nosniff",
            ["X-Frame-Options"] = "DENY",
            ["Referrer-Policy"] = "no-referrer",
        };

        public static void UseCrmSecurityHeaders(this WebApplication app) =>
            app.Use((context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    foreach (var (name, value) in Values)
                    {
                        context.Response.Headers[name] = value;
                    }
                    return System.Threading.Tasks.Task.CompletedTask;
                });
                return next(context);
            });
    }

    /// <summary>
    /// The "ForwardedHeaders" section: behind a reverse proxy (deploy/nginx.conf) the client's IP and scheme come from
    /// <c>X-Forwarded-For</c> / <c>X-Forwarded-Proto</c>, so per-IP rate limits (sign-in, sign-up, health) count clients,
    /// not the proxy. Only proxies on loopback are trusted by default (nginx on the same host); list others in
    /// <see cref="KnownProxies"/> (IP addresses) or <see cref="KnownNetworks"/> (CIDR, e.g. 10.0.0.0/8).
    /// </summary>
    public sealed class CrmForwardedHeadersOptions
    {
        public const string SectionName = "ForwardedHeaders";

        public string[] KnownProxies { get; set; } = Array.Empty<string>();

        public string[] KnownNetworks { get; set; } = Array.Empty<string>();

        public static void Configure(IServiceCollection services, IConfiguration configuration)
        {
            var settings = configuration.GetSection(SectionName).Get<CrmForwardedHeadersOptions>() ?? new();
            services.Configure<ForwardedHeadersOptions>(options =>
            {
                options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
                options.ForwardLimit = 1;
                foreach (var proxy in settings.KnownProxies)
                {
                    options.KnownProxies.Add(System.Net.IPAddress.Parse(proxy.Trim()));
                }
                foreach (var network in settings.KnownNetworks)
                {
                    var parts = network.Trim().Split('/');
                    if (parts.Length != 2 || !int.TryParse(parts[1], out var prefix))
                        throw new InvalidOperationException($"{SectionName}:KnownNetworks entries are CIDR ranges (e.g. 10.0.0.0/8); '{network}' is not.");
                    options.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(System.Net.IPAddress.Parse(parts[0]), prefix));
                }
            });
        }
    }
}
