using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.Tenancy;

public static class TenancyExtensions
{
    /// <summary>
    /// Registers the Development tenant seed (<c>Tenants</c> section: an array of <c>{ Id, Name, Slug, Status, Plan }</c>),
    /// the ambient tenant scope and the request checks. The app registers its <see cref="ITenantRegistry"/> (the tenant
    /// table). Add <see cref="RequireTenantFilter"/> to MVC and <see cref="RequireTenantInterceptor"/> to gRPC to
    /// enforce the checks.
    /// </summary>
    public static IServiceCollection AddTenancy(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<TenantOptions>()
            .Configure(o => o.Tenants = configuration.GetSection(TenantOptions.SectionName).Get<List<TenantSeed>>() ?? new());
        services.AddSingleton<ITenantScope, AsyncLocalTenantScope>();
        services.AddScoped<RequireTenantFilter>();
        services.AddScoped<RequireTenantInterceptor>();
        return services;
    }
}
