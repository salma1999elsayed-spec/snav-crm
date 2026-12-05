// CRM/Task/Features/GettingActivityTimeline/V1/GetActivityTimelineEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Task.Features.GettingActivityTimeline.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetActivityTimeline/v1")]
    [ApiController]
    public class GetActivityTimelineEndpoint : ServiceControllerBase
    {
        public GetActivityTimelineEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        // The standard REST route the client calls (Tasks/v1/GetActivityTimeline); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Tasks/v1/GetActivityTimeline")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetActivityTimeline request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}