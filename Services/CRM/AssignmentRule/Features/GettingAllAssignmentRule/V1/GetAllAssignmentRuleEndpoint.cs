using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AssignmentRule.Features.GettingAllAssignmentRule.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllAssignmentRule/v1")]
    [ApiController]
    public class GetAllAssignmentRuleEndpoint : ServiceControllerBase
    {
        public GetAllAssignmentRuleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllAssignmentRule request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}