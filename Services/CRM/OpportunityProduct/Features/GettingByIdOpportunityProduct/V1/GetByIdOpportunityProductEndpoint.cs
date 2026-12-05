using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityProduct.Features.GettingByIdOpportunityProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdOpportunityProduct/v1")]
    [ApiController]
    public class GetByIdOpportunityProductEndpoint : ServiceControllerBase
    {
        public GetByIdOpportunityProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdOpportunityProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}