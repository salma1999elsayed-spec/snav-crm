// CRM/CaseArticle/CaseArticleResult.cs
namespace CRM.CaseArticle
{
    public record CaseArticleResult(Guid Id, Guid CaseId, Guid KnowledgeArticleId, ArticleRes? KnowledgeArticle);
    public record ArticleRes(string Title, string? Category);
}