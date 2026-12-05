using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Dashboard.Features.GettingSummary.V1
{
    /// <summary>
    /// The dashboard totals over REST: POST Dashboard/v1/GetSummary with the optional filters (dateFrom, dateTo,
    /// sectorId, ownerId, opportunityStageId, leadStateId, country); {} or no body counts everything the user sees.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Dashboard/v1/GetSummary")]
    [ApiController]
    public class GetSummaryEndpoint : ServiceControllerBase
    {
        public GetSummaryEndpoint(ILogger<GetSummaryEndpoint> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetSummary? request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var result = await Mediator.Send(request ?? new GetSummary(null, null, null, null, null, null, null), cancellationToken);
            return Results.Json(result);
        }
    }
}
