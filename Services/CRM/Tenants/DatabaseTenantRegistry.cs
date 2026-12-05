using System.Text.RegularExpressions;
using BuildingBlocks.Tenancy;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace CRM.Tenants
{
    /// <summary>The "Tenancy" section.</summary>
    public sealed class TenancyOptions
    {
        public const string SectionName = "Tenancy";

        /// <summary>How long a tenant lookup is cached. A status change made elsewhere shows after at most this long.</summary>
        public int CacheSeconds { get; set; } = 30;
    }

    /// <summary>
    /// <see cref="ITenantRegistry"/> over platform.Tenant. A found tenant is cached in memory for
    /// <see cref="TenancyOptions.CacheSeconds"/>; changes made through <see cref="TenantDirectory"/> invalidate it at once.
    /// Unknown ids are not cached (so random ids cannot fill the cache, and a new tenant is found right away).
    /// </summary>
    public sealed class DatabaseTenantRegistry : ITenantRegistry
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly IMemoryCache _cache;
        private readonly TimeSpan _ttl;

        public DatabaseTenantRegistry(IServiceScopeFactory scopes, IMemoryCache cache, IOptions<TenancyOptions> options)
        {
            _scopes = scopes;
            _cache = cache;
            _ttl = TimeSpan.FromSeconds(options.Value.CacheSeconds);
        }

        public async ValueTask<TenantInfo?> FindAsync(string? tenantId, CancellationToken cancellationToken = default)
        {
            if (!Guid.TryParse(tenantId?.Trim(), out var id))
            {
                return null;
            }
            if (_cache.TryGetValue(Key(id), out TenantInfo? cached))
            {
                return cached;
            }

            await using var scope = _scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var record = await db.Set<TenantRecord>().AsNoTracking().FirstOrDefaultAsync(t => t.Id == id, cancellationToken);
            if (record is null)
            {
                return null;
            }

            var info = record.ToInfo();
            if (_ttl > TimeSpan.Zero)
            {
                _cache.Set(Key(id), info, _ttl);
            }
            return info;
        }

        public async Task<IReadOnlyList<TenantInfo>> GetActiveAsync(CancellationToken cancellationToken = default)
        {
            await using var scope = _scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var records = await db.Set<TenantRecord>().AsNoTracking()
                .Where(t => t.Status == TenantStatus.Active).OrderBy(t => t.CreatedAt).ToListAsync(cancellationToken);
            return records.Select(r => r.ToInfo()).ToList();
        }

        public void Invalidate(string tenantId)
        {
            if (Guid.TryParse(tenantId?.Trim(), out var id))
            {
                _cache.Remove(Key(id));
            }
        }

        private static string Key(Guid id) => $"tenant:{id:N}";
    }

    /// <summary>Changes to the tenant table; each change invalidates the registry's cache for that tenant.</summary>
    public sealed class TenantDirectory
    {
        private readonly ApplicationDbContext _db;
        private readonly ITenantRegistry _registry;

        public TenantDirectory(ApplicationDbContext db, ITenantRegistry registry)
        {
            _db = db;
            _registry = registry;
        }

        /// <summary>Sets a tenant's status (suspend, reactivate, verify). False when there is no such tenant.</summary>
        public async System.Threading.Tasks.Task<bool> SetStatusAsync(string tenantId, TenantStatus status, CancellationToken cancellationToken = default)
        {
            if (!Guid.TryParse(tenantId, out var id))
            {
                return false;
            }
            var changed = await _db.Set<TenantRecord>().Where(t => t.Id == id)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, status).SetProperty(t => t.UpdatedAt, DateTime.UtcNow), cancellationToken);
            _registry.Invalidate(tenantId);
            return changed > 0;
        }

        /// <summary>"Acme Trading Co." → "acme-trading-co".</summary>
        public static string ToSlug(string value)
        {
            var slug = Regex.Replace(value.Trim().ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
            return slug.Length > 63 ? slug[..63].TrimEnd('-') : slug;
        }
    }

    /// <summary>
    /// Development only: puts the "Tenants" configuration section into the tenant table. A configured tenant that is
    /// missing is added; one that exists is left as it is (its status may have been changed since). Outside
    /// Development the section is ignored: tenants come only from the table.
    /// </summary>
    public sealed class DevTenantSeeder : ITenantCatalogInitializer
    {
        private readonly ApplicationDbContext _db;
        private readonly IOptions<TenantOptions> _options;
        private readonly IHostEnvironment _environment;
        private readonly ILogger<DevTenantSeeder> _logger;

        public DevTenantSeeder(ApplicationDbContext db, IOptions<TenantOptions> options, IHostEnvironment environment, ILogger<DevTenantSeeder> logger)
        {
            _db = db;
            _options = options;
            _environment = environment;
            _logger = logger;
        }

        public async System.Threading.Tasks.Task InitializeAsync(CancellationToken cancellationToken = default)
        {
            var seeds = _options.Value.Tenants.Where(t => !string.IsNullOrWhiteSpace(t.Id)).ToList();
            if (!_environment.IsDevelopment())
            {
                if (seeds.Count > 0)
                {
                    _logger.LogWarning("Tenants: the '{Section}' section is a Development seed and is ignored in {Environment}",
                        TenantOptions.SectionName, _environment.EnvironmentName);
                }
                return;
            }

            var existing = await _db.Set<TenantRecord>().Select(t => t.Id).ToListAsync(cancellationToken);
            foreach (var seed in seeds)
            {
                if (!Guid.TryParse(seed.Id.Trim(), out var id))
                {
                    throw new InvalidOperationException($"{TenantOptions.SectionName}: '{seed.Id}' is not a GUID.");
                }
                if (existing.Contains(id))
                {
                    continue;
                }

                var name = string.IsNullOrWhiteSpace(seed.Name) ? id.ToString() : seed.Name.Trim();
                _db.Add(new TenantRecord
                {
                    Id = id,
                    Name = name,
                    Slug = TenantDirectory.ToSlug(string.IsNullOrWhiteSpace(seed.Slug) ? name : seed.Slug),
                    Status = seed.Status,
                    Plan = seed.Plan ?? "dev",
                    CreatedAt = DateTime.UtcNow,
                });
                existing.Add(id);
                _logger.LogInformation("Tenants: added dev tenant {TenantId} ({Name}, {Status})", id, name, seed.Status);
            }
            await _db.SaveChangesAsync(cancellationToken);
        }
    }
}

