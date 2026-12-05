using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PriceBook.Features.GettingByIdPriceBook.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdPriceBook/v1")]
    [ApiController]
    public class GetByIdPriceBookEndpoint : ServiceControllerBase
    {
        public GetByIdPriceBookEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdPriceBook request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}