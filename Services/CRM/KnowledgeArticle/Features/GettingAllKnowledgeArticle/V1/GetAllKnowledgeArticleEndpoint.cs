// CRM/KnowledgeArticle/Features/GettingAllKnowledgeArticle/V1/GetAllKnowledgeArticleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.KnowledgeArticle.Features.GettingAllKnowledgeArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllKnowledgeArticle/v1")]
    [ApiController]
    public class GetAllKnowledgeArticleEndpoint : ServiceControllerBase
    {
        public GetAllKnowledgeArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllKnowledgeArticle request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}