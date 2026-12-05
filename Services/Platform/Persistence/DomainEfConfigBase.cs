using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace BuildingBlocks.Persistence.EfConfig;

/// <summary>
/// Shared mapping for <see cref="BuildingBlocks.Core.Model.Aggregate{TId}"/> columns. Derived configurations call
/// <c>base.Configure(entity)</c> first and then add their own mapping.
/// </summary>
/// <remarks>Matches the existing schema: key Id; TenantId required, max 250, indexed; CreatedBy required, max 250;
/// LastModifiedBy max 250. Table name stays the EF convention (the type name) unless the derived config sets one.</remarks>
public abstract class DomainEfConfigBase<TEntity> : IEntityTypeConfiguration<TEntity>
    where TEntity : class
{
    public virtual void Configure(EntityTypeBuilder<TEntity> entity)
    {
        entity.HasKey("Id");
        entity.Property<string>("TenantId").IsRequired().HasMaxLength(250);
        entity.HasIndex("TenantId");
        entity.Property<string>("CreatedBy").IsRequired().HasMaxLength(250);
        entity.Property<string?>("LastModifiedBy").HasMaxLength(250);
    }
}
