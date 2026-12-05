// CRM/Quote/Features/DeletingQuote/V1/DeleteQuoteEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Quote.Features.DeletingQuote.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteQuote/v1")]
    [ApiController]
    public class DeleteQuoteEndpoint : ServiceControllerBase
    {
        public DeleteQuoteEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteQuote request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}