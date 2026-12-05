using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AccountLifecycleStatus.Features.CreatingAccountLifecycleStatus.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateAccountLifecycleStatus/v1")]
    [ApiController()]
    public class CreateAccountLifecycleStatusEndpoint : ServiceControllerBase
    {
        public CreateAccountLifecycleStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreateAccountLifecycleStatus request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateAccountLifecycleStatus>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Faild {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}