// CRM/KnowledgeArticle/Exceptions/KnowledgeArticleAlreadyExistsException.cs
namespace CRM.KnowledgeArticle.Exceptions
{
    public class KnowledgeArticleAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public KnowledgeArticleAlreadyExistsException() : base("KnowledgeArticle Id already exists!") { }
    }
}