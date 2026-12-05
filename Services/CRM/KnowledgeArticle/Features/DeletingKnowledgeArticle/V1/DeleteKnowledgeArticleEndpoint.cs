// CRM/KnowledgeArticle/Features/DeletingKnowledgeArticle/V1/DeleteKnowledgeArticleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.KnowledgeArticle.Features.DeletingKnowledgeArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteKnowledgeArticle/v1")]
    [ApiController]
    public class DeleteKnowledgeArticleEndpoint : ServiceControllerBase
    {
        public DeleteKnowledgeArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteKnowledgeArticle request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}