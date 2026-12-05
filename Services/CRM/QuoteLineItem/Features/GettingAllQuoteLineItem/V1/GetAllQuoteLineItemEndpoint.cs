// CRM/QuoteLineItem/Features/GettingAllQuoteLineItem/V1/GetAllQuoteLineItemEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QuoteLineItem.Features.GettingAllQuoteLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllQuoteLineItem/v1")]
    [ApiController]
    public class GetAllQuoteLineItemEndpoint : ServiceControllerBase
    {
        public GetAllQuoteLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllQuoteLineItem request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}