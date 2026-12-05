using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QueueMember.Features.DeletingQueueMember.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteQueueMember/v1")]
    [ApiController]
    public class DeleteQueueMemberEndpoint : ServiceControllerBase
    {
        public DeleteQueueMemberEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteQueueMember request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}