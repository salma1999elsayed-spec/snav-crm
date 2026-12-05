using BuildingBlocks.Tenancy;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace BuildingBlocks.EFCore;

/// <summary>Seeds reference data after migrations. Implementations must be safe to run on every start.</summary>
public interface IDataSeeder
{
    Task SeedAllAsync(CancellationToken cancellationToken = default);
}

public static class EfCoreExtensions
{
    /// <summary>
    /// Registers <typeparamref name="TContext"/> on SQL Server with the connection string from
    /// <c>ServiceDbOptions:ConnectionString</c>, and exposes it as <see cref="IDbContext"/>.
    /// </summary>
    public static IServiceCollection AddCustomDbContext<TContext>(this IServiceCollection services)
        where TContext : AppDbContextBase
    {
        services.AddOptions<ServiceDbOptions<TContext>>()
            .BindConfiguration(ServiceDbOptions.SectionName)
            .Validate(o => !string.IsNullOrWhiteSpace(o.ConnectionString), $"{ServiceDbOptions.SectionName}:ConnectionString is not set.")
            .ValidateOnStart();
        services.AddSingleton(sp => sp.GetRequiredService<IOptions<ServiceDbOptions<TContext>>>().Value);

        services.AddDbContext<TContext>((sp, options) =>
            options.UseSqlServer(sp.GetRequiredService<ServiceDbOptions<TContext>>().ConnectionString));
        services.AddScoped<IDbContext>(sp => sp.GetRequiredService<TContext>());
        return services;
    }

    /// <summary>
    /// Applies pending migrations to the (single) database, prepares the tenant table
    /// (<see cref="ITenantCatalogInitializer"/>s), then seeds only the tenants <see cref="IStartupSeedTenants"/> names
    /// (none when it is not registered). Tenants are otherwise seeded when they are created or activated, and by the
    /// "ensure reference data" job (<see cref="ITenantProvisioner"/>): startup does not loop over every tenant.
    /// </summary>
    public static async Task UseCustomMigrationsWithStartupSeeding<TContext>(this WebApplication app, CancellationToken cancellationToken = default)
        where TContext : DbContext
    {
        var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(EfCoreExtensions));

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TContext>();
            var pending = (await db.Database.GetPendingMigrationsAsync(cancellationToken)).ToList();
            if (pending.Count > 0)
            {
                logger.LogInformation("Applying {Count} migration(s) to {Context}: {Migrations}", pending.Count, typeof(TContext).Name, pending);
                await db.Database.MigrateAsync(cancellationToken);
            }

            foreach (var initializer in scope.ServiceProvider.GetServices<ITenantCatalogInitializer>())
            {
                await initializer.InitializeAsync(cancellationToken);
            }
        }

        var selector = app.Services.GetService<IStartupSeedTenants>();
        var tenants = selector is null ? Array.Empty<string>() : await selector.GetAsync(cancellationToken);
        if (tenants.Count == 0)
        {
            logger.LogInformation("Startup seeding: no tenants to seed");
        }
        var provisioner = app.Services.GetRequiredService<ITenantProvisioner>();
        foreach (var tenantId in tenants)
        {
            await provisioner.SeedAsync(tenantId, cancellationToken);
        }
    }

    /// <summary>The <see cref="ITenantProvisioner"/> over the registered <see cref="IDataSeeder"/>s.</summary>
    public static IServiceCollection AddTenantProvisioning(this IServiceCollection services)
    {
        services.AddSingleton<ITenantProvisioner, TenantProvisioner>();
        return services;
    }
}

/// <summary>
/// Runs every <see cref="IDataSeeder"/> for one tenant, in its own DI scope and <see cref="ITenantScope"/>, with audit
/// capture off (<see cref="AuditSuppression"/>): seeding is not a user's change.
/// </summary>
public sealed class TenantProvisioner : ITenantProvisioner
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ITenantScope _tenantScope;
    private readonly ILogger<TenantProvisioner> _logger;

    public TenantProvisioner(IServiceScopeFactory scopes, ITenantScope tenantScope, ILogger<TenantProvisioner> logger)
    {
        _scopes = scopes;
        _tenantScope = tenantScope;
        _logger = logger;
    }

    public async Task SeedAsync(string tenantId, CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(tenantId);
        using (_tenantScope.Begin(tenantId))
        using (AuditSuppression.Begin())
        await using (var scope = _scopes.CreateAsyncScope())
        {
            foreach (var seeder in scope.ServiceProvider.GetServices<IDataSeeder>())
            {
                _logger.LogInformation("Running seeder {Seeder} for tenant {TenantId}", seeder.GetType().Name, tenantId);
                await seeder.SeedAllAsync(cancellationToken);
            }
        }
    }
}
