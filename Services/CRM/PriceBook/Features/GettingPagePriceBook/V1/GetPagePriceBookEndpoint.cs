using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;

namespace CRM.PriceBook.Features.GettingPagePriceBook.V1
{
    /// <summary>A page of price books: POST PriceBooks/v1/page with the page request (flat, or under grpcReq).</summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/PriceBooks/v1/page")]
    [ApiController]
    public class GetPagePriceBookEndpoint : ServiceControllerBase
    {
        public GetPagePriceBookEndpoint(ILogger<GetPagePriceBookEndpoint> logger) : base(logger)
        {
        }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPagePriceBook? request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var result = await Mediator.Send(request ?? new GetPagePriceBook(), cancellationToken);
            return Results.Json(result);
        }
    }
}
