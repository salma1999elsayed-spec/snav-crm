// CRM/CaseEscalation/Features/CheckingCaseSla/V1/CheckCaseSlaEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseEscalation.Features.CheckingCaseSla.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CheckCaseSla/v1")]
    [ApiController]
    public class CheckCaseSlaEndpoint : ServiceControllerBase
    {
        public CheckCaseSlaEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CheckCaseSla request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}