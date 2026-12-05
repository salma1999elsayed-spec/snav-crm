using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountLifecycleStatus.Features.GettingAllAccountLifecycleStatus.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllAccountLifecycleStatus/v1")]
    [ApiController]
    public class GetAllAccountLifecycleStatusEndpoint : ServiceControllerBase
    {
        public GetAllAccountLifecycleStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        // The standard REST route the client calls (AccountLifecycleStatuses/v1/all); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/AccountLifecycleStatuses/v1/all")]
        public async Task<IResult> Get(string __tenant__, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(new GetAllAccountLifecycleStatus(), cancellationToken);
            return Results.Json(result);
        }
    }
}