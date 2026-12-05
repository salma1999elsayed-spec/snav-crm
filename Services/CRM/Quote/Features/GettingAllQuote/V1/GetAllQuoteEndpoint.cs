// CRM/Quote/Features/GettingAllQuote/V1/GetAllQuoteEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Quote.Features.GettingAllQuote.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllQuote/v1")]
    [ApiController]
    public class GetAllQuoteEndpoint : ServiceControllerBase
    {
        public GetAllQuoteEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllQuote request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}