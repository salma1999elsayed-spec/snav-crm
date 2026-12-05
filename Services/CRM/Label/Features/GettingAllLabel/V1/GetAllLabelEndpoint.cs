using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Label.Features.GettingAllLabel.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllLabel/v1")]
    [ApiController]
    public class GetAllLabelEndpoint : ServiceControllerBase
    {
        public GetAllLabelEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllLabel request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}