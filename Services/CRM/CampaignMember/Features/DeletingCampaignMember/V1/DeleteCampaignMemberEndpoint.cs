using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CampaignMember.Features.DeletingCampaignMember.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteCampaignMember/v1")]
    [ApiController]
    public class DeleteCampaignMemberEndpoint : ServiceControllerBase
    {
        public DeleteCampaignMemberEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteCampaignMember request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}