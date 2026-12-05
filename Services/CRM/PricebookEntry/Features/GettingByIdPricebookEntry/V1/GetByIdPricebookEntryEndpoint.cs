using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PricebookEntry.Features.GettingByIdPricebookEntry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdPricebookEntry/v1")]
    [ApiController]
    public class GetByIdPricebookEntryEndpoint : ServiceControllerBase
    {
        public GetByIdPricebookEntryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdPricebookEntry request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}