namespace CRM.Tenants
{
    /// <summary>
    /// The tenants seeded at startup: in Development, the "Tenants" seed tenants that are active (so local runs and
    /// tests always have their reference and dev data); elsewhere none. Tenants are otherwise seeded when they are
    /// created and activated (self-signup) and by <see cref="TenantReferenceDataJob"/>.
    /// </summary>
    public sealed class DevStartupSeedTenants : IStartupSeedTenants
    {
        private readonly IOptions<TenantOptions> _options;
        private readonly ITenantRegistry _registry;
        private readonly IHostEnvironment _environment;

        public DevStartupSeedTenants(IOptions<TenantOptions> options, ITenantRegistry registry, IHostEnvironment environment)
        {
            _options = options;
            _registry = registry;
            _environment = environment;
        }

        public async System.Threading.Tasks.Task<IReadOnlyList<string>> GetAsync(CancellationToken cancellationToken = default)
        {
            if (!_environment.IsDevelopment())
            {
                return Array.Empty<string>();
            }
            var ids = new List<string>();
            foreach (var seed in _options.Value.Tenants.Where(t => !string.IsNullOrWhiteSpace(t.Id)))
            {
                if ((await _registry.FindAsync(seed.Id, cancellationToken))?.IsActive == true)
                {
                    ids.Add(seed.Id.Trim());
                }
            }
            return ids;
        }
    }

    /// <summary>
    /// "Ensure reference data" (Hangfire, daily): runs the seeders for every active tenant, so reference data added in
    /// a new version reaches existing tenants. Idempotent; a failing tenant is logged and the others still run.
    /// </summary>
    public sealed class TenantReferenceDataJob
    {
        private readonly ITenantRegistry _registry;
        private readonly ITenantProvisioner _provisioner;
        private readonly ILogger<TenantReferenceDataJob> _logger;

        public TenantReferenceDataJob(ITenantRegistry registry, ITenantProvisioner provisioner, ILogger<TenantReferenceDataJob> logger)
        {
            _registry = registry;
            _provisioner = provisioner;
            _logger = logger;
        }

        /// <returns>How many tenants were seeded without error.</returns>
        public async System.Threading.Tasks.Task<int> EnsureAllAsync()
        {
            var done = 0;
            foreach (var tenant in await _registry.GetActiveAsync())
            {
                try
                {
                    await _provisioner.SeedAsync(tenant.Id);
                    done++;
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Ensure reference data: tenant {TenantId} failed", tenant.Id);
                }
            }
            return done;
        }
    }
}
