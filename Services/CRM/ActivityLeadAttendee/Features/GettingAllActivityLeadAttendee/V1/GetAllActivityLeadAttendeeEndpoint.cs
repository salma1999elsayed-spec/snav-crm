using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ActivityLeadAttendee.Features.GettingAllActivityLeadAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllActivityLeadAttendee/v1")]
    [ApiController]
    public class GetAllActivityLeadAttendeeEndpoint : ServiceControllerBase
    {
        public GetAllActivityLeadAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllActivityLeadAttendee request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}