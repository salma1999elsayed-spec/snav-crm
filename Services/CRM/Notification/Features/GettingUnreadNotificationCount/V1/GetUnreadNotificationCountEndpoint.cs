// CRM/Notification/Features/GettingUnreadNotificationCount/V1/GetUnreadNotificationCountEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Notification.Features.GettingUnreadNotificationCount.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetUnreadNotificationCount/v1")]
    [ApiController]
    public class GetUnreadNotificationCountEndpoint : ServiceControllerBase
    {
        public GetUnreadNotificationCountEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetUnreadNotificationCount request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        /// <summary>
        /// The standard REST route the client calls (Notifications/v1/GetUnreadNotificationCount): the signed-in user's
        /// unread count, as <c>{ count }</c>. The handler counts for the signed-in user whatever UserId says.
        /// </summary>
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Notifications/v1/GetUnreadNotificationCount")]
        public async System.Threading.Tasks.Task<IResult> Count(string __tenant__, [FromBody] GetUnreadNotificationCount? request, CancellationToken cancellationToken)
        {
            var count = await Mediator.Send(request ?? new GetUnreadNotificationCount(string.Empty), cancellationToken);
            return Results.Json(new { count });
        }
    }
}