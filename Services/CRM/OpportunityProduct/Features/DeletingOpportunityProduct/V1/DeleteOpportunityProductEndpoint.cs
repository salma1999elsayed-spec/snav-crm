using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityProduct.Features.DeletingOpportunityProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOpportunityProduct/v1")]
    [ApiController]
    public class DeleteOpportunityProductEndpoint : ServiceControllerBase
    {
        public DeleteOpportunityProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] DeleteOpportunityProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}