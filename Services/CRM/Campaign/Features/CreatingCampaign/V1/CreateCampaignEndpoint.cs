// CRM/Campaign/Features/CreatingCampaign/V1/CreateCampaignEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Campaign.Features.CreatingCampaign.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateCampaign/v1")]
    [ApiController()]
    public class CreateCampaignEndpoint : ServiceControllerBase
    {
        public CreateCampaignEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateCampaign request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCampaign>>().ValidateAsync(request, cancellationToken);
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