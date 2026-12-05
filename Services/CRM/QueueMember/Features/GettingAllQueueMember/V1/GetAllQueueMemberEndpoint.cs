using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QueueMember.Features.GettingAllQueueMember.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllQueueMember/v1")]
    [ApiController]
    public class GetAllQueueMemberEndpoint : ServiceControllerBase
    {
        public GetAllQueueMemberEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllQueueMember request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}