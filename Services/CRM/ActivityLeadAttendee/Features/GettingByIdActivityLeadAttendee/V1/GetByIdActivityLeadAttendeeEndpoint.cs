using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ActivityLeadAttendee.Features.GettingByIdActivityLeadAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdActivityLeadAttendee/v1")]
    [ApiController]
    public class GetByIdActivityLeadAttendeeEndpoint : ServiceControllerBase
    {
        public GetByIdActivityLeadAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdActivityLeadAttendee request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}