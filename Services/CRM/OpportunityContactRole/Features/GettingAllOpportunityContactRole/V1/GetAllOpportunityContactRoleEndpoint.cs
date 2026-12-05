// CRM/OpportunityContactRole/Features/GettingAllOpportunityContactRole/V1/GetAllOpportunityContactRoleEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityContactRole.Features.GettingAllOpportunityContactRole.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOpportunityContactRole/v1")]
    [ApiController]
    public class GetAllOpportunityContactRoleEndpoint : ServiceControllerBase
    {
        public GetAllOpportunityContactRoleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllOpportunityContactRole request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}