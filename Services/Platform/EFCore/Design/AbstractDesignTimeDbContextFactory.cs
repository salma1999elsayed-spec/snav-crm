using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.EFCore.Design;

/// <summary>
/// Lets <c>dotnet ef</c> create the context without starting the app. Reads <c>ServiceDbOptions:ConnectionString</c>
/// from appsettings.json, appsettings.{ASPNETCORE_ENVIRONMENT or Development}.json and environment variables in the
/// startup project's directory.
/// </summary>
public abstract class AbstractDesignTimeDbContextFactory<TContext> : IDesignTimeDbContextFactory<TContext>
    where TContext : DbContext
{
    public TContext CreateDbContext(string[] args)
    {
        var environment = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Development";
        var configuration = new ConfigurationBuilder()
            .SetBasePath(Directory.GetCurrentDirectory())
            .AddJsonFile("appsettings.json", optional: true)
            .AddJsonFile($"appsettings.{environment}.json", optional: true)
            .AddEnvironmentVariables()
            .Build();

        var dbOptions = new ServiceDbOptions<TContext>();
        configuration.GetSection(ServiceDbOptions.SectionName).Bind(dbOptions);
        if (string.IsNullOrWhiteSpace(dbOptions.ConnectionString))
        {
            throw new InvalidOperationException($"{ServiceDbOptions.SectionName}:ConnectionString is not set for {environment}.");
        }

        var options = new DbContextOptionsBuilder<TContext>().UseSqlServer(dbOptions.ConnectionString).Options;

        var services = new ServiceCollection()
            .AddSingleton(options)
            .AddSingleton<DbContextOptions>(options)
            .AddSingleton(dbOptions)
            .AddSingleton<ServiceDbOptions>(dbOptions)
            .AddSingleton<ICurrentTenantAndUserProvider, DesignTimeTenantAndUserProvider>()
            .BuildServiceProvider();

        return ActivatorUtilities.CreateInstance<TContext>(services);
    }

    private sealed class DesignTimeTenantAndUserProvider : ICurrentTenantAndUserProvider
    {
        public string? GetCurrentUserId() => null;

        public string? GetCurrentTenantId() => null;

        public string GetCurrentUserEmailOrGhost() => "system";

        public string? GetCurrentUserRoles() => null;
    }
}
