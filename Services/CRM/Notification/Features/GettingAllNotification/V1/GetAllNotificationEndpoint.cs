// CRM/Notification/Features/GettingAllNotification/V1/GetAllNotificationEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Notification.Features.GettingAllNotification.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllNotification/v1")]
    [ApiController]
    public class GetAllNotificationEndpoint : ServiceControllerBase
    {
        public GetAllNotificationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        // The standard REST route the client calls (Notifications/v1/GetAll); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Notifications/v1/GetAll")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllNotification request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}