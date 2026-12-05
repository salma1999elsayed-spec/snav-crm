using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountClassification.Features.GettingAllAccountClassification.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllAccountClassification/v1")]
    [ApiController]
    public class GetAllAccountClassificationEndpoint : ServiceControllerBase
    {
        public GetAllAccountClassificationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        // The standard REST route the client calls (AccountClassifications/v1/all); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/AccountClassifications/v1/all")]
        public async Task<IResult> Get(string __tenant__, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(new GetAllAccountClassification(), cancellationToken);
            return Results.Json(result);
        }
    }
}