using BuildingBlocks.Web;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Auth.ApiKeys
{
    /// <summary>
    /// The workspace's API keys, for its admins (CRM.Admin): create (the key is in the response, once), list, revoke.
    /// The tenant is the URL's, which the tenant filter has matched to the caller's token.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ApiKeys/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Admin)]
    public class ApiKeysEndpoint : ServiceControllerBase
    {
        private readonly ApiKeyService _keys;
        private readonly ICurrentTenantAndUserProvider _caller;

        public ApiKeysEndpoint(ILogger<ServiceControllerBase> logger, ApiKeyService keys, ICurrentTenantAndUserProvider caller) : base(logger)
        {
            _keys = keys;
            _caller = caller;
        }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CreateApiKeyRequest request, CancellationToken ct)
        {
            var (errors, created) = await _keys.CreateAsync(_caller.GetCurrentTenantId()!, _caller.GetCurrentUserId()!, request, ct);
            if (errors is not null) return Results.BadRequest(new ValidationProblemDetails(errors));
            Response.Headers.CacheControl = "no-store";
            _logger.LogInformation("API key {Prefix} created by {UserId}", created!.ApiKey.Prefix, _caller.GetCurrentUserId());
            return Results.Json(created, statusCode: StatusCodes.Status201Created);
        }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, CancellationToken ct) =>
            Results.Json(await _keys.ListAsync(_caller.GetCurrentTenantId()!, ct));

        [HttpDelete("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Revoke(string __tenant__, Guid id, CancellationToken ct)
        {
            if (!await _keys.RevokeAsync(_caller.GetCurrentTenantId()!, id, _caller.GetCurrentUserId()!, ct))
            {
                return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: "No such API key.");
            }
            _logger.LogInformation("API key {KeyId} revoked by {UserId}", id, _caller.GetCurrentUserId());
            return Results.NoContent();
        }
    }
}
