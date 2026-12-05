using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountLifecycleStatus.Features.UpdatingAccountLifecycleStatus.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateAccountLifecycleStatus/v1")]
    [ApiController]
    public class UpdateAccountLifecycleStatusEndpoint : ServiceControllerBase
    {
        public UpdateAccountLifecycleStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateAccountLifecycleStatus request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateAccountLifecycleStatus>>().ValidateAsync(request, cancellationToken);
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