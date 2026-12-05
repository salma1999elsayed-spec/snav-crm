// CRM/Quote/Features/SyncingQuote/V1/SyncQuoteEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Quote.Features.SyncingQuote.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/SyncQuote/v1")]
    [ApiController]
    public class SyncQuoteEndpoint : ServiceControllerBase
    {
        public SyncQuoteEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] SyncQuote request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}