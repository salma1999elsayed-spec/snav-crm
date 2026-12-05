using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Industry.Features.UpdatingIndustry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateIndustry/v1")]
    [ApiController]
    public class UpdateIndustryEndpoint : ServiceControllerBase
    {
        public UpdateIndustryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateIndustry request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateIndustry>>().ValidateAsync(request, cancellationToken);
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