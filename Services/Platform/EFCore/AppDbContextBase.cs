using System.Reflection;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage;

namespace BuildingBlocks.EFCore;

/// <summary>What <see cref="EfTxBehavior{TRequest,TResponse}"/> and seeders need from a service's DbContext.</summary>
public interface IDbContext
{
    bool HasActiveTransaction { get; }

    Task BeginTransactionAsync(CancellationToken cancellationToken = default);

    Task CommitTransactionAsync(CancellationToken cancellationToken = default);

    Task RollbackTransactionAsync(CancellationToken cancellationToken = default);

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    /// <summary>Returns the domain events raised by tracked aggregates and clears them.</summary>
    IReadOnlyList<IDomainEvent> TakeDomainEvents();
}

/// <summary>Database settings, bound from the "ServiceDbOptions" configuration section.</summary>
public class ServiceDbOptions
{
    public const string SectionName = "ServiceDbOptions";

    public string ConnectionString { get; set; } = string.Empty;
}

/// <summary>Per-context settings, so each DbContext can be configured separately.</summary>
public class ServiceDbOptions<TContext> : ServiceDbOptions where TContext : DbContext
{
}

/// <summary>
/// Base DbContext: default schema (also used for the migrations history table), audit and tenant stamping on save,
/// and explicit transactions for <see cref="EfTxBehavior{TRequest,TResponse}"/>.
/// </summary>
public abstract class AppDbContextBase : DbContext, IDbContext
{
    private const string MigrationsHistoryTable = "__EFMigrationsHistory";
    private const string SystemUser = "0";

    private readonly ICurrentTenantAndUserProvider _currentTenantAndUserProvider;
    private IDbContextTransaction? _transaction;

    protected AppDbContextBase(
        DbContextOptions options,
        ServiceDbOptions serviceDbOptions,
        ICurrentTenantAndUserProvider currentTenantAndUserProvider)
        : base(options)
    {
        ServiceDbOptions = serviceDbOptions;
        _currentTenantAndUserProvider = currentTenantAndUserProvider;
    }

    /// <summary>Schema for this service's tables and its migrations history.</summary>
    public virtual string DefaultSchemaBuilder => "dbo";

    /// <summary>
    /// The tenant every query is limited to (see <see cref="ApplyTenantQueryFilters"/>). Read by EF per query, so it
    /// follows the current request or tenant scope. Null outside both, which matches no rows.
    /// </summary>
    public string? CurrentTenantId => _currentTenantAndUserProvider.GetCurrentTenantId();

    protected ServiceDbOptions ServiceDbOptions { get; }

    public bool HasActiveTransaction => _transaction is not null;

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        base.OnConfiguring(optionsBuilder);
        if (!optionsBuilder.IsConfigured)
        {
            optionsBuilder.UseSqlServer(ServiceDbOptions.ConnectionString);
        }

