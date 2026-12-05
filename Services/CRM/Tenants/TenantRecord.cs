using BuildingBlocks.Tenancy;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Tenants
{
    /// <summary>
    /// A tenant (workspace): table platform.Tenant. Not an aggregate, so it has no TenantId and no tenant query filter:
    /// it is the list of tenants itself. Read through <see cref="ITenantRegistry"/>.
    /// </summary>
    public class TenantRecord
    {
        public Guid Id { get; set; }

        public string Name { get; set; } = string.Empty;

        /// <summary>Lower-case, dash-separated, unique. A later alias for the GUID in URLs.</summary>
        public string Slug { get; set; } = string.Empty;

        public TenantStatus Status { get; set; } = TenantStatus.PendingVerification;

        public string? Plan { get; set; }

        public DateTime CreatedAt { get; set; }

        public DateTime? UpdatedAt { get; set; }

        public TenantInfo ToInfo() => new(Id.ToString(), Name, Slug, Status, Plan);
    }

    public sealed class TenantRecordConfiguration : IEntityTypeConfiguration<TenantRecord>
    {
        public const string Schema = "platform";

        public void Configure(EntityTypeBuilder<TenantRecord> entity)
        {
            entity.ToTable("Tenant", Schema);
            entity.HasKey(t => t.Id);
            entity.Property(t => t.Id).ValueGeneratedNever();
            entity.Property(t => t.Name).IsRequired().HasMaxLength(200);
            entity.Property(t => t.Slug).IsRequired().HasMaxLength(63);
            entity.HasIndex(t => t.Slug).IsUnique();
            entity.Property(t => t.Status).HasConversion<string>().HasMaxLength(32).IsRequired();
            entity.HasIndex(t => t.Status);
            entity.Property(t => t.Plan).HasMaxLength(50);
        }
    }
}
