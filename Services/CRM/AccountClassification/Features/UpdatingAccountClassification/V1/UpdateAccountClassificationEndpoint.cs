using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountClassification.Features.UpdatingAccountClassification.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateAccountClassification/v1")]
    [ApiController]
    public class UpdateAccountClassificationEndpoint : ServiceControllerBase
    {
        public UpdateAccountClassificationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateAccountClassification request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateAccountClassification>>().ValidateAsync(request, cancellationToken);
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