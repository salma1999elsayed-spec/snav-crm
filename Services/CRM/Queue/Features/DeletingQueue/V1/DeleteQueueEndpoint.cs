using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Queue.Features.DeletingQueue.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteQueue/v1")]
    [ApiController]
    public class DeleteQueueEndpoint : ServiceControllerBase
    {
        public DeleteQueueEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteQueue request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}