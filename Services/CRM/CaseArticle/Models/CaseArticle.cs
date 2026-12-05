// CRM/CaseArticle/Models/CaseArticle.cs
using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record CaseArticle : Aggregate<Guid>
    {
        public Guid CaseId { get; set; }
        public Guid KnowledgeArticleId { get; set; }

        public CaseArticle(Guid caseId, Guid knowledgeArticleId)
        {
            CaseId = caseId;
            KnowledgeArticleId = knowledgeArticleId;
        }

        [ForeignKey("CaseId")]
        public virtual CRM.Models.Case? Case { get; set; }
        [ForeignKey("KnowledgeArticleId")]
        public virtual CRM.Models.KnowledgeArticle? KnowledgeArticle { get; set; }
    }
}