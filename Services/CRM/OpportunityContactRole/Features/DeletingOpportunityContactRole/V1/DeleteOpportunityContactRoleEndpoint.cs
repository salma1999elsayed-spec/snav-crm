// CRM/OpportunityContactRole/Features/DeletingOpportunityContactRole/V1/DeleteOpportunityContactRoleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityContactRole.Features.DeletingOpportunityContactRole.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOpportunityContactRole/v1")]
    [ApiController]
    public class DeleteOpportunityContactRoleEndpoint : ServiceControllerBase
    {
        public DeleteOpportunityContactRoleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteOpportunityContactRole request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}