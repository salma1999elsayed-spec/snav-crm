using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Product.Features.GettingAllProduct.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllProduct/v1")]
    [ApiController]
    public class GetAllProductEndpoint : ServiceControllerBase
    {
        public GetAllProductEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetAllProduct request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}