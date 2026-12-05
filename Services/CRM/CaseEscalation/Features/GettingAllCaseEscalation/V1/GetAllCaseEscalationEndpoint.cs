// CRM/CaseEscalation/Features/GettingAllCaseEscalation/V1/GetAllCaseEscalationEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseEscalation.Features.GettingAllCaseEscalation.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllCaseEscalation/v1")]
    [ApiController]
    public class GetAllCaseEscalationEndpoint : ServiceControllerBase
    {
        public GetAllCaseEscalationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllCaseEscalation request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result); 
        }
    }
}