using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Contact.Features.MarkingContactLeftCompany.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/MarkContactAsLeftCompany/v1")]
    [ApiController]
    public class MarkContactAsLeftCompanyEndpoint : ServiceControllerBase
    {
        public MarkContactAsLeftCompanyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] MarkContactAsLeftCompany request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ReactivateContact/v1")]
    [ApiController]
    public class ReactivateContactEndpoint : ServiceControllerBase
    {
        public ReactivateContactEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] ReactivateContact request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}