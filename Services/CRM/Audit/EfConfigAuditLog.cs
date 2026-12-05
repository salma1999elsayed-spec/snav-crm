using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Audit
{
    /// <summary>
    /// CRM.AuditLog. The migration adds <see cref="AppendOnlyTrigger"/> (INSTEAD OF UPDATE, DELETE: always an error);
    /// declaring it here keeps EF from using OUTPUT clauses that a triggered table refuses. A migration that alters the
    /// table must keep the trigger.
    /// </summary>
    public sealed class EfConfigAuditLog : DomainEfConfigBase<AuditLog>
    {
        public const string TableName = "AuditLog";
        public const string AppendOnlyTrigger = "TR_AuditLog_AppendOnly";

        public override void Configure(EntityTypeBuilder<AuditLog> entity)
        {
            base.Configure(entity);
            entity.ToTable(TableName, t => t.HasTrigger(AppendOnlyTrigger));

            entity.Property(x => x.Action).IsRequired().HasMaxLength(20);
            entity.Property(x => x.ActorType).IsRequired().HasMaxLength(20);
            entity.Property(x => x.ActorId).HasMaxLength(250);
            entity.Property(x => x.ActorEmail).HasMaxLength(256);
            entity.Property(x => x.ActorName).HasMaxLength(256);
            entity.Property(x => x.IpAddress).HasMaxLength(45);
            entity.Property(x => x.EntityName).HasMaxLength(100);
            entity.Property(x => x.EntityId).HasMaxLength(64);
            entity.Property(x => x.CorrelationId).HasMaxLength(128);

            // The tenant's log, newest first; and one record's history.
            entity.HasIndex(x => new { x.TenantId, x.CreatedAt })
                .IsDescending(false, true)
                .HasDatabaseName("IX_AuditLog_TenantId_CreatedAt");
            entity.HasIndex(x => new { x.TenantId, x.EntityName, x.EntityId })
                .HasDatabaseName("IX_AuditLog_TenantId_EntityName_EntityId");
        }
    }
}
