// CRM/KnowledgeArticle/KnowledgeArticleResult.cs
namespace CRM.KnowledgeArticle
{
    public record KnowledgeArticleResult(Guid Id, string Title, string? Body, string? Category, Guid? CaseId, bool IsPublished)
    {
        public string? ArticleNumber { get; init; }
        public string? UrlName { get; init; }
        public string? Summary { get; init; }
        public string? PublicationStatus { get; init; }
        public string? ValidationStatus { get; init; }
        public bool VisibleInternal { get; init; }
        public bool VisibleCustomer { get; init; }
        public int ViewCount { get; init; }
        public string? Owner { get; init; }
        public DateTime? PublishedDate { get; init; }
        public DateTime? ArchivedDate { get; init; }
        public string? ArchivedBy { get; init; }
        public DateTime? CreatedAt { get; init; }
        public DateTime? LastModified { get; init; }
        public string? LastModifiedBy { get; init; }

        public static KnowledgeArticleResult From(CRM.Models.KnowledgeArticle a) =>
            new(a.Id, a.Title, a.Body, a.Category, a.CaseId, a.IsPublished)
            {
                ArticleNumber = a.ArticleNumber,
                UrlName = a.UrlName,
                Summary = a.Summary,
                PublicationStatus = a.PublicationStatus,
                ValidationStatus = a.ValidationStatus,
                VisibleInternal = a.VisibleInternal,
                VisibleCustomer = a.VisibleCustomer,
                ViewCount = a.ViewCount,
                Owner = a.Owner,
                PublishedDate = a.PublishedDate,
                ArchivedDate = a.ArchivedDate,
                ArchivedBy = a.ArchivedBy,
                CreatedAt = a.CreatedAt,
                LastModified = a.LastModified,
                LastModifiedBy = a.LastModifiedBy,
            };
    }
}
