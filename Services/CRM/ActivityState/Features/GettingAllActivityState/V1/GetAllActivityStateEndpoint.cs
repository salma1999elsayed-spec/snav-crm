using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityState.Features.GettingAllActivityState.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllActivityState/v1")]
    [ApiController()]
    public class GetAllActivityStateEndpoint : ServiceControllerBase
    {
        public GetAllActivityStateEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        // The standard REST route the client calls (ActivityStates/v1/all); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/ActivityStates/v1/all")]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllActivityState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllActivityState>>().ValidateAsync(request, cancellationToken);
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
