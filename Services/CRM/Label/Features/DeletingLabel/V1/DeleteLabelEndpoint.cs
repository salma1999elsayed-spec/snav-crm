using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Label.Features.DeletingLabel.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteLabel/v1")]
    [ApiController]
    public class DeleteLabelEndpoint : ServiceControllerBase
    {
        public DeleteLabelEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteLabel request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}