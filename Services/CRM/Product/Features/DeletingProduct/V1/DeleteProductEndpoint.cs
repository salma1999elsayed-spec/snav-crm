using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Product.Features.DeletingProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteProduct/v1")]
    [ApiController]
    public class DeleteProductEndpoint : ServiceControllerBase
    {
        public DeleteProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] DeleteProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}