// CRM/Campaign/Features/UpdatingCampaign/V1/UpdateCampaignEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Campaign.Features.UpdatingCampaign.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateCampaign/v1")]
    [ApiController]
    public class UpdateCampaignEndpoint : ServiceControllerBase
    {
        public UpdateCampaignEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] UpdateCampaign request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateCampaign>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}