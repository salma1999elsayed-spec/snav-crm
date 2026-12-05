using BuildingBlocks.Tenancy;
using CRM.Data;

namespace CRM.Audit
{
    /// <summary>Writes audit rows for events that are not record changes (sign-in, sign-out), in a given tenant.</summary>
    public interface IAuditWriter
    {
        /// <summary>
        /// Writes one row in <paramref name="tenantId"/>'s audit log now, in its own scope and save. Throws when it
        /// cannot be written (the caller's work then fails too: no unaudited sign-in).
        /// </summary>
        System.Threading.Tasks.Task WriteAsync(string tenantId, string action, AuditActor actor,
            IReadOnlyCollection<AuditChange>? changes = null, CancellationToken cancellationToken = default);
    }

    public sealed class AuditWriter : IAuditWriter
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly ITenantScope _tenantScope;

        public AuditWriter(IServiceScopeFactory scopes, ITenantScope tenantScope)
        {
            _scopes = scopes;
            _tenantScope = tenantScope;
        }

        public async System.Threading.Tasks.Task WriteAsync(string tenantId, string action, AuditActor actor,
            IReadOnlyCollection<AuditChange>? changes = null, CancellationToken cancellationToken = default)
        {
            using (_tenantScope.Begin(tenantId))
            await using (var scope = _scopes.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                db.Add(AuditCapture.NewRow(action, actor, null, null, changes, DateTime.UtcNow));
                await db.SaveChangesAsync(cancellationToken);
            }
        }
    }

    public static class AuditServiceCollectionExtensions
    {
        public static IServiceCollection AddCrmAudit(this IServiceCollection services)
        {
            services.AddOptions<AuditOptions>()
                .BindConfiguration(AuditOptions.SectionName)
                .Validate(o => o.ExportMaxRows > 0, $"{AuditOptions.SectionName}:ExportMaxRows must be positive.")
                .ValidateOnStart();
            services.AddSingleton<IAuditContext, HttpAuditContext>();
            services.AddSingleton<IAuditWriter, AuditWriter>();
            return services;
        }
    }
}
