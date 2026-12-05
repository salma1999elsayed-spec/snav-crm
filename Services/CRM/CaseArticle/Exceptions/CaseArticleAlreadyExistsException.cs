// CRM/CaseArticle/Exceptions/CaseArticleAlreadyExistsException.cs
namespace CRM.CaseArticle.Exceptions
{
    public class CaseArticleAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public CaseArticleAlreadyExistsException() : base("This Article is already linked to this Case!") { }
    }
}