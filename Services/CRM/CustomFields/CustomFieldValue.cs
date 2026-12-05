using System.Globalization;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.CustomFields
{
    /// <summary>
    /// One filled-in custom field of one record (CRM.CustomFieldValue). Exactly one of the typed columns holds the value,
    /// as the field's type says; a cleared field has no row. <see cref="Key"/> is the field's (fixed) key, copied so the
    /// audit log can name the field without a lookup. Changes are audited as an Update of the parent record
    /// (<c>cf.&lt;key&gt;</c>), and a record's values go when the record is deleted (<see cref="CustomFieldCleanup"/>).
    /// </summary>
    public record CustomFieldValue : Aggregate<Guid>
    {
        public const int TextMaxLength = 255;
        public const int LongTextMaxLength = 4000;

        public Guid DefinitionId { get; set; }

        public CustomFieldEntityType EntityType { get; set; }

        public Guid RecordId { get; set; }

        public string Key { get; set; } = string.Empty;

        public string? TextValue { get; set; }

        public decimal? NumberValue { get; set; }

        public DateOnly? DateValue { get; set; }

        public bool? BoolValue { get; set; }

        /// <summary>The value as text (dates yyyy-MM-dd, numbers without trailing zeros), for the audit log.</summary>
        public static string? Display(string? text, decimal? number, DateOnly? date, bool? flag) =>
            text ?? (number is { } n ? FormatNumber(n)
                : date is { } d ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                : flag is { } b ? (b ? "true" : "false")
                : null);

        public static string FormatNumber(decimal number) => number.ToString("0.####", CultureInfo.InvariantCulture);

        /// <summary>A number as JSON shows it: 12.5, not 12.5000.</summary>
        public static decimal Normalize(decimal number) => decimal.Parse(FormatNumber(number), CultureInfo.InvariantCulture);
    }

    public sealed class EfConfigCustomFieldValue : DomainEfConfigBase<CustomFieldValue>
    {
        public override void Configure(EntityTypeBuilder<CustomFieldValue> entity)
        {
            base.Configure(entity);
            entity.ToTable("CustomFieldValue");
            entity.Property(x => x.EntityType).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.Key).IsRequired().HasMaxLength(50);
            entity.Property(x => x.TextValue).HasMaxLength(CustomFieldValue.LongTextMaxLength);
            entity.Property(x => x.NumberValue).HasPrecision(18, 4);
            entity.Property(x => x.DateValue).HasColumnType("date");

            // A field with values cannot be deleted, only deactivated (the definitions endpoint checks first).
            entity.HasOne<CustomFieldDefinition>().WithMany().HasForeignKey(x => x.DefinitionId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(x => new { x.TenantId, x.DefinitionId, x.RecordId })
                .IsUnique()
                .HasDatabaseName("UX_CustomFieldValue_TenantId_DefinitionId_RecordId");
            entity.HasIndex(x => new { x.TenantId, x.EntityType, x.RecordId })
                .HasDatabaseName("IX_CustomFieldValue_TenantId_EntityType_RecordId");
        }
    }

    /// <summary>Whether a field has values: any row in CRM.CustomFieldValue (of this tenant).</summary>
    public sealed class CustomFieldUsage : ICustomFieldUsage
    {
        private readonly CRM.Data.ApplicationDbContext _db;

        public CustomFieldUsage(CRM.Data.ApplicationDbContext db) => _db = db;

        public System.Threading.Tasks.Task<bool> HasValuesAsync(Guid definitionId, CancellationToken cancellationToken) =>
            _db.Set<CustomFieldValue>().AnyAsync(v => v.DefinitionId == definitionId, cancellationToken);
    }

    /// <summary>
    /// A deleted Lead, Contact, Account or Opportunity takes its custom field values with it, in the same save (run by
    /// ApplicationDbContext before the audit capture, which then logs only the record's Delete). Bulk deletes
    /// (ExecuteDelete, raw SQL) skip this, as they skip the audit log.
    /// </summary>
    public static class CustomFieldCleanup
    {
        public static void RemoveValuesOfDeletedRecords(DbContext context)
        {
            foreach (var (type, ids) in DeletedRecords(context))
            {
                context.RemoveRange(context.Set<CustomFieldValue>().Where(v => v.EntityType == type && ids.Contains(v.RecordId)).ToList());
            }
        }

        public static async System.Threading.Tasks.Task RemoveValuesOfDeletedRecordsAsync(DbContext context, CancellationToken cancellationToken)
        {
            foreach (var (type, ids) in DeletedRecords(context))
            {
                context.RemoveRange(await context.Set<CustomFieldValue>()
                    .Where(v => v.EntityType == type && ids.Contains(v.RecordId)).ToListAsync(cancellationToken));
            }
        }

        /// <summary>The record type of a parent entity class, or null when it has no custom fields.</summary>
        public static CustomFieldEntityType? EntityTypeOf(Type clrType) => clrType switch
        {
            _ when clrType == typeof(CRM.Models.Lead) => CustomFieldEntityType.Lead,
            _ when clrType == typeof(CRM.Models.Contact) => CustomFieldEntityType.Contact,
            _ when clrType == typeof(CRM.Models.Account) => CustomFieldEntityType.Account,
            _ when clrType == typeof(CRM.Models.Opportunity) => CustomFieldEntityType.Opportunity,
            _ => null,
        };

        private static List<(CustomFieldEntityType Type, List<Guid> Ids)> DeletedRecords(DbContext context) =>
            context.ChangeTracker.Entries()
                .Where(e => e.State == EntityState.Deleted && e.Entity is Aggregate<Guid>)
                .Select(e => (Type: EntityTypeOf(e.Metadata.ClrType), Id: ((Aggregate<Guid>)e.Entity).Id))
                .Where(x => x.Type is not null)
                .GroupBy(x => x.Type!.Value)
                .Select(g => (g.Key, g.Select(x => x.Id).ToList()))
                .ToList();
    }
}
