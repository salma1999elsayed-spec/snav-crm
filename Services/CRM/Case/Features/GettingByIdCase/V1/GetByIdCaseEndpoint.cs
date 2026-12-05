// CRM/Case/Features/GettingByIdCase/V1/GetByIdCaseEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Case.Features.GettingByIdCase.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdCase/v1")]
    [ApiController]
    public class GetByIdCaseEndpoint : ServiceControllerBase
    {
        public GetByIdCaseEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdCase request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}