using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Product.Features.GettingByIdProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdProduct/v1")]
    [ApiController]
    public class GetByIdProductEndpoint : ServiceControllerBase
    {
        public GetByIdProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}