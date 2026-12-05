// CRM/CampaignMember/Features/GettingAllCampaignMember/V1/GetAllCampaignMemberEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CampaignMember.Features.GettingAllCampaignMember.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllCampaignMember/v1")]
    [ApiController]
    public class GetAllCampaignMemberEndpoint : ServiceControllerBase
    {
        public GetAllCampaignMemberEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllCampaignMember request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}