namespace BuildingBlocks.Tenancy;

/// <summary>Where a tenant stands. Only <see cref="Active"/> tenants are served.</summary>
public enum TenantStatus
{
    PendingVerification,
    Active,
    Suspended,
}

/// <summary>A tenant as the registry knows it (immutable: instances are cached and shared).</summary>
public sealed record TenantInfo(string Id, string Name, string Slug, TenantStatus Status, string? Plan)
{
    public bool IsActive => Status == TenantStatus.Active;
}

/// <summary>One tenant of the "Tenants" configuration section: a Development seed of the tenant table, nothing more.</summary>
public sealed class TenantSeed
{
    public string Id { get; set; } = string.Empty;

    public string? Name { get; set; }

    /// <summary>Defaults to the name in lower case with dashes.</summary>
    public string? Slug { get; set; }

    public TenantStatus Status { get; set; } = TenantStatus.Active;

    public string? Plan { get; set; }
}

/// <summary>The "Tenants" configuration section (an array). Read only in Development, to seed the tenant table.</summary>
public sealed class TenantOptions
{
    public const string SectionName = "Tenants";

    public List<TenantSeed> Tenants { get; set; } = new();
}

/// <summary>
/// The tenants this service knows (the tenant table), with their status. Lookups may be cached for a short time;
/// whoever changes a tenant calls <see cref="Invalidate"/>.
/// </summary>
public interface ITenantRegistry
{
    /// <summary>The tenant with this id, whatever its status; null when there is none.</summary>
    ValueTask<TenantInfo?> FindAsync(string? tenantId, CancellationToken cancellationToken = default);

    /// <summary>Every active tenant, read fresh (startup seeding, background jobs).</summary>
    Task<IReadOnlyList<TenantInfo>> GetActiveAsync(CancellationToken cancellationToken = default);

    /// <summary>Forgets what is cached about this tenant, so the next lookup reads it again.</summary>
    void Invalidate(string tenantId);
}

/// <summary>
/// Prepares the tenant table after migrations and before tenants are seeded (e.g. the Development tenant seed).
/// Run by <c>UseCustomMigrationsWithStartupSeeding</c>.
/// </summary>
public interface ITenantCatalogInitializer
{
    Task InitializeAsync(CancellationToken cancellationToken = default);
}

/// <summary>Which tenants are seeded at startup (e.g. the Development seed tenants). Others are seeded on creation.</summary>
public interface IStartupSeedTenants
{
    Task<IReadOnlyList<string>> GetAsync(CancellationToken cancellationToken = default);
}

/// <summary>Seeds one tenant's reference data (idempotent): on creation, on activation, and by the upgrade job.</summary>
public interface ITenantProvisioner
{
    Task SeedAsync(string tenantId, CancellationToken cancellationToken = default);
}

/// <summary>
/// Sets the tenant for work that runs outside a request (startup seeding, background jobs). Dispose the returned
/// handle to restore the previous tenant. Flows across awaits.
/// </summary>
public interface ITenantScope
{
    string? AmbientTenantId { get; }

    IDisposable Begin(string tenantId);
}

public sealed class AsyncLocalTenantScope : ITenantScope
{
    private static readonly AsyncLocal<string?> Current = new();

    public string? AmbientTenantId => Current.Value;

    public IDisposable Begin(string tenantId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(tenantId);
        var previous = Current.Value;
        Current.Value = tenantId.Trim();
        return new Restore(previous);
    }

    private sealed class Restore : IDisposable
    {
        private readonly string? _previous;
        private bool _disposed;

        public Restore(string? previous) => _previous = previous;

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }

            Current.Value = _previous;
            _disposed = true;
        }
    }
}
