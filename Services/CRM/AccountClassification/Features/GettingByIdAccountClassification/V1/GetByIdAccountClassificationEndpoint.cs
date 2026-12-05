using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountClassification.Features.GettingByIdAccountClassification.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdAccountClassification/v1")]
    [ApiController]
    public class GetByIdAccountClassificationEndpoint : ServiceControllerBase
    {
        public GetByIdAccountClassificationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdAccountClassification request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
