// CRM/QuoteLineItem/Features/DeletingQuoteLineItem/V1/DeleteQuoteLineItemEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QuoteLineItem.Features.DeletingQuoteLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteQuoteLineItem/v1")]
    [ApiController]
    public class DeleteQuoteLineItemEndpoint : ServiceControllerBase
    {
        public DeleteQuoteLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteQuoteLineItem request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}