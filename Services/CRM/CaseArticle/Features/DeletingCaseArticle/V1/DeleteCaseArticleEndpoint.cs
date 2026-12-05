// CRM/CaseArticle/Features/DeletingCaseArticle/V1/DeleteCaseArticleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseArticle.Features.DeletingCaseArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteCaseArticle/v1")]
    [ApiController]
    public class DeleteCaseArticleEndpoint : ServiceControllerBase
    {
        public DeleteCaseArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteCaseArticle request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}