using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountLifecycleStatus.Features.GettingByIdAccountLifecycleStatus.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdAccountLifecycleStatus/v1")]
    [ApiController]
    public class GetByIdAccountLifecycleStatusEndpoint : ServiceControllerBase
    {
        public GetByIdAccountLifecycleStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdAccountLifecycleStatus request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}