using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ActivityLeadAttendee.Features.DeletingActivityLeadAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteActivityLeadAttendee/v1")]
    [ApiController]
    public class DeleteActivityLeadAttendeeEndpoint : ServiceControllerBase
    {
        public DeleteActivityLeadAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteActivityLeadAttendee request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}