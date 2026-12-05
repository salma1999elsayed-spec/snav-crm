using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PriceBook.Features.GettingAllPriceBook.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllPriceBook/v1")]
    [ApiController]
    public class GetAllPriceBookEndpoint : ServiceControllerBase
    {
        public GetAllPriceBookEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetAllPriceBook request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}