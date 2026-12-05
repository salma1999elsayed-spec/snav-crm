using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountLifecycleStatus.Features.DeletingAccountLifecycleStatus.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteAccountLifecycleStatus/v1")]
    [ApiController]
    public class DeleteAccountLifecycleStatusEndpoint : ServiceControllerBase
    {
        public DeleteAccountLifecycleStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] DeleteAccountLifecycleStatus request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}