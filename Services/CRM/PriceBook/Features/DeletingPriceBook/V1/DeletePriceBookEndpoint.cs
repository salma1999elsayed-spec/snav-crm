using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PriceBook.Features.DeletingPriceBook.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeletePriceBook/v1")]
    [ApiController]
    public class DeletePriceBookEndpoint : ServiceControllerBase
    {
        public DeletePriceBookEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] DeletePriceBook request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}