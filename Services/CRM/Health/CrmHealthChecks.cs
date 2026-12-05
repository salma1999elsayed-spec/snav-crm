using System.Text.Json;
using System.Threading.RateLimiting;
using CRM.Auth;
using CRM.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace CRM.Health
{
    /// <summary>
    /// Anonymous health endpoints for load balancers and orchestrators:
    /// <list type="bullet">
    /// <item><c>GET /health</c>: liveness. The process answers (no dependency is checked): always 200 while it runs.</item>
    /// <item><c>GET /health/ready</c>: readiness. The database answers, neither DbContext (auth, CRM) has migrations
    /// left to apply, and the data protection key ring can protect and unprotect a value. 200 when all are Healthy,
    /// else 503.</item>
    /// </list>
    /// The JSON names each check, its status, duration and a fixed description: never an exception message, a
    /// connection string or a key (failures are logged instead). Both are rate limited per client IP
    /// (<see cref="RequestsPerMinutePerIp"/>).
    /// </summary>
    public static class CrmHealthChecks
    {
        public const string LivePath = "/health";
        public const string ReadyPath = "/health/ready";
        public const string ReadyTag = "ready";
        public const string RateLimitPolicy = "health";
        public const int RequestsPerMinutePerIp = 120;

        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

        public static IServiceCollection AddCrmHealthChecks(this IServiceCollection services)
        {
            services.AddHealthChecks()
                .AddCheck<DatabaseHealthCheck>("database", tags: new[] { ReadyTag })
                .AddCheck<MigrationsHealthCheck>("migrations", tags: new[] { ReadyTag })
                .AddCheck<DataProtectionHealthCheck>("dataProtection", tags: new[] { ReadyTag });
            services.Configure<RateLimiterOptions>(options => options.AddPolicy(RateLimitPolicy, http =>
                RateLimitPartition.GetFixedWindowLimiter(
                    http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions { PermitLimit = RequestsPerMinutePerIp, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 })));
            return services;
        }

        public static void MapCrmHealthChecks(this WebApplication app)
        {
            app.MapHealthChecks(LivePath, new HealthCheckOptions { Predicate = _ => false, ResponseWriter = WriteAsync })
                .AllowAnonymous().RequireRateLimiting(RateLimitPolicy).WithTags("Health");
            app.MapHealthChecks(ReadyPath, new HealthCheckOptions { Predicate = c => c.Tags.Contains(ReadyTag), ResponseWriter = WriteAsync })
                .AllowAnonymous().RequireRateLimiting(RateLimitPolicy).WithTags("Health");
        }

        /// <summary><c>{ status, totalDurationMs, checks: [ { name, status, durationMs, description } ] }</c>; no exception text.</summary>
        private static System.Threading.Tasks.Task WriteAsync(HttpContext context, HealthReport report)
        {
            context.Response.ContentType = "application/json; charset=utf-8";
            context.Response.Headers.CacheControl = "no-store";
            var body = new
            {
                status = report.Status.ToString(),
                totalDurationMs = Math.Round(report.TotalDuration.TotalMilliseconds, 1),
                checks = report.Entries.Select(e => new
                {
                    name = e.Key,
                    status = e.Value.Status.ToString(),
                    durationMs = Math.Round(e.Value.Duration.TotalMilliseconds, 1),
                    // Our checks' descriptions are fixed text; a check that threw has its exception dropped here.
                    description = e.Value.Exception is null ? e.Value.Description : "The check failed; see the server log.",
                }),
            };
            return context.Response.WriteAsync(JsonSerializer.Serialize(body, Json));
        }
    }

    /// <summary>Both databases' connections open (auth and CRM: today the same database, maybe not later).</summary>
    public sealed class DatabaseHealthCheck : IHealthCheck
    {
        private readonly AuthDbContext _auth;
        private readonly ApplicationDbContext _crm;
        private readonly ILogger<DatabaseHealthCheck> _logger;

        public DatabaseHealthCheck(AuthDbContext auth, ApplicationDbContext crm, ILogger<DatabaseHealthCheck> logger)
        {
            _auth = auth;
            _crm = crm;
            _logger = logger;
        }

        public async System.Threading.Tasks.Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
        {
            try
            {
                if (!await _auth.Database.CanConnectAsync(ct) || !await _crm.Database.CanConnectAsync(ct))
                    return HealthCheckResult.Unhealthy("The database cannot be reached.");
                return HealthCheckResult.Healthy("The database answers.");
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Readiness: database check failed");
                return HealthCheckResult.Unhealthy("The database cannot be reached.");
            }
        }
    }

    /// <summary>No migration of either DbContext is left to apply (startup applies them; pending = this build and the database differ).</summary>
    public sealed class MigrationsHealthCheck : IHealthCheck
    {
        private readonly AuthDbContext _auth;
        private readonly ApplicationDbContext _crm;
        private readonly ILogger<MigrationsHealthCheck> _logger;

        public MigrationsHealthCheck(AuthDbContext auth, ApplicationDbContext crm, ILogger<MigrationsHealthCheck> logger)
        {
            _auth = auth;
            _crm = crm;
            _logger = logger;
        }

        public async System.Threading.Tasks.Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
        {
            try
            {
                var pending = (await _auth.Database.GetPendingMigrationsAsync(ct)).Count()
                              + (await _crm.Database.GetPendingMigrationsAsync(ct)).Count();
                return pending == 0
                    ? HealthCheckResult.Healthy("No pending migrations.")
                    : HealthCheckResult.Unhealthy($"{pending} migration(s) not applied yet.");
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Readiness: migrations check failed");
                return HealthCheckResult.Unhealthy("The migrations could not be read.");
            }
        }
    }

    /// <summary>The key ring (CRM.DataProtectionKeys) can protect and unprotect a value: stored secrets can be read.</summary>
    public sealed class DataProtectionHealthCheck : IHealthCheck
    {
        public const string Purpose = "MyCRM.Health.Probe.v1";

        private readonly IDataProtectionProvider _protection;
        private readonly ILogger<DataProtectionHealthCheck> _logger;

        public DataProtectionHealthCheck(IDataProtectionProvider protection, ILogger<DataProtectionHealthCheck> logger)
        {
            _protection = protection;
            _logger = logger;
        }

        public System.Threading.Tasks.Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
        {
            try
            {
                var protector = _protection.CreateProtector(Purpose);
                var probe = Guid.NewGuid().ToString("N");
                var ok = protector.Unprotect(protector.Protect(probe)) == probe;
                return System.Threading.Tasks.Task.FromResult(ok
                    ? HealthCheckResult.Healthy("The key ring protects and unprotects.")
                    : HealthCheckResult.Unhealthy("The key ring does not round-trip."));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Readiness: data protection check failed");
                return System.Threading.Tasks.Task.FromResult(HealthCheckResult.Unhealthy("The key ring is not available."));
            }
        }
    }
}
