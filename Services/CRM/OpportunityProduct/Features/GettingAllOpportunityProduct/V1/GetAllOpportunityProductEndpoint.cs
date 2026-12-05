using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityProduct.Features.GettingAllOpportunityProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOpportunityProduct/v1")]
    [ApiController]
    public class GetAllOpportunityProductEndpoint : ServiceControllerBase
    {
        public GetAllOpportunityProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetAllOpportunityProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}