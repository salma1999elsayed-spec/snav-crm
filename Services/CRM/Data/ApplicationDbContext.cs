using BuildingBlocks.EFCore;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;


namespace CRM.Data
{
    using CRM.Models;

    public class ApplicationDbContext : BuildingBlocks.EFCore.AppDbContextBase,
        Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.IDataProtectionKeyContext
    {
        // Also where EF keeps this service's migration history: CRM.__EFMigrationsHistory.
        public override string DefaultSchemaBuilder => "CRM";
        public DbSet<Lead> Leads { get; set; }

        /// <summary>
        /// The data protection key ring (CRM.DataProtectionKeys, see CrmDataProtection): platform rows, not a tenant's
        /// (not an aggregate, so no tenant filter, stamping or audit).
        /// </summary>
        public DbSet<Microsoft.AspNetCore.DataProtection.EntityFrameworkCore.DataProtectionKey> DataProtectionKeys { get; set; } = null!;

        private readonly ICurrentTenantAndUserProvider _currentUser;
        private readonly CRM.Audit.IAuditContext? _audit;
        private readonly CRM.ExecutiveSummary.IExecutiveSummaryCache? _summaryCache;

        // auditContext and summaryCache are optional so `dotnet ef` (design time) can still build the context; without
        // them changes are audited as the system, and there is no executive summary cache to invalidate.
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options, ServiceDbOptions<ApplicationDbContext> serviceDbOptions,
            ICurrentTenantAndUserProvider currentTenantAndUserProvider, CRM.Audit.IAuditContext? auditContext = null,
            CRM.ExecutiveSummary.IExecutiveSummaryCache? summaryCache = null) : base(options, serviceDbOptions, currentTenantAndUserProvider)
        {
            _currentUser = currentTenantAndUserProvider;
            _audit = auditContext;
            _summaryCache = summaryCache;
        }

        // A deleted Lead/Contact/Account/Opportunity takes its custom field values with it, and is unlinked from its
        // conversations (first, so the audit capture below sees both with the delete). A saved change to what the
        // executive summary reads makes the tenant's cached summaries stale.
        public override int SaveChanges(bool acceptAllChangesOnSuccess)
        {
            CRM.CustomFields.CustomFieldCleanup.RemoveValuesOfDeletedRecords(this);
            CRM.Conversations.ConversationLinkCleanup.ClearLinksToDeletedRecords(this);
            BeforeSave();
            var affectsSummary = AffectsSummary();
            var saved = base.SaveChanges(acceptAllChangesOnSuccess);
            if (affectsSummary) InvalidateSummary();
            return saved;
        }

        public override async System.Threading.Tasks.Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
        {
            await CRM.CustomFields.CustomFieldCleanup.RemoveValuesOfDeletedRecordsAsync(this, cancellationToken);
            await CRM.Conversations.ConversationLinkCleanup.ClearLinksToDeletedRecordsAsync(this, cancellationToken);
            BeforeSave();
            var affectsSummary = AffectsSummary();
            var saved = await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
            if (affectsSummary) InvalidateSummary();
            return saved;
        }

        private bool AffectsSummary() => _summaryCache is not null && CRM.ExecutiveSummary.ExecutiveSummaryInvalidation.Affects(ChangeTracker);

        private void InvalidateSummary()
        {
            if (_currentUser.GetCurrentTenantId() is { Length: > 0 } tenantId) _summaryCache!.Invalidate(tenantId);
        }

        // New owned records (Account, Contact, Lead, Opportunity) get an owner, and new opportunities without a state the
        // tenant's Open state. Then the audit log: audit rows are never changed, and every create, real change and delete
        // gets one, saved with it. All before the base stamps the tenant and audit columns.
        private void BeforeSave()
        {
            CRM.Shared.RecordOwnership.StampNewOwners(ChangeTracker, _currentUser.GetCurrentUserId());
            CRM.OpportunityState.ApprovalStates.StampOpenState(this);
            CRM.Audit.AuditCapture.GuardAppendOnly(ChangeTracker);
            CRM.Audit.AuditCapture.Capture(this, () => _audit?.Current() ?? CRM.Audit.AuditActor.NoRequest);
        }

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);
            builder.ApplyConfigurationsFromAssembly(typeof(EventMapper).Assembly);

            builder.Entity<Lead>(entity =>
            {
                entity.ToTable("Lead", "CRM");
                entity.Property(e => e.Company).HasDefaultValue("");
                entity.Property(e => e.Title).HasDefaultValue("");
                entity.Property(e => e.FirstName).HasDefaultValue("");
                entity.Property(e => e.LastName).HasDefaultValue("");
                entity.Property(e => e.Website);
                entity.Property(e => e.Phone);
                entity.Property(e => e.Email);
                entity.Property(e => e.Street);
                entity.Property(e => e.City);
                entity.Property(e => e.StateProvince);
                entity.Property(e => e.ZipPostalCode);
                entity.Property(e => e.Industry);
                entity.Property(e => e.NumberOfEmployees);
                entity.Property(e => e.AnnualRevenue);
            });

            // Last, so every entity type above is covered: each query sees only the current tenant's rows.
            ApplyTenantQueryFilters(builder);
        }
    }
    // Same design-time factory the ERP services use (KitSys.BuildingBlocks.EntityFrameworkCore.Design).
    public class DesignTimeDbContextFactory
        : BuildingBlocks.EFCore.Design.AbstractDesignTimeDbContextFactory<ApplicationDbContext>, IDesignTimeDbContextFactory<ApplicationDbContext>;
}
