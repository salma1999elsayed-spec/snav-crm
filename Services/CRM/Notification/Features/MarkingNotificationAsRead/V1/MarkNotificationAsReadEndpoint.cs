// CRM/Notification/Features/MarkingNotificationAsRead/V1/MarkNotificationAsReadEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Notification.Features.MarkingNotificationAsRead.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/MarkNotificationAsRead/v1")]
    [ApiController]
    public class MarkNotificationAsReadEndpoint : ServiceControllerBase
    {
        public MarkNotificationAsReadEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        // The standard REST route the client calls (Notifications/v1/MarkNotificationAsRead); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Notifications/v1/MarkNotificationAsRead")]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] MarkNotificationAsRead request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}