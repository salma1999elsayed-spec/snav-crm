using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record KnowledgeArticle : Aggregate<Guid>
    {
        public string Title { get; set; }
        public string? Body { get; set; }
        public string? Category { get; set; }
        public Guid? CaseId { get; set; }
        public bool IsPublished { get; set; } = true;

        // A Knowledge article as a CRM keeps one: numbered, summarised, addressed by a URL name,
        // moving Draft -> Published -> Archived. IsPublished mirrors PublicationStatus.
        public string? ArticleNumber { get; set; }
        public string? UrlName { get; set; }
        public string? Summary { get; set; }
        public string PublicationStatus { get; set; } = KnowledgeArticleStatuses.Draft;
        public string? ValidationStatus { get; set; }
        public bool VisibleInternal { get; set; } = true;
        public bool VisibleCustomer { get; set; }
        public int ViewCount { get; set; }
        public string? Owner { get; set; }
        public DateTime? PublishedDate { get; set; }
        public DateTime? ArchivedDate { get; set; }
        public string? ArchivedBy { get; set; }

        public KnowledgeArticle(string title, string? body, string? category, Guid? caseId, bool isPublished)
        {
            Title = title;
            Body = body;
            Category = category;
            CaseId = caseId;
            IsPublished = isPublished;
        }

        [ForeignKey("CaseId")]
        public virtual CRM.Models.Case? Case { get; set; }
    }

    public static class KnowledgeArticleStatuses
    {
        public const string Draft = "Draft";
        public const string Published = "Published";
        public const string Archived = "Archived";
        public static readonly string[] All = { Draft, Published, Archived };
    }
}