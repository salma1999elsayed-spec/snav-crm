// CRM/Quote/Features/GettingByIdQuote/V1/GetByIdQuoteEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Quote.Features.GettingByIdQuote.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdQuote/v1")]
    [ApiController]
    public class GetByIdQuoteEndpoint : ServiceControllerBase
    {
        public GetByIdQuoteEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdQuote request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