        optionsBuilder.UseSqlServer(sql => sql.MigrationsHistoryTable(MigrationsHistoryTable, DefaultSchemaBuilder));
    }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.HasDefaultSchema(DefaultSchemaBuilder);
    }

    /// <summary>
    /// Limits every aggregate to rows whose TenantId equals <see cref="CurrentTenantId"/>. Call it at the end of the
    /// derived OnModelCreating, after all entity types are configured. There are no shared rows: outside a request
    /// or tenant scope nothing matches.
    /// </summary>
    protected void ApplyTenantQueryFilters(ModelBuilder builder)
    {
        var method = typeof(AppDbContextBase).GetMethod(nameof(SetTenantFilter), BindingFlags.Instance | BindingFlags.NonPublic)!;
        foreach (var entityType in builder.Model.GetEntityTypes().ToList())
        {
            if (entityType.BaseType is null && !entityType.IsOwned() && typeof(IHasDomainEvents).IsAssignableFrom(entityType.ClrType))
            {
                method.MakeGenericMethod(entityType.ClrType).Invoke(this, new object[] { builder });
            }
        }
    }

    private void SetTenantFilter<TEntity>(ModelBuilder builder) where TEntity : class =>
        builder.Entity<TEntity>().HasQueryFilter(e => EF.Property<string>(e, nameof(Aggregate<Guid>.TenantId)) == CurrentTenantId);

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        StampAuditAndTenant();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        StampAuditAndTenant();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    public async Task BeginTransactionAsync(CancellationToken cancellationToken = default)
    {
        if (_transaction is not null)
        {
            return;
        }

        _transaction = await Database.BeginTransactionAsync(cancellationToken);
    }

    public async Task CommitTransactionAsync(CancellationToken cancellationToken = default)
    {
        if (_transaction is null)
        {
            return;
        }

        try
        {
            await _transaction.CommitAsync(cancellationToken);
        }
        finally
        {
            await _transaction.DisposeAsync();
            _transaction = null;
        }
    }

    public async Task RollbackTransactionAsync(CancellationToken cancellationToken = default)
    {
        if (_transaction is null)
        {
            return;
        }

        try
        {
            await _transaction.RollbackAsync(cancellationToken);
        }
        finally
        {
            await _transaction.DisposeAsync();
            _transaction = null;
        }
    }

    public IReadOnlyList<IDomainEvent> TakeDomainEvents()
    {
        var events = new List<IDomainEvent>();
        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.Entity is IHasDomainEvents aggregate)
            {
                events.AddRange(aggregate.GetDomainEvents());
                aggregate.ClearDomainEvents();
            }
        }

        return events;
    }

    /// <summary>
    /// Fills tenant and audit columns the handler left empty. Values a handler set itself are kept
    /// (many handlers set CreatedBy / LastModified* explicitly).
    /// </summary>
    private void StampAuditAndTenant()
    {
        var now = DateTime.UtcNow;
        string? userId = null;
        string? tenantId = null;
        var resolved = false;

        foreach (var entry in ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified) || !IsAggregate(entry))
            {
                continue;
            }

            if (!resolved)
            {
                userId = _currentTenantAndUserProvider.GetCurrentUserId();
                tenantId = _currentTenantAndUserProvider.GetCurrentTenantId();
                resolved = true;
            }

            if (entry.State == EntityState.Added)
            {
                StampTenant(entry, tenantId);
                SetIfEmpty(entry, nameof(Aggregate<Guid>.CreatedBy), userId ?? SystemUser);
                if (entry.Property(nameof(Aggregate<Guid>.CreatedAt)).CurrentValue is DateTime created && created == default)
                {
                    entry.Property(nameof(Aggregate<Guid>.CreatedAt)).CurrentValue = now;
                }
            }
            else
            {
                var lastModified = entry.Property(nameof(Aggregate<Guid>.LastModified));
                if (!lastModified.IsModified)
                {
                    lastModified.CurrentValue = now;
                }

                var lastModifiedBy = entry.Property(nameof(Aggregate<Guid>.LastModifiedBy));
                if (!lastModifiedBy.IsModified)
                {
                    lastModifiedBy.CurrentValue = userId ?? SystemUser;
                }
            }
        }
    }

    private static bool IsAggregate(EntityEntry entry) => entry.Entity is IHasDomainEvents;

    /// <summary>New rows always belong to the current tenant; there are no shared rows.</summary>
    private static void StampTenant(EntityEntry entry, string? currentTenantId)
    {
        var property = entry.Property(nameof(Aggregate<Guid>.TenantId));
        var given = property.CurrentValue as string;

        if (string.IsNullOrWhiteSpace(currentTenantId))
        {
            throw new InvalidOperationException(
                $"Cannot insert {entry.Metadata.ClrType.Name}: there is no current tenant (no request tenant and no tenant scope).");
        }

        if (!string.IsNullOrEmpty(given) && !string.Equals(given, currentTenantId, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"Cannot insert {entry.Metadata.ClrType.Name} for tenant '{given}' while working for tenant '{currentTenantId}'.");
        }

        property.CurrentValue = currentTenantId;
    }

    private static void SetIfEmpty(EntityEntry entry, string property, string value)
    {
        var p = entry.Property(property);
        if (string.IsNullOrEmpty(p.CurrentValue as string))
        {
            p.CurrentValue = value;
        }
    }
}
