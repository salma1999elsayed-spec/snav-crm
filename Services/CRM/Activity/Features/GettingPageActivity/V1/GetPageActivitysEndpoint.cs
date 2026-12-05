

using BuildingBlocks.Web;
using CRM.Activity.Features.GettingPageActivitys.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Activitys.Features.GettingPageActivitys.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Activitys/v1/page")]
    [ApiController]
    public class GetPageActivitysEndpoint : ServiceControllerBase
    {
        public GetPageActivitysEndpoint(ILogger<GetPageActivitysEndpoint> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPageActivitys request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageActivitys>>().ValidateAsync(request, cancellationToken);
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

