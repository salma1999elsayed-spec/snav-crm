using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Queue.Features.GettingAllQueue.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllQueue/v1")]
    [ApiController]
    public class GetAllQueueEndpoint : ServiceControllerBase
    {
        public GetAllQueueEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllQueue request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}