using BuildingBlocks.Web;
using CRM.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Webhooks
{
    /// <summary>
    /// The workspace's webhook endpoints, for its admins (CRM.Admin): register (the signing secret is in the response,
    /// once), list, revoke. The tenant is the URL's, which the tenant filter has matched to the caller's token.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Webhooks/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Admin)]
    public class WebhooksEndpoint : ServiceControllerBase
    {
        private readonly WebhookService _webhooks;
        private readonly ICurrentTenantAndUserProvider _caller;

        public WebhooksEndpoint(ILogger<ServiceControllerBase> logger, WebhookService webhooks, ICurrentTenantAndUserProvider caller) : base(logger)
        {
            _webhooks = webhooks;
            _caller = caller;
        }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Register(string __tenant__, [FromBody] RegisterWebhookRequest request, CancellationToken ct)
        {
            var (errors, registered) = await _webhooks.RegisterAsync(_caller.GetCurrentTenantId()!, _caller.GetCurrentUserId()!, request, ct);
            if (errors is not null) return Results.BadRequest(new ValidationProblemDetails(errors));
            Response.Headers.CacheControl = "no-store";
            _logger.LogInformation("Webhook endpoint {EndpointId} ({Provider}) registered by {UserId}",
                registered!.Endpoint.Id, registered.Endpoint.Provider, _caller.GetCurrentUserId());
            return Results.Json(registered, statusCode: StatusCodes.Status201Created);
        }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, CancellationToken ct) =>
            Results.Json(await _webhooks.ListAsync(_caller.GetCurrentTenantId()!, ct));

        [HttpDelete("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Revoke(string __tenant__, Guid id, CancellationToken ct)
        {
            if (!await _webhooks.RevokeAsync(_caller.GetCurrentTenantId()!, id, _caller.GetCurrentUserId()!, ct))
            {
                return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: "No such webhook endpoint.");
            }
            _logger.LogInformation("Webhook endpoint {EndpointId} revoked by {UserId}", id, _caller.GetCurrentUserId());
            return Results.NoContent();
        }
    }
}
