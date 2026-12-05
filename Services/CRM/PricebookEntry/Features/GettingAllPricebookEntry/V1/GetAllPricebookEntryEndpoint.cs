using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PricebookEntry.Features.GettingAllPricebookEntry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllPricebookEntry/v1")]
    [ApiController]
    public class GetAllPricebookEntryEndpoint : ServiceControllerBase
    {
        public GetAllPricebookEntryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetAllPricebookEntry request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}