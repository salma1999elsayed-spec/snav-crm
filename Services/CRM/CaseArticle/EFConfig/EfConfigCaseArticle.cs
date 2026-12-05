// CRM/CaseArticle/EfConfig/EfConfigCaseArticle.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.CaseArticle.EfConfig
{
    using CRM.Models;
    public class EfConfigCaseArticle : DomainEfConfigBase<CRM.Models.CaseArticle>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.CaseArticle> entity)
        {
            base.Configure(entity);
            entity.HasIndex(x => new { x.CaseId, x.KnowledgeArticleId }).IsUnique();
            entity.Navigation(e => e.KnowledgeArticle).AutoInclude();
        }
    }
}