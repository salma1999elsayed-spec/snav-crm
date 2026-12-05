// CRM/Campaign/Features/GettingAllCampaign/V1/GetAllCampaignEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Campaign.Features.GettingAllCampaign.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllCampaign/v1")]
    [ApiController]
    public class GetAllCampaignEndpoint : ServiceControllerBase
    {
        public GetAllCampaignEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllCampaign request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}