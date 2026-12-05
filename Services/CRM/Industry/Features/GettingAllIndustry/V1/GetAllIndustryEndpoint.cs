using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Industry.Features.GettingAllIndustry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllIndustry/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Industries/v1/all")]
    [ApiController]
    public class GetAllIndustryEndpoint : ServiceControllerBase
    {
        public GetAllIndustryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(new GetAllIndustry(), cancellationToken);
            return Results.Json(result);
        }

        /// <summary>The web client's lookup call (POST Industries/v1/all); GetAllIndustry has no filters, so the body is ignored.</summary>
        [HttpPost]
        public Task<IResult> Post(string __tenant__, CancellationToken cancellationToken) => Get(__tenant__, cancellationToken);
    }
}