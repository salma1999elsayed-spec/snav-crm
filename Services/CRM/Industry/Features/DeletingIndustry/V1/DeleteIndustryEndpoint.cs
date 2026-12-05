using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Industry.Features.DeletingIndustry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteIndustry/v1")]
    [ApiController]
    public class DeleteIndustryEndpoint : ServiceControllerBase
    {
        public DeleteIndustryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] DeleteIndustry request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}