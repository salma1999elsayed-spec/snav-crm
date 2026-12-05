// CRM/CaseArticle/Features/GettingAllCaseArticle/V1/GetAllCaseArticleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseArticle.Features.GettingAllCaseArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllCaseArticle/v1")]
    [ApiController]
    public class GetAllCaseArticleEndpoint : ServiceControllerBase
    {
        public GetAllCaseArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllCaseArticle request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}