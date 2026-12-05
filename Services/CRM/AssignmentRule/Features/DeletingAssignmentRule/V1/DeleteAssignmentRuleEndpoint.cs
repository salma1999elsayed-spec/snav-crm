using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AssignmentRule.Features.DeletingAssignmentRule.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteAssignmentRule/v1")]
    [ApiController]
    public class DeleteAssignmentRuleEndpoint : ServiceControllerBase
    {
        public DeleteAssignmentRuleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteAssignmentRule request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}