using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Industry.Features.GettingByIdIndustry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdIndustry/v1")]
    [ApiController]
    public class GetByIdIndustryEndpoint : ServiceControllerBase
    {
        public GetByIdIndustryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetByIdIndustry request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}