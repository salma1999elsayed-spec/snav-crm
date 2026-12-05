// CRM/Campaign/Features/DeletingCampaign/V1/DeleteCampaignEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Campaign.Features.DeletingCampaign.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteCampaign/v1")]
    [ApiController]
    public class DeleteCampaignEndpoint : ServiceControllerBase
    {
        public DeleteCampaignEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteCampaign request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}