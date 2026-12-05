// CRM/Task/Features/GettingCalendar/V1/GetCalendarEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Task.Features.GettingCalendar.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetCalendar/v1")]
    [ApiController]
    public class GetCalendarEndpoint : ServiceControllerBase
    {
        public GetCalendarEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        // The standard REST route the client calls (Tasks/v1/GetCalendar); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Tasks/v1/GetCalendar")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetCalendar request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}