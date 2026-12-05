using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Note.EfConfig
{
    /// <summary>
    /// The record ids are indexed but not foreign keys: a note may sit on any of six record types,
    /// and SQL Server refuses that many cascade paths onto one table.
    /// </summary>
    public class EfConfigNote : DomainEfConfigBase<CRM.Models.Note>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Note> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Title).IsRequired().HasMaxLength(255);
            entity.Property(x => x.Body).HasMaxLength(32000);
            entity.HasIndex(x => x.LeadId);
            entity.HasIndex(x => x.ContactId);
            entity.HasIndex(x => x.AccountId);
            entity.HasIndex(x => x.OpportunityId);
            entity.HasIndex(x => x.CampaignId);
            entity.HasIndex(x => x.CaseId);
        }
    }
}
