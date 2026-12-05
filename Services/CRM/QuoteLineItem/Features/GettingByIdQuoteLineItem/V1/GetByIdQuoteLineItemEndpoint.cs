// CRM/QuoteLineItem/Features/GettingByIdQuoteLineItem/V1/GetByIdQuoteLineItemEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QuoteLineItem.Features.GettingByIdQuoteLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdQuoteLineItem/v1")]
    [ApiController]
    public class GetByIdQuoteLineItemEndpoint : ServiceControllerBase
    {
        public GetByIdQuoteLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdQuoteLineItem request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